'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { parseRegQuery } = require('../src/lib/reg');
const { parseJsonList, jsonScript } = require('../src/lib/exec');
const adblock = require('../src/lib/adblock');
const registry = require('../src/lib/registry');
const startup = require('../src/lib/startup');
const uninstall = require('../src/lib/uninstall');
const browsers = require('../src/lib/browsers');
const privacy = require('../src/lib/privacy');
const cleaner = require('../src/lib/cleaner');
const { windowsName } = require('../src/lib/sysname');

test('parseRegQuery czyta wartości DWORD i SZ', () => {
  const out = '\r\nHKEY_CURRENT_USER\\X\r\n    ToastEnabled    REG_DWORD    0x0\r\n    Name With Space    REG_SZ    C:\\a b\\c.exe\r\n';
  const r = parseRegQuery(out);
  assert.deepStrictEqual(r.map((x) => [x.name, x.type, x.data]), [['ToastEnabled', 'REG_DWORD', '0x0'], ['Name With Space', 'REG_SZ', 'C:\\a b\\c.exe']]);
});

test('parseJsonList: pusty, pojedynczy obiekt, tablica, śmieci', () => {
  assert.deepStrictEqual(parseJsonList(''), []);
  assert.deepStrictEqual(parseJsonList('{"a":1}'), [{ a: 1 }]);
  assert.deepStrictEqual(parseJsonList('[{"a":1},{"a":2}]').length, 2);
  assert.deepStrictEqual(parseJsonList('error!'), []);
});

test('adblock: parsowanie listy hosts odrzuca śmieci i domeny systemowe', () => {
  const list = adblock.parseHostsList('# komentarz\n127.0.0.1 localhost\n127.0.0.1 ads.example.com # x\n0.0.0.0 Tracker.NET\n127.0.0.1 update.microsoft.com\n127.0.0.1 windowsupdate.com\n0.0.0.0 bad_domain!\n1.2.3.4 other.com\n0.0.0.0 telemetry.microsoft.com\n');
  assert.deepStrictEqual(list.sort(), ['ads.example.com', 'telemetry.microsoft.com', 'tracker.net']);
});

test('adblock: blok jest dodawany i w pełni usuwany bez ruszania reszty hosts', () => {
  const orig = '127.0.0.1 localhost\r\n10.0.0.5 nas\r\n';
  const withBlock = orig + '\r\n' + adblock.buildBlock(['a.com', 'b.com']);
  assert.ok(withBlock.includes('0.0.0.0 a.com'));
  const stripped = adblock.stripBlock(withBlock);
  assert.ok(!stripped.includes('a.com') && !stripped.includes(adblock.BEGIN));
  assert.ok(stripped.includes('127.0.0.1 localhost') && stripped.includes('10.0.0.5 nas'));
  // ponowne dodanie nie dubluje
  assert.strictEqual((adblock.stripBlock(withBlock + adblock.buildBlock(['c.com'])).match(/0\.0\.0\.0/g) || []).length, 0);
});

test('rejestr: biała lista kluczy blokuje wszystko spoza skanowanych miejsc', () => {
  assert.ok(registry.isAllowedKey('HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Foo'));
  assert.ok(registry.isAllowedKey('HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run'));
  assert.ok(registry.isAllowedKey('HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache'));
  assert.ok(!registry.isAllowedKey('HKLM\\SYSTEM\\CurrentControlSet\\Services'));
  assert.ok(!registry.isAllowedKey('HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion'));
  assert.ok(!registry.isAllowedKey('HKCU\\Software'));
});

test('autostart: parseId odrzuca nieznane źródła', () => {
  assert.deepStrictEqual(startup.parseId('hkcu-run||My App'), { source: 'hkcu-run', extra: '', name: 'My App' });
  assert.deepStrictEqual(startup.parseId('task|\\Foo\\|A|B'), { source: 'task', extra: '\\Foo\\', name: 'A|B' });
  assert.throws(() => startup.parseId('evil||x'));
  assert.throws(() => startup.parseId('hkcu-run||'));
});

