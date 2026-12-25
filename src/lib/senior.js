'use strict';
// Tryb „Komputer dla seniora”: plan z odpowiedzi użytkownika, zmiany z zapamiętanym stanem sprzed i pełne cofnięcie.
// Zasady: ochrony i aktualizacji nie wyłączamy nigdy, bez względu na odpowiedzi; robimy tylko to, co umiemy cofnąć.
const fsp = require('fs').promises;
const os = require('os');
const path = require('path');
const { run, ps, psJson, q } = require('./exec');
const { regGet, regSet, regDeleteValue } = require('./reg');
const { DATA_DIR } = require('./paths');
const privacy = require('./privacy');
const startup = require('./startup');

const STATE_FILE = path.join(DATA_DIR, 'senior-state.json');
const GB = 1024 ** 3;

// Z czego korzysta użytkownik. Zaznaczone zostaje, niezaznaczone trafia do planu.
const USES = ['bank', 'docs', 'print', 'mail', 'calls', 'media', 'games', 'phone', 'cloud', 'search'];

// Nazwy pakietów są dokładne. use: null = zbędne w tym trybie zawsze.
const APPS = [
  ['Microsoft.BingNews', 'Wiadomości (Bing)', null], ['Microsoft.BingWeather', 'Pogoda (Bing)', null], ['Microsoft.BingFinance', 'Finanse (Bing)', null],
  ['Microsoft.BingSports', 'Sport (Bing)', null], ['Microsoft.BingSearch', 'Bing Search', null], ['Microsoft.GetHelp', 'Uzyskaj pomoc', null],
  ['Microsoft.Getstarted', 'Porady', null], ['Microsoft.Microsoft3DViewer', 'Przeglądarka 3D', null], ['Microsoft.MixedReality.Portal', 'Portal rzeczywistości mieszanej', null],
  ['Microsoft.WindowsFeedbackHub', 'Centrum opinii', null], ['Microsoft.WindowsMaps', 'Mapy', null], ['Microsoft.Copilot', 'Copilot', null],
  ['Microsoft.549981C3F5F10', 'Cortana', null], ['Microsoft.Windows.DevHome', 'Dev Home', null], ['Microsoft.PowerAutomateDesktop', 'Power Automate', null],
  ['MicrosoftWindows.Client.WebExperience', 'Widżety', null],
  ['Microsoft.MicrosoftOfficeHub', 'Office Hub', 'docs'], ['Microsoft.Office.OneNote', 'OneNote (Store)', 'docs'], ['Microsoft.MicrosoftStickyNotes', 'Sticky Notes', 'docs'],
  ['Microsoft.Todos', 'Microsoft To Do', 'docs'], ['Microsoft.MicrosoftJournal', 'Journal', 'docs'],
  ['Microsoft.OutlookForWindows', 'Nowy Outlook', 'mail'], ['microsoft.windowscommunicationsapps', 'Poczta i Kalendarz (stare)', 'mail'], ['Microsoft.People', 'Osoby', 'mail'],
  ['MicrosoftTeams', 'Teams (osobisty)', 'calls'], ['MSTeams', 'Teams (osobisty)', 'calls'], ['Microsoft.SkypeApp', 'Skype', 'calls'],
  ['Microsoft.ZuneVideo', 'Filmy i TV', 'media'], ['Clipchamp.Clipchamp', 'Clipchamp', 'media'],
  ['Microsoft.MicrosoftSolitaireCollection', 'Solitaire Collection', 'games'], ['Microsoft.GamingApp', 'Xbox (aplikacja)', 'games'], ['Microsoft.XboxApp', 'Xbox Console Companion', 'games'],
  ['Microsoft.XboxGameOverlay', 'Xbox Game Overlay', 'games'], ['Microsoft.XboxGamingOverlay', 'Xbox Game Bar', 'games'], ['Microsoft.XboxSpeechToTextOverlay', 'Xbox Speech', 'games'],
  ['Microsoft.YourPhone', 'Łącze z telefonem', 'phone'], ['MicrosoftWindows.CrossDevice', 'Cross Device', 'phone'],
];

