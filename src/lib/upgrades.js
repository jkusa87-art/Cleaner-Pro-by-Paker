'use strict';
// Pamięć RAM (moduły, gniazda, maksimum według BIOS-u) i podpowiedzi, co warto dołożyć lub wymienić.
const { psJson } = require('./exec');
const GB = 1024 ** 3;
const TYPES = { 20: 'DDR', 21: 'DDR2', 24: 'DDR3', 26: 'DDR4', 34: 'DDR5', 27: 'LPDDR', 28: 'LPDDR2', 29: 'LPDDR3', 30: 'LPDDR4', 35: 'LPDDR5' };
const FORMS = { 8: 'DIMM', 12: 'SO-DIMM' };

function toMemory(rows) {
  const arr = rows.find((r) => r.kind === 'array') || {};
  const modules = rows.filter((r) => r.kind === 'module' && Number(r.size) > 0).map((r) => {
    const type = TYPES[r.type] || '';
    return { size: Number(r.size), type, form: /^LP/.test(type) ? '' : FORMS[r.form] || '', speed: Number(r.speed) || 0 };
  });
  const total = modules.reduce((a, m) => a + m.size, 0);
  const slots = Number(arr.slots) || 0; const max = Number(arr.max) * 1024 || 0;
  return { modules, total, slots: slots >= modules.length ? slots : 0, max: max >= total ? max : 0 }; // BIOS czasem podaje bzdury
}

async function memory() {
  return toMemory(await psJson(`
$a = @(Get-CimInstance Win32_PhysicalMemoryArray | Where-Object Use -eq 3)
$max = 0; $slots = 0
foreach ($x in $a) { $slots += $x.MemoryDevices; if ($x.MaxCapacityEx) { $max += $x.MaxCapacityEx } else { $max += $x.MaxCapacity } }
[pscustomobject]@{ kind='array'; slots=$slots; max=[double]$max }
Get-CimInstance Win32_PhysicalMemory | ForEach-Object { [pscustomobject]@{ kind='module'; size=[double]$_.Capacity; type=[int]$_.SMBIOSMemoryType; form=[int]$_.FormFactor; speed=[int]$_.Speed } }`));
}

const moduleName = (m) => [m.form, m.type, m.speed || ''].filter(Boolean).join(' ');

// info: { ramUsed (0-100), diskFree, diskTotal }. Zwraca kody; teksty i tłumaczenia są w interfejsie.
function advise(mem, disks, info) {
  const out = []; const sys = disks.find((d) => d.system);
  if (sys && sys.kind === 'HDD') out.push({ id: 'hdd', gain: 3 });
  if (sys && sys.kind === 'eMMC / SD') out.push({ id: 'emmc', gain: 2 });
  const low = mem.total > 0 && mem.total < 7.5 * GB; const tight = mem.total >= 7.5 * GB && mem.total < 15.5 * GB && info.ramUsed >= 80;
  if (low || tight) {
    const removable = mem.modules.filter((m) => m.form); const canGrow = !mem.max || mem.max > mem.total;
    const free = mem.slots ? mem.slots - mem.modules.length : 0; const why = low ? 'low' : 'tight'; const gain = low ? 3 : 2;
    if (!removable.length) out.push({ id: 'ram-fixed', gain: 0 });
    else if (!canGrow) out.push({ id: 'ram-max', gain: 0 });
    else out.push({ id: free > 0 ? 'ram-add' : 'ram-swap', gain, why, free, module: moduleName(removable[0]) });
  }
  if (info.diskTotal > 0 && info.diskFree / info.diskTotal < 0.1 && !(sys && sys.kind === 'HDD')) out.push({ id: 'space', gain: 1 });
  if (sys && sys.kind === 'SSD SATA') out.push({ id: 'sata', gain: 0 });
  return out.sort((a, b) => b.gain - a.gain);
}

module.exports = { memory, toMemory, advise, moduleName };
