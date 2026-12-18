'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { SYSTEM_ROOT, LOCAL, ROAMING, PROGRAM_DATA } = require('./paths');
const { isSafeDir, samePath, below, collectPlan, applyPlan, collectFiles } = require('./cleanup-paths');
const { ps, run } = require('./exec');

// ---------- definicje kategorii ----------
const CHROMIUM = [
  { id: 'chrome', name: 'Google Chrome', dir: path.join(LOCAL, 'Google', 'Chrome', 'User Data') },
  { id: 'edge', name: 'Microsoft Edge', dir: path.join(LOCAL, 'Microsoft', 'Edge', 'User Data') },
  { id: 'brave', name: 'Brave', dir: path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'User Data') },
  { id: 'vivaldi', name: 'Vivaldi', dir: path.join(LOCAL, 'Vivaldi', 'User Data') },
  { id: 'opera', name: 'Opera', dir: path.join(ROAMING, 'Opera Software', 'Opera Stable') , flat: true },
  { id: 'operagx', name: 'Opera GX', dir: path.join(ROAMING, 'Opera Software', 'Opera GX Stable'), flat: true },
];

async function listDirs(dir) {
  try {
    const e = await fsp.readdir(dir, { withFileTypes: true });
    return e.filter((d) => d.isDirectory()).map((d) => d.name);
  } catch { return []; }
}

async function chromiumProfiles(b) {
  if (b.flat) return [b.dir];
  const names = await listDirs(b.dir);
  return names.filter((n) => n === 'Default' || /^Profile \d+$/.test(n) || n === 'Guest Profile').map((n) => path.join(b.dir, n));
}

async function firefoxProfiles(sub) {
  const root = path.join(sub === 'local' ? LOCAL : ROAMING, 'Mozilla', 'Firefox', 'Profiles');
  return (await listDirs(root)).map((n) => path.join(root, n));
}