test('programy: walidacja klucza deinstalacji', () => {
  assert.ok(uninstall.UNINSTALL_KEY.test('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{ABC}'));
  assert.ok(!uninstall.UNINSTALL_KEY.test('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\A\\B'));
  assert.ok(!uninstall.UNINSTALL_KEY.test('HKLM\\SYSTEM\\Foo\\Uninstall\\X'));
});

test('debloat: klasyfikacja – śmieci tak, Sklep/Kalkulator/Zdjęcia nigdy', () => {
  assert.ok(uninstall.classify('Microsoft.BingNews'));
  assert.ok(uninstall.classify('king.com.CandyCrushSaga'));
  assert.ok(uninstall.classify('Microsoft.XboxGamingOverlay'));
  for (const n of ['Microsoft.WindowsStore', 'Microsoft.WindowsCalculator', 'Microsoft.Windows.Photos', 'Microsoft.DesktopAppInstaller', 'Microsoft.WindowsNotepad', 'Microsoft.SecHealthUI', 'NVIDIAControlPanel', 'RealtekSemiconductorCorp.RealtekAudioControl']) assert.strictEqual(uninstall.classify(n), null, n);
});

test('przeglądarki: porównanie wersji', () => {
  assert.ok(browsers.cmpVersion('1.10_0', '1.9_0') > 0);
  assert.ok(browsers.cmpVersion('2.0.0_1', '2.0.0_1') === 0);
  assert.deepStrictEqual(['1.2_0', '1.10_0', '1.9_0'].sort(browsers.cmpVersion), ['1.2_0', '1.9_0', '1.10_0']);
});

test('prywatność: parsowanie sc qc i spójność definicji', () => {
  assert.strictEqual(privacy.parseScStart('        START_TYPE         : 2   AUTO_START'), 2);
  assert.strictEqual(privacy.parseScStart('nic'), null);
  const ids = new Set();
  for (const t of privacy.TWEAKS) {
    assert.ok(!ids.has(t.id), 'duplikat ' + t.id); ids.add(t.id);
    assert.ok(t.reg || t.keyOnly || t.services, t.id);
    for (const e of t.reg || []) assert.ok(/^(HKCU|HKLM)\\/.test(e.key) && e.type === 'REG_DWORD', t.id);
  }
});

