'use strict';
/* Aktualizacje innych programów przez winget (menedżer pakietów Microsoftu, część „Instalatora aplikacji”).
   Program niczego nie pobiera sam: winget bierze instalator ze strony producenta i sprawdza jego sumę kontrolną. */
const path = require('path');
const fs = require('fs');
const { run } = require('./exec');

const ID = /^[A-Za-z0-9][A-Za-z0-9.+_-]{1,200}$/;
const REBOOT = [0x8A150109 | 0, 0x8A15010A | 0, 3010, 1641]; // zainstalowane, potrzebny restart
let known = new Map(); // tylko pozycje z ostatniego sprawdzenia można zaktualizować

function exe() {
  const own = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'winget.exe');
  try { fs.lstatSync(own); return own; } catch { return 'winget.exe'; }
}

/* Tabela wingeta zależy od języka Windows, więc nie czytamy nagłówków: wersje i identyfikator nie mają spacji, nazwa jest z przodu. */
function parse(text) {
  const out = []; const seen = new Set(); let inside = false;
  for (const raw of String(text || '').split('\n')) {
    const line = raw.replace(/\r+$/, '').split('\r').pop().replace(/\s+$/, '');
    if (/^-{10,}$/.test(line.trim())) { inside = true; continue; }
    if (!inside || !line.trim()) continue;
    const t = line.trim().split(/\s+/);
    if (/^(winget|msstore)$/i.test(t[t.length - 1])) t.pop();
    if (t.length < 4) continue;
    const available = t.pop(); let version = t.pop(); if (/^[<>]$/.test(t[t.length - 1])) version = t.pop() + ' ' + version;
    let id = t.pop(); const cut = /…$/.test(id); if (cut) id = id.replace(/…$/, '');
    if (!/\d/.test(available) || !ID.test(id) || !t.length || !/[.\d]/.test(id + version) || seen.has(id)) continue;
    seen.add(id); out.push({ id, cut, name: t.join(' ').replace(/…$/, ''), version: version.replace(/…$/, ''), available: available.replace(/…$/, '') });
  }
  return out;
}

async function list() {
  const w = exe(); const v = await run(w, ['--version'], { timeout: 30000 });
  if (!v.ok) { known = new Map(); return { missing: true, items: [] }; }
  const r = await run(w, ['upgrade', '--source', 'winget', '--accept-source-agreements', '--disable-interactivity'], { timeout: 180000 });
  const items = parse(r.stdout); known = new Map(items.map((x) => [x.id, x]));
  if (!items.length && !r.ok && !/^-{10,}/m.test(r.stdout) && r.code !== (0x8A15002B | 0) && r.code !== (0x8A150014 | 0)) return { items, error: r.code };
  return { items };
}

async function upgrade(id) {
  const it = known.get(id); if (!it || !ID.test(id)) throw new Error('Nieprawidłowy program');
  const r = await run(exe(), ['upgrade', '--id', id].concat(it.cut ? [] : ['--exact'], ['--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity']), { timeout: 30 * 60000 });
  const code = r.code | 0; const reboot = REBOOT.includes(code); const ok = r.ok || reboot;
  if (ok) known.delete(id);
  return { ok, reboot, code: ok ? 0 : r.code };
}

module.exports = { parse, list, upgrade, ID };