// Każdy "target": { dir } = cały katalog (zawartość) lub { dir, match: RegExp } = pliki o danej nazwie w katalogu (bez rekurencji)
const chromiumTargets = (subs, files = []) => async () => {
  const out = [];
  for (const b of CHROMIUM) {
    for (const p of await chromiumProfiles(b)) {
      for (const s of subs) out.push({ dir: path.join(p, s) });
      for (const f of files) out.push({ dir: path.dirname(path.join(p, f)), match: new RegExp('^' + path.basename(f).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(-journal|-wal|-shm)?$', 'i') });
    }
  }
  return out;
};

const CATEGORIES = [
  // --- System Windows ---
  { id: 'temp-user', group: 'Windows', name: 'Pliki tymczasowe użytkownika', desc: 'AppData\\Local\\Temp – standardowy katalog tymczasowy', def: true,
    targets: async () => [{ dir: path.join(LOCAL, 'Temp') }] },
  { id: 'temp-win', group: 'Windows', name: 'Pliki tymczasowe systemu', desc: 'C:\\Windows\\Temp', def: true,
    targets: async () => [{ dir: path.join(SYSTEM_ROOT, 'Temp') }] },
  { id: 'recycle', group: 'Windows', name: 'Kosz', desc: 'Opróżnia kosz na wszystkich dyskach', def: true, special: 'recycle' },
  { id: 'prefetch', group: 'Windows', name: 'Prefetch', desc: 'Pamięć podręczna uruchamiania programów (odbuduje się sama)', def: false,
    targets: async () => [{ dir: path.join(SYSTEM_ROOT, 'Prefetch'), match: /\.pf$/i }] },
  { id: 'thumbs', group: 'Windows', name: 'Miniatury i ikony', desc: 'Pamięć podręczna miniatur Eksploratora', def: true,
    targets: async () => [{ dir: path.join(LOCAL, 'Microsoft', 'Windows', 'Explorer'), match: /^(thumbcache|iconcache).*\.db$/i }] },
  { id: 'recent', group: 'Windows', name: 'Ostatnio używane dokumenty', desc: 'Skróty z listy „Ostatnie” i Jump Lists', def: false,
    targets: async () => [{ dir: path.join(ROAMING, 'Microsoft', 'Windows', 'Recent'), match: /\.lnk$/i },
      { dir: path.join(ROAMING, 'Microsoft', 'Windows', 'Recent', 'AutomaticDestinations') },
      { dir: path.join(ROAMING, 'Microsoft', 'Windows', 'Recent', 'CustomDestinations') }] },
  { id: 'wu', group: 'Windows', name: 'Pamięć podręczna Windows Update', desc: 'Pobrane pliki aktualizacji (mogą zostać pobrane ponownie)', def: true,
    targets: async () => [{ dir: path.join(SYSTEM_ROOT, 'SoftwareDistribution', 'Download') }] },
  { id: 'do', group: 'Windows', name: 'Optymalizacja dostarczania', desc: 'Cache Delivery Optimization', def: true,
    targets: async () => [{ dir: path.join(SYSTEM_ROOT, 'ServiceProfiles', 'NetworkService', 'AppData', 'Local', 'Microsoft', 'Windows', 'DeliveryOptimization', 'Cache') }] },
  { id: 'dumps', group: 'Windows', name: 'Zrzuty awarii i raporty błędów', desc: 'Minidump, MEMORY.DMP, WER, CrashDumps', def: true,
    targets: async () => [{ dir: path.join(SYSTEM_ROOT, 'Minidump') }, { dir: path.join(LOCAL, 'CrashDumps') },
      { dir: path.join(PROGRAM_DATA, 'Microsoft', 'Windows', 'WER', 'ReportArchive') }, { dir: path.join(PROGRAM_DATA, 'Microsoft', 'Windows', 'WER', 'ReportQueue') },
      { dir: SYSTEM_ROOT, match: /^MEMORY\.DMP$/i }] },
  { id: 'logs', group: 'Windows', name: 'Dzienniki systemowe', desc: 'Logi CBS i DISM', def: false,
    targets: async () => [{ dir: path.join(SYSTEM_ROOT, 'Logs', 'CBS'), match: /\.(log|cab)$/i }, { dir: path.join(SYSTEM_ROOT, 'Logs', 'DISM'), match: /\.log$/i }] },
  { id: 'shader', group: 'Windows', name: 'Cache shaderów DirectX', desc: 'Odbuduje się przy następnym uruchomieniu gier', def: false,
    targets: async () => [{ dir: path.join(LOCAL, 'D3DSCache') }, { dir: path.join(LOCAL, 'NVIDIA', 'DXCache') }, { dir: path.join(LOCAL, 'NVIDIA', 'GLCache') }, { dir: path.join(LOCAL, 'AMD', 'DxCache') }] },
  { id: 'dns', group: 'Windows', name: 'Cache DNS', desc: 'ipconfig /flushdns', def: false, special: 'dns' },

  // --- Przeglądarki: cache ---
  { id: 'br-cache', group: 'Przeglądarki', name: 'Chromium – pamięć podręczna', desc: 'Chrome, Edge, Brave, Vivaldi, Opera – Cache, Code Cache, GPUCache', def: true,
    targets: chromiumTargets(['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'GrShaderCache', path.join('Service Worker', 'CacheStorage'), path.join('Service Worker', 'ScriptCache')]) },
  { id: 'ff-cache', group: 'Przeglądarki', name: 'Firefox – pamięć podręczna', desc: 'cache2, startupCache', def: true,
    targets: async () => (await firefoxProfiles('local')).flatMap((p) => [{ dir: path.join(p, 'cache2') }, { dir: path.join(p, 'startupCache') }, { dir: path.join(p, 'thumbnails') }]) },
  // --- Przeglądarki: prywatność (domyślnie wyłączone) ---
  { id: 'br-history', group: 'Prywatność przeglądarek', name: 'Chromium – historia przeglądania', desc: 'History, Top Sites, Visited Links', def: false,
    targets: chromiumTargets([], ['History', 'Top Sites', 'Visited Links', 'Network Action Predictor']) },
  { id: 'br-cookies', group: 'Prywatność przeglądarek', name: 'Chromium – ciasteczka', desc: 'Wylogowuje z serwisów!', def: false,
    targets: chromiumTargets([], [path.join('Network', 'Cookies'), 'Cookies']) },
  { id: 'ff-history', group: 'Prywatność przeglądarek', name: 'Firefox – formularze i ciasteczka', desc: 'Wylogowuje z serwisów; nie usuwa zakładek ani historii', def: false,
    targets: async () => (await firefoxProfiles('roaming')).map((p) => ({ dir: p, match: /^(cookies|formhistory)\.sqlite(-wal|-shm)?$/i })) },

  // --- Aplikacje ---
  { id: 'app-discord', group: 'Aplikacje', name: 'Discord – cache', desc: 'Cache, Code Cache, GPUCache', def: true,
    targets: async () => ['Discord', 'discordptb', 'discordcanary'].flatMap((n) => ['Cache', 'Code Cache', 'GPUCache'].map((s) => ({ dir: path.join(ROAMING, n, s) }))) },
  { id: 'app-teams', group: 'Aplikacje', name: 'Microsoft Teams – cache', desc: 'Nowy i klasyczny Teams', def: true,
    targets: async () => [{ dir: path.join(ROAMING, 'Microsoft', 'Teams', 'Cache') }, { dir: path.join(ROAMING, 'Microsoft', 'Teams', 'Code Cache') }, { dir: path.join(ROAMING, 'Microsoft', 'Teams', 'GPUCache') },
      { dir: path.join(LOCAL, 'Packages', 'MSTeams_8wekyb3d8bbwe', 'LocalCache', 'Microsoft', 'MSTeams', 'EBWebView', 'Default', 'Cache') }] },
  { id: 'app-spotify', group: 'Aplikacje', name: 'Spotify – cache', desc: 'Pobrane fragmenty utworów', def: true,
    targets: async () => [{ dir: path.join(LOCAL, 'Spotify', 'Storage') }, { dir: path.join(LOCAL, 'Spotify', 'Data') }] },
  { id: 'app-steam', group: 'Aplikacje', name: 'Steam – cache przeglądarki', desc: 'htmlcache', def: true,
    targets: async () => [{ dir: path.join(LOCAL, 'Steam', 'htmlcache') }] },
  { id: 'app-office', group: 'Aplikacje', name: 'Office – cache plików', desc: 'OfficeFileCache – tylko po zapisaniu i zsynchronizowaniu dokumentów', def: false,
    targets: async () => [{ dir: path.join(LOCAL, 'Microsoft', 'Office', '16.0', 'OfficeFileCache') }] },
];

// ---------- skanowanie / usuwanie plików ----------
// Dozwolone wyłącznie statyczne cele względem znanych katalogów Windows.
async function verifiedRoots() {
  if (process.platform !== 'win32') throw new Error('Czyszczenie plików jest obsługiwane tylko w Windows.');
  const result = await ps("@{local=[Environment]::GetFolderPath('LocalApplicationData'); roaming=[Environment]::GetFolderPath('ApplicationData'); common=[Environment]::GetFolderPath('CommonApplicationData'); windows=[Environment]::GetFolderPath('Windows')} | ConvertTo-Json -Compress");
  let known;
  try { known = JSON.parse(result.stdout.replace(/^\uFEFF/, '')); } catch { /* fail closed */ }
  if (!result.ok || !known) throw new Error('Nie można potwierdzić katalogów systemowych.');
  const pairs = [[LOCAL, known.local], [ROAMING, known.roaming], [PROGRAM_DATA, known.common], [SYSTEM_ROOT, known.windows]];
  if (pairs.some(([envRoot, actual]) => typeof actual !== 'string' || !isSafeDir(actual, true) || !isSafeDir(envRoot, true) || !samePath(envRoot, actual))) {
    throw new Error('Katalogi systemowe nie zgadzają się z konfiguracją Windows; przerwano czyszczenie.');
  }
  return pairs.map(([, actual]) => actual);
}
async function approvedTargets(cat, roots) {
  return (await cat.targets()).flatMap(t => {
    if (cat.id === 'dumps' && samePath(t.dir, SYSTEM_ROOT) && t.match && t.match.source === '^MEMORY\\.DMP$')
      return [{ ...t, allowWindowsRoot: true }];
    return roots.some(r => below(t.dir, r)) && isSafeDir(t.dir) ? [t] : [];
  });
}
function selectedCategories(ids, all = false) {
  if (ids == null && all) return CATEGORIES;
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !CATEGORIES.some(c => c.id === id)))
    throw new Error('Nieprawidłowy wybór kategorii.');
  return CATEGORIES.filter(c => ids.includes(c.id));
}

async function recycleSize() {
  const r = await ps('$s=(New-Object -ComObject Shell.Application).NameSpace(0xA);$t=0;$n=0;foreach($i in $s.Items()){$t+=[int64]$i.ExtendedProperty("System.Size");$n++};"$t;$n"');
  const [bytes, count] = r.stdout.trim().split(';').map((x) => parseInt(x, 10));
  return { bytes: bytes || 0, count: count || 0 };
}

async function scan(ids) {
  const out = [];
  const selected = selectedCategories(ids, true);
  const roots = selected.some(c => c.targets) ? await verifiedRoots() : [];
  for (const cat of selected) {
    let bytes = 0; let count = 0;
    if (cat.special === 'recycle') ({ bytes, count } = await recycleSize());
    else if (cat.special === 'dns') { /* brak rozmiaru */ }
    else {
      const files = await collectFiles(await approvedTargets(cat, roots));
      count = files.size; for (const s of files.values()) bytes += s;
    }
    out.push({ id: cat.id, bytes, count });
  }
  return out;
}

async function clean(ids, onProgress = () => {}) {
  const result = [];
  const selected = selectedCategories(ids);
  const roots = selected.some(c => c.targets) ? await verifiedRoots() : [];
  for (const cat of selected) {
    let freed = 0; let deleted = 0; let skipped = 0;
    if (cat.special === 'recycle') {
      const before = await recycleSize();
      const r = await ps('$ErrorActionPreference="Stop"; Clear-RecycleBin -Force');
      if (r.ok) { freed = before.bytes; deleted = before.count; }
      else skipped = before.count || 1;
    } else if (cat.special === 'dns') {
      const r = await run('ipconfig.exe', ['/flushdns']);
      if (!r.ok) throw new Error('Nie udało się wyczyścić cache DNS.');
    } else {
      ({ freed, deleted, skipped } = await applyPlan(await collectPlan(await approvedTargets(cat, roots))));
    }
    result.push({ id: cat.id, freed, deleted, skipped });
    onProgress({ id: cat.id, freed, deleted, skipped });
  }
  return result;
}

function publicCategories() {
  return CATEGORIES.map(({ id, group, name, desc, def }) => ({ id, group, name, desc, def }));
}

module.exports = { CATEGORIES, publicCategories, scan, clean, collectFiles, isSafeDir, selectedCategories, verifiedRoots };