const SERVICES = [
  { id: 'xbox', use: 'games', label: 'Usługi Xbox', names: ['XblAuthManager', 'XblGameSave', 'XboxNetApiSvc'] },
  { id: 'maps', use: null, label: 'Usługa map', names: ['MapsBroker'] },
  { id: 'print', use: 'print', label: 'Bufor wydruku', names: ['Spooler'] },
  { id: 'index', use: 'search', label: 'Indeksowanie plików', names: ['WSearch'] },
];
// Ochrona, aktualizacje i sieć: żaden element planu nie może ich dotknąć (pilnuje tego test i setService).
const NEVER_SERVICES = /^(WinDefend|WdNisSvc|Sense|SecurityHealthService|wscsvc|mpssvc|BFE|wuauserv|UsoSvc|WaaSMedicSvc|BITS|CryptSvc|TrustedInstaller|EventLog|Dhcp|Dnscache|WlanSvc|LSM|RpcSs|SamSs|VaultSvc|KeyIso|W32Time)$/i;

const TWEAK_IDS = ['tips', 'suggest-start', 'spotlight', 'sync-ads', 'adid', 'telemetry', 'activity', 'feedback', 'do', 'bing', 'copilot', 'widgets'];

const STARTUP = [
  { re: /teams|skype|discord/i, use: 'calls' }, { re: /spotify/i, use: 'media' }, { re: /^steam$|epicgames/i, use: 'games' },
  { re: /yourphone|crossdevice/i, use: 'phone' }, { re: /^onedrive(setup)?$/i, use: 'cloud' }, { re: /^MicrosoftEdgeAutoLaunch|copilot/i, use: null },
];

const LOOK = [
  { key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'EnableTransparency', data: 0 },
  { key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'TaskbarAnimations', data: 0 },
];
// Parametry animacji Windows: [odczyt, zapis]. Wygładzanie czcionek i podgląd przeciągania zostają.
const SPI = [[0x1042, 0x1043], [0x1002, 0x1003], [0x1004, 0x1005], [0x1014, 0x1015], [0x1016, 0x1017]];
const SPI_CS = String.raw`
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public static class PkSpi{
 [StructLayout(LayoutKind.Sequential)] public struct AI{public uint cb;public int min;}
 [DllImport("user32.dll",SetLastError=true)] static extern bool SystemParametersInfo(uint a,uint p,ref int v,uint f);
 [DllImport("user32.dll",SetLastError=true)] static extern bool SystemParametersInfo(uint a,uint p,IntPtr v,uint f);
 [DllImport("user32.dll",SetLastError=true)] static extern bool SystemParametersInfo(uint a,uint p,ref AI v,uint f);
 public static int Get(uint a){int v=0;return SystemParametersInfo(a,0,ref v,0)?(v!=0?1:0):-1;}
 public static bool Set(uint a,int v){return SystemParametersInfo(a,0,new IntPtr(v),3);}
 public static int GetMin(){AI x=new AI();x.cb=8;return SystemParametersInfo(0x48,8,ref x,0)?(x.min!=0?1:0):-1;}
 public static bool SetMin(int v){AI x=new AI();x.cb=8;x.min=v;return SystemParametersInfo(0x49,8,ref x,3);}
}
'@
`;

const DEF_WANT = { ScanAvgCPULoadFactor: 20, ScanOnlyIfIdleEnabled: true, EnableLowCpuPriority: true };

