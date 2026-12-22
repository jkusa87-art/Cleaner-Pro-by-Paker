'use strict';
const fsp = require('fs').promises;
const path = require('path');
const { ps, psJson, q } = require('./exec');
const { regGet, regSet, regDeleteValue } = require('./reg');
const { ROAMING, PROGRAM_DATA } = require('./paths');

const EXP = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved';
const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const SOURCES = {
  'hkcu-run': { label: 'Rejestr (użytkownik)', run: 'HKCU\\' + RUN, appr: 'HKCU\\' + EXP + '\\Run' },
  'hklm-run': { label: 'Rejestr (wszyscy)', run: 'HKLM\\' + RUN, appr: 'HKLM\\' + EXP + '\\Run' },
  'hklm-run32': { label: 'Rejestr (32-bit)', run: 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run', appr: 'HKLM\\' + EXP + '\\Run32' },
  'folder-user': { label: 'Folder Autostart (użytkownik)', appr: 'HKCU\\' + EXP + '\\StartupFolder' },
  'folder-common': { label: 'Folder Autostart (wszyscy)', appr: 'HKLM\\' + EXP + '\\StartupFolder' },
  uwp: { label: 'Aplikacje ze Sklepu' },
  task: { label: 'Zaplanowane zadanie (logowanie/start)' },
  svc: { label: 'Usługi' },
  ctx: { label: 'Menu kontekstowe' },
};

// Aplikacje spakowane (Sklep): Menedżer zadań czyta je z AppModel\SystemAppData\<pakiet>\<zadanie>, wartość State (2 = włączone, 1 = wyłączone).
const UWP_ROOT = 'Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\SystemAppData';
const UWP_ID = /^[A-Za-z0-9._-]+$/;

const LIST_PS = String.raw`
function Approved($path,$name){
  $k=Get-Item -LiteralPath $path
  if(-not $k){return $true}
  $v=$k.GetValue($name)
  if($v -is [byte[]] -and $v.Length -gt 0){ return (($v[0] -band 1) -eq 0) }
  return $true
}
$out=New-Object System.Collections.ArrayList
function Add($s,$n,$c,$e,$x){ [void]$out.Add([pscustomobject]@{source=$s;name=$n;command=$c;enabled=[bool]$e;extra=$x}) }
$runs=@(
 @('hkcu-run','HKCU:\Software\Microsoft\Windows\CurrentVersion\Run','HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'),
 @('hklm-run','HKLM:\Software\Microsoft\Windows\CurrentVersion\Run','HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'),
 @('hklm-run32','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run','HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32'))
foreach($r in $runs){
  $k=Get-Item -LiteralPath $r[1]
  if($k){ foreach($n in $k.GetValueNames()){ if($n){ Add $r[0] $n ([string]$k.GetValue($n)) (Approved $r[2] $n) $null } } }
}
$folders=@(
 @('folder-user',[Environment]::GetFolderPath('Startup'),'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder'),
 @('folder-common',[Environment]::GetFolderPath('CommonStartup'),'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder'))
foreach($f in $folders){
  if($f[1]){ Get-ChildItem -LiteralPath $f[1] -File | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object { Add $f[0] $_.Name $_.FullName (Approved $f[2] $_.Name) $_.FullName } }
}
Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' } | ForEach-Object {
  $t=$_
  $trig=@($t.Triggers | Where-Object { $_.CimClass.CimClassName -in 'MSFT_TaskLogonTrigger','MSFT_TaskBootTrigger' })
  if($trig.Count -gt 0){
    $a=$t.Actions | Select-Object -First 1
    Add 'task' $t.TaskName ((([string]$a.Execute)+' '+([string]$a.Arguments)).Trim()) ($t.State -ne 'Disabled') $t.TaskPath
  }
}
$uwp='HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData'
Get-ChildItem -LiteralPath $uwp | ForEach-Object {
  $pfn=$_.PSChildName
  $pkg=Get-AppxPackage -PackageFamilyName $pfn | Select-Object -First 1
  $nm=if($pkg){ ($pkg.Name -split '\.')[-1] } else { ($pfn -split '_')[0] }
  Get-ChildItem -LiteralPath $_.PSPath | ForEach-Object {
    $st=$_.GetValue('State')
    if($null -ne $st){ [void]$out.Add([pscustomobject]@{source='uwp';name=$_.PSChildName;command=$nm;enabled=([int]$st -eq 2);extra=$pfn;display=$nm}) }
  }
}
$out
`;

async function list() {
  const raw = await psJson(LIST_PS);
  return raw.filter((i) => SOURCES[i.source]).map((i) => ({
    id: i.source + '|' + (i.extra && (i.source === 'task' || i.source === 'uwp') ? i.extra : '') + '|' + i.name,
    source: i.source, sourceLabel: SOURCES[i.source].label, name: i.display || i.name, command: i.command || '', enabled: !!i.enabled, extra: i.extra || null,
  }));
}

// ───────── zadania, usługi i menu kontekstowe ─────────
// Pokazujemy tylko elementy innych firm: wyłączenie części Windows potrafi zepsuć system.
const COMPANY_PS = String.raw`
$cc=@{}
function ExeOf($c){
  $s=[Environment]::ExpandEnvironmentVariables([string]$c).Trim()
  if($s -match '^"([^"]+)"'){ $s=$matches[1] } elseif($s -match '^(.+?\.(exe|dll|sys|bat|cmd|vbs))(\s|,|$)'){ $s=$matches[1] }
  $s=$s -replace '^\\\?\?\\',''
  if($s -and -not [IO.Path]::IsPathRooted($s)){ $g=Get-Command $s -CommandType Application | Select-Object -First 1; if($g){ $s=$g.Source } }
  $s
}
function Company($f){
  if(-not $f){ return '' }
  if(-not $cc.ContainsKey($f)){ $v=''; try{ $v=[string](Get-Item -LiteralPath $f).VersionInfo.CompanyName }catch{}; $cc[$f]=$v.Trim() }
  $cc[$f]
}
function Own($f,$co){ ($co -match '^Microsoft') -or ((-not $co) -and $f -and $f.StartsWith($env:windir,[StringComparison]::OrdinalIgnoreCase)) }
$out=New-Object System.Collections.ArrayList
`;
const TASKS_PS = COMPANY_PS + String.raw`
Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' } | ForEach-Object {
  $a=$_.Actions | Select-Object -First 1
  $f=if($a.Execute){ ExeOf $a.Execute } else { '' }
  [void]$out.Add([pscustomobject]@{source='task';name=$_.TaskName;extra=$_.TaskPath;command=((([string]$a.Execute)+' '+([string]$a.Arguments)).Trim());enabled=($_.State -ne 'Disabled');publisher=(Company $f)})
}
$out
`;
const SERVICES_PS = COMPANY_PS + String.raw`
Get-CimInstance Win32_Service | ForEach-Object {
  $f=ExeOf $_.PathName; $co=Company $f
  if(-not (Own $f $co) -and $f){ [void]$out.Add([pscustomobject]@{source='svc';name=$_.Name;display=$_.DisplayName;extra='';command=$_.PathName;enabled=($_.StartMode -ne 'Disabled');mode=$_.StartMode;running=($_.State -eq 'Running');publisher=$co}) }
}
$out
`;
const CTX_ROOTS = ['*', 'AllFileSystemObjects', 'Directory', 'Directory\\Background', 'Folder', 'Drive'];
const CTX_VERB = /^(HKLM|HKCU)\\Software\\Classes\\(\*|AllFileSystemObjects|Directory|Directory\\Background|Folder|Drive)\\shell\\[^\\|"%]{1,200}$/;
const CLSID = /^\{[0-9A-F]{8}-(?:[0-9A-F]{4}-){3}[0-9A-F]{12}\}$/i;
const BLOCKED = 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Shell Extensions\\Blocked';
const SVC_KEEP = 'HKLM\\SOFTWARE\\PakerSoft\\Cleaner Pro\\Services'; // tryb uruchamiania sprzed wyłączenia
const CONTEXT_PS = COMPANY_PS + '$roots=@(' + CTX_ROOTS.map((r) => q(r)).join(',') + ')' + String.raw`
$bl=[Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SOFTWARE\Microsoft\Windows\CurrentVersion\Shell Extensions\Blocked')
$blocked=@(if($bl){ $bl.GetValueNames() })
$seen=@{}
foreach($hv in @(@('HKLM',[Microsoft.Win32.Registry]::LocalMachine),@('HKCU',[Microsoft.Win32.Registry]::CurrentUser))){
  foreach($r in $roots){
    $sh=$hv[1].OpenSubKey('Software\Classes\'+$r+'\shell')
    if($sh){ foreach($n in $sh.GetSubKeyNames()){
      $k=$sh.OpenSubKey($n); $c=$k.OpenSubKey('command'); $cmd=if($c){ [string]$c.GetValue('') } else { '' }
      if(-not $cmd){ continue }
      $f=ExeOf $cmd; $co=Company $f; if(Own $f $co){ continue }
      $d=[string]$k.GetValue('MUIVerb'); if(-not $d -or $d[0] -eq '@'){ $d=[string]$k.GetValue('') }; if(-not $d -or $d[0] -eq '@'){ $d=$n }
      [void]$out.Add([pscustomobject]@{source='ctx';extra='verb';name=($hv[0]+'\Software\Classes\'+$r+'\shell\'+$n);display=($d -replace '&','');command=$cmd;enabled=($k.GetValueNames() -notcontains 'LegacyDisable');publisher=$co})
    } }
    $ex=$hv[1].OpenSubKey('Software\Classes\'+$r+'\shellex\ContextMenuHandlers')
    if($ex){ foreach($n in $ex.GetSubKeyNames()){
      $id=[string]$ex.OpenSubKey($n).GetValue(''); if($id -notmatch '^\{'){ $id=$n }
      if($id -notmatch '^\{[0-9A-Fa-f-]{36}\}$' -or $seen[$id]){ continue }; $seen[$id]=1
      $ck=[Microsoft.Win32.Registry]::ClassesRoot.OpenSubKey('CLSID\'+$id); $in=[Microsoft.Win32.Registry]::ClassesRoot.OpenSubKey('CLSID\'+$id+'\InprocServer32')
      $dll=if($in){ ExeOf ([string]$in.GetValue('')) } else { '' }; $co=Company $dll
      if(-not $dll -or (Own $dll $co)){ continue }
      $d=if($n -match '^\{'){ [string]$ck.GetValue('') } else { $n }; if(-not $d){ $d=[IO.Path]::GetFileNameWithoutExtension($dll) }
      [void]$out.Add([pscustomobject]@{source='ctx';extra='ext';name=$id;display=$d;command=$dll;enabled=($blocked -notcontains $id);publisher=$co})
    } }
  }
}
$out
`;
const PARTS = { tasks: () => TASKS_PS, services: () => SERVICES_PS, context: () => CONTEXT_PS };
async function part(name) {
  if (!Object.hasOwn(PARTS, name)) throw new Error('Nieprawidłowa lista');
  return (await psJson(PARTS[name]())).filter((i) => i && SOURCES[i.source] && i.name).map((i) => ({
    id: i.source + '|' + (i.extra || '') + '|' + i.name, source: i.source, name: i.display || i.name, command: i.command || '', enabled: !!i.enabled,
    publisher: i.publisher || '', note: i.source === 'svc' ? (i.mode === 'Manual' ? 'manual' : '') : '', detail: i.display && i.source === 'svc' ? i.name : '', running: !!i.running,
  })).sort((a, b) => a.name.localeCompare(b.name));
}
/* wydawcy plików z autostartu: ścieżka -> nazwa firmy */
async function publishers(files) {
  const l = [...new Set(files || [])].filter((f) => typeof f === 'string' && path.win32.isAbsolute(f)).slice(0, 300); if (!l.length) return {};
  const raw = await psJson(COMPANY_PS + 'foreach($f in @(' + l.map(q).join(',') + ")){ [pscustomobject]@{f=$f;c=(Company $f)} }"), out = {};
  for (const r of raw) if (r && r.f && r.c) out[r.f] = r.c; return out;
}

function parseId(id) {
  const [source, extra, ...rest] = String(id).split('|');
  const name = rest.join('|');
  if (!SOURCES[source] || !name) throw new Error('Nieprawidłowy element autostartu');
  if (source === 'uwp' && !(UWP_ID.test(extra) && UWP_ID.test(name))) throw new Error('Nieprawidłowy element autostartu');
  if (source === 'svc' && !/^[^\\/|"'\x00-\x1f]{1,256}$/.test(name)) throw new Error('Nieprawidłowy element autostartu');
  if (source === 'ctx' && !(extra === 'verb' ? CTX_VERB.test(name) : extra === 'ext' && CLSID.test(name))) throw new Error('Nieprawidłowy element autostartu');
  return { source, extra, name };
}

const HEX_ON = '020000000000000000000000';
const HEX_OFF = '030000000000000000000000';

async function setEnabled(id, enabled) {
  const { source, extra, name } = parseId(id);
  if (source === 'uwp') return regSet('HKCU\\' + UWP_ROOT + '\\' + extra + '\\' + name, 'State', 'REG_DWORD', enabled ? 2 : 1);
  if (source === 'task') {
    const cmd = (enabled ? 'Enable' : 'Disable') + '-ScheduledTask -TaskPath ' + q(extra) + ' -TaskName ' + q(name) + ' | Out-Null; $?';
    return (await ps(cmd)).stdout.trim() === 'True';
  }
  if (source === 'svc') return setService(name, enabled);
  if (source === 'ctx' && extra === 'verb') return enabled ? regDeleteValue(name, 'LegacyDisable') : regSet(name, 'LegacyDisable', 'REG_SZ', '');
  if (source === 'ctx') return enabled ? regDeleteValue(BLOCKED, name) : regSet(BLOCKED, name, 'REG_SZ', 'Cleaner Pro by Paker');
  return regSet(SOURCES[source].appr, name, 'REG_BINARY', enabled ? HEX_ON : HEX_OFF);
}

// Usługa: zmieniamy tylko tryb uruchamiania i zapamiętujemy poprzedni. Działająca usługa działa do restartu.
async function setService(name, enabled) {
  const key = 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\' + name;
  if (enabled) {
    const was = await regGet(SVC_KEEP, name); const start = was && [2, 3].includes(was.data) ? was.data : 3;
    return (await ps('Set-Service -Name ' + q(name) + ' -StartupType ' + (start === 2 ? 'Automatic' : 'Manual') + ' -ErrorAction Stop; $?')).stdout.trim() === 'True';
  }
  const now = await regGet(key, 'Start'); if (!now || ![2, 3].includes(now.data)) return false; // sterowniki rozruchu i już wyłączone – nie ruszamy
  if (!(await regSet(SVC_KEEP, name, 'REG_DWORD', now.data))) return false;
  return (await ps('Set-Service -Name ' + q(name) + ' -StartupType Disabled -ErrorAction Stop; $?')).stdout.trim() === 'True';
}

async function remove(id) {
  const { source, extra, name } = parseId(id);
  if (source === 'svc' || source === 'ctx') return false; // tylko włączanie i wyłączanie
  if (source === 'uwp') return false; // aplikacji ze Sklepu nie usuwa się z autostartu – można ją tylko wyłączyć
  if (source === 'task') {
    return (await ps('Unregister-ScheduledTask -TaskPath ' + q(extra) + ' -TaskName ' + q(name) + ' -Confirm:$false; $?')).stdout.trim() === 'True';
  }
  const S = SOURCES[source];
  if (S.run) {
    const ok = await regDeleteValue(S.run, name);
    await regDeleteValue(S.appr, name);
    return ok;
  }
  // plik w folderze Autostart – dozwolona wyłącznie sama nazwa pliku z prawdziwego folderu Autostart
  if (name !== path.basename(name) || name === 'desktop.ini') return false;
  const dir = source === 'folder-user'
    ? path.join(ROAMING, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
    : path.join(PROGRAM_DATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'StartUp');
  try { await fsp.unlink(path.join(dir, name)); await regDeleteValue(S.appr, name); return true; } catch { return false; }
}

// Ścieżki logo (PNG 44x44 / targetsize-32) aplikacji ze Sklepu – dla ikon w liście autostartu.
async function uwpLogos(pfns) {
  const list = (pfns || []).filter((x) => UWP_ID.test(x)).slice(0, 100);
  if (!list.length) return {};
  const script = '$fams=@(' + list.map((x) => "'" + x + "'").join(',') + String.raw`)
foreach($f in $fams){
  $p=Get-AppxPackage -PackageFamilyName $f | Select-Object -First 1
  if(-not $p){continue}
  try{
    [xml]$x=Get-Content -LiteralPath (Join-Path $p.InstallLocation 'AppxManifest.xml')
    $app=$x.Package.Applications.Application | Select-Object -First 1
    $rel=$app.VisualElements.Square44x44Logo
    if(-not $rel){$rel=$x.Package.Properties.Logo}
    $full=Join-Path $p.InstallLocation $rel
    $dir=Split-Path $full; $base=[IO.Path]::GetFileNameWithoutExtension($full)
    $c=@(Get-ChildItem -LiteralPath $dir -Filter ($base+'*.png') -ErrorAction SilentlyContinue)
    $pick=$c | Where-Object { $_.Name -like '*targetsize-32*' } | Select-Object -First 1
    if(-not $pick){$pick=$c | Where-Object { $_.Name -like '*scale-200*' } | Select-Object -First 1}
    if(-not $pick){$pick=$c | Select-Object -First 1}
    if($pick){ [pscustomobject]@{pfn=$f;file=$pick.FullName} }
  }catch{}
}
`;
  const raw = await psJson(script);
  const out = {};
  for (const r of raw) if (r && r.pfn && r.file) out[r.pfn] = r.file;
  return out;
}

module.exports = { uwpLogos, list, part, publishers, scripts: { TASKS_PS, SERVICES_PS, CONTEXT_PS }, setEnabled, remove, parseId, SOURCES };
