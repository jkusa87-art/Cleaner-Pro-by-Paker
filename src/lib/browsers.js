'use strict';
const fsp = require('fs').promises;
const path = require('path');
const { LOCAL, ROAMING } = require('./paths');
const { run } = require('./exec');
const { parseRegQuery, regSet, regDeleteValue } = require('./reg');

const BROWSERS = [
  { id: 'chrome', name: 'Google Chrome', dir: path.join(LOCAL, 'Google', 'Chrome', 'User Data'), exe: 'chrome.exe', policy: 'HKLM\\SOFTWARE\\Policies\\Google\\Chrome' },
  { id: 'edge', name: 'Microsoft Edge', dir: path.join(LOCAL, 'Microsoft', 'Edge', 'User Data'), exe: 'msedge.exe', policy: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge' },
  { id: 'brave', name: 'Brave', dir: path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'User Data'), exe: 'brave.exe', policy: 'HKLM\\SOFTWARE\\Policies\\BraveSoftware\\Brave' },
  { id: 'vivaldi', name: 'Vivaldi', dir: path.join(LOCAL, 'Vivaldi', 'User Data'), exe: 'vivaldi.exe', policy: null },
  { id: 'opera', name: 'Opera', dir: path.join(ROAMING, 'Opera Software', 'Opera Stable'), exe: 'opera.exe', policy: null, flat: true },
];
const BLOCKLIST = 'ExtensionInstallBlocklist';
const SKIP_IDS = new Set(['nmmhkkegccagdldgiimedpiccmgmieda', 'mhjfbmdgcfjbbpaeojofohoefgiehjai', 'gkmkigdagkcdkfaoekpnbcmpfhgnlfhk', 'ahfgeienlihckogmohjhadlkjgocpleb']);