// ---------- sprzęt ----------
const HW_PS = String.raw`
$cs=Get-CimInstance Win32_ComputerSystem
$cpu=Get-CimInstance Win32_Processor | Select-Object -First 1
$ld=Get-CimInstance Win32_LogicalDisk -Filter ("DeviceID='"+$env:SystemDrive+"'")
$mem=(Get-CimInstance Win32_PhysicalMemory | Measure-Object Capacity -Sum).Sum
$media='';$bus=''
try{ $n=(Get-Partition -DriveLetter $env:SystemDrive[0] -ErrorAction Stop).DiskNumber
 $d=Get-PhysicalDisk | Where-Object { [string]$_.DeviceId -eq [string]$n } | Select-Object -First 1
 if($d){ $media=[string]$d.MediaType; $bus=[string]$d.BusType } }catch{}
$upd=''
$dates=@(Get-CimInstance Win32_QuickFixEngineering | ForEach-Object { $x=[datetime]::MinValue; if([datetime]::TryParse([string]$_.InstalledOn,[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::None,[ref]$x)){ $x } } | Sort-Object)
if($dates.Count){ $upd=$dates[-1].ToString('yyyy-MM-dd') }
$avk=$true; $av=@()
try{ $av=@(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction Stop | Where-Object { ([int64]$_.productState -band 0x1000) -ne 0 } | ForEach-Object { [string]$_.displayName }) }catch{ $avk=$false }
$own=$null
$e=Get-CimInstance Win32_Process -Filter ("Name='explorer.exe' AND SessionId="+(Get-Process -Id $PID).SessionId) | Select-Object -First 1
if($e){ $o=Invoke-CimMethod -InputObject $e -MethodName GetOwnerSid; $own=[string]$o.Sid }
$me=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
[pscustomobject]@{cpu=[string]$cpu.Name;cores=[int]$cpu.NumberOfCores;ram=[int64]$(if($mem){$mem}else{$cs.TotalPhysicalMemory});media=$media;bus=$bus;free=[int64]$ld.FreeSpace;disk=[int64]$ld.Size;
 build=[Environment]::OSVersion.Version.Build;updated=$upd;avKnown=$avk;av=($av -join ', ');otherUser=[bool]($own -and $own -ne $me)}
`;

function diskKind(media, bus) {
  if (/^(sd|mmc)$/i.test(bus || '')) return 'eMMC';
  if (/nvme/i.test(bus || '') || /^ssd$/i.test(media || '')) return 'SSD';
  return /^hdd$/i.test(media || '') ? 'HDD' : '';
}

// Rady o sprzęcie, od najważniejszej. Czysta funkcja.
function advice(hw) {
  const out = []; const ram = hw.ram / GB;
  if (ram && ram < 3) out.push('ram-min');
  if (hw.kind === 'HDD') out.push('hdd');
  if (ram >= 3 && ram < 7) out.push('ram');
  if (hw.kind === 'eMMC') out.push('emmc');
  if (hw.disk && (hw.free < 10 * GB || hw.free < hw.disk * 0.1)) out.push('space');
  return out.length ? out : ['ok'];
}

// Uwagi o bezpieczeństwie. Pokazujemy je zawsze, a przy odpowiedzi „bank” na pierwszym miejscu.
function safety(hw, now = Date.now()) {
  const out = [];
  if (hw.avKnown) out.push(hw.av ? 'av-ok' : 'av-off');
  const t = Date.parse(hw.updated); if (t) out.push(now - t > 60 * 864e5 ? 'upd-old' : 'upd-ok');
  if (hw.build >= 10240 && hw.build < 22000) out.push('esu');
  return out;
}

async function hardware() {
  const hw = (await psJson(HW_PS))[0]; if (!hw) throw new Error('Nie udało się odczytać danych komputera.');
  hw.kind = diskKind(hw.media, hw.bus); hw.advice = advice(hw); hw.safety = safety(hw);
  return hw;
}

// ---------- pomiar ----------
const MEASURE_PS = String.raw`
$o=Get-CimInstance Win32_OperatingSystem
$ms=0; try{ $e=Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-Diagnostics-Performance/Operational';Id=100} -MaxEvents 1 -ErrorAction Stop
 if($e.TimeCreated -ge $o.LastBootUpTime){ $ms=[int64](([xml]$e.ToXml()).Event.EventData.Data | Where-Object { $_.Name -eq 'BootTime' }).'#text' } }catch{}
[pscustomobject]@{ram=[int64]($o.TotalVisibleMemorySize-$o.FreePhysicalMemory)*1024;procs=@(Get-Process).Count;svcs=@(Get-Service | Where-Object { $_.Status -eq 'Running' }).Count;boot=$o.LastBootUpTime.ToUniversalTime().ToString('o');bootMs=$ms}
`;
async function measure() {
  const m = (await psJson(MEASURE_PS))[0]; if (!m) throw new Error('Nie udało się zmierzyć komputera.');
  m.autostart = (await startup.list()).filter((x) => x.enabled).length; m.at = new Date().toISOString();
  return m;
}

