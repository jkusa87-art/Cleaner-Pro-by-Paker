'use strict';
const fsp = require('fs').promises;
const path = require('path');
const { SYSTEM_ROOT, DATA_DIR, env } = require('./paths');
const { run } = require('./exec');
const { regSet, regDeleteValue, regGet } = require('./reg');

const HOSTS = path.join(SYSTEM_ROOT, 'System32', 'drivers', 'etc', 'hosts');
const BEGIN = '# >>> Cleaner Pro by Paker – blokada reklam >>>';
const END = '# <<< Cleaner Pro by Paker – blokada reklam <<<';
const LIST_URL = 'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext';
const MAX_DOMAINS = 12000;

// Mała lista awaryjna (gdy brak internetu).
const FALLBACK = ['doubleclick.net', 'googleadservices.com', 'googlesyndication.com', 'adservice.google.com', 'pagead2.googlesyndication.com', 'ads.youtube.com',
  'adnxs.com', 'adsrvr.org', 'advertising.com', 'taboola.com', 'outbrain.com', 'criteo.com', 'criteo.net', 'rubiconproject.com', 'pubmatic.com', 'openx.net',
  'scorecardresearch.com', 'quantserve.com', 'moatads.com', 'amazon-adsystem.com', 'media.net', 'ads.yahoo.com', 'adform.net', 'smartadserver.com',
  'zedo.com', 'yieldmo.com', 'casalemedia.com', 'adcolony.com', 'inmobi.com', 'mopub.com', 'ads.twitter.com', 'analytics.twitter.com', 'ads.linkedin.com',
  'adsymptotic.com', 'revcontent.com', 'mgid.com', 'popads.net', 'propellerads.com', 'exoclick.com', 'adskeeper.co.uk', 'telemetry.microsoft.com'];

const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

function parseHostsList(text) {
  const set = new Set();
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2 || !/^(127\.0\.0\.1|0\.0\.0\.0)$/.test(parts[0])) continue;
    const d = parts[1].toLowerCase();
    // nigdy nie blokujemy hosta lokalnego ani domen o kluczowym znaczeniu dla systemu
    if (DOMAIN.test(d) && !/(^|\.)(localhost|localdomain|microsoft\.com|windowsupdate\.com|github\.com|google\.com|googleapis\.com)$/.test(d) || d === 'telemetry.microsoft.com') set.add(d);
    if (set.size >= MAX_DOMAINS) break;
  }
  return [...set];
}

function stripBlock(content) {
  const re = new RegExp(escapeRe(BEGIN) + '[\\s\\S]*?' + escapeRe(END) + '\\r?\\n?', 'g');
  return content.replace(re, '').replace(/(\r?\n){3,}/g, '\r\n\r\n');
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildBlock(domains) {
  return [BEGIN, '# Wygenerowano: ' + new Date().toISOString(), ...domains.map((d) => '0.0.0.0 ' + d), END, ''].join('\r\n');
}

async function download() {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
    const res = await fetch(LIST_URL, { signal: ctl.signal }); clearTimeout(t);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const list = parseHostsList(await res.text());
    if (list.length > 500) return { domains: list, source: 'online' };
  } catch { /* przechodzimy na listę awaryjną */ }
  return { domains: FALLBACK, source: 'offline' };
}

async function hostsStatus() {
  try { const c = await fsp.readFile(HOSTS, 'utf8'); const m = new RegExp(escapeRe(BEGIN) + '([\\s\\S]*?)' + escapeRe(END)).exec(c); return { active: !!m, count: m ? (m[1].match(/^0\.0\.0\.0 /gm) || []).length : 0 }; }
  catch { return { active: false, count: 0 }; }
}

async function enableHosts() {
  const { domains, source } = await download();
  let cur = '';
  try { cur = await fsp.readFile(HOSTS, 'utf8'); } catch { /* brak pliku */ }
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const bk = path.join(DATA_DIR, 'hosts.original');
  try { await fsp.access(bk); } catch { await fsp.writeFile(bk, cur); }
  const next = stripBlock(cur).replace(/\s*$/, '\r\n') + '\r\n' + buildBlock(domains);
  try { await fsp.writeFile(HOSTS, next); } catch (e) { return { ok: false, error: 'Nie można zapisać pliku hosts (' + e.code + '). Uruchom program jako administrator i wyłącz ochronę pliku hosts w antywirusie.' }; }
  await run('ipconfig.exe', ['/flushdns']);
  return { ok: true, count: domains.length, source };
}

