'use strict';
// Dyski (rodzaj, stan, sterownik) i BitLocker. Wszystko przez WMI z wartościami liczbowymi,
// bo teksty z manage-bde zależą od języka Windows. Działa też w Windows Home (szyfrowanie urządzenia).
const { ps, psJson, q } = require('./exec');

const NS = "'root\\cimv2\\Security\\MicrosoftVolumeEncryption'";

// BusType: 3 ATA, 7 USB, 8 RAID (też NVMe za Intel RST), 11 SATA, 12 SD, 13 MMC, 17 NVMe. MediaType: 3 HDD, 4 SSD.
function diskKind(media, bus) {
  if (bus === 17) return 'SSD NVMe';
  if (bus === 12 || bus === 13) return 'eMMC / SD';
  if (media === 4) return bus === 11 ? 'SSD SATA' : 'SSD';
  if (media === 3) return 'HDD';
  return '';
}

function toDisk(r) {
  const bus = Number(r.bus);
  return { name: String(r.name || '').trim(), kind: diskKind(Number(r.media), bus), external: bus === 7, size: Number(r.size) || 0, driver: r.driver ? r.driver + '.sys' : '', problem: Number(r.health) === 1 || Number(r.health) === 2, system: !!r.system };
}

async function list() {
  const rows = await psJson(`
$sys = (Get-Partition -DriveLetter $env:SystemDrive[0]).DiskNumber
$drv = @{}
Get-CimInstance Win32_DiskDrive | ForEach-Object {
  $svc = (Get-PnpDeviceProperty -InstanceId $_.PNPDeviceID -KeyName 'DEVPKEY_Device_Service').Data
  $drv["$($_.Index)"] = $svc
}
Get-CimInstance -Namespace 'root\\Microsoft\\Windows\\Storage' -ClassName MSFT_PhysicalDisk | ForEach-Object {
  $r = $_.CimInstanceProperties # surowe liczby: po wczytaniu modułu Storage $_.MediaType jest tekstem „SSD”
  [pscustomobject]@{ name=$_.FriendlyName; media=$r['MediaType'].Value; bus=$r['BusType'].Value; size=[double]$_.Size; health=$r['HealthStatus'].Value; driver=$drv["$($_.DeviceId)"]; system=("$($_.DeviceId)" -eq "$sys") }
}`);
  return rows.map(toDisk).sort((a, b) => b.system - a.system);
}

// Stan woluminu: off, on, waiting (zaszyfrowany z jawnym kluczem), encrypting, decrypting, locked, unknown.
function volumeState(v) {
  if (v.lock === 1) return 'locked';
  if (v.conv === 0) return 'off';
  if (v.conv === 3) return 'decrypting';
  if (v.conv === 2) return 'encrypting';
  if (v.conv === 1 || v.conv === 4 || v.conv === 5) return v.prot === 1 ? 'on' : 'waiting';
  return 'unknown';
}

async function volumes() {
  const rows = await psJson(`
try { $all = @(Get-CimInstance -Namespace ${NS} -ClassName Win32_EncryptableVolume -ErrorAction Stop) } catch { return }
[pscustomobject]@{ ok=$true }
foreach ($v in $all) {
  if (-not $v.DriveLetter) { continue }
  $l = Invoke-CimMethod -InputObject $v -MethodName GetLockStatus
  $c = Invoke-CimMethod -InputObject $v -MethodName GetConversionStatus
  $p = Invoke-CimMethod -InputObject $v -MethodName GetProtectionStatus
  [pscustomobject]@{ drive=$v.DriveLetter; lock=$l.LockStatus; conv=$c.ConversionStatus; pct=$c.EncryptionPercentage; prot=$p.ProtectionStatus; system=($v.DriveLetter -eq $env:SystemDrive) }
}`);
  if (!rows.length || !rows[0].ok) return { ok: false, items: [] };
  return { ok: true, items: rows.slice(1).map((v) => ({ drive: v.drive, state: volumeState(v), percent: v.pct || 0, system: !!v.system })).sort((a, b) => b.system - a.system || a.drive.localeCompare(b.drive)) };
}

function checkDrive(d) { if (!/^[A-Z]:$/.test(d)) throw new Error('Nieprawidłowy dysk'); return d; }
const volume = (d) => `$v = Get-CimInstance -Namespace ${NS} -ClassName Win32_EncryptableVolume | Where-Object DriveLetter -eq ${q(checkDrive(d))}\nif (-not $v) { return }\n`;

// Hasła odzyskiwania (48 cyfr). Nie są nigdzie zapisywane ani wysyłane przez program.
async function keys(drive) {
  const rows = await psJson(volume(drive) + `
foreach ($id in (Invoke-CimMethod -InputObject $v -MethodName GetKeyProtectors -Arguments @{ KeyProtectorType=[uint32]3 }).VolumeKeyProtectorID) {
  $k = Invoke-CimMethod -InputObject $v -MethodName GetKeyProtectorNumericalPassword -Arguments @{ VolumeKeyProtectorID=$id }
  if ($k.ReturnValue -eq 0) { [pscustomobject]@{ id=$id; key=$k.NumericalPassword } }
}`);
  return rows.filter((r) => /^(\d{6}-){7}\d{6}$/.test(r.key)).map((r) => ({ id: String(r.id).replace(/[{}]/g, ''), key: r.key }));
}

const AUTO_UNLOCK = 0x80310029; // dysk systemowy trzyma klucze automatycznego odblokowania innych dysków
function decryptResult(code) {
  if (code === 0) return { ok: true };
  if (code === AUTO_UNLOCK) return { ok: false, reason: 'others' };
  return { ok: false, reason: 'code', code: Number.isFinite(code) ? '0x' + code.toString(16).toUpperCase() : '?' };
}
async function decrypt(drive) {
  const r = await ps(volume(drive) + "'RC=' + (Invoke-CimMethod -InputObject $v -MethodName Decrypt).ReturnValue");
  const m = /RC=(\d+)/.exec(r.stdout);
  return decryptResult(m ? Number(m[1]) : NaN);
}

module.exports = { list, volumes, keys, decrypt, diskKind, toDisk, volumeState, decryptResult, checkDrive };