// ---------- stan ----------
async function readState() { try { return JSON.parse(await fsp.readFile(STATE_FILE, 'utf8')); } catch { return null; } }
async function writeState(s) {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  if (!s) return fsp.rm(STATE_FILE, { force: true });
  const tmp = STATE_FILE + '.tmp'; await fsp.writeFile(tmp, JSON.stringify(s, null, 2)); await fsp.rename(tmp, STATE_FILE);
}

// ---------- plan ----------
const APPS_PS = String.raw`
$prov=@{}; Get-AppxProvisionedPackage -Online | ForEach-Object { $prov[$_.DisplayName]=1 }
Get-AppxPackage | Where-Object { $prov[$_.Name] -and -not $_.NonRemovable } | ForEach-Object { [pscustomobject]@{name=$_.Name;full=$_.PackageFullName;family=$_.PackageFamilyName} }
`;
const SVC_PS = 'foreach($n in @(' + SERVICES.flatMap((s) => s.names).map(q).join(',') + String.raw`)){ $s=Get-CimInstance Win32_Service -Filter ("Name='"+$n+"'")
 if($s){ [pscustomobject]@{name=$n;mode=[string]$s.StartMode;delayed=[bool]$s.DelayedAutoStart;running=($s.State -eq 'Running')} } }`;
const ONEDRIVE_PS = String.raw`
$c=@('Personal','Business1','Business2' | Where-Object { (Get-ItemProperty -LiteralPath ('HKCU:\Software\Microsoft\OneDrive\Accounts\'+$_)).UserFolder }).Count
$f=@('Desktop','MyDocuments','MyPictures' | Where-Object { [Environment]::GetFolderPath($_) -match '\\OneDrive' }).Count
[pscustomobject]@{linked=(($c+$f) -gt 0)}
`;
const DEF_PS = String.raw`
$s=Get-MpComputerStatus; $p=Get-MpPreference
if($s -and $s.AntivirusEnabled -and $s.RealTimeProtectionEnabled){ [pscustomobject]@{ScanAvgCPULoadFactor=[int]$p.ScanAvgCPULoadFactor;ScanOnlyIfIdleEnabled=[bool]$p.ScanOnlyIfIdleEnabled;EnableLowCpuPriority=[bool]$p.EnableLowCpuPriority} }
`;

const cleanUses = (uses) => new Set((Array.isArray(uses) ? uses : []).filter((u) => USES.includes(u)));
const unused = (use, set) => use === null || !set.has(use);