async function disableHosts() {
  try { const cur = await fsp.readFile(HOSTS, 'utf8'); await fsp.writeFile(HOSTS, stripBlock(cur)); } catch (e) { return { ok: false, error: 'Nie można zapisać pliku hosts (' + e.code + ').' }; }
  await run('ipconfig.exe', ['/flushdns']);
  return { ok: true };
}

// ---------- AdGuard AdBlocker przez zasady przeglądarek ----------
const BROWSER_POLICIES = [
  { id: 'chrome', name: 'Google Chrome', key: 'HKLM\\SOFTWARE\\Policies\\Google\\Chrome\\ExtensionInstallForcelist', value: 'bgnkhhnnamicmpeenaelnjfhikgbkllg;https://clients2.google.com/service/update2/crx', ext: 'AdGuard AdBlocker' },
  { id: 'edge', name: 'Microsoft Edge', key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge\\ExtensionInstallForcelist', value: 'pdffkfellgipmhklpdmokmckkkfcopbh;https://edge.microsoft.com/extensionwebstorebase/v1/crx', ext: 'AdGuard AdBlocker' },
];
const POLICY_NAME = '9902';
const OLD_POLICY_NAME = '9901'; // zasada z wcześniejszych wersji (uBlock Origin) – usuwana przy włączeniu AdGuarda
const FF_ID = 'adguardadblocker@adguard.com';
const FF_URL = 'https://addons.mozilla.org/firefox/downloads/latest/adguard-adblocker/latest.xpi';
const FF_OLD_ID = 'uBlock0@raymondhill.net';

function firefoxPolicyFile() {
  const pf = [env('ProgramFiles', 'C:\\Program Files'), env('ProgramFiles(x86)', 'C:\\Program Files (x86)')];
  return pf.map((p) => path.join(p, 'Mozilla Firefox'));
}
async function findFirefoxDir() {
  for (const d of firefoxPolicyFile()) { try { await fsp.access(path.join(d, 'firefox.exe')); return d; } catch { /* dalej */ } }
  return null;
}

async function extStatus() {
  const out = [];
  for (const b of BROWSER_POLICIES) out.push({ id: b.id, name: b.name, ext: b.ext, active: !!(await regGet(b.key, POLICY_NAME)) });
  const ff = await findFirefoxDir();
  if (ff) {
    let active = false;
    try { const j = JSON.parse(await fsp.readFile(path.join(ff, 'distribution', 'policies.json'), 'utf8')); active = !!(j.policies && j.policies.ExtensionSettings && j.policies.ExtensionSettings[FF_ID]); } catch { /* brak */ }
    out.push({ id: 'firefox', name: 'Mozilla Firefox', ext: 'AdGuard AdBlocker', active });
  }
  return out;
}

async function setExt(id, enable) {
  if (id === 'firefox') {
    const ff = await findFirefoxDir(); if (!ff) return false;
    const file = path.join(ff, 'distribution', 'policies.json');
    let j = { policies: {} };
    try { j = JSON.parse((await fsp.readFile(file, 'utf8')).replace(/^\uFEFF/, '')); } catch { /* nowy */ }
    j.policies = j.policies || {}; j.policies.ExtensionSettings = j.policies.ExtensionSettings || {};
    delete j.policies.ExtensionSettings[FF_OLD_ID];
    if (enable) j.policies.ExtensionSettings[FF_ID] = { installation_mode: 'normal_installed', install_url: FF_URL };
    else delete j.policies.ExtensionSettings[FF_ID];
    try { await fsp.mkdir(path.dirname(file), { recursive: true }); await fsp.writeFile(file, JSON.stringify(j, null, 2)); return true; } catch { return false; }
  }
  const b = BROWSER_POLICIES.find((x) => x.id === id);
  if (!b) return false;
  await regDeleteValue(b.key, OLD_POLICY_NAME);
  return enable ? regSet(b.key, POLICY_NAME, 'REG_SZ', b.value) : regDeleteValue(b.key, POLICY_NAME);
}

module.exports = { parseHostsList, stripBlock, buildBlock, hostsStatus, enableHosts, disableHosts, extStatus, setExt, BEGIN, END, FALLBACK };
