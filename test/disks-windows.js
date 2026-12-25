'use strict';
// Próba na prawdziwym Windows (CI): odczyt sprzętu i pełna droga BitLockera na dysku wirtualnym VHDX:
// szyfrowanie, odczyt klucza, wyłączenie i sprawdzenie, że plik na dysku przetrwał.
const assert = require('node:assert');
const disks = require('../src/lib/disks');
const upgrades = require('../src/lib/upgrades');
const { ps } = require('../src/lib/exec');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const d = await ps("$ErrorActionPreference='Continue'; $env:PSModulePath; Get-Partition -DriveLetter $env:SystemDrive[0] | Out-String; @(1) | ConvertTo-Json; Get-CimInstance -Namespace 'root\\Microsoft\\Windows\\Storage' -ClassName MSFT_PhysicalDisk | Select-Object DeviceId,MediaType,BusType,Size | Out-String"); console.log('DIAG', d.stdout, d.stderr.slice(0, 1500));
  const list = await disks.list(); console.log('DYSKI', JSON.stringify(list));
  assert.ok(list.length && list.some((d) => d.system) && list.every((d) => d.size > 0) && list.some((d) => d.driver));
  const mem = await upgrades.memory(); console.log('PAMIĘĆ', JSON.stringify(mem)); assert.ok(mem.total > 0);
  console.log('RADY', JSON.stringify(upgrades.advise(mem, list, { ramUsed: 50, diskFree: 1, diskTotal: 100 })));
  const st = await disks.volumes(); console.log('BITLOCKER', JSON.stringify(st));
  if (!st.ok) { assert.ok(!process.argv.includes('--need-bitlocker'), 'brak WMI BitLockera'); console.log('Ten Windows nie ma BitLockera, pomijam resztę'); return; }
  const mk = await ps(`$ErrorActionPreference='Continue'
$f="$env:TEMP\\bl.vhdx"; "create vdisk file=$f maximum=300 type=expandable\`nattach vdisk\`ncreate partition primary\`nformat fs=ntfs quick\`nassign letter=T" | Set-Content "$env:TEMP\\dp.txt" -Encoding ascii
diskpart /s "$env:TEMP\\dp.txt"
Set-Content T:\\plik.txt 'dane klienta'
manage-bde -on T: -RecoveryPassword -UsedSpaceOnly`);
  console.log(mk.stdout.slice(-1500), mk.stderr.slice(-800));
  const t = async () => (await disks.volumes()).items.find((v) => v.drive === 'T:');
  let v; for (let i = 0; i < 60; i++) { v = await t(); if (v && v.state !== 'encrypting') break; await wait(2000); }
  console.log('PO WŁĄCZENIU', JSON.stringify(v)); assert.strictEqual(v.state, 'on');
  const k = await disks.keys('T:'); assert.strictEqual(k.length, 1); assert.ok((await ps('manage-bde -protectors -get T:')).stdout.includes(k[0].key), 'klucz inny niż w manage-bde');
  const r = await disks.decrypt('T:'); console.log('WYŁĄCZENIE', JSON.stringify(r)); assert.ok(r.ok);
  for (let i = 0; i < 60; i++) { v = await t(); if (v.state !== 'decrypting') break; await wait(2000); }
  console.log('PO WYŁĄCZENIU', JSON.stringify(v)); assert.strictEqual(v.state, 'off');
  assert.ok((await ps('Get-Content T:\\plik.txt')).stdout.includes('dane klienta'));
  assert.strictEqual((await disks.keys('T:')).length, 0);
  console.log('WSZYSTKO OK');
})().catch((e) => { console.error(e); process.exit(1); });