let current = new Map(); // ostatni plan; step() przyjmuje tylko elementy z niego
async function plan(usesList) {
  const uses = cleanUses(usesList);
  const [apps, svcs, start, tweaks, od, def, look] = await Promise.all([
    psJson(APPS_PS), psJson(SVC_PS), startup.list(), privacy.list(), psJson(ONEDRIVE_PS), psJson(DEF_PS), Promise.all(LOOK.map((e) => regGet(e.key, e.name)))]);
  const items = []; const linked = !!(od[0] && od[0].linked);
  if (look.some((v, i) => !v || v.data !== LOOK[i].data)) items.push({ id: 'look', kind: 'look', group: 'Wygląd', label: 'Animacje okien i przezroczystość' });
  if (def[0] && Object.entries(DEF_WANT).some(([k, v]) => def[0][k] !== v)) items.push({ id: 'defender', kind: 'defender', group: 'Ochrona', label: 'Lżejsze skanowanie Defendera', desc: 'Ochrona na bieżąco zostaje włączona. Planowane skany ruszą, gdy nikt nie używa komputera, i zużyją najwyżej 20% procesora.', prev: def[0] });
  for (const s of SERVICES) {
    const on = svcs.filter((x) => s.names.includes(x.name) && x.mode !== 'Disabled');
    if (unused(s.use, uses) && on.length) items.push({ id: 'svc:' + s.id, kind: 'svc', group: 'Usługi', label: s.label, prev: on });
  }
  for (const x of start.filter((i) => i.enabled)) {
    const hay = [x.name, x.extra || '', x.source === 'uwp' ? x.command : ''];
    const hit = STARTUP.find((r) => hay.some((t) => r.re.test(t)));
    if (!hit || !unused(hit.use, uses) || (hit.use === 'cloud' && linked)) continue;
    items.push({ id: 'start:' + x.id, kind: 'start', group: 'Autostart', label: x.name, prev: x.id });
  }
  for (const [name, label, use] of APPS) {
    const a = apps.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (a && unused(use, uses)) items.push({ id: 'app:' + a.name, kind: 'app', group: 'Aplikacje Windows', label, prev: a });
  }
  const win11 = parseInt(os.release().split('.')[2], 10) >= 22000;
  for (const id of TWEAK_IDS.concat(uses.has('games') ? [] : ['gamedvr'])) {
    if (id === 'widgets' && win11) continue; // Windows 11 chroni to ustawienie; zamiast niego odinstalowujemy pakiet widżetów
    const t = tweaks.find((x) => x.id === id); if (t && !t.applied) items.push({ id: 'tweak:' + id, kind: 'tweak', group: 'Ustawienia Windows', label: t.name, desc: t.desc, prev: id });
  }
  current = new Map(items.map((i) => [i.id, i]));
  return { items: items.map(({ id, group, label, desc }) => ({ id, group, label, desc: desc || '' })), oneDriveLinked: linked && !uses.has('cloud') };
}

// ---------- zmiany ----------
async function setService(name, mode, delayed) {
  if (NEVER_SERVICES.test(name)) throw new Error('Chroniona usługa: ' + name);
  const start = { Auto: delayed ? 'delayed-auto' : 'auto', Manual: 'demand', Disabled: 'disabled' }[mode]; if (!start) return false;
  return (await run('sc.exe', ['config', name, 'start=', start])).ok;
}
const spiSet = (vals, min) => ps(SPI_CS + '$r=@(' + SPI.map(([, set], i) => (vals[i] < 0 ? '$true' : '[PkSpi]::Set(' + set + ',' + (vals[i] ? 1 : 0) + ')')).join(',') + ',' + (min < 0 ? '$true' : '[PkSpi]::SetMin(' + (min ? 1 : 0) + ')') + '); if($r -notcontains $false){"OK"}');
const defSet = async (p) => (await ps('Set-MpPreference -ScanAvgCPULoadFactor ' + Math.min(100, Math.max(0, p.ScanAvgCPULoadFactor | 0)) + ' -ScanOnlyIfIdleEnabled $' + !!p.ScanOnlyIfIdleEnabled + ' -EnableLowCpuPriority $' + !!p.EnableLowCpuPriority + ' -ErrorAction Stop; "OK"')).stdout.includes('OK');

