'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, nativeImage } = require('electron');
/* Program działa jako administrator, a jego odizolowane procesy okna mają obniżone uprawnienia. Bez tego Windows może żądać dla nich ponownej zgody
   administratora: żaden się wtedy nie uruchamia i program zamyka się po 2 sekundach. Izolacja zostaje włączona. */
if (process.platform === 'win32') process.env.__COMPAT_LAYER = 'RunAsInvoker';
require('./menu-pol.js'); // Wklej pod prawym przyciskiem
const idle = require('./zajete.js'); // przed pierwszym ipcMain.handle
const path = require('path');
const os = require('os');
const fs = require('fs');

const cleaner = require('./src/lib/cleaner');
const assistant = require('./src/lib/assistant');
const connectObservation = require('./src/lib/connect-observation');
const registry = require('./src/lib/registry');
const startup = require('./src/lib/startup');
const uninstall = require('./src/lib/uninstall');
const browsers = require('./src/lib/browsers');
const adblock = require('./src/lib/adblock');
const privacy = require('./src/lib/privacy');
const senior = require('./src/lib/senior');
const disks = require('./src/lib/disks');
const upgrades = require('./src/lib/upgrades');
const { run } = require('./src/lib/exec');
const { regGet } = require('./src/lib/reg');
const { windowsName } = require('./src/lib/sysname');
const usage = require('./src/lib/usage');
const updates = require('./src/lib/updates');

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 760, minWidth: 980, minHeight: 640, backgroundColor: '#0f1420', title: 'Cleaner Pro by Paker',
    autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url); // baner (adres z naszej listy banerów)
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

async function isAdmin() { return (await run('fltmc.exe')).ok; }

async function sysInfo() {
  let free = 0; let total = 0;
  try { const s = await fs.promises.statfs(process.env.SystemDrive ? process.env.SystemDrive + '\\' : 'C:\\'); free = s.bavail * s.bsize; total = s.blocks * s.bsize; } catch { /* brak */ }
  const CV = 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion';
  const ed = await regGet(CV, 'EditionID'); const dv = (await regGet(CV, 'DisplayVersion')) || (await regGet(CV, 'ReleaseId'));
  return { os: windowsName(os.release(), ed && ed.data, dv && dv.data), host: os.hostname(), cpu: (os.cpus()[0] || {}).model || '', ramTotal: os.totalmem(), ramFree: os.freemem(), diskFree: free, diskTotal: total, admin: await isAdmin(), version: app.getVersion() };
}

// Ikona pliku jako data URL 32x32 (z .ico, z .exe/.lnk przez powłokę Windows) albo null.
async function iconFor(f) {
  if (!f) return null;
  try {
    const img = /\.(ico|png)$/i.test(f) ? nativeImage.createFromPath(f) : await app.getFileIcon(f, { size: 'normal' });
    return img && !img.isEmpty() ? img.resize({ width: 32, height: 32 }).toDataURL() : null;
  } catch { return null; }
}

// Ikony elementów autostartu: id -> data URL (plik wyciągany z polecenia).
async function startupIcons(items) {
  const out = {}; const cache = new Map();
  const uwp = (items || []).filter((it) => /^uwp\|/.test(it.id)).map((it) => it.id.split('|')[1]);
  const logos = uwp.length ? await startup.uwpLogos([...new Set(uwp)]).catch(() => ({})) : {};
  for (const it of (items || []).slice(0, 300)) {
    const f = /^uwp\|/.test(it.id) ? logos[it.id.split('|')[1]] : usage.exeFromCommand(it.command);
    if (!f) continue;
    if (!cache.has(f)) cache.set(f, await iconFor(f));
    if (cache.get(f)) out[it.id] = cache.get(f);
  }
  return out;
}

// Ikony i ostatnie użycie programów (ładowane po wyświetleniu listy, bo trwa dłużej).
async function programExtras(items) {
  const use = await usage.loadUsage();
  const now = Date.now(); const out = {};
  await Promise.all((items || []).map(async (p) => {
    const exes = await usage.exeCandidates(p);
    const lastUsed = usage.lastUsedFor(exes, use);
    const st = usage.usageStatus(lastUsed, usage.parseInstallDate(p.date), now);
    let icon = null;
    for (const f of [usage.iconFile(p.icon), ...exes.slice(0, 3)]) { icon = await iconFor(f); if (icon) break; }
    out[p.key] = { icon, lastUsed, days: st.days, status: st.status };
  }));
  return out;
}

