'use strict';
const path = require('path');
const fsp = require('fs').promises;
const { spawn } = require('child_process');
const { run, ps, psJson, q } = require('./exec');
const { regExport, regDeleteKey } = require('./reg');
const { DATA_DIR } = require('./paths');

const UNINSTALL_KEY = /^(HKLM|HKCU)\\SOFTWARE\\(WOW6432Node\\)?Microsoft\\Windows\\CurrentVersion\\Uninstall\\[^\\]+$/i;

const LIST_PS = String.raw`
function Reg([string]$n){ $n -replace '^HKEY_LOCAL_MACHINE','HKLM' -replace '^HKEY_CURRENT_USER','HKCU' }
$roots='HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall'
foreach($r in $roots){
  Get-ChildItem -LiteralPath $r | ForEach-Object {
    $p=Get-ItemProperty -LiteralPath $_.PSPath
    if(-not $p.DisplayName -or $p.SystemComponent -eq 1 -or $p.ParentKeyName -or $p.ReleaseType -in 'Update','Hotfix','Security Update'){return}
    if(-not $p.UninstallString -and -not $p.QuietUninstallString){return}
    [pscustomobject]@{key=(Reg $_.Name);name=[string]$p.DisplayName;publisher=[string]$p.Publisher;version=[string]$p.DisplayVersion;date=[string]$p.InstallDate;sizeKB=[int64]($p.EstimatedSize);hasQuiet=[bool]$p.QuietUninstallString;location=[string]$p.InstallLocation;icon=[string]$p.DisplayIcon}
  }
}
`;

async function listPrograms() {
  const raw = await psJson(LIST_PS);
  const seen = new Set();
  const out = [];
  for (const p of raw) {
    if (!p || !UNINSTALL_KEY.test(p.key)) continue;
    const sig = (p.name + '|' + p.version).toLowerCase();
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ key: p.key, name: p.name, publisher: p.publisher || '', version: p.version || '', date: p.date || '', sizeKB: p.sizeKB || 0, hasQuiet: !!p.hasQuiet, icon: p.icon || '', location: p.location || '' });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
}

// Które z podanych kluczy programów nadal istnieją w rejestrze (do wykrycia zakończonej dezinstalacji).
async function present(keys) {
  const out = [];
  for (const k of keys || []) {
    if (!UNINSTALL_KEY.test(k)) continue;
    if ((await run('reg.exe', ['query', k])).ok) out.push(k);
  }
  return out;
}

// Uruchamia deinstalator zapisany w rejestrze (tekst pobieramy sami z rejestru – nie z interfejsu).
async function uninstall(key, silent) {
  if (!UNINSTALL_KEY.test(key)) throw new Error('Nieprawidłowy klucz');
  const r = await ps('$p=Get-ItemProperty -LiteralPath ' + q('Registry::' + key) + '; if(' + (silent ? '$true' : '$false') + ' -and $p.QuietUninstallString){$p.QuietUninstallString}else{$p.UninstallString}');
  let cmd = r.stdout.trim();
  if (!cmd) return { ok: false, error: 'Brak polecenia odinstalowania' };
  cmd = cmd.replace(/msiexec(\.exe)?\s+\/i/i, (m) => m.replace(/\/i/i, '/X'));
  const child = spawn('cmd.exe', ['/d', '/s', '/c', '"' + cmd + '"'], { detached: true, stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: true });
  child.unref();
  return { ok: true };
}

// Usuwa tylko wpis z listy programów (z kopią zapasową) – gdy deinstalator nie istnieje.
async function forgetEntry(key) {
  if (!UNINSTALL_KEY.test(key)) throw new Error('Nieprawidłowy klucz');
  const dir = path.join(DATA_DIR, 'backups', 'uninstall-' + new Date().toISOString().replace(/[:.]/g, '-'));
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, '0001.reg');
  if (!(await regExport(key, file))) return false;
  await fsp.writeFile(path.join(dir, 'info.json'), JSON.stringify({ created: new Date().toISOString(), keys: [key], count: 1 }));
  return regDeleteKey(key);
}

