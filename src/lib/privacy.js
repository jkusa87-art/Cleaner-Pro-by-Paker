'use strict';
const fsp = require('fs').promises;
const path = require('path');
const { run } = require('./exec');
const { DATA_DIR } = require('./paths');

const STATE_FILE = path.join(DATA_DIR, 'tweaks-original.json');
const CDM = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager';
const ADV = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced';
const d = (key, name, data) => ({ key, name, type: 'REG_DWORD', data });

// Każda zmiana jest odwracalna – oryginalne wartości zapisujemy przed pierwszym zastosowaniem.
const TWEAKS = [
  // Powiadomienia
  { id: 'toasts', group: 'Powiadomienia', name: 'Wyłącz wyskakujące powiadomienia', desc: 'Żadnych bąbelków w rogu ekranu od aplikacji i systemu.',
    reg: [d('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications', 'ToastEnabled', 0)] },
  { id: 'toasts-lock', group: 'Powiadomienia', name: 'Wyłącz powiadomienia na ekranie blokady', desc: 'Nic nie pokaże się przed zalogowaniem.',
    reg: [d('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings', 'NOC_GLOBAL_SETTING_ALLOW_TOASTS_ABOVE_LOCK', 0)] },
  { id: 'tips', group: 'Powiadomienia', name: 'Wyłącz porady, sugestie i „powitania” Windows', desc: 'Koniec z „Poznaj funkcje Windows” i sugestiami w Ustawieniach.',
    reg: ['SubscribedContent-338389Enabled', 'SubscribedContent-338393Enabled', 'SubscribedContent-353694Enabled', 'SubscribedContent-353696Enabled', 'SubscribedContent-310093Enabled', 'SubscribedContent-338387Enabled', 'SoftLandingEnabled'].map((n) => d(CDM, n, 0)) },
  { id: 'suggest-start', group: 'Powiadomienia', name: 'Wyłącz reklamy i sugerowane aplikacje w Menu Start', desc: 'Blokuje promowane aplikacje i ciche doinstalowywanie.',
    reg: ['SubscribedContent-338388Enabled', 'SystemPaneSuggestionsEnabled', 'SilentInstalledAppsEnabled', 'PreInstalledAppsEnabled', 'OemPreInstalledAppsEnabled', 'ContentDeliveryAllowed', 'PreInstalledAppsEverEnabled'].map((n) => d(CDM, n, 0)) },
  { id: 'spotlight', group: 'Powiadomienia', name: 'Wyłącz reklamy na ekranie blokady', desc: 'Windows Spotlight i „ciekawostki” na ekranie blokady.',
    reg: [d(CDM, 'RotatingLockScreenOverlayEnabled', 0), d(CDM, 'RotatingLockScreenEnabled', 0)] },
  { id: 'sync-ads', group: 'Powiadomienia', name: 'Wyłącz reklamy w Eksploratorze plików', desc: 'Powiadomienia dostawców synchronizacji (OneDrive itp.).',
    reg: [d(ADV, 'ShowSyncProviderNotifications', 0)] },
  { id: 'bgapps', group: 'Powiadomienia', name: 'Zablokuj aplikacje działające w tle', desc: 'Oszczędza baterię i RAM; aplikacje nie wysyłają wtedy powiadomień.',
    reg: [d('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications', 'GlobalUserDisabled', 1)] },

  // Prywatność
  { id: 'adid', group: 'Prywatność', name: 'Wyłącz identyfikator reklamowy', desc: 'Aplikacje nie dostaną ID do śledzenia reklamowego.',
    reg: [d('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo', 'Enabled', 0)] },
  { id: 'telemetry', group: 'Prywatność', name: 'Ogranicz telemetrię Windows', desc: 'Minimalny poziom danych diagnostycznych + wyłączenie usług DiagTrack i dmwappushservice.', admin: true,
    reg: [d('HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection', 'AllowTelemetry', 0)], services: ['DiagTrack', 'dmwappushservice'] },
  { id: 'activity', group: 'Prywatność', name: 'Wyłącz historię aktywności', desc: 'Oś czasu i wysyłanie historii aktywności do Microsoft.', admin: true,
    reg: [d('HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', 'EnableActivityFeed', 0), d('HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', 'PublishUserActivities', 0), d('HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', 'UploadUserActivities', 0)] },
  { id: 'feedback', group: 'Prywatność', name: 'Wyłącz prośby o opinię', desc: 'Windows przestanie pytać o feedback.',
    reg: [d('HKCU\\Software\\Microsoft\\Siuf\\Rules', 'NumberOfSIUFInSeconds', 0)] },
  { id: 'wer', group: 'Prywatność', name: 'Wyłącz raportowanie błędów Windows', desc: 'Nie wysyła raportów o awariach do Microsoft.', admin: true,
    reg: [d('HKLM\\SOFTWARE\\Microsoft\\Windows\\Windows Error Reporting', 'Disabled', 1)] },
  { id: 'do', group: 'Prywatność', name: 'Nie udostępniaj aktualizacji innym komputerom', desc: 'Wyłącza wysyłanie pobranych aktualizacji w internet (Delivery Optimization).', admin: true,
    reg: [d('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\DeliveryOptimization\\Config', 'DODownloadMode', 0)] },
  { id: 'gamedvr', group: 'Prywatność', name: 'Wyłącz nagrywanie Xbox Game Bar / DVR', desc: 'Mniej obciążenia w grach.',
    reg: [d('HKCU\\System\\GameConfigStore', 'GameDVR_Enabled', 0), d('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR', 'AppCaptureEnabled', 0)] },

  // Odchudzanie Windows
  { id: 'bing', group: 'Odchudzanie Windows', name: 'Wyłącz Bing i wyniki internetowe w wyszukiwarce Start', desc: 'Wyszukiwanie tylko lokalne.',
    reg: [d('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search', 'BingSearchEnabled', 0), d('HKCU\\Software\\Policies\\Microsoft\\Windows\\Explorer', 'DisableSearchBoxSuggestions', 1)] },
  { id: 'copilot', group: 'Odchudzanie Windows', name: 'Wyłącz Copilot i Recall', desc: 'Usuwa Copilota z paska i blokuje analizę AI danych na dysku.',
    reg: [d('HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot', 'TurnOffWindowsCopilot', 1), d('HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsAI', 'DisableAIDataAnalysis', 1)] },
  { id: 'widgets', group: 'Odchudzanie Windows', name: 'Wyłącz Widżety i Wiadomości', desc: 'Panel widżetów (Windows 11) i „Wiadomości i zainteresowania”.', admin: true,
    reg: [d('HKLM\\SOFTWARE\\Policies\\Microsoft\\Dsh', 'AllowNewsAndInterests', 0)] },
  { id: 'classic-menu', group: 'Odchudzanie Windows', name: 'Klasyczne menu kontekstowe (Windows 11)', desc: 'Pełne menu prawego przycisku bez „Pokaż więcej opcji”. Wymaga restartu Eksploratora.', restartExplorer: true,
    keyOnly: { key: 'HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32' } },
  { id: 'ext', group: 'Odchudzanie Windows', name: 'Pokaż rozszerzenia plików', desc: 'Widać .exe, .pdf itd. – bezpieczniej.', restartExplorer: true,
    reg: [d(ADV, 'HideFileExt', 0)] },
  { id: 'hidden', group: 'Odchudzanie Windows', name: 'Pokaż ukryte pliki', desc: 'Eksplorator pokazuje ukryte foldery i pliki.', restartExplorer: true,
    reg: [d(ADV, 'Hidden', 1)] },

  // Pokazywane na stronie „Sprzęt i szyfrowanie”
  { id: 'no-auto-encrypt', group: 'Szyfrowanie BitLocker', name: 'Nie szyfruj dysku automatycznie', desc: 'Windows 11 potrafi sam włączyć szyfrowanie. To ustawienie temu zapobiega. Dysku już zaszyfrowanego nie zmienia.', admin: true,
    reg: [d('HKLM\\SYSTEM\\CurrentControlSet\\Control\\BitLocker', 'PreventDeviceEncryption', 1)] },
];

