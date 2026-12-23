'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { parse, upgrade, ID } = require('../src/lib/updates');
test('tabela wingeta: polska, spinner, ucięte i dziwne wiersze', () => {
  const r = parse('\r - \r   \rNazwa                      Identyfikator       Wersja    Dostępne\r\n---------------------------------------------------------------------\r\nMozilla Firefox (x64 pl)   Mozilla.Firefox     146.0     147.0.1\r\n7-Zip 24.09 (x64)          7zip.7zip           24.09     25.01\r\nVisual Studio Code i dłu…  Microsoft.VisualSt… < 1.90.0  1.107.0\r\nNotepad++                  Notepad++.Notepad++ Unknown   8.9\r\n4 aktualizacje są dostępne.\r\n\r\n1 pakiet ma przypiętą wersję 1.2\r\n');
  assert.deepEqual(r.map((x) => x.id), ['Mozilla.Firefox', '7zip.7zip', 'Microsoft.VisualSt', 'Notepad++.Notepad++']);
  assert.deepEqual([r[0].name, r[0].version, r[0].available, r[0].cut], ['Mozilla Firefox (x64 pl)', '146.0', '147.0.1', false]);
  assert.equal(r[2].version, '< 1.90.0'); assert.equal(r[2].cut, true);
});
test('tabela angielska z kolumną źródła i brak aktualizacji', () => {
  assert.equal(parse('Name Id Version Available Source\n------------------------------\nGit Git.Git 2.50.0 2.52.0 winget\n1 upgrades available.\n')[0].available, '2.52.0');
  assert.deepEqual(parse('No installed package found matching input criteria.'), []); assert.deepEqual(parse(''), []);
});
test('aktualizować można tylko pozycję z ostatniego sprawdzenia', async () => {
  await assert.rejects(upgrade('Mozilla.Firefox')); await assert.rejects(upgrade('--all')); assert(!ID.test('--all')); assert(!ID.test('a b')); assert(!ID.test('a"&calc'));
});
