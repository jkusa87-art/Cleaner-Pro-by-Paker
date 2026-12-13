'use strict';
const { execFile } = require('child_process');

function run(cmd, args = [], opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, maxBuffer: 128 * 1024 * 1024, encoding: 'utf8', ...opts },
      (err, stdout, stderr) => resolve({ ok: !err, code: err ? (err.code ?? 1) : 0, stdout: stdout || '', stderr: stderr || '' }));
  });
}

// Uruchamia skrypt PowerShell (kodowany base64 – bez problemów z cudzysłowami).
function ps(script) {
  const full = '$ProgressPreference="SilentlyContinue";$ErrorActionPreference="SilentlyContinue";' +
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script;
  const enc = Buffer.from(full, 'utf16le').toString('base64');
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc]);
}

// Wynik skryptu jako tablica obiektów (skrypt ma wypisać obiekty do potoku).
async function psJson(script) {
  const r = await ps(script + ' | ConvertTo-Json -Depth 4 -Compress');
  return parseJsonList(r.stdout);
}

function parseJsonList(text) {
  const t = (text || '').trim();
  if (!t) return [];
  try {
    const v = JSON.parse(t);
    return Array.isArray(v) ? v : [v];
  } catch { return []; }
}

// Dla literałów wstawianych do skryptów PS w apostrofach.
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";

module.exports = { run, ps, psJson, parseJsonList, q };