// ---------- parsowanie ----------
function parseScStart(out) {
  const m = /START_TYPE\s*:\s*(\d)/.exec(out);
  return m ? parseInt(m[1], 10) : null;
}
const SC_NAMES = { 0: 'boot', 1: 'system', 2: 'auto', 3: 'demand', 4: 'disabled' };

// ---------- niskopoziomowe ----------
async function getVal(key, name) {
  const r = await run('reg.exe', ['query', key, '/v', name]);
  if (!r.ok) return null;
  const m = new RegExp('^\\s{4}.+?\\s{4}(REG_[A-Z_]+)\\s{0,4}(.*)$', 'm').exec(r.stdout);
  if (!m) return null;
  return { type: m[1], data: m[1] === 'REG_DWORD' ? parseInt(m[2], 16) : m[2] };
}
const setVal = async (key, name, type, data) => (await run('reg.exe', ['add', key, '/v', name, '/t', type, '/d', String(data), '/f'])).ok;
const delVal = async (key, name) => (await run('reg.exe', ['delete', key, '/v', name, '/f'])).ok;
async function keyExists(key) { return (await run('reg.exe', ['query', key])).ok; }

async function readState() { try { return JSON.parse(await fsp.readFile(STATE_FILE, 'utf8')); } catch { return {}; } }
async function writeState(s) { await fsp.mkdir(DATA_DIR, { recursive: true }); await fsp.writeFile(STATE_FILE, JSON.stringify(s, null, 2)); }