let cleaning = false, assistantScanning = false;
// Teksty okien potwierdzeń w języku programu (przysyła je interfejs; bez nich zostaje polski).
let texts = new Map();
const tr = (k) => texts.get(k) || k;
const handlers = {
  'prog:present': async (keys) => uninstall.present(keys),
  'startup:icons': async (items) => startupIcons(items),
  'prog:extras': async (items) => programExtras(items),
  'sys:info': sysInfo,
  'clean:categories': async () => cleaner.publicCategories(),
  'clean:scan': async (ids) => cleaner.scan(ids),
  'assistant:scan': async (arg) => {
    if (arg !== undefined || cleaning || assistantScanning) throw Error('Asystent jest niedostępny.');
    assistantScanning = true;
    try {
      const result = await assistant.inspect(cleaner.scan);
      const disk = await connectObservation.inspectSystemVolume(cleaner.verifiedRoots, p=>fs.promises.statfs(p));
      // Candidate stays in the trusted main process. No handoff is sent or retained.
      return {...result,connectStatus:disk.status};
    }
    finally { assistantScanning = false; }
  },
  'texts': async (m) => { texts = new Map(Object.entries(m || {}).filter(([, v]) => typeof v === 'string' && v && v.length < 400).slice(0, 200)); return true; },
  'clean:run': async (ids) => {
    const categories = cleaner.selectedCategories(ids);
    if (!categories.length || cleaning || assistantScanning) return [];
    cleaning = true;
    try {
      const details = categories.map(c => '• ' + tr(c.name)).join('\n');
      const warnings = ['Usunięcia nie można cofnąć. Zamknij aplikacje korzystające z tych plików.'];
      if (ids.includes('recycle')) warnings.push('Kosz zostanie opróżniony ze wszystkich dysków.');
      if (ids.some(id => ['br-cookies', 'ff-history', 'br-history'].includes(id))) warnings.push('Zamknij przeglądarki; czyszczenie ciasteczek wyloguje Cię ze stron.');
      if (ids.includes('app-office')) warnings.push('Zapisz i zsynchronizuj wszystkie dokumenty Office.');
      const r = await dialog.showMessageBox(win, {
        type: 'warning', buttons: [tr('Anuluj'), tr('Wyczyść')], defaultId: 0, cancelId: 0,
        title: tr('Potwierdź czyszczenie'), message: warnings.map(tr).join('\n'), detail: details
      });
      return r.response === 1 ? await cleaner.clean(ids) : [];
    } finally { cleaning = false; }
  },
  'reg:scan': async () => registry.scan(),
  'reg:fix': async (issues) => registry.fix(issues),
  'reg:backups': async () => registry.listBackups(),
  'reg:restore': async (id) => registry.restoreBackup(id),
  'startup:list': async () => startup.list(),
  'startup:part': async (name) => startup.part(name),
  'startup:publishers': async (items) => {
    const file = new Map((items || []).slice(0, 300).map((i) => [i.id, usage.exeFromCommand(i.command)]).filter((x) => x[1]));
    const who = await startup.publishers([...file.values()]); return Object.fromEntries([...file].filter(([, f]) => who[f]).map(([id, f]) => [id, who[f]]));
  },
  'startup:toggle': async ({ id, enabled }) => startup.setEnabled(id, !!enabled),
  'startup:remove': async (id) => startup.remove(id),
  'prog:list': async () => uninstall.listPrograms(),
  'prog:uninstall': async ({ key, silent }) => uninstall.uninstall(key, !!silent),
  'prog:forget': async (key) => uninstall.forgetEntry(key),
  'upd:list': async () => updates.list(),
  'upd:run': async (id) => updates.upgrade(id),
  'apps:list': async () => uninstall.listApps(),
  'apps:remove': async ({ items, allUsers }) => uninstall.removeApps(items, !!allUsers),
  'br:list': async () => browsers.list(),
  'br:remove': async (item) => browsers.remove(item),
  'br:unblock': async ({ browser, id }) => browsers.unblockChromium(browser, id),
  'ads:status': async () => ({ hosts: await adblock.hostsStatus(), ext: await adblock.extStatus() }),
  'ads:hosts': async (enable) => (enable ? adblock.enableHosts() : adblock.disableHosts()),
  'ads:ext': async ({ id, enable }) => adblock.setExt(id, !!enable),
  'tweaks:list': async () => privacy.list(),
  'tweaks:apply': async (id) => privacy.apply(id),
  'tweaks:revert': async (id) => privacy.revert(id),
  'senior:hardware': async () => senior.hardware(),
  'senior:status': async () => senior.status(),
  'senior:plan': async (uses) => senior.plan(uses),
  'senior:begin': async () => senior.begin(),
  'senior:step': async (id) => senior.step(id),
  'senior:measure': async () => senior.measureAfter(),
  'senior:revert': async () => senior.revert(),
  'hw:info': async () => {
    const [list, mem, sys] = await Promise.all([disks.list(), upgrades.memory(), sysInfo()]);
    const ramUsed = Math.round((1 - sys.ramFree / sys.ramTotal) * 100);
    return { disks: list, mem, ramUsed, diskFree: sys.diskFree, advice: upgrades.advise(mem, list, { ramUsed, diskFree: sys.diskFree, diskTotal: sys.diskTotal }) };
  },
  'bl:status': async () => disks.volumes(),
  'bl:keys': async (drive) => disks.keys(drive),
  'bl:decrypt': async (drive) => disks.decrypt(drive),
  'bl:save': async ({ name, text }) => {
    const dir = path.join(app.getPath('desktop'), 'Paker', 'Cleaner Pro by Paker');
    await fs.promises.mkdir(dir, { recursive: true }).catch(() => {});
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(dir, path.basename(String(name))), filters: [{ name: 'TXT', extensions: ['txt'] }] });
    if (r.canceled || !r.filePath) return null;
    await fs.promises.writeFile(r.filePath, '\uFEFF' + String(text).replace(/\n/g, '\r\n'));
    return r.filePath.slice(0, 2).toUpperCase();
  },
  'restore-point': async () => privacy.createRestorePoint(),
  'open-url': async (url) => { if (/^https:\/\/(pakersoft\.com|jkusa87-art\.github\.io|github\.com\/jkusa87-art)\//.test(url)) await shell.openExternal(url); return true; },
  'confirm': async ({ title, message, buttons }) => {
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: Array.isArray(buttons) && buttons.length === 2 ? buttons.map(String) : [tr('Anuluj'), tr('Tak, kontynuuj')], defaultId: 0, cancelId: 0, title: title || tr('Potwierdź'), message: message || '' });
    return r.response === 1;
  },
};