const readJson = async (f) => { try { return JSON.parse((await fsp.readFile(f, 'utf8')).replace(/^﻿/, '')); } catch { return null; } };
const subdirs = async (d) => { try { return (await fsp.readdir(d, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };

function cmpVersion(a, b) {
  const pa = a.split(/[._-]/).map((x) => parseInt(x, 10) || 0); const pb = b.split(/[._-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}

async function resolveMsg(extDir, manifest, value) {
  if (typeof value !== 'string') return '';
  const m = /^__MSG_(.+)__$/.exec(value);
  if (!m) return value;
  const langs = [manifest.default_locale, 'en', 'en_US', 'pl'].filter(Boolean);
  for (const l of langs) {
    const msgs = await readJson(path.join(extDir, '_locales', l, 'messages.json'));
    if (msgs) {
      const key = Object.keys(msgs).find((k) => k.toLowerCase() === m[1].toLowerCase());
      if (key && msgs[key].message) return msgs[key].message;
    }
  }
  return m[1];
}

async function chromiumProfiles(b) {
  if (b.flat) return [{ name: 'Domyślny', dir: b.dir }];
  const out = [];
  for (const n of await subdirs(b.dir)) if (n === 'Default' || /^Profile \d+$/.test(n)) out.push({ name: n === 'Default' ? 'Domyślny' : n, dir: path.join(b.dir, n) });
  return out;
}

async function listChromium() {
  const blocked = {};
  const out = [];
  for (const b of BROWSERS) {
    if (b.policy) blocked[b.id] = new Set((await blockedList(b)).map((x) => x.data.toLowerCase()));
    for (const prof of await chromiumProfiles(b)) {
      const extRoot = path.join(prof.dir, b.flat ? 'Extensions' : 'Extensions');
      const prefs = (await readJson(path.join(prof.dir, 'Secure Preferences'))) || (await readJson(path.join(prof.dir, 'Preferences'))) || {};
      const settings = (prefs.extensions && prefs.extensions.settings) || {};
      for (const id of await subdirs(extRoot)) {
        if (SKIP_IDS.has(id) || !/^[a-p]{32}$/.test(id)) continue;
        const vers = (await subdirs(path.join(extRoot, id))).sort(cmpVersion);
        if (!vers.length) continue;
        const dir = path.join(extRoot, id, vers[vers.length - 1]);
        const manifest = await readJson(path.join(dir, 'manifest.json'));
        if (!manifest) continue;
        const st = settings[id] || {};
        out.push({
          browser: b.id, browserName: b.name, profile: prof.name, id, version: manifest.version || '',
          name: (await resolveMsg(dir, manifest, manifest.name)) || id,
          description: ((await resolveMsg(dir, manifest, manifest.description)) || '').slice(0, 160),
          enabled: st.state === undefined ? true : st.state === 1,
          blocked: !!(blocked[b.id] && blocked[b.id].has(id)),
          canRemove: !!b.policy,
          kind: 'chromium',
        });
      }
    }
  }
  return out;
}

async function listFirefox() {
  const root = path.join(ROAMING, 'Mozilla', 'Firefox', 'Profiles');
  const out = [];
  for (const p of await subdirs(root)) {
    const data = await readJson(path.join(root, p, 'extensions.json'));
    if (!data || !Array.isArray(data.addons)) continue;
    for (const a of data.addons) {
      if (a.type !== 'extension' || a.location !== 'app-profile' || a.hidden || (a.id || '').endsWith('@mozilla.org')) continue;
      out.push({
        browser: 'firefox', browserName: 'Mozilla Firefox', profile: p.replace(/^[^.]+\./, ''), id: a.id, version: a.version || '',
        name: (a.defaultLocale && a.defaultLocale.name) || a.id, description: ((a.defaultLocale && a.defaultLocale.description) || '').slice(0, 160),
        enabled: a.active !== false && !a.userDisabled, blocked: false, canRemove: true, kind: 'firefox', profileDir: path.join(root, p),
      });
    }
  }
  return out;
}

async function list() { return [...(await listChromium()), ...(await listFirefox())]; }

async function blockedList(b) {
  const r = await run('reg.exe', ['query', b.policy + '\\' + BLOCKLIST]);
  return r.ok ? parseRegQuery(r.stdout).filter((x) => /^\d+$/.test(x.name)) : [];
}

async function isRunning(exe) {
  const r = await run('tasklist.exe', ['/FI', 'IMAGENAME eq ' + exe, '/NH']);
  return r.stdout.toLowerCase().includes(exe.toLowerCase());
}

// Chromium: blokada rozszerzenia polityką – przeglądarka usuwa je przy następnym uruchomieniu.
async function blockChromium(browserId, id) {
  const b = BROWSERS.find((x) => x.id === browserId);
  if (!b || !b.policy || !/^[a-p]{32}$/.test(id)) return false;
  const cur = await blockedList(b);
  if (cur.some((x) => x.data.toLowerCase() === id)) return true;
  const used = new Set(cur.map((x) => parseInt(x.name, 10)));
  let n = 1; while (used.has(n)) n++;
  return regSet(b.policy + '\\' + BLOCKLIST, String(n), 'REG_SZ', id);
}

async function unblockChromium(browserId, id) {
  const b = BROWSERS.find((x) => x.id === browserId);
  if (!b || !b.policy) return false;
  let ok = true;
  for (const e of (await blockedList(b)).filter((x) => x.data.toLowerCase() === id)) ok = (await regDeleteValue(b.policy + '\\' + BLOCKLIST, e.name)) && ok;
  return ok;
}

// Firefox: usunięcie pliku .xpi z profilu (Firefox musi być zamknięty).
async function removeFirefox(profileDir, id) {
  if (await isRunning('firefox.exe')) return { ok: false, error: 'Zamknij Firefoksa i spróbuj ponownie.' };
  const root = path.join(ROAMING, 'Mozilla', 'Firefox', 'Profiles');
  if (path.dirname(profileDir) !== root || !/^[\w.@{}\-]+$/.test(id)) return { ok: false, error: 'Nieprawidłowy profil' };
  try { await fsp.unlink(path.join(profileDir, 'extensions', id + '.xpi')); return { ok: true }; } catch { return { ok: false, error: 'Nie udało się usunąć pliku dodatku.' }; }
}

async function remove(item) {
  if (item.kind === 'firefox') return removeFirefox(item.profileDir, item.id);
  const ok = await blockChromium(item.browser, item.id);
  return ok ? { ok: true, note: 'Dodatek zniknie po ponownym uruchomieniu przeglądarki.' } : { ok: false, error: 'Nie udało się zapisać blokady (to wymaga uprawnień administratora).' };
}

module.exports = { list, remove, unblockChromium, blockChromium, isRunning, BROWSERS, cmpVersion };