const DO = {
  tweak: { on: (i) => privacy.apply(i.prev), off: (r) => privacy.revert(r.prev) },
  start: { on: (i) => startup.setEnabled(i.prev, false), off: (r) => startup.setEnabled(r.prev, true) },
  defender: { on: () => defSet(DEF_WANT), off: (r) => defSet(r.prev) },
  svc: {
    on: async (i) => { let ok = true; for (const s of i.prev) { ok = (await setService(s.name, 'Disabled')) && ok; if (s.running) await ps('Stop-Service -Name ' + q(s.name) + ' -Force'); } return ok; },
    off: async (r) => { let ok = true; for (const s of r.prev) { ok = (await setService(s.name, s.mode, s.delayed)) && ok; if (s.running) await ps('Start-Service -Name ' + q(s.name)); } return ok; },
  },
  look: {
    before: async () => {
      const g = (await psJson(SPI_CS + '[pscustomobject]@{v=@(' + SPI.map(([get]) => '[PkSpi]::Get(' + get + ')').join(',') + ');m=[PkSpi]::GetMin()}'))[0]; if (!g) throw new Error('Nie udało się odczytać ustawień wyglądu.');
      return { spi: g.v, min: g.m, reg: await Promise.all(LOOK.map((e) => regGet(e.key, e.name))) };
    },
    on: async (i) => { let ok = (await spiSet(i.prev.spi.map((v) => (v < 0 ? v : 0)), i.prev.min < 0 ? -1 : 0)).stdout.includes('OK'); for (const e of LOOK) ok = (await regSet(e.key, e.name, 'REG_DWORD', e.data)) && ok; return ok; },
    off: async (r) => {
      let ok = (await spiSet(r.prev.spi, r.prev.min)).stdout.includes('OK');
      for (const [k, e] of LOOK.entries()) { const p = r.prev.reg[k]; if (p) ok = (await regSet(e.key, e.name, p.type, p.data)) && ok; else if (await regGet(e.key, e.name)) ok = (await regDeleteValue(e.key, e.name)) && ok; }
      return ok;
    },
  },
  // Usuwamy tylko z konta użytkownika i tylko pakiety, których kopię trzyma Windows, więc cofnięcie nie wymaga Sklepu.
  app: {
    on: async (i) => (await ps('Remove-AppxPackage -Package ' + q(i.prev.full) + '; if(-not (Get-AppxPackage -Name ' + q(i.prev.name) + ')){"OK"}')).stdout.includes('OK'),
    off: async (r) => (await ps('if(-not (Get-AppxPackage -Name ' + q(r.prev.name) + ')){ Add-AppxPackage -RegisterByFamilyName -MainPackage ' + q(r.prev.family) + ' }; if(Get-AppxPackage -Name ' + q(r.prev.name) + '){"OK"}')).stdout.includes('OK'),
  },
};

async function begin() {
  const hw = await hardware();
  if (hw.otherUser) throw new Error('Program działa na innym koncie niż zalogowany użytkownik.');
  const old = await readState();
  const before = old ? old.before : await measure();
  const restorePoint = await privacy.createRestorePoint();
  await writeState({ version: 1, before, started: new Date().toISOString(), items: old ? old.items : [], after: null });
  return { restorePoint };
}

async function step(id) {
  const item = current.get(id); const state = await readState();
  if (!item || !state) throw new Error('Plan jest nieaktualny. Pokaż go jeszcze raz.');
  if (DO[item.kind].before) item.prev = await DO[item.kind].before();
  // Zapis przed zmianą: nawet po zaniku prądu wiadomo, co przywrócić.
  if (!state.items.some((x) => x.id === id)) { state.items.push({ id, kind: item.kind, label: item.label, prev: item.prev }); await writeState(state); }
  return !!(await DO[item.kind].on(item));
}

async function revert() {
  const state = await readState(); if (!state) return { restored: 0, failed: [] };
  const failed = []; let restored = 0;
  for (const r of [...state.items].reverse()) {
    let ok = false; try { ok = !!(DO[r.kind] && await DO[r.kind].off(r)); } catch { ok = false; }
    if (ok) { restored++; state.items = state.items.filter((x) => x !== r); await writeState(state); } else failed.push(r.label);
  }
  if (!failed.length) await writeState(null);
  return { restored, failed };
}

async function status() {
  const s = await readState(); if (!s) return null;
  return { before: s.before, after: s.after, count: s.items.length, items: s.items.map((x) => x.label) };
}

// „Po” liczy się dopiero po ponownym uruchomieniu, inaczej porównanie byłoby nieuczciwe.
async function measureAfter() {
  const s = await readState(); if (!s) throw new Error('Nie ma czego porównać.');
  const m = await measure();
  if (Date.parse(m.boot) < Date.parse(s.started)) return { needsRestart: true };
  s.after = m; await writeState(s); return { before: s.before, after: m };
}

module.exports = { USES, APPS, SERVICES, STARTUP, TWEAK_IDS, NEVER_SERVICES, diskKind, advice, safety, hardware, measure, plan, begin, step, revert, status, measureAfter, STATE_FILE };
