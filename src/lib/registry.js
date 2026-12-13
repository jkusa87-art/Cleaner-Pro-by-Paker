'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { psJson } = require('./exec');
const { regExport, regImport, regDeleteKey, regDeleteValue } = require('./reg');
const { DATA_DIR } = require('./paths');

const BACKUP_ROOT = path.join(DATA_DIR, 'backups');

const TYPES = {
  uninstall: { label: 'Nieprawidłowy wpis odinstalowania', scope: 'key' },
  apppath: { label: 'Nieprawidłowa ścieżka aplikacji (App Paths)', scope: 'key' },
  shared: { label: 'Brakująca współdzielona biblioteka DLL', scope: 'value' },
  mui: { label: 'Nieaktualny wpis MUI Cache', scope: 'value' },
  run: { label: 'Autostart wskazujący na nieistniejący plik', scope: 'value' },
  folders: { label: 'Nieistniejący folder instalatora', scope: 'value' },
};

// Dozwolone gałęzie – zabezpieczenie przed zmianą czegokolwiek spoza skanowanych miejsc.
const ALLOWED = [
  /^HKLM\\SOFTWARE\\(WOW6432Node\\)?Microsoft\\Windows\\CurrentVersion\\(Uninstall|App Paths|SharedDLLs|Run|Installer\\Folders)(\\|$)/i,
  /^HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\(Uninstall|Run)(\\|$)/i,
  /^HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache$/i,
];
const isAllowedKey = (k) => ALLOWED.some((r) => r.test(k));

const SCAN_PS = String.raw`
function Reg([string]$n){ $n -replace '^HKEY_LOCAL_MACHINE','HKLM' -replace '^HKEY_CURRENT_USER','HKCU' }
function Get-Exe([string]$s){
  if(-not $s){return $null}
  $s=[Environment]::ExpandEnvironmentVariables($s.Trim())
  if($s.StartsWith('"')){ $i=$s.IndexOf('"',1); if($i -gt 1){return $s.Substring(1,$i-1)}else{return $null} }
  $m=[regex]::Match($s,'^(.+?\.(exe|dll|msi|bat|cmd|com|ico|scr))(\s|,|$)','IgnoreCase')
  if($m.Success){return $m.Groups[1].Value}
  return $null
}
function Missing([string]$exe){ if(-not $exe){return $false}; if($exe -notmatch '^[A-Za-z]:\\'){return $false}; return -not (Test-Path -LiteralPath $exe) }
$out=New-Object System.Collections.ArrayList
function Add-Issue($type,$key,$name,$detail){ [void]$out.Add([pscustomobject]@{type=$type;key=$key;name=$name;detail=$detail}) }

$un=@('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall')
foreach($u in $un){
  Get-ChildItem -LiteralPath $u | ForEach-Object {
    $p=Get-ItemProperty -LiteralPath $_.PSPath
    if(-not $p.DisplayName){return}
    if($p.SystemComponent -eq 1 -or $p.WindowsInstaller -eq 1){return}
    $us=[string]$p.UninstallString
    if($us -match 'msiexec'){return}
    $exe=Get-Exe $us
    if(-not (Missing $exe)){return}
    if($p.InstallLocation -and (Test-Path -LiteralPath $p.InstallLocation)){return}
    Add-Issue 'uninstall' (Reg $_.Name) $null ([string]$p.DisplayName + ' -> ' + $exe)
  }
}

foreach($a in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths')){
  Get-ChildItem -LiteralPath $a | ForEach-Object {
    $d=[string](Get-ItemProperty -LiteralPath $_.PSPath).'(default)'
    $exe=Get-Exe $d
    if(Missing $exe){ Add-Issue 'apppath' (Reg $_.Name) $null $exe }
  }
}

foreach($s in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\SharedDLLs','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\SharedDLLs')){
  $k=Get-Item -LiteralPath $s
  if($k){ foreach($n in $k.GetValueNames()){ if($n -match '^[A-Za-z]:\\' -and -not (Test-Path -LiteralPath $n)){ Add-Issue 'shared' (Reg $k.Name) $n $n } } }
}

$mk=Get-Item -LiteralPath 'HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\Shell\MuiCache'
if($mk){ foreach($n in $mk.GetValueNames()){ $m=[regex]::Match($n,'^(.+?\.exe)\.','IgnoreCase'); if($m.Success -and $m.Groups[1].Value -match '^[A-Za-z]:\\' -and -not (Test-Path -LiteralPath $m.Groups[1].Value)){ Add-Issue 'mui' (Reg $mk.Name) $n $m.Groups[1].Value } } }

foreach($r in @('HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run','HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run')){
  $k=Get-Item -LiteralPath $r
  if($k){ foreach($n in $k.GetValueNames()){ if(-not $n){continue}; $exe=Get-Exe ([string]$k.GetValue($n,$null,'DoNotExpandEnvironmentNames')); if(Missing $exe){ Add-Issue 'run' (Reg $k.Name) $n ($n + ' -> ' + $exe) } } }
}

$f=Get-Item -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Installer\Folders'
if($f){ foreach($n in $f.GetValueNames()){ if($n -match '^[A-Za-z]:\\' -and -not (Test-Path -LiteralPath $n)){ Add-Issue 'folders' (Reg $f.Name) $n $n } } }

$out
`;