test('czyszczenie: usuwa tylko pliki w celu, zostawia katalog główny, nie rusza symlinków i niedopasowanych plików', async () => {
  const root = await fs.promises.realpath(await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cp-test-')));
  const target = path.join(root, 'cache-dir'); const other = path.join(root, 'keep');
  fs.mkdirSync(path.join(target, 'sub', 'deep'), { recursive: true }); fs.mkdirSync(other);
  fs.writeFileSync(path.join(target, 'a.tmp'), 'x'.repeat(100));
  fs.writeFileSync(path.join(target, 'sub', 'deep', 'b.tmp'), 'y'.repeat(50));
  fs.writeFileSync(path.join(other, 'important.txt'), 'nie ruszać');
  fs.symlinkSync(other, path.join(target, 'link-to-keep'), process.platform === 'win32' ? 'junction' : 'dir');
  fs.writeFileSync(path.join(root, 'thumbcache_32.db'), 'z'); fs.writeFileSync(path.join(root, 'notes.txt'), 'n');

  const files = await cleaner.collectFiles([{ dir: target }, { dir: root, match: /^thumbcache.*\.db$/i }]);
  const names = [...files.keys()].map((p) => path.relative(root, p)).sort();
  assert.deepStrictEqual(names, ['cache-dir/a.tmp', 'cache-dir/sub/deep/b.tmp', 'thumbcache_32.db'].map((p) => p.split('/').join(path.sep)));
  assert.ok(!names.some((n) => n.includes('important')), 'nie wolno wchodzić w symlink');
  for (const p of files.keys()) fs.unlinkSync(p);
  assert.ok(fs.existsSync(path.join(other, 'important.txt')));
  assert.ok(fs.existsSync(path.join(root, 'notes.txt')));
  assert.ok(fs.existsSync(target));
  fs.rmSync(root, { recursive: true, force: true });
});

test('czyszczenie: zabezpieczenie przed korzeniami dysku i folderami systemowymi', () => {
  for (const d of ['C:\\', 'C:', 'C:\\Windows', 'C:\\Users', 'C:\\Program Files', '', null]) assert.ok(!cleaner.isSafeDir(d), String(d));
  assert.ok(cleaner.isSafeDir('C:\\Users\\Jan\\AppData\\Local\\Temp'));
});

test('czyszczenie: definicje kategorii mają unikalne id i działają bez wyjątku na nie-Windows', async () => {
  const ids = new Set();
  for (const c of cleaner.CATEGORIES) {
    assert.ok(!ids.has(c.id), c.id); ids.add(c.id);
    if (c.targets) { const t = await c.targets(); assert.ok(Array.isArray(t), c.id); }
  }
});

test('jsonScript: potok do ConvertTo-Json nie zaczyna nowej linii od „|” i obejmuje cały skrypt', () => {
  const out = jsonScript('function F(){1}\n$x=1\n$x');
  assert.ok(!/^\s*\|/m.test(out));
  assert.ok(out.startsWith('@(& {') && out.trimEnd().endsWith('| ConvertTo-Json -Depth 4 -Compress'));
  assert.deepStrictEqual(parseJsonList('\uFEFF[{"a":1}]'), [{ a: 1 }]);
});

test('windowsName: Windows 11 rozpoznawany po numerze kompilacji', () => {
  assert.strictEqual(windowsName('10.0.26300', 'Core', '26H2'), 'Windows 11 Home 26H2 (26300)');
  assert.strictEqual(windowsName('10.0.19045', 'Professional', '22H2'), 'Windows 10 Pro 22H2 (19045)');
  assert.strictEqual(windowsName('10.0.22621', undefined, undefined), 'Windows 11 (22621)');
});

test('autostart: id aplikacji ze Sklepu i odrzucanie nieprawidłowych znaków', () => {
  assert.deepStrictEqual(startup.parseId('uwp|Anthropic.Claude_abc123|ClaudeStartup'), { source: 'uwp', extra: 'Anthropic.Claude_abc123', name: 'ClaudeStartup' });
  assert.throws(() => startup.parseId('uwp|a\\..\\b|X'));
  assert.throws(() => startup.parseId('uwp|pkg|X Y'));
});

const usage = require('../src/lib/usage');
test('usage: DisplayIcon, ostatnie użycie i status', () => {
  assert.strictEqual(usage.iconFile('"C:\\Program Files\\A\\a.exe",0'), 'C:\\Program Files\\A\\a.exe');
  assert.strictEqual(usage.iconFile('C:\\x\\y.dll,3'), null);
  assert.strictEqual(usage.iconFile(''), null);
  assert.strictEqual(usage.lastUsedFor(['C:\\p\\a.exe', 'C:\\p\\b.exe'], { 'a.exe': 5, 'b.exe': 9, 'c.exe': 99 }), 9);
  assert.strictEqual(usage.lastUsedFor(['C:\\p\\z.exe'], { 'a.exe': 5 }), null);
  const DAY = 86400000; const now = Date.UTC(2026, 11, 13);
  assert.strictEqual(usage.usageStatus(now - 10 * DAY, null, now).status, 'ok');
  assert.strictEqual(usage.usageStatus(now - 100 * DAY, null, now).status, 'stale');
  assert.strictEqual(usage.usageStatus(now - 400 * DAY, null, now).status, 'old');
  assert.strictEqual(usage.usageStatus(null, now - 300 * DAY, now).status, 'nodata');
  assert.strictEqual(usage.usageStatus(null, now - 10 * DAY, now).status, 'unknown');
  assert.strictEqual(usage.parseInstallDate('20251228'), Date.UTC(2025, 11, 28));
});

test('usage.exeFromCommand: plik z polecenia autostartu', () => {
  const env = { SystemRoot: 'C:\\WINDOWS' };
  assert.strictEqual(usage.exeFromCommand('"C:\\Program Files\\A B\\x.exe" --agent'), 'C:\\Program Files\\A B\\x.exe');
  assert.strictEqual(usage.exeFromCommand('C:\\ProgramData\\Synaptics\\Synaptics.exe'), 'C:\\ProgramData\\Synaptics\\Synaptics.exe');
  assert.strictEqual(usage.exeFromCommand('C:\\Program Files\\A B\\x.exe -background'), 'C:\\Program Files\\A B\\x.exe');
  assert.strictEqual(usage.exeFromCommand('%SystemRoot%\\system32\\a.exe /x', env), 'C:\\WINDOWS\\system32\\a.exe');
  assert.strictEqual(usage.exeFromCommand('Claude', env), null);
  assert.strictEqual(usage.exeFromCommand('', env), null);
});

test('autostart: usługi i menu kontekstowe – tylko dozwolone identyfikatory', () => {
  assert.equal(startup.parseId('svc||Brave.Update_1').name, 'Brave.Update_1');
  for (const bad of ['svc||a\\b', "svc||a'; Stop-Computer", 'svc||a/b']) assert.throws(() => startup.parseId(bad), bad);
  const verb = 'HKLM\\Software\\Classes\\*\\shell\\Paker';
  assert.equal(startup.parseId('ctx|verb|' + verb).name, verb);
  assert.equal(startup.parseId('ctx|ext|{0AFACED1-E828-11D1-9187-B532F1E9575D}').extra, 'ext');
  for (const bad of ['ctx|verb|HKLM\\Software\\Microsoft\\Windows', 'ctx|verb|HKLM\\Software\\Classes\\*\\shell\\a\\command', 'ctx|verb|HKLM\\Software\\Classes\\exefile\\shell\\open', 'ctx|ext|*', 'ctx|inne|x']) assert.throws(() => startup.parseId(bad), bad);
});
test('autostart: nieznana lista jest odrzucana', async () => { await assert.rejects(startup.part('constructor')); await assert.rejects(startup.part('x')); });
if (process.platform === 'win32') test('Windows: usługi, zadania i menu – odczyt, wyłączenie i przywrócenie', async () => {
  const { run } = require('../src/lib/exec'), exe = process.execPath, svc = 'PakerTestSvc', verb = 'HKCU\\Software\\Classes\\*\\shell\\PakerTest';
  const find = async (p, id) => (await startup.part(p)).find((i) => i.id === id);
  await run('sc.exe', ['create', svc, 'binPath=', '"' + exe + '"', 'start=', 'auto']); await run('schtasks.exe', ['/create', '/tn', 'PakerTestTask', '/tr', '"' + exe + '" -v', '/sc', 'daily', '/f']);
  await run('reg.exe', ['add', verb + '\\command', '/ve', '/d', '"' + exe + '" "%1"', '/f']);
  try {
    for (const [p, id] of [['services', 'svc||' + svc], ['tasks', 'task|\\|PakerTestTask'], ['context', 'ctx|verb|' + verb]]) {
      const a = await find(p, id); assert.ok(a, 'jest na liście: ' + id); assert.equal(a.enabled, true); assert.match(a.publisher, /Node/);
      assert.equal(await startup.setEnabled(id, false), true, id); assert.equal((await find(p, id)).enabled, false, id);
      assert.equal(await startup.setEnabled(id, true), true, id); assert.equal((await find(p, id)).enabled, true, id);
    }
    assert.match((await run('sc.exe', ['qc', svc])).stdout, /AUTO_START/, 'wraca poprzedni tryb usługi');
    const s = await startup.part('services'); assert.ok(!s.some((i) => /^Microsoft/.test(i.publisher)) && !s.some((i) => /\|(Dnscache|WinDefend|EventLog)$/i.test(i.id)), 'bez usług Windows');
    const c = await startup.part('context'); assert.ok(!c.some((i) => /^Microsoft/.test(i.publisher)));
  } finally { await run('sc.exe', ['delete', svc]); await run('schtasks.exe', ['/delete', '/tn', 'PakerTestTask', '/f']); await run('reg.exe', ['delete', verb, '/f']); }
});