for (const [ch, fn] of Object.entries(handlers)) {
  ipcMain.handle(ch, async (e, arg) => {
    if (ch === 'assistant:scan' && (!win || e.sender !== win.webContents || !e.senderFrame || e.senderFrame.processId !== win.webContents.mainFrame.processId || e.senderFrame.routingId !== win.webContents.mainFrame.routingId))
      return { ok:false, error:'Asystent jest niedostępny.' };
    try { return { ok: true, data: await fn(arg) }; } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
  });
}

async function elevateIfNeeded() {
  if (process.platform !== 'win32' || process.argv.includes('--elevated') || await isAdmin()) return false;
  const args = (app.isPackaged ? [] : [app.getAppPath()]).concat('--elevated');
  const list = args.map((a) => "'" + a.replace(/'/g, "''") + "'").join(',');
  const r = await run('powershell.exe', ['-NoProfile', '-Command', '$env:__COMPAT_LAYER = $null; Start-Process -FilePath \'' + process.execPath.replace(/'/g, "''") + '\' -ArgumentList ' + list + ' -Verb RunAs']);
  return r.ok; // gdy użytkownik odmówi UAC, zostajemy w trybie bez uprawnień
}

app.whenReady().then(async () => {
  if (await elevateIfNeeded()) return app.quit();
  if (!app.requestSingleInstanceLock()) return app.quit(); // jedno okno, żeby prośba o zamknięcie dotyczyła całego programu
  app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); } });
  createWindow();
  const work = require('./praca.js')({ app, window: () => win, idle, may: () => !cleaning && !assistantScanning }); work.restore(); // aktualizacja otwartego programu
  require('./wznowienie.js')(app, work.save);
});
app.on('window-all-closed', () => app.quit());
