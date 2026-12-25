'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const senior = require('../src/lib/senior');
const privacy = require('../src/lib/privacy');
const GB = 1024 ** 3;
const hw = (o) => ({ ram: 8 * GB, kind: 'SSD', free: 100 * GB, disk: 250 * GB, ...o });

test('senior: ochrony, aktualizacji ani sieci nie ma w planie', () => {
  for (const s of senior.SERVICES) for (const n of s.names) assert.ok(!senior.NEVER_SERVICES.test(n), n);
  for (const n of ['WinDefend', 'mpssvc', 'wuauserv', 'UsoSvc', 'wscsvc', 'WlanSvc']) assert.ok(senior.NEVER_SERVICES.test(n));
  for (const id of senior.TWEAK_IDS) assert.ok(privacy.TWEAKS.some((t) => t.id === id), id);
  assert.ok(!senior.TWEAK_IDS.includes('toasts'), 'powiadomienia o zagrożeniach muszą zostać');
  assert.ok(!senior.APPS.some(([n]) => /Store|SecHealth|Photos|Calculator|Notepad|ZuneMusic/i.test(n)));
  const src = fs.readFileSync(path.join(__dirname, '../src/lib/senior.js'), 'utf8');
  assert.doesNotMatch(src, /DisableRealtimeMonitoring|DisableAntiSpyware|SmartScreenEnabled|NoAutoUpdate/);
});
test('senior: każdy element ma znaną odpowiedź', () => {
  for (const x of [...senior.APPS.map((a) => a[2]), ...senior.SERVICES.map((s) => s.use), ...senior.STARTUP.map((s) => s.use)]) assert.ok(x === null || senior.USES.includes(x), x);
});
test('senior: ocena sprzętu', () => {
  assert.deepStrictEqual(senior.advice(hw()), ['ok']);
  assert.deepStrictEqual(senior.advice(hw({ ram: 4 * GB, kind: 'HDD' })), ['hdd', 'ram']);
  assert.deepStrictEqual(senior.advice(hw({ ram: 2 * GB, kind: 'eMMC', free: 3 * GB, disk: 29 * GB })), ['ram-min', 'emmc', 'space']);
  assert.strictEqual(senior.diskKind('SSD', 'SD'), 'eMMC'); assert.strictEqual(senior.diskKind('HDD', 'SATA'), 'HDD');
  assert.strictEqual(senior.diskKind('Unspecified', 'NVMe'), 'SSD'); assert.strictEqual(senior.diskKind('Unspecified', 'RAID'), '');
});
test('senior: uwagi o bezpieczeństwie', () => {
  const now = Date.parse('2026-12-25');
  assert.deepStrictEqual(senior.safety({ avKnown: true, av: '', updated: '2026-01-01', build: 19045 }, now), ['av-off', 'upd-old', 'esu']);
  assert.deepStrictEqual(senior.safety({ avKnown: true, av: 'Defender', updated: '2026-12-10', build: 26200 }, now), ['av-ok', 'upd-ok']);
  assert.deepStrictEqual(senior.safety({ avKnown: false, av: '', updated: '', build: 26100 }, now), []);
});
test('senior: krok spoza planu jest odrzucany', async () => { await assert.rejects(senior.step('svc:WinDefend')); });
test('senior: teksty ekranu mają komplet tłumaczeń', () => {
  const i18n = fs.readFileSync(path.join(__dirname, '../renderer/i18n.js'), 'utf8');
  const keys = new Map([...i18n.matchAll(/RAW \+?= ("(?:[^"\\]|\\.)*");/g)].flatMap((m) => JSON.parse(m[1]).split('\n')).filter(Boolean).map((l) => [l.split('|')[0], l.split('|')]));
  const app = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
  const part = app.slice(app.indexOf('KOMPUTER DLA SENIORA'), app.indexOf('// ---------- ASYSTENT (tylko'));
  const texts = [...part.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]).filter((t) => /^[A-ZŻŹĆŁŚÓ][a-ząęółśżźćń]/.test(t));
  const lib = fs.readFileSync(path.join(__dirname, '../src/lib/senior.js'), 'utf8');
  texts.push(...[...lib.matchAll(/(?:label|desc|group): '([^']+)'/g)].map((m) => m[1]));
  texts.push(...senior.APPS.map((a) => a[1]).filter((n) => /[ąęółśżźćń(]|^(Porady|Mapy|Osoby)$/.test(n) && !/Store/.test(n)));
  assert.ok(texts.length > 50);
  for (const t of texts) { const r = keys.get(t); assert.ok(r, 'brak tłumaczenia: ' + t); assert.strictEqual(r.length, 14, t); assert.ok(r.every((x) => x.trim()), t); }
});