// ---------- aplikacje Windows (Appx) ----------
const BLOAT = [
  ['Microsoft.BingNews', 'Wiadomości (Bing)'], ['Microsoft.BingWeather', 'Pogoda (Bing)'], ['Microsoft.BingFinance', 'Finanse (Bing)'],
  ['Microsoft.BingSports', 'Sport (Bing)'], ['Microsoft.BingSearch', 'Bing Search'],
  ['Microsoft.GetHelp', 'Uzyskaj pomoc'], ['Microsoft.Getstarted', 'Porady'], ['Microsoft.Microsoft3DViewer', 'Przeglądarka 3D'],
  ['Microsoft.MicrosoftOfficeHub', 'Office Hub'], ['Microsoft.MicrosoftSolitaireCollection', 'Solitaire Collection'],
  ['Microsoft.MixedReality.Portal', 'Portal rzeczywistości mieszanej'], ['Microsoft.People', 'Osoby'], ['Microsoft.SkypeApp', 'Skype'],
  ['Microsoft.WindowsFeedbackHub', 'Centrum opinii'], ['Microsoft.YourPhone', 'Łącze z telefonem'], ['MicrosoftWindows.CrossDevice', 'Cross Device'],
  ['Microsoft.ZuneMusic', 'Muzyka Groove / Media Player'], ['Microsoft.ZuneVideo', 'Filmy i TV'], ['Clipchamp.Clipchamp', 'Clipchamp'],
  ['Microsoft.Todos', 'Microsoft To Do'], ['Microsoft.PowerAutomateDesktop', 'Power Automate'], ['Microsoft.WindowsMaps', 'Mapy'],
  ['MicrosoftTeams', 'Teams (osobisty)'], ['MSTeams', 'Teams (osobisty)'], ['Microsoft.Copilot', 'Copilot'], ['Microsoft.549981C3F5F10', 'Cortana'],
  ['Microsoft.OutlookForWindows', 'Nowy Outlook'], ['Microsoft.Office.OneNote', 'OneNote (Store)'], ['Microsoft.MicrosoftStickyNotes', 'Sticky Notes'],
  ['Microsoft.Xbox', 'Xbox'], ['Microsoft.GamingApp', 'Xbox (aplikacja)'], ['Microsoft.XboxApp', 'Xbox Console Companion'], ['Microsoft.XboxGameOverlay', 'Xbox Game Overlay'],
  ['Microsoft.XboxGamingOverlay', 'Xbox Game Bar'], ['Microsoft.XboxIdentityProvider', 'Xbox Identity Provider'], ['Microsoft.XboxSpeechToTextOverlay', 'Xbox Speech'],
  ['Microsoft.WindowsCommunicationsApps', 'Poczta i Kalendarz (stare)'], ['Microsoft.Windows.DevHome', 'Dev Home'], ['Microsoft.MicrosoftJournal', 'Journal'],
  ['SpotifyAB.SpotifyMusic', 'Spotify (preinstalowany)'], ['Disney', 'Disney+'], ['Netflix', 'Netflix'], ['TikTok', 'TikTok'], ['Instagram', 'Instagram'],
  ['Facebook', 'Facebook'], ['Twitter', 'X / Twitter'], ['LinkedIn', 'LinkedIn'], ['king.com', 'Candy Crush i gry King'], ['CandyCrush', 'Candy Crush'],
  ['AmazonVideo', 'Amazon Prime Video'], ['Amazon', 'Amazon'], ['McAfee', 'McAfee (wersja próbna)'], ['Hulu', 'Hulu'], ['PicsArt', 'PicsArt'], ['Adobe', 'Adobe Express'],
  ['Duolingo', 'Duolingo'], ['EclipseManager', 'Eclipse Manager'], ['ActiproSoftware', 'Actipro'], ['AdobeSystemsIncorporated.AdobePhotoshopExpress', 'Photoshop Express'],
];
// Nigdy nie usuwamy: Sklep, Instalator aplikacji, Kalkulator, Zdjęcia, Notatnik, Terminal, Paint, Ustawienia itp.
const PROTECTED = /^(Microsoft\.WindowsStore|Microsoft\.StorePurchaseApp|Microsoft\.DesktopAppInstaller|Microsoft\.WindowsCalculator|Microsoft\.Windows\.Photos|Microsoft\.WindowsNotepad|Microsoft\.WindowsTerminal|Microsoft\.Paint|Microsoft\.ScreenSketch|Microsoft\.SecHealthUI|Microsoft\.Windows\.|windows\.|Microsoft\.UI\.|Microsoft\.VCLibs|Microsoft\.NET|Microsoft\.WindowsAppRuntime|MicrosoftWindows\.Client|Microsoft\.HEIFImageExtension|Microsoft\.WebpImageExtension|Microsoft\.VP9VideoExtensions|Microsoft\.WebMediaExtensions|Microsoft\.AV1VideoExtension|Microsoft\.HEVCVideoExtension|Microsoft\.MPEG2VideoExtension|Microsoft\.RawImageExtension|NVIDIA|Realtek|AMD|Intel|Dolby)/i;

function classify(name) {
  if (PROTECTED.test(name)) return null;
  const hit = BLOAT.find(([pat]) => name.toLowerCase().includes(pat.toLowerCase()));
  return hit ? hit[1] : null;
}

async function listApps() {
  const raw = await psJson("Get-AppxPackage | Where-Object { -not $_.IsFramework -and -not $_.NonRemovable -and $_.SignatureKind -ne 'System' } | Select-Object Name,PackageFullName,Publisher,Version");
  const out = raw.filter((a) => a && a.Name && a.PackageFullName).map((a) => {
    const friendly = classify(a.Name);
    return { name: a.Name, full: a.PackageFullName, version: a.Version || '', friendly: friendly || a.Name, bloat: !!friendly, protected: PROTECTED.test(a.Name) };
  });
  return out.sort((a, b) => (b.bloat - a.bloat) || a.friendly.localeCompare(b.friendly, 'pl'));
}

async function removeApps(items, allUsers) {
  const results = [];
  for (const it of items) {
    if (!/^[\w.\-~]+$/.test(it.full) || !/^[\w.\-]+$/.test(it.name) || PROTECTED.test(it.name)) { results.push({ full: it.full, ok: false }); continue; }
    let script = 'Remove-AppxPackage -Package ' + q(it.full) + (allUsers ? ' -AllUsers' : '') + '; $e=$?;';
    if (allUsers) script += 'Get-AppxProvisionedPackage -Online | Where-Object { $_.DisplayName -eq ' + q(it.name) + ' } | Remove-AppxProvisionedPackage -Online | Out-Null;';
    script += 'if(-not (Get-AppxPackage -Name ' + q(it.name) + ')){"OK"}';
    const r = await ps(script);
    results.push({ full: it.full, ok: r.stdout.includes('OK') });
  }
  return results;
}

module.exports = { present, listPrograms, uninstall, forgetEntry, listApps, removeApps, classify, BLOAT, PROTECTED, UNINSTALL_KEY };
