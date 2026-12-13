'use strict';
const { run } = require('./exec');

// Parsuje wynik `reg query <klucz> /v <nazwa>` lub `reg query <klucz>`.
function parseRegQuery(out) {
  const res = [];
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s{4}(.+?)\s{4}(REG_[A-Z_]+)\s{0,4}(.*)$/.exec(line);
    if (m) res.push({ name: m[1], type: m[2], data: m[3] });
  }
  return res;
}

async function regGet(key, name) {
  const r = await run('reg.exe', ['query', key, '/v', name]);
  if (!r.ok) return null;
  const v = parseRegQuery(r.stdout)[0];
  if (!v) return null;
  return { type: v.type, data: v.type === 'REG_DWORD' ? parseInt(v.data, 16) : v.data };
}

async function regSet(key, name, type, data) {
  const r = await run('reg.exe', ['add', key, '/v', name, '/t', type, '/d', String(data), '/f']);
  return r.ok;
}

async function regDeleteValue(key, name) {
  return (await run('reg.exe', ['delete', key, '/v', name, '/f'])).ok;
}

async function regDeleteKey(key) {
  return (await run('reg.exe', ['delete', key, '/f'])).ok;
}

async function regExport(key, file) {
  return (await run('reg.exe', ['export', key, file, '/y'])).ok;
}

async function regImport(file) {
  return (await run('reg.exe', ['import', file])).ok;
}

module.exports = { parseRegQuery, regGet, regSet, regDeleteValue, regDeleteKey, regExport, regImport };