async function svcStart(name) { const r = await run('sc.exe', ['qc', name]); return r.ok ? parseScStart(r.stdout) : null; }

async function isApplied(t) {
  if (t.keyOnly) return keyExists(t.keyOnly.key);
  for (const e of t.reg || []) { const v = await getVal(e.key, e.name); if (!v || v.data !== e.data) return false; }
  for (const s of t.services || []) { const st = await svcStart(s); if (st !== null && st !== 4) return false; }
  return true;
}

async function list() {
  const out = [];
  for (const t of TWEAKS) out.push({ id: t.id, group: t.group, name: t.name, desc: t.desc, admin: !!t.admin, restartExplorer: !!t.restartExplorer, applied: await isApplied(t) });
  return out;
}

async function apply(id) {
  const t = TWEAKS.find((x) => x.id === id);
  if (!t) return false;
  const state = await readState();
  if (!state[id]) {
    const orig = { reg: [], services: [] };
    for (const e of t.reg || []) orig.reg.push({ key: e.key, name: e.name, prev: await getVal(e.key, e.name) });
    for (const s of t.services || []) orig.services.push({ name: s, prev: await svcStart(s), delayed: ((await getVal('HKLM\\SYSTEM\\CurrentControlSet\\Services\\' + s, 'DelayedAutostart')) || {}).data === 1 });
    state[id] = orig; await writeState(state);
  }
  let ok = true;
  if (t.keyOnly) ok = (await run('reg.exe', ['add', t.keyOnly.key, '/ve', '/t', 'REG_SZ', '/d', '', '/f'])).ok;
  for (const e of t.reg || []) ok = (await setVal(e.key, e.name, e.type, e.data)) && ok;
  for (const s of t.services || []) { await run('sc.exe', ['config', s, 'start=', 'disabled']); await run('sc.exe', ['stop', s]); }
  if (t.restartExplorer) await restartExplorer();
  return ok;
}

async function revert(id) {
  const t = TWEAKS.find((x) => x.id === id);
  if (!t) return false;
  const state = await readState();
  const orig = state[id];
  let ok = true;
  if (t.keyOnly) ok = (await run('reg.exe', ['delete', t.keyOnly.key.replace(/\\InprocServer32$/, ''), '/f'])).ok;
  for (const e of t.reg || []) {
    const o = orig && orig.reg.find((r) => r.key === e.key && r.name === e.name);
    if (o && o.prev) ok = (await setVal(e.key, e.name, o.prev.type, o.prev.data)) && ok;
    else await delVal(e.key, e.name);
  }
  for (const s of t.services || []) {
    const o = orig && orig.services.find((x) => x.name === s);
    if (o && o.prev === null) continue; // usługi nie było
    const prev = o ? o.prev : 3; // bez zapisu: na żądanie
    await run('sc.exe', ['config', s, 'start=', prev === 2 && o.delayed ? 'delayed-auto' : SC_NAMES[prev] || 'demand']);
  }
  if (t.restartExplorer) await restartExplorer();
  if (orig) { delete state[id]; await writeState(state); }
  return ok;
}

async function restartExplorer() {
  await run('taskkill.exe', ['/F', '/IM', 'explorer.exe']);
  await run('cmd.exe', ['/c', 'start', '', 'explorer.exe']);
}

async function createRestorePoint() {
  const { ps } = require('./exec');
  const r = await ps('Enable-ComputerRestore -Drive "$env:SystemDrive\\" ; Checkpoint-Computer -Description "Cleaner Pro by Paker" -RestorePointType MODIFY_SETTINGS -ErrorAction Stop; "OK"');
  return r.stdout.includes('OK');
}

module.exports = { TWEAKS, list, apply, revert, createRestorePoint, parseScStart, SC_NAMES };
