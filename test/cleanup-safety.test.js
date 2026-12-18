'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { collectPlan, applyPlan, isSafeDir } = require('../src/lib/cleanup-paths');
const cleaner = require('../src/lib/cleaner');

async function fixture(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'cleaner-test-')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test('nie usuwa pliku podmienionego po utworzeniu planu', async t => {
  const root = await fixture(t);
  const p = path.join(root, 'cache.tmp');
  await fs.writeFile(p, 'cache');
  const plan = await collectPlan([{ dir: root }]);
  assert.equal(plan.files.size, 1);
  await fs.rename(p, path.join(root, 'old.tmp'));
  await fs.writeFile(p, 'ważne dane');
  const result = await applyPlan(plan);
  assert.equal(result.deleted, 0);
  assert.equal(await fs.readFile(p, 'utf8'), 'ważne dane');
});
test('nie usuwa pliku po podmianie katalogu', async t => {
  const root = await fixture(t);
  const dir = path.join(root, 'cache');
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir, 'a.tmp'), 'cache');
  const plan = await collectPlan([{ dir }]);
  assert.equal(plan.files.size, 1);
  await fs.rename(dir, path.join(root, 'old-cache'));
  await fs.mkdir(dir);
  const p = path.join(dir, 'a.tmp');
  await fs.writeFile(p, 'ważne');
  assert.equal((await applyPlan(plan)).deleted, 0);
  assert.equal(await fs.readFile(p, 'utf8'), 'ważne');
});
test('pomija przekierowania katalogów i hardlinki, zachowuje katalog celu', async t => {
  const root = await fixture(t);
  const dir = path.join(root, 'cache');
  const keep = path.join(root, 'keep');
  await fs.mkdir(dir); await fs.mkdir(keep);
  const original = path.join(keep, 'important.txt');
  await fs.writeFile(original, 'ważne');
  await fs.link(original, path.join(dir, 'linked.tmp'));
  const junction = path.join(dir, 'junction');
  await fs.symlink(keep, junction, process.platform === 'win32' ? 'junction' : 'dir');
  await fs.writeFile(path.join(dir, 'normal.tmp'), 'cache');
  assert.equal((await collectPlan([{ dir: junction }])).files.size, 0);
  const plan = await collectPlan([{ dir }]);
  assert.equal(plan.files.size, 1);
  const result = await applyPlan(plan);
  assert.equal(result.deleted, 1);
  assert.equal(result.freed, 5);
  assert.equal(await fs.readFile(original, 'utf8'), 'ważne');
  assert.ok((await fs.stat(dir)).isDirectory());
});
test('odrzuca nieprawidłowe ścieżki i wybór IPC', () => {
  for (const p of ['C:\\Users\\Jan', 'C:\\Windows\\..\\Users', '\\\\server\\share\\cache', 'C:\\Data\\temp.', 'relative/cache', '/']) assert.equal(isSafeDir(p), false, p);
  assert.throws(() => cleaner.selectedCategories('temp-user'));
  assert.throws(() => cleaner.selectedCategories(['nieznana']));
});
test('Windows: katalogi znane można zweryfikować bez czyszczenia', { skip: process.platform !== 'win32' }, async () => {
  assert.equal((await cleaner.verifiedRoots()).length, 4);
});
