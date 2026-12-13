'use strict';
// Ślady ostatniego uruchomienia programów: Prefetch (C:\Windows\Prefetch\NAZWA.EXE-HASH.pf)
// oraz UserAssist (rejestr użytkownika – uruchomienia z Menu Start/Eksploratora).
// Windows nie zapisuje „daty ostatniego użycia” wprost, więc to dobre przybliżenie, nie pewnik.
const path = require('path').win32; // ścieżki Windows także w testach na innym systemie
const fsp = require('fs').promises;
const { psJson } = require('./exec');

const USAGE_PS = String.raw`
function Rot13([string]$s){ -join ($s.ToCharArray() | ForEach-Object { if($_ -cmatch '[a-z]'){ [char]((([int]$_-97+13)%26)+97) } elseif($_ -cmatch '[A-Z]'){ [char]((([int]$_-65+13)%26)+65) } else { $_ } }) }
$best=@{}
function Put($exe,[double]$ms){ if(-not $exe -or $ms -le 0){return}; $k=$exe.ToLower(); if(-not $best.ContainsKey($k) -or $best[$k] -lt $ms){ $best[$k]=$ms } }
$epoch=[datetime]'1970-01-01T00:00:00Z'
Get-ChildItem -LiteralPath "$env:SystemRoot\Prefetch" -Filter *.pf | ForEach-Object {
  $m=[regex]::Match($_.Name,'^(.+)-[0-9A-F]{8}\.pf$')
  if($m.Success){ Put $m.Groups[1].Value ([double](($_.LastWriteTimeUtc-$epoch).TotalMilliseconds)) }
}
$ua='HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\UserAssist'
Get-ChildItem -LiteralPath $ua | ForEach-Object {
  $c=Get-Item -LiteralPath ($_.PSPath+'\Count')
  if($c){ foreach($n in $c.GetValueNames()){
    $v=$c.GetValue($n)
    if($v -is [byte[]] -and $v.Length -ge 68){
      $ft=[BitConverter]::ToInt64($v,60)
      if($ft -gt 0){
        $leaf=(Rot13 $n).Split('\')[-1]
        if($leaf -like '*.exe'){ Put $leaf ([double](([datetime]::FromFileTimeUtc($ft)-$epoch).TotalMilliseconds)) }
      }
    }
  } }
}
$best.GetEnumerator() | ForEach-Object { [pscustomobject]@{exe=$_.Key;ts=$_.Value} }
`;

async function loadUsage() {
  const raw = await psJson(USAGE_PS);
  const map = {};
  for (const r of raw) if (r && r.exe && r.ts > 0) map[String(r.exe).toLowerCase()] = Number(r.ts);
  return map;
}

// Pliki, które nie świadczą o używaniu programu (deinstalatory, instalatory, aktualizatory).
const IGNORE = /^(unins|uninst|uninstall|setup|install|update|updater|crashpad|crashreport|vc_?redist|dxsetup|msiexec|cmd|powershell)/i;

// DisplayIcon: „"C:\a\b.exe",0” lub „C:\a\b.exe,-5” -> ścieżka pliku.
function iconFile(displayIcon) {
  let s = String(displayIcon || '').trim();
  if (!s) return null;
  s = s.replace(/^"([^"]+)".*$/, '$1').replace(/,\s*-?\d+\s*$/, '').replace(/^"|"$/g, '');
  return /\.(exe|ico)$/i.test(s) && path.isAbsolute(s) ? s : null;
}

async function exeCandidates(p) {
  const out = new Set();
  const icon = iconFile(p.icon);
  if (icon && /\.exe$/i.test(icon)) out.add(icon);
  let dir = p.location && path.isAbsolute(p.location) ? p.location : (icon ? path.dirname(icon) : null);
  if (dir && /^[a-z]:\\?$/i.test(dir)) dir = null;                 // nigdy cały dysk
  if (dir && /\\windows(\\|$)/i.test(dir)) dir = null;
  if (dir) {
    try {
      const top = await fsp.readdir(dir, { withFileTypes: true });
      for (const e of top) {
        if (e.isFile() && /\.exe$/i.test(e.name)) out.add(path.join(dir, e.name));
        else if (e.isDirectory() && out.size < 60) {
          try { for (const f of await fsp.readdir(path.join(dir, e.name))) if (/\.exe$/i.test(f)) out.add(path.join(dir, e.name, f)); } catch { /* brak dostępu */ }
        }
      }
    } catch { /* folder nie istnieje */ }
  }
  return [...out].filter((f) => !IGNORE.test(path.basename(f)));
}

// Najnowszy ślad uruchomienia dowolnego pliku wykonywalnego programu (ms od 1970) lub null.
function lastUsedFor(exePaths, usage) {
  let best = null;
  for (const f of exePaths) {
    const t = usage[path.basename(f).toLowerCase()];
    if (t && (best === null || t > best)) best = t;
  }
  return best;
}

// 'ok' – używany niedawno; 'stale' – 90+ dni; 'old' – 180+ dni; 'nodata' – brak śladów, a program jest zainstalowany od dawna; 'unknown' – brak danych.
function usageStatus(lastUsedMs, installMs, nowMs) {
  const DAY = 86400000;
  if (lastUsedMs) {
    const d = Math.floor((nowMs - lastUsedMs) / DAY);
    return { days: d, status: d >= 180 ? 'old' : d >= 90 ? 'stale' : 'ok' };
  }
  if (installMs && nowMs - installMs >= 180 * DAY) return { days: null, status: 'nodata' };
  return { days: null, status: 'unknown' };
}

function parseInstallDate(s) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(s || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
}

// Ścieżka pliku z polecenia autostartu: „"C:\a b\x.exe" --arg”, „C:\a b\x.exe -arg”, „%SystemRoot%\x.exe”.
function exeFromCommand(cmd, env = process.env) {
  let s = String(cmd || '').trim();
  if (!s) return null;
  const quoted = /^"([^"]+)"/.exec(s);
  if (quoted) s = quoted[1];
  else { const m = /^(.+?\.(?:exe|lnk|bat|cmd|vbs|ico))(?:\s|$)/i.exec(s); if (m) s = m[1]; }
  s = s.replace(/%([^%]+)%/g, (all, n) => env[n] || env[n.toUpperCase()] || all);
  return /\.(exe|lnk|bat|cmd|vbs|ico)$/i.test(s) && path.isAbsolute(s) && !/%/.test(s) ? s : null;
}

module.exports = { exeFromCommand, loadUsage, iconFile, exeCandidates, lastUsedFor, usageStatus, parseInstallDate, IGNORE };