let counter = 0;
async function scan() {
  const raw = await psJson(SCAN_PS);
  return raw
    .filter((i) => i && TYPES[i.type] && isAllowedKey(i.key))
    .map((i) => ({ id: 'r' + (++counter), type: i.type, label: TYPES[i.type].label, key: i.key, name: i.name || null, detail: i.detail || '' }));
}

async function fix(issues, onProgress = () => {}) {
  const safe = issues.filter((i) => TYPES[i.type] && isAllowedKey(i.key) && (TYPES[i.type].scope === 'key' || i.name !== null));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(BACKUP_ROOT, stamp);
  await fsp.mkdir(dir, { recursive: true });

  // 1) kopia zapasowa każdego dotkniętego klucza (raz)
  const keys = [...new Set(safe.map((i) => i.key))];
  const exported = new Map();
  let n = 0;
  for (const k of keys) {
    const file = path.join(dir, String(++n).padStart(4, '0') + '.reg');
    if (await regExport(k, file)) exported.set(k, file);
  }
  await fsp.writeFile(path.join(dir, 'info.json'), JSON.stringify({ created: new Date().toISOString(), keys, count: safe.length }, null, 2));

  // 2) usuwanie tylko tych wpisów, których kopię udało się zrobić
  let fixed = 0; let failed = 0;
  for (const i of safe) {
    if (!exported.has(i.key)) { failed++; continue; }
    const ok = TYPES[i.type].scope === 'key' ? await regDeleteKey(i.key) : await regDeleteValue(i.key, i.name);
    if (ok) fixed++; else failed++;
    onProgress({ id: i.id, ok });
  }
  return { fixed, failed, backup: stamp };
}

async function listBackups() {
  try {
    const names = (await fsp.readdir(BACKUP_ROOT)).sort().reverse();
    const out = [];
    for (const n of names) {
      try {
        const info = JSON.parse(await fsp.readFile(path.join(BACKUP_ROOT, n, 'info.json'), 'utf8'));
        out.push({ id: n, created: info.created, count: info.count });
      } catch { /* pomiń */ }
    }
    return out;
  } catch { return []; }
}

async function restoreBackup(id) {
  if (!/^[\w-]+$/.test(id)) return { ok: false, imported: 0 };
  const dir = path.join(BACKUP_ROOT, id);
  let files = [];
  try { files = (await fsp.readdir(dir)).filter((f) => f.endsWith('.reg')).sort(); } catch { return { ok: false, imported: 0 }; }
  let imported = 0;
  for (const f of files) if (await regImport(path.join(dir, f))) imported++;
  return { ok: imported === files.length, imported, total: files.length };
}

module.exports = { scan, fix, listBackups, restoreBackup, isAllowedKey, TYPES, BACKUP_ROOT };
