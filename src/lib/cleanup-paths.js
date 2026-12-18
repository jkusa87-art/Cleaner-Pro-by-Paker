'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

function canonical(p) {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}
function samePath(a, b) { return canonical(a) === canonical(b); }
function below(p, root) {
  const rel = path.relative(canonical(root), canonical(p));
  return !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}
function isSafeDir(dir, allowWindowsRoot = false) {
  if (typeof dir !== 'string' || dir.length < 8 || dir.includes('\0')) return false;
  const windows = /^[a-z]:/i.test(dir);
  const api = windows ? path.win32 : path;
  if (!api.isAbsolute(dir) || /^[\\/]{2}/.test(dir)) return false;
  if (dir.slice(api.parse(dir).root.length).split(windows ? /[\\/]/ : /\//).some(s =>
    s === '.' || s === '..' || (windows && /[ .:]$|:/.test(s)))) return false;
  const n = api.normalize(dir).replace(/[\\/]$/, '');
  if (n === api.parse(dir).root.replace(/[\\/]$/, '')) return false;
  if (windows && /^[a-z]:\\(?:users(?:\\[^\\]+)?|program files(?: \(x86\))?)$/i.test(n)) return false;
  if (windows && !allowWindowsRoot && /^[a-z]:\\windows$/i.test(n)) return false;
  return true;
}
function sameId(a, b) { return a.dev === b.dev && a.ino === b.ino && a.ino !== 0n; }
async function safeStat(p, directory) {
  try {
    const s = await fs.lstat(p, { bigint: true });
    if (s.isSymbolicLink() || !s.ino || (directory ? !s.isDirectory() : !s.isFile() || s.nlink !== 1n)) return null;
    if (!samePath(await fs.realpath(p), p)) return null;
    return s;
  } catch { return null; }
}
async function chainFor(dir) {
  const paths = [];
  for (let p = path.resolve(dir); ; p = path.dirname(p)) {
    paths.unshift(p);
    if (p === path.dirname(p)) break;
  }
  const chain = [];
  for (const p of paths) {
    const stat = await safeStat(p, true);
    if (!stat) return null;
    chain.push({ p, stat });
  }
  return chain;
}
async function chainMatches(chain) {
  for (const { p, stat } of chain) {
    const now = await safeStat(p, true);
    if (!now || !sameId(now, stat)) return false;
  }
  return true;
}
async function collectPlan(targets) {
  const files = new Map(), dirs = new Map();
  let skipped = 0;
  async function walk(dir, chain, match, depth) {
    if (!(await chainMatches(chain))) { skipped++; return; }
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (match && !match.test(entry.name)) continue;
      const p = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) { skipped++; continue; }
      if (!match && entry.isDirectory()) {
        if (depth >= 25) { skipped++; continue; }
        const stat = await safeStat(p, true);
        if (!stat) { skipped++; continue; }
        const child = [...chain, { p, stat }];
        dirs.set(canonical(p), { p, chain: child });
        await walk(p, child, null, depth + 1);
      } else if (entry.isFile()) {
        const stat = await safeStat(p, false);
        if (!stat) { skipped++; continue; }
        files.set(canonical(p), { p, stat, chain });
      }
    }
  }
  for (const t of targets) {
    if (!isSafeDir(t.dir, t.allowWindowsRoot === true && !!t.match)) { skipped++; continue; }
    const dir = path.resolve(t.dir);
    const chain = await chainFor(dir);
    if (!chain) {
      // Nie raportuj nieistniejących katalogów zwykłych cache jako błędów.
      try { await fs.lstat(dir); skipped++; } catch (e) { if (e.code !== 'ENOENT') skipped++; }
      continue;
    }
    await walk(dir, chain, t.match, 0);
  }
  // Żaden katalog będący celem innej kategorii nie jest usuwany.
  for (const t of targets) dirs.delete(canonical(t.dir));
  return { files, dirs, skipped };
}
async function applyPlan(plan) {
  let freed = 0, deleted = 0, skipped = plan.skipped;
  for (const { p, chain, stat } of plan.files.values()) {
    try {
      if (!(await chainMatches(chain))) { skipped++; continue; }
      const now = await safeStat(p, false);
      if (!now || !sameId(stat, now) || now.size !== stat.size ||
          now.mtimeNs !== stat.mtimeNs || now.ctimeNs !== stat.ctimeNs) { skipped++; continue; }
      await fs.unlink(p);
      freed += Number(stat.size); deleted++;
    } catch { skipped++; }
  }
  // Tylko puste, wcześniej zaobserwowane katalogi, bez rekursywnego usuwania.
  for (const { p, chain } of [...plan.dirs.values()].sort((a, b) => b.chain.length - a.chain.length)) {
    try { if (await chainMatches(chain)) await fs.rmdir(p); } catch { /* zajęty lub niepusty */ }
  }
  return { freed, deleted, skipped };
}
async function collectFiles(targets) {
  const plan = await collectPlan(targets);
  return new Map([...plan.files.values()].map(({ p, stat }) => [p, Number(stat.size)]));
}
module.exports = { isSafeDir, samePath, below, collectPlan, applyPlan, collectFiles };
