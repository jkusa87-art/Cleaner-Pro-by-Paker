'use strict';
// ---------- pomocnicze ----------
const call = (ch, arg) => window.api.call(ch, arg);
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
const fmt = (b) => { if (!b) return '0 B'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; const i = Math.min(4, Math.floor(Math.log(b) / Math.log(1024))); return (b / 1024 ** i).toFixed(i ? 1 : 0) + ' ' + u[i]; };
let toastT;
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 5500); }
const confirmBox = (message, title) => call('confirm', { message: T(message), title });
let working = 0;
function mascot(on) {
  working = Math.max(0, working + (on ? 1 : -1));
  const m = $('#mascot'); const img = $('#mascotImg');
  const active = working > 0;
  m.classList.toggle('work', active);
  const want = active ? 'img/witch-anim.webp' : 'img/mascot-idle.png';
  if (!img.src.endsWith(want)) img.src = want;
}
const busy = (btn, label, fn) => async () => {
  const old = btn.textContent; btn.disabled = true; btn.replaceChildren(h('span', { class: 'spin' }), label); mascot(true);
  try { await fn(); } catch (e) { toast('Błąd: ' + e.message, true); } finally { mascot(false); btn.disabled = false; btn.textContent = old; }
};
function button(text, cls, fn, label) { const b = h('button', { class: 'btn ' + (cls || '') }, text); b.addEventListener('click', busy(b, label || 'Pracuję…', () => fn(b))); return b; }
const check = (checked) => { const c = h('input', { type: 'checkbox' }); c.checked = !!checked; return c; };
function swtch(on, onChange) { const i = h('input', { type: 'checkbox' }); i.checked = on; i.addEventListener('change', () => onChange(i)); return h('label', { class: 'sw' }, i, h('i')); }
const grouped = (arr, key) => arr.reduce((m, x) => ((m[x[key]] = m[x[key]] || []).push(x), m), {});

// ---------- stan ----------
const S = { cats: [], scan: {}, regIssues: null, info: null };

const PAGES = [
  { id: 'home', icon: '◉', label: 'Stan systemu' },
  { id: 'senior', icon: '☕', label: 'Komputer dla seniora' },
  { id: 'assistant', icon: '✦', label: 'Asystent Paker' },
  { id: 'clean', icon: '🧹', label: 'Czyszczenie' },
  { id: 'registry', icon: '🗂', label: 'Rejestr' },
  { id: 'programs', icon: '📦', label: 'Programy' },
  { id: 'updates', icon: '⬆', label: 'Aktualizacje' },
  { id: 'startup', icon: '🚀', label: 'Autostart' },
  { id: 'browsers', icon: '🌐', label: 'Przeglądarki' },
  { id: 'ads', icon: '🛡', label: 'Blokada reklam' },
  { id: 'privacy', icon: '🔔', label: 'Powiadomienia i prywatność' },
  { id: 'debloat', icon: '✂', label: 'Debloat aplikacji' },
  { id: 'disks', icon: '💽', label: 'Sprzęt i szyfrowanie' },
];
function buildNav() {
  const nav = $('#nav');
  for (const p of PAGES) nav.append(h('button', { 'data-id': p.id, onclick: () => go(p.id) }, h('span', {}, p.icon), p.label));
}
let assistantVoiceCleanup=null, viewSerial=0;
async function go(id) {
  const serial=++viewSerial;
  assistantVoiceCleanup?.(); assistantVoiceCleanup=null;
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
  const v = $('#view'); v.replaceChildren(h('p', { class: 'sub' }, h('span', { class: 'spin' }), 'Ładowanie…'));
  try { const el = await RENDER[id](); if(serial===viewSerial)v.replaceChildren(el); } catch (e) { if(serial===viewSerial)v.replaceChildren(h('div', { class: 'empty' }, 'Błąd: ' + e.message)); }
}
const head = (t, s) => [h('h1', {}, t), h('p', { class: 'sub' }, s)];

// ---------- AKTUALIZACJE PROGRAMÓW ----------
async function renderUpdates() {
  const box = h('div', {}, ...head('Aktualizacje', 'Sprawdza, które z Twoich programów mają nowsze wersje, i aktualizuje zaznaczone. Używa wingeta, menedżera programów Microsoftu, który pobiera instalatory od producentów.'));
  const out = h('div', {}); let rows = [];
  const setRun = () => { runBtn.disabled = !rows.some((r) => r.cb.checked && !r.cb.disabled); };
  const scan = async () => {
    const r = await call('upd:list'); rows = []; out.replaceChildren();
    if (r.missing) out.append(h('div', { class: 'empty' }, 'Nie znaleziono wingeta. Zainstaluj lub zaktualizuj „Instalator aplikacji” w Sklepie Microsoft i spróbuj ponownie.'));
    else if (r.error) out.append(h('div', { class: 'empty' }, 'Nie udało się sprawdzić aktualizacji. Sprawdź połączenie z internetem i spróbuj ponownie.'));
    else if (!r.items.length) out.append(h('div', { class: 'empty' }, '✓ Wszystkie programy są aktualne.'));
    else {
      const card = h('div', { class: 'list' });
      for (const it of r.items) {
        const cb = check(true); const st = h('span', { class: 'tag' }, h('span', { 'data-notr': '' }, it.version + ' → ' + it.available));
        rows.push({ it, cb, st }); card.append(h('label', { class: 'item' }, cb, h('div', { class: 't' }, h('b', { 'data-notr': '' }, it.name), h('small', { 'data-notr': '' }, it.id)), st));
      }
      out.append(h('div', { class: 'grp' }, 'Dostępne aktualizacje: ' + r.items.length), card);
    }
    setTimeout(setRun, 0);
  };
  const runBtn = button('Aktualizuj zaznaczone', 'pri', async () => {
    const todo = rows.filter((r) => r.cb.checked && !r.cb.disabled); if (!todo.length) return;
    if (!(await confirmBox(T('Zaktualizować zaznaczone programy? Najpierw zapisz pracę i zamknij je. Instalując nowe wersje, akceptujesz licencje ich producentów.')))) return;
    for (const r of rows) r.cb.disabled = true; for (const r of todo) r.st.textContent = 'czeka';
    let good = 0;
    for (const r of todo) { // po kolei: instalator Windows i tak nie wpuszcza dwóch naraz
      r.st.replaceChildren(h('span', { class: 'spin' }), 'Aktualizuję…');
      try { const x = await call('upd:run', r.it.id); r.done = x.ok; if (x.ok) good++; r.st.className = 'tag ' + (x.ok ? 'g' : 'w'); r.st.textContent = x.ok ? (x.reboot ? '✓ po ponownym uruchomieniu' : '✓ zaktualizowano') : 'nie udało się (' + (typeof x.code === 'number' ? '0x' + (x.code >>> 0).toString(16) : x.code) + ')'; }
      catch (e) { r.st.className = 'tag w'; r.st.textContent = 'nie udało się (' + e.message + ')'; }
    }
    for (const r of rows) { r.cb.disabled = !!r.done; if (r.done) r.cb.checked = false; }
    setTimeout(setRun, 0); toast('Zaktualizowano: ' + good + ' z ' + todo.length + '.', good < todo.length);
  }, 'Aktualizuję…');
  runBtn.disabled = true; out.addEventListener('change', setRun);
  box.append(h('div', { class: 'row' }, button('Sprawdź aktualizacje', '', scan, 'Sprawdzam…'), runBtn), h('div', { style: 'height:12px' }), out);
  return box;
}

// ---------- STAN SYSTEMU ----------
async function renderHome() {
  const i = S.info;
  const box = h('div', {}, ...head('Stan systemu', 'Szybka analiza: śmieci, rejestr i autostart w jednym kliknięciu.'));
  const diskUsed = i.diskTotal ? (1 - i.diskFree / i.diskTotal) * 100 : 0;
  box.append(h('div', { class: 'cards' },
    h('div', { class: 'stat' }, h('b', {}, i.os), h('span', {}, i.host)),
    h('div', { class: 'stat' }, h('b', {}, fmt(i.ramTotal - i.ramFree) + ' / ' + fmt(i.ramTotal)), h('span', {}, 'RAM w użyciu')),
    h('div', { class: 'stat' }, h('b', {}, fmt(i.diskFree) + ' wolne'), h('span', {}, 'Dysk systemowy z ' + fmt(i.diskTotal)), h('div', { class: 'bar' }, h('i', { style: 'width:' + diskUsed.toFixed(0) + '%' })))));
  const out = h('div', {});
  const btn = button('Analizuj komputer', 'pri', async () => {
    out.replaceChildren();
    const ids = S.cats.filter((c) => c.def).map((c) => c.id);
    const [scan, issues, st] = await Promise.all([call('clean:scan', ids), call('reg:scan'), call('startup:list')]);
    S.scan = Object.assign(S.scan, Object.fromEntries(scan.map((s) => [s.id, s])));
    S.regIssues = issues;
    const total = scan.reduce((a, s) => a + s.bytes, 0);
    out.append(h('div', { class: 'cards' },
      h('div', { class: 'stat' }, h('b', {}, fmt(total)), h('span', {}, 'do odzyskania (domyślne kategorie)')),
      h('div', { class: 'stat' }, h('b', {}, issues.length), h('span', {}, 'problemów w rejestrze')),
      h('div', { class: 'stat' }, h('b', {}, st.filter((x) => x.enabled).length), h('span', {}, 'programów w autostarcie'))),
      h('div', { class: 'row' }, button('Przejdź do czyszczenia', '', () => go('clean')), button('Przejdź do rejestru', '', () => go('registry')), button('Przejdź do autostartu', '', () => go('startup'))));
  }, 'Analizuję…');
  const note = h('div', {});
  call('bl:status').then((st) => { // ludzie często nie wiedzą, że Windows zaszyfrował im dysk
    const v = st.items.find((x) => ['on', 'waiting', 'encrypting'].includes(x.state)); if (!v) return;
    note.append(h('div', { class: 'card row' }, h('div', { class: 'grow', 'data-notr': '' }, T('Dysk {0} jest zaszyfrowany BitLockerem. Sprawdź, czy masz klucz odzyskiwania.', v.drive)), button('Sprawdź klucz', 'sm', () => go('disks'))));
  }).catch(() => {});
  box.append(note, btn, h('div', { style: 'height:16px' }), out);
  return box;
}

// ---------- CZYSZCZENIE ----------
async function renderClean() {
  const box = h('div', {}, ...head('Czyszczenie', 'Zaznacz, co usunąć. Pliki zajęte przez działające programy zostaną pominięte.'));
  const checks = new Map(); const sizeEls = new Map();
  const list = h('div', {});
  for (const [g, cats] of Object.entries(grouped(S.cats, 'group'))) {
    list.append(h('div', { class: 'grp' }, g));
    const card = h('div', { class: 'list' });
    for (const c of cats) {
      const cb = check(c.def); checks.set(c.id, cb);
      const sz = h('span', { class: 'size' }, S.scan[c.id] ? fmt(S.scan[c.id].bytes) : '—'); sizeEls.set(c.id, sz);
      card.append(h('label', { class: 'item' }, cb, h('div', { class: 't' }, h('b', {}, c.name), h('small', {}, c.desc)), sz));
    }
    list.append(card);
  }
  const selected = () => [...checks].filter(([, c]) => c.checked).map(([id]) => id);
  const total = h('span', { class: 'tag g' }, '');
  const upd = () => { total.textContent = 'Zaznaczone: ' + fmt(selected().reduce((a, id) => a + ((S.scan[id] || {}).bytes || 0), 0)); };
  const scanBtn = button('Analizuj', '', async () => {
    const res = await call('clean:scan', selected());
    for (const r of res) { S.scan[r.id] = r; sizeEls.get(r.id).textContent = fmt(r.bytes) + (r.count ? ' · ' + r.count + ' plików' : ''); }
    upd();
  }, 'Analizuję…');
  const cleanBtn = button('Wyczyść', 'pri', async () => {
    const ids = selected(); if (!ids.length) return toast('Nic nie zaznaczono.');
    const res = await call('clean:run', ids);
    if (!res.length) return;
    const freed = res.reduce((a, r) => a + r.freed, 0); const skipped = res.reduce((a, r) => a + r.skipped, 0);
    for (const r of res) { sizeEls.get(r.id).textContent = '✓ ' + fmt(r.freed); S.scan[r.id] = { id: r.id, bytes: 0, count: 0 }; }
    toast('Zwolniono ' + fmt(freed) + (skipped ? ' (pominięto ' + skipped + ' plików lub katalogów zajętych albo niespełniających warunków bezpieczeństwa)' : '') + '.');
  }, 'Czyszczę…');
  const sel = h('button', { class: 'btn sm', onclick: () => { const all = [...checks.values()].every((c) => c.checked); checks.forEach((c) => (c.checked = !all)); upd(); } }, 'Zaznacz / odznacz wszystko');
  box.append(h('div', { class: 'row' }, scanBtn, cleanBtn, sel, h('span', { class: 'grow' }), total), list);
  box.addEventListener('change', upd); upd();
  return box;
}

// ---------- REJESTR ----------
async function renderRegistry() {
  const box = h('div', {}, ...head('Rejestr', 'Wyszukuje martwe wpisy. Przed każdą naprawą tworzona jest kopia zapasowa (.reg), którą można przywrócić.'));
  const out = h('div', {}); const checks = new Map();
  const show = (issues) => {
    out.replaceChildren(); checks.clear();
    if (!issues.length) { out.append(h('div', { class: 'empty' }, '✓ Nie znaleziono problemów.')); return; }
    for (const [g, arr] of Object.entries(grouped(issues, 'label'))) {
      out.append(h('div', { class: 'grp', 'data-notr': '' }, T(g) + ' (' + arr.length + ')'));
      const card = h('div', { class: 'list' });
      for (const i of arr) { const cb = check(true); checks.set(i.id, [cb, i]); card.append(h('label', { class: 'item' }, cb, h('div', { class: 't' }, h('b', {}, i.detail || i.key), h('small', {}, i.key + (i.name ? ' → ' + i.name : ''))))); }
      out.append(card);
    }
  };
  const scanBtn = button('Skanuj w poszukiwaniu problemów', '', async () => { const r = await call('reg:scan'); S.regIssues = r; show(r); }, 'Skanuję rejestr…');
  const fixBtn = button('Napraw zaznaczone', 'pri', async () => {
    const sel = [...checks.values()].filter(([c]) => c.checked).map(([, i]) => i);
    if (!sel.length) return toast('Nic nie zaznaczono.');
    if (!(await confirmBox('Naprawić ' + sel.length + ' wpisów? Kopia zapasowa zostanie utworzona automatycznie.'))) return;
    const r = await call('reg:fix', sel);
    toast('Naprawiono: ' + r.fixed + (r.failed ? ', nieudane: ' + r.failed : '') + '. Kopia: ' + r.backup);
    const left = (S.regIssues || []).filter((i) => !sel.some((s) => s.id === i.id)); S.regIssues = left; show(left); loadBackups();
  }, 'Naprawiam…');
  const bk = h('div', {});
  async function loadBackups() {
    const list = await call('reg:backups'); bk.replaceChildren(h('div', { class: 'grp' }, 'Kopie zapasowe rejestru'));
    if (!list.length) { bk.append(h('div', { class: 'empty' }, 'Brak kopii.')); return; }
    const card = h('div', { class: 'list' });
    for (const b of list) card.append(h('div', { class: 'item' }, h('div', { class: 't' }, h('b', {}, new Date(b.created).toLocaleString(window.PakerI18n.lang)), h('small', {}, b.count + ' wpisów')),
      button('Przywróć', 'sm', async () => { if (!(await confirmBox('Przywrócić tę kopię rejestru?'))) return; const r = await call('reg:restore', b.id); toast(r.ok ? 'Przywrócono.' : 'Przywrócono częściowo: ' + r.imported + '/' + r.total, !r.ok); }, '…')));
    bk.append(card);
  }
  box.append(h('div', { class: 'row' }, scanBtn, fixBtn), out, bk);
  if (S.regIssues) show(S.regIssues); loadBackups();
  return box;
}

// ---------- PROGRAMY ----------
function agoText(days) {
  if (days < 1) return T('dziś');
  if (days === 1) return T('wczoraj');
  if (days < 31) return T('{0} dni temu', days);
  const m = Math.floor(days / 30);
  if (m < 12) return T('{0} mies. temu', m);
  const y = Math.floor(days / 365); return T(y === 1 ? '{0} rok temu' : y < 5 ? '{0} lata temu' : '{0} lat temu', y);
}
// Opis użycia programu. „Rzadko używany” = ostatnie uruchomienie 90+ dni temu lub brak śladów w programie zainstalowanym od 6+ miesięcy.
function usageLine(x) {
  if (!x) return h('span', { class: 'use' }, 'sprawdzam użycie…');
  if (x.status === 'ok') return h('span', { class: 'use ok', 'data-notr': '' }, T('Ostatnio używany: {0}', agoText(x.days)));
  if (x.status === 'stale' || x.status === 'old') return h('span', { class: 'use warn', 'data-notr': '' }, T('Ostatnio używany: {0}', agoText(x.days)) + ' – ' + T('rozważ usunięcie'));
  if (x.status === 'nodata') return h('span', { class: 'use warn' }, 'Brak śladów użycia od dawna – możliwe, że nieużywany');
  return h('span', { class: 'use' }, 'Brak danych o użyciu');
}
const RARE = (x) => !!x && (x.status === 'stale' || x.status === 'old' || x.status === 'nodata');

async function renderPrograms() {
  const box = h('div', {}, ...head('Programy', 'Odinstaluj programy zainstalowane w systemie. Przy każdym widać, kiedy ostatnio go uruchomiono (na podstawie śladów Windows: Prefetch i UserAssist – to przybliżenie, nie pewnik).'));
  const progs = await call('prog:list'); const list = h('div', { class: 'list' });
  let extras = {}; let rareOnly = false; let q = '';
  // Po uruchomieniu deinstalatora pilnujemy wpisu w rejestrze: gdy zniknie, program znika z listy (bez ręcznego odświeżania).
  const pending = new Map(); let timer = null; let checking = false;
  const check = async () => {
    if (checking) return; checking = true;
    try {
      if (!box.isConnected || !pending.size) { clearInterval(timer); timer = null; if (!box.isConnected) window.removeEventListener('focus', check); return; }
      const still = new Set(await call('prog:present', [...pending.keys()]));
      let changed = false;
      for (const [key, name] of [...pending]) {
        if (still.has(key)) continue;
        pending.delete(key); changed = true;
        const i = progs.findIndex((x) => x.key === key); if (i >= 0) progs.splice(i, 1);
        toast('Odinstalowano: ' + name);
      }
      if (changed) { count.textContent = progs.length + ' programów'; draw(); }
      if (!pending.size) { clearInterval(timer); timer = null; }
    } catch { /* spróbujemy przy następnym sprawdzeniu */ } finally { checking = false; }
  };
  const watch = (p) => { pending.set(p.key, p.name); if (!timer) timer = setInterval(check, 3000); };
  window.addEventListener('focus', check);
  const draw = () => {
    list.replaceChildren();
    const f = progs.filter((p) => (p.name + p.publisher).toLowerCase().includes(q.toLowerCase()) && (!rareOnly || RARE(extras[p.key])));
    if (rareOnly) f.sort((a, b) => (extras[b.key].days ?? 9999) - (extras[a.key].days ?? 9999));
    if (!f.length) list.append(h('div', { class: 'empty' }, rareOnly ? 'Brak rzadko używanych programów.' : 'Brak wyników.'));
    for (const p of f) {
      const x = extras[p.key];
      const ico = x && x.icon ? h('img', { class: 'pico', src: x.icon, alt: '' }) : h('span', { class: 'pico ph' }, (p.name[0] || '?').toUpperCase());
      list.append(h('div', { class: 'item' }, ico, h('div', { class: 't' }, h('b', {}, p.name), h('small', {}, [p.publisher, p.version, p.date].filter(Boolean).join(' · ')), usageLine(x)),
        h('span', { class: 'size' }, p.sizeKB ? fmt(p.sizeKB * 1024) : ''),
        button('Odinstaluj', 'sm', async () => { if (!(await confirmBox('Odinstalować „' + p.name + '”?'))) return; const r = await call('prog:uninstall', { key: p.key, silent: false }); if (r.ok) watch(p); toast(r.ok ? 'Uruchomiono deinstalator – lista odświeży się sama po jego zakończeniu.' : r.error, !r.ok); }, '…'),
        p.hasQuiet ? button('Cicho', 'sm', async () => { if (!(await confirmBox('Odinstalować „' + p.name + '” w trybie cichym?'))) return; const r = await call('prog:uninstall', { key: p.key, silent: true }); if (r.ok) watch(p); toast(r.ok ? 'Uruchomiono – lista odświeży się sama po zakończeniu.' : r.error, !r.ok); }, '…') : null,
        button('Usuń wpis', 'sm danger', async () => { if (!(await confirmBox('Usunąć TYLKO wpis „' + p.name + '” z listy (program zostanie na dysku)? Użyj, gdy deinstalator nie działa.'))) return; const ok = await call('prog:forget', p.key); toast(ok ? 'Wpis usunięty (kopia w kopiach rejestru).' : 'Nie udało się.', !ok); if (ok) go('programs'); }, '…')));
    }
  };
  const search = h('input', { type: 'search', placeholder: 'Szukaj programu…' }); search.addEventListener('input', () => { q = search.value; draw(); });
  const rareBtn = button('Rzadko używane', 'sm', async () => { rareOnly = !rareOnly; rareBtn.classList.toggle('on', rareOnly); draw(); });
  const count = h('span', { class: 'tag' }, progs.length + ' programów');
  box.append(h('div', { class: 'row' }, search, count, rareBtn, h('span', { class: 'grow' }), button('Odśwież', 'sm', async () => go('programs'))), h('div', { style: 'height:12px' }), list);
  draw();
  // ikony i ostatnie użycie dochodzą po chwili – lista jest od razu użyteczna
  call('prog:extras', progs.map((p) => ({ key: p.key, icon: p.icon, location: p.location, date: p.date }))).then((r) => {
    extras = r || {}; const n = progs.filter((p) => RARE(extras[p.key])).length;
    count.textContent = progs.length + ' programów' + (n ? ' · ' + n + ' rzadko używanych' : ''); draw();
  }).catch(() => { extras = {}; draw(); });
  return box;
}

// ---------- AUTOSTART ----------
const START_TABS = [
  { id: 'apps', label: 'Programy', desc: 'Programy uruchamiane razem z Windows. Im mniej, tym szybszy start komputera.' },
  { id: 'tasks', label: 'Zaplanowane zadania', desc: 'Zadania, które programy uruchamiają same o określonej porze, na przykład żeby szukać aktualizacji.' },
  { id: 'services', label: 'Usługi', desc: 'Części programów działające w tle, także bez otwartego okna. Wyłączenie zadziała po restarcie komputera.' },
  { id: 'context', label: 'Menu kontekstowe', desc: 'Pozycje, które programy dodały do menu pod prawym przyciskiem myszy. Zmianę widać po ponownym zalogowaniu.' },
];
let startTab = 'apps';
async function renderStartup() {
  const box = h('div', {}, ...head('Autostart', 'Wyłączenie można zawsze cofnąć tym samym przełącznikiem. Elementów Windows tu nie ma, żeby nie wyłączyć niczego ważnego.'));
  const tabs = h('div', { class: 'tabs', role: 'tablist' }), info = h('p', { class: 'sub' }), body = h('div', {}), lists = {}, heads = {};
  const load = (id) => (lists[id] = lists[id] || (id === 'apps' ? call('startup:list').then((l) => l.filter((i) => i.source !== 'task')) : call('startup:part', id)));
  const row = (it) => {
    const who = h('span', { class: 'who', 'data-who': it.id }, it.publisher || '');
    return h('div', { class: 'item' }, h('span', { class: 'pico ph', 'data-sid': it.id }, (it.name[0] || '?').toUpperCase()),
      h('div', { class: 't' }, h('b', {}, it.name + ' ', it.note === 'manual' ? h('span', { class: 'tag' }, 'na żądanie') : null, ' ', it.running ? h('span', { class: 'tag' }, 'działa') : null), who, h('small', { title: it.command }, it.command)),
      swtch(it.enabled, async (i) => {
        i.disabled = true;
        try { if (!(await call('startup:toggle', { id: it.id, enabled: i.checked }))) throw new Error('Nie udało się (wymagane uprawnienia administratora?)'); it.enabled = i.checked; } catch (e) { i.checked = !i.checked; toast(e.message, true); } finally { i.disabled = false; }
      }),
      ['uwp', 'svc', 'ctx'].includes(it.source) ? null : button('Usuń', 'sm danger', async () => { if (!(await confirmBox('Trwale usunąć „' + it.name + '” z autostartu?'))) return; const ok = await call('startup:remove', it.id); toast(ok ? 'Usunięto.' : 'Nie udało się.', !ok); if (ok) go('startup'); }, '…'));
  };
  async function open(id) {
    startTab = id; for (const t of START_TABS) { heads[t.id].classList.toggle('on', t.id === id); heads[t.id].setAttribute('aria-selected', String(t.id === id)); }
    info.textContent = START_TABS.find((t) => t.id === id).desc; body.replaceChildren(h('div', { class: 'empty' }, h('span', { class: 'spin' }), 'Wczytuję…'));
    let items; try { items = await load(id); } catch (e) { delete lists[id]; if (startTab === id) body.replaceChildren(h('div', { class: 'empty' }, 'Błąd: ' + e.message)); return; }
    if (startTab !== id) return;
    const list = h('div', { class: 'list startlist' }, items.length ? items.map(row) : h('div', { class: 'empty' }, 'Brak elementów.')); body.replaceChildren(list);
    // ikony i wydawcy dochodzą po chwili – lista jest od razu użyteczna
    const ask = items.map((i) => ({ id: i.id, command: i.command }));
    call('startup:icons', ask).then((map) => { for (const el of list.querySelectorAll('[data-sid]')) { const src = (map || {})[el.getAttribute('data-sid')]; if (src) el.replaceWith(h('img', { class: 'pico', src, alt: '' })); } }).catch(() => {});
    if (id === 'apps') call('startup:publishers', ask).then((map) => { for (const el of list.querySelectorAll('[data-who]')) el.textContent = (map || {})[el.getAttribute('data-who')] || ''; }).catch(() => {});
  }
  for (const t of START_TABS) { const n = h('span', { class: 'cnt' }); heads[t.id] = h('button', { type: 'button', role: 'tab', onclick: () => open(t.id) }, h('span', {}, t.label), n); tabs.append(heads[t.id]); load(t.id).then((l) => { n.textContent = l.length; }).catch(() => {}); }
  box.append(tabs, info, body); open(startTab);
  return box;
}

// ---------- PRZEGLĄDARKI ----------
async function renderBrowsers() {
  const box = h('div', {}, ...head('Dodatki przeglądarek', 'Chrome, Edge, Brave, Vivaldi, Opera i Firefox. Usuwanie w przeglądarkach Chromium działa przez blokadę zasadą – dodatek zniknie po restarcie przeglądarki.'));
  const exts = await call('br:list'); const list = h('div', {});
  if (!exts.length) list.append(h('div', { class: 'empty' }, 'Nie znaleziono dodatków.'));
  for (const [g, arr] of Object.entries(grouped(exts, 'browserName'))) {
    list.append(h('div', { class: 'grp' }, g)); const card = h('div', { class: 'list' });
    for (const e of arr) card.append(h('div', { class: 'item' }, h('div', { class: 't' }, h('b', {}, e.name + ' ', h('span', { class: 'tag' }, 'v' + e.version), ' ', e.blocked ? h('span', { class: 'tag w' }, 'zablokowany – zniknie po restarcie') : e.enabled ? null : h('span', { class: 'tag' }, 'wyłączony')), h('small', {}, (e.description || e.id) + ' · profil: ' + e.profile)),
      e.blocked ? button('Odblokuj', 'sm', async () => { await call('br:unblock', { browser: e.browser, id: e.id }); go('browsers'); }, '…')
        : e.canRemove ? button('Usuń', 'sm danger', async () => { if (!(await confirmBox('Usunąć dodatek „' + e.name + '”?'))) return; const r = await call('br:remove', e); toast(r.ok ? (r.note || 'Usunięto.') : r.error, !r.ok); if (r.ok) go('browsers'); }, '…')
          : h('span', { class: 'tag' }, 'usuń w przeglądarce')));
    list.append(card);
  }
  box.append(list); return box;
}

// ---------- REKLAMY ----------
async function renderAds() {
  const box = h('div', {}, ...head('Blokada reklam', 'Dwie warstwy: lista blokad w pliku hosts (cały system) oraz AdGuard AdBlocker instalowany w przeglądarkach.'));
  const st = await call('ads:status');
  box.append(h('div', { class: 'card' }, h('div', { class: 'row' },
    h('div', { class: 'grow' }, h('b', {}, 'Blokada reklam i śledzenia w całym systemie (plik hosts)'), h('div', { class: 'sub', style: 'margin:4px 0 0' }, 'Blokuje domeny reklamowe we wszystkich przeglądarkach i aplikacjach. Nie usuwa reklam YouTube.', ' ', st.hosts.active ? h('span', {}, 'Aktywna: ' + st.hosts.count + ' domen.') : null)),
    swtch(st.hosts.active, async (i) => { try { const r = await call('ads:hosts', i.checked); if (!r.ok) throw new Error(r.error); toast(i.checked ? 'Włączono (' + r.count + ' domen, lista ' + (r.source === 'online' ? 'aktualna z internetu' : 'awaryjna offline') + ').' : 'Wyłączono.'); go('ads'); } catch (e) { i.checked = !i.checked; toast(e.message, true); } }))));
  const c = h('div', { class: 'card' }, h('b', {}, 'Blokery reklam w przeglądarkach'), h('p', { class: 'sub', style: 'margin:4px 0 8px' }, 'Instalowane zasadą przeglądarki (z oficjalnych sklepów). Chrome, Edge i Firefox dostają AdGuard AdBlocker. Brave ma wbudowane blokowanie (Shields).'));
  for (const e of st.ext) c.append(h('div', { class: 'item' }, h('div', { class: 't' }, h('b', {}, e.name), h('small', {}, e.ext)), swtch(e.active, async (i) => { const ok = await call('ads:ext', { id: e.id, enable: i.checked }); if (!ok) { i.checked = !i.checked; toast('Nie udało się (uprawnienia administratora?)', true); } else toast(i.checked ? 'Dodatek pojawi się po restarcie przeglądarki.' : 'Zasada usunięta (dodatek odinstaluj ręcznie, jeśli chcesz).'); })));
  box.append(c); return box;
}

// ---------- POWIADOMIENIA I PRYWATNOŚĆ ----------
async function renderPrivacy() {
  const box = h('div', {}, ...head('Powiadomienia i prywatność', 'Każde ustawienie można cofnąć – program zapamiętuje poprzednie wartości.'));
  const tw = await call('tweaks:list');
  box.append(h('div', { class: 'row' }, button('Utwórz punkt przywracania', '', async () => { const ok = await call('restore-point'); toast(ok ? 'Punkt przywracania utworzony.' : 'Nie udało się (Windows pozwala na jeden punkt na 24 h; sprawdź też, czy włączona jest Ochrona systemu).', !ok); }, 'Tworzę…')));
  for (const [g, arr] of Object.entries(grouped(tw.filter((t) => t.group !== BL_GROUP), 'group'))) {
    box.append(h('div', { class: 'grp' }, g)); const card = h('div', { class: 'list' });
    for (const t of arr) card.append(h('div', { class: 'item' }, swtch(t.applied, async (i) => { try { const ok = await call(i.checked ? 'tweaks:apply' : 'tweaks:revert', t.id); if (!ok) throw new Error('Zmiana nie powiodła się'); toast(T(i.checked ? 'Zastosowano: {0}' : 'Cofnięto: {0}', T(t.name))); } catch (e) { i.checked = !i.checked; toast(e.message, true); } }),
      h('div', { class: 't' }, h('b', {}, t.name), h('small', {}, t.desc)), t.admin ? h('span', { class: 'tag w' }, 'admin') : null));
    box.append(card);
  }
  return box;
}

// ---------- SPRZĘT I SZYFROWANIE ----------
const BL_GROUP = 'Szyfrowanie BitLocker';
const BL_STATE = {
  off: ['', 'Nie jest zaszyfrowany'], on: ['w', 'Zaszyfrowany'], waiting: ['w', 'Zaszyfrowany, ochrona jeszcze niewłączona'],
  encrypting: ['w', 'Trwa szyfrowanie: {0}%'], decrypting: ['g', 'Trwa odszyfrowywanie, zostało {0}%'],
  locked: ['w', 'Zablokowany. Odblokuj go w Eksploratorze plików kluczem odzyskiwania.'], unknown: ['', 'Nie udało się odczytać stanu'],
};
const UP_GAIN = ['Bez zysku', 'Mały zysk', 'Średni zysk', 'Duży zysk'];
// Zysk to typowe wartości dla takich części, nie pomiar tego komputera (jest o tym uwaga na stronie).
function upgradeText(a, hw) {
  const ramGain = a.why === 'low' ? T('Przeglądarka z wieloma kartami i kilka programów naraz przestaną zacinać komputer. Celuj w co najmniej 8 GB.') : T('Teraz zajęte jest {0}% pamięci. Zysk zobaczysz, gdy pracujesz w kilku dużych programach naraz.', hw.ramUsed);
  return {
    hdd: () => [T('Wymień dysk HDD na SSD'), T('W laptopie zwykle pasuje SSD SATA 2,5 cala. W nowszych komputerach sprawdź też złącze M.2.'), T('Windows zwykle startuje w 15–30 sekund zamiast 1–3 minut. Duże pliki czytają się około 5 razy szybciej.')],
    emmc: () => [T('Dołóż dysk SSD, jeśli jest wolne złącze'), T('Pamięć eMMC jest zwykle wlutowana. Część laptopów ma jednak wolne złącze M.2 albo miejsce na dysk 2,5 cala.'), T('Windows i programy uruchomią się wyraźnie szybciej. Duże pliki czytają się zwykle około 2 razy szybciej.')],
    'ram-add': () => [T('Dołóż pamięć RAM'), T('Wolne gniazda według BIOS-u: {0}. Pasujący typ: {1}.', a.free, a.module), ramGain],
    'ram-swap': () => [T('Wymień moduły RAM na większe'), T('Nie widać wolnego gniazda. Pasujący typ: {0}.', a.module), ramGain],
    'ram-fixed': () => [T('Pamięci RAM raczej nie da się dołożyć'), T('Wygląda na wlutowaną w płytę główną.'), T('Pomoże wyłączenie zbędnych programów w autostarcie.')],
    'ram-max': () => [T('Pamięci RAM nie da się zwiększyć'), T('Według BIOS-u komputer ma już maksymalną ilość pamięci.'), T('Pomoże wyłączenie zbędnych programów w autostarcie.')],
    space: () => [T('Wymień dysk na większy'), T('Na dysku systemowym zostało tylko {0}. Najpierw spróbuj zakładki Czyszczenie.', fmt(hw.diskFree)), T('Aktualizacje Windows przestaną się wywracać z braku miejsca. Samej szybkości przybędzie niewiele.')],
    sata: () => [T('Dysku SSD SATA nie warto wymieniać na NVMe'), T('Szybszy dysk ma sens głównie przy kopiowaniu i montażu dużych plików.'), T('Na co dzień prawie nie zobaczysz różnicy.')],
  }[a.id]();
}
async function renderDisks() {
  const box = h('div', {}, ...head('Sprzęt i szyfrowanie', 'Co masz w środku, co warto dołożyć lub wymienić i czy Windows zaszyfrował dysk.'));
  const [hw, bl, tw] = await Promise.all([call('hw:info'), call('bl:status'), call('tweaks:list')]);
  const dl = hw.disks; const mem = hw.mem; const card = h('div', { class: 'list' });
  for (const d of dl) card.append(h('div', { class: 'item' }, h('div', { class: 't' }, h('b', { 'data-notr': '' }, d.name),
    h('small', { 'data-notr': '' }, [fmt(d.size), d.external ? 'USB' : '', d.driver ? T('Sterownik Windows: {0}', d.driver) : ''].filter(Boolean).join(' · ')),
    d.problem ? h('span', { class: 'use warn' }, 'Windows zgłasza problem z tym dyskiem. Zrób kopię danych.') : null),
    d.system ? h('span', { class: 'tag g' }, 'Dysk systemowy') : null, d.kind ? h('span', { class: 'tag', 'data-notr': '' }, d.kind) : h('span', { class: 'tag' }, 'Nieznany typ')));
  if (!dl.length) card.append(h('div', { class: 'empty' }, 'Brak danych'));
  const gb = (b) => Math.round(b / 1024 ** 3) + ' GB';
  const ram = h('div', { class: 'item' }, h('div', { class: 't' }, h('b', { 'data-notr': '' }, 'RAM ' + (mem.total ? gb(mem.total) : fmt(S.info.ramTotal))),
    h('span', { class: 'use', 'data-notr': '' }, mem.modules.map((m) => [gb(m.size), m.form, m.type, m.speed || ''].filter(Boolean).join(' ')).join(' + ')),
    h('span', { class: 'use', 'data-notr': '' }, [T('Zajęte teraz: {0}%', hw.ramUsed), mem.slots ? T('Gniazda zajęte: {0} z {1}', mem.modules.length, mem.slots) : '', mem.max ? T('Maksimum według BIOS-u: {0}', gb(mem.max)) : ''].filter(Boolean).join(' · '))));
  card.append(ram);
  const tips = h('div', { class: 'list' });
  for (const a of hw.advice) {
    const [title, how, gain] = upgradeText(a, hw);
    tips.append(h('div', { class: 'item' }, h('div', { class: 't' }, h('b', { 'data-notr': '' }, title), h('span', { class: 'use', 'data-notr': '' }, how), h('span', { class: 'use' + (a.gain ? ' ok' : ''), 'data-notr': '' }, gain)), h('span', { class: 'tag' + (a.gain > 1 ? ' g' : '') }, UP_GAIN[a.gain])));
  }
  if (!hw.advice.length) tips.append(h('div', { class: 'empty' }, 'Nie widać części, której wymiana dałaby wyraźny zysk.'));
  const vols = h('div', { class: 'list' }); const shown = new Map();

  const keyFile = (drive, ks) => [T('Klucz odzyskiwania dysku {0}', drive), T('Komputer: {0}', S.info.host), '', ...ks.flatMap((k) => [T('Identyfikator klucza: {0}', k.id), k.key, '']), T('Nie trzymaj klucza tylko na tym komputerze. Wydrukuj go albo zapisz na pendrivie.'), ''].join('\n');
  const getKeys = async (drive) => { const ks = await call('bl:keys', drive); if (!ks.length) toast(T('Dysk {0} nie ma klucza odzyskiwania.', drive), true); return ks; };
  const row = (v) => {
    const [cls, text] = BL_STATE[v.state]; const enc = ['on', 'waiting', 'encrypting'].includes(v.state); const hasKey = enc || v.state === 'decrypting'; const ks = shown.get(v.drive);
    return h('div', { class: 'item bl' }, h('div', { class: 't' }, h('b', {}, h('span', { 'data-notr': '' }, v.drive + ' '), v.system ? h('span', { class: 'tag g' }, 'Dysk systemowy') : null), h('span', { class: 'use' + (cls === 'w' ? ' warn' : cls === 'g' ? ' ok' : ''), 'data-notr': '' }, T(text, v.percent))),
      hasKey ? button(ks ? 'Ukryj klucz' : 'Pokaż klucz', 'sm', async () => { if (ks) shown.delete(v.drive); else { const r = await getKeys(v.drive); if (r.length) shown.set(v.drive, r); } await refresh(); }, '…') : null,
      hasKey ? button('Zapisz klucz do pliku', 'sm', async () => {
        const r = await getKeys(v.drive); if (!r.length) return;
        const to = await call('bl:save', { name: 'BitLocker ' + S.info.host + ' ' + v.drive[0] + '.txt', text: keyFile(v.drive, r) }); if (!to) return;
        const onEnc = (await call('bl:status')).items.some((x) => x.drive === to && x.state !== 'off');
        toast(T(onEnc ? 'Zapisano klucz, ale na zaszyfrowanym dysku. Skopiuj go na pendrive albo wydrukuj.' : 'Zapisano klucz.'), onEnc);
      }, '…') : null,
      enc ? button('Wyłącz BitLocker', 'sm danger', async () => {
        const ok = await call('confirm', { title: T('Wyłącz BitLocker'), buttons: [T('Anuluj'), T('Wyłącz BitLocker')], message: T('Wyłączyć BitLocker na dysku {0}?\n\nPliki zostaną na miejscu, ale po kradzieży komputera każdy będzie mógł je odczytać. Na komputerze firmowym najpierw zapytaj administratora.\n\nOdszyfrowywanie może potrwać kilka godzin. Podłącz zasilacz.', v.drive) });
        if (!ok) return;
        const r = await call('bl:decrypt', v.drive);
        toast(r.ok ? T('Odszyfrowywanie ruszyło. Możesz normalnie korzystać z komputera.') : r.reason === 'others' ? T('Najpierw wyłącz BitLocker na pozostałych dyskach.') : T('Nie udało się wyłączyć BitLockera ({0}).', r.code), !r.ok);
        await refresh();
      }, '…') : null,
      ks && hasKey ? h('div', { class: 'blkey', 'data-notr': '' }, ks.map((k) => h('div', {}, h('small', {}, T('Identyfikator klucza: {0}', k.id)), h('code', {}, k.key)))) : null);
  };
  let timer = null;
  const draw = (st) => {
    clearTimeout(timer);
    if (!st.ok) vols.replaceChildren(h('div', { class: 'empty' }, 'Nie udało się odczytać stanu BitLockera. Uruchom program jako administrator.'));
    else vols.replaceChildren(...(st.items.length ? st.items.map(row) : [h('div', { class: 'empty' }, 'Brak danych')]));
    if (st.items.some((v) => v.state === 'decrypting' || v.state === 'encrypting')) timer = setTimeout(() => { if (box.isConnected) refresh().catch(() => {}); }, 5000);
  };
  async function refresh() { draw(await call('bl:status')); }
  draw(bl);
  box.append(h('div', { class: 'grp' }, 'Co warto dołożyć lub wymienić'), tips,
    h('p', { class: 'sub', style: 'margin:8px 0 0' }, 'To typowe wartości, nie pomiar tego komputera. Przed zakupem sprawdź model na stronie producenta.'),
    h('div', { class: 'grp' }, 'Dyski i pamięć'), card, h('div', { class: 'grp' }, BL_GROUP),
    h('p', { class: 'sub' }, 'BitLocker chroni dane po kradzieży komputera. Po naprawie, aktualizacji BIOS-u albo awarii Windows może jednak zażądać klucza odzyskiwania. Bez niego danych nie odzyska nikt, nawet serwis.'), vols);
  for (const t of tw.filter((x) => x.group === BL_GROUP)) box.append(h('div', { class: 'list', style: 'margin-top:14px' }, h('div', { class: 'item' }, swtch(t.applied, async (i) => {
    try { if (!(await call(i.checked ? 'tweaks:apply' : 'tweaks:revert', t.id))) throw new Error(T('Zmiana nie powiodła się')); if (i.checked) toast('✓ ' + T(t.name)); } catch (e) { i.checked = !i.checked; toast(e.message, true); }
  }), h('div', { class: 't' }, h('b', {}, t.name), h('span', { class: 'use' }, t.desc)))));
  return box;
}

// ---------- DEBLOAT ----------
async function renderDebloat() {
  const box = h('div', {}, ...head('Debloat aplikacji Windows', 'Usuń fabrycznie doinstalowane aplikacje. Zalecane do usunięcia są zaznaczone; Sklep, Kalkulator, Zdjęcia i składniki systemu są chronione.'));
  const apps = await call('apps:list'); const checks = new Map(); const card = h('div', { class: 'list' });
  for (const a of apps.filter((x) => !x.protected)) { const cb = check(a.bloat); checks.set(a.full, [cb, a]); card.append(h('label', { class: 'item' }, cb, h('div', { class: 't' }, h('b', {}, a.friendly, ' ', a.bloat ? h('span', { class: 'tag g' }, 'zalecane') : null), h('small', {}, a.name + ' ' + a.version)))); }
  if (!checks.size) card.append(h('div', { class: 'empty' }, 'Brak aplikacji.'));
  const all = check(false); all.id = 'allusers';
  const btn = button('Usuń zaznaczone', 'pri', async () => {
    const sel = [...checks.values()].filter(([c]) => c.checked).map(([, a]) => ({ name: a.name, full: a.full })); if (!sel.length) return toast('Nic nie zaznaczono.');
    if (!(await confirmBox('Usunąć ' + sel.length + ' aplikacji' + (all.checked ? ' dla wszystkich użytkowników' : '') + '? Można je później zainstalować ze Sklepu.'))) return;
    const r = await call('apps:remove', { items: sel, allUsers: all.checked }); toast('Usunięto: ' + r.filter((x) => x.ok).length + ' z ' + sel.length);
    go('debloat');
  }, 'Usuwam…');
  box.append(h('div', { class: 'row' }, btn, h('label', { class: 'row' }, all, 'Dla wszystkich użytkowników i bez ponownej instalacji (wymaga admina)')), h('div', { style: 'height:12px' }), card);
  return box;
}

// ---------- KOMPUTER DLA SENIORA ----------
const SENIOR_USES = [
  ['bank', 'Bank przez internet'], ['docs', 'Dokumenty i notatki'], ['print', 'Drukarka lub drukowanie do PDF'], ['mail', 'Poczta w programie (nie w przeglądarce)'],
  ['calls', 'Rozmowy wideo (Teams, Skype)'], ['media', 'Programy do filmów i muzyki'], ['games', 'Gry z Windows i Xbox'], ['phone', 'Telefon połączony z komputerem'],
  ['cloud', 'Zdjęcia i pliki w OneDrive'], ['search', 'Szukanie w treści plików'],
];
const SENIOR_ADVICE = {
  ok: 'Sprzęt wystarczy do internetu i dokumentów. Odchudzenie powinno pomóc.',
  hdd: 'Dysk talerzowy HDD to główny powód powolnej pracy. Wymiana na SSD da więcej niż każdy program.',
  emmc: 'Dysk eMMC jest wolny. Odchudzenie pomoże, ale nie zastąpi dysku SSD.',
  ram: 'Mało pamięci RAM. Jeśli się da, zwiększ ją do 8 GB.',
  'ram-min': 'Za mało pamięci na Windows. Do samego internetu lepszy będzie lekki Linux, na przykład Linux Mint Xfce.',
  space: 'Na dysku systemowym jest mało miejsca. Zacznij od zakładki Czyszczenie.',
};
const seniorSafety = (code, hw) => ({
  'av-ok': ['g', T('Antywirus działa: {0}', hw.av)],
  'av-off': ['w', T('Nie znaleziono włączonego antywirusa. Włącz ochronę, zanim zalogujesz się do banku.')],
  'upd-ok': ['g', T('Ostatnia aktualizacja Windows: {0}', hw.updated)],
  'upd-old': ['w', T('Windows dawno nie dostał aktualizacji (ostatnia: {0}). Otwórz Windows Update, zanim zalogujesz się do banku.', hw.updated)],
  esu: ['w', T('Windows 10 dostaje poprawki do 12 października 2027, ale tylko po zapisaniu komputera do programu ESU. Sprawdź to w Windows Update.')],
}[code]);
const seniorNote = (cls, text) => h('div', { class: 'senior-note ' + cls, 'data-notr': '' }, (cls === 'g' ? '✓ ' : '⚠ ') + text);
let seniorUses = ['bank', 'docs', 'print'];

function seniorCompare(b, a) {
  const sec = (ms) => (ms ? Math.round(ms / 1000) + ' s' : '–');
  const rows = [['Pamięć RAM w użyciu', fmt(b.ram), a && fmt(a.ram), a && b.ram - a.ram, fmt], ['Działające procesy', b.procs, a && a.procs, a && b.procs - a.procs, String], ['Działające usługi', b.svcs, a && a.svcs, a && b.svcs - a.svcs, String],
    ['Programy w autostarcie', b.autostart, a && a.autostart, a && b.autostart - a.autostart, String], ['Czas uruchamiania Windows', sec(b.bootMs), a && sec(a.bootMs), a && b.bootMs && a.bootMs ? b.bootMs - a.bootMs : null, sec]];
  return h('table', { class: 'senior-table' }, h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, 'Przed'), h('th', {}, 'Po'), h('th', {}, 'Różnica'))),
    h('tbody', {}, rows.map(([n, x, y, diff, f]) => h('tr', {}, h('th', {}, n), h('td', { 'data-notr': '' }, x), h('td', { 'data-notr': '' }, y == null || y === false ? '–' : y),
      h('td', { 'data-notr': '', class: diff > 0 ? 'good' : diff < 0 ? 'bad' : '' }, !a || diff == null ? '–' : diff > 0 ? '−' + f(diff) : diff < 0 ? '+' + f(-diff) : '0')))));
}

async function renderSenior() {
  const box = h('div', {}, ...head('Komputer dla seniora', 'Kilka pytań i jeden przycisk. Program wyłącza tylko to, z czego nie korzystasz, i wszystko można cofnąć.'));
  const [hw, st] = await Promise.all([call('senior:hardware'), call('senior:status')]);
  const body = h('div', {}); box.append(body);
  if (hw.otherUser) box.insertBefore(h('div', { class: 'banner' }, 'Program działa na innym koncie niż zalogowany użytkownik. Zaloguj się na konto z uprawnieniami administratora i uruchom go ponownie.'), body);

  const undoBtn = () => button('Cofnij wszystko', 'danger', async () => {
    if (!(await confirmBox(T('Przywrócić wszystko, co wyłączył ten tryb?')))) return;
    const r = await call('senior:revert');
    toast(r.failed.length ? T('Nie udało się przywrócić: {0}. Spróbuj ponownie.', r.failed.map((x) => T(x)).join(', ')) : T('Przywrócono wszystko. Uruchom komputer ponownie.'), r.failed.length > 0);
    go('senior');
  }, 'Przywracam…');

  function showResult(s, note) {
    const again = button('Zmierz teraz', 'pri', async () => {
      const r = await call('senior:measure');
      if (r.needsRestart) return toast(T('Najpierw uruchom komputer ponownie. Dopiero wtedy pomiar będzie uczciwy.'), true);
      showResult(r);
    }, 'Mierzę…');
    body.replaceChildren(...[note, h('div', { class: 'grp' }, 'Przed i po'), h('div', { class: 'card' }, seniorCompare(s.before, s.after)),
      s.after ? null : h('p', { class: 'sub' }, 'Uruchom komputer ponownie, odczekaj 5 minut, wróć tutaj i kliknij „Zmierz teraz”.'),
      h('div', { class: 'row' }, again, undoBtn(), h('button', { class: 'btn', onclick: showQuestions }, 'Zmień odpowiedzi'))].filter(Boolean));
    $('main').scrollTop = 0;
  }

  function showQuestions() {
    const checks = new Map();
    const grid = h('div', { class: 'senior-uses' }, SENIOR_USES.map(([id, label]) => { const c = check(seniorUses.includes(id)); checks.set(id, c); return h('label', {}, c, h('span', {}, label)); }));
    const next = button('Pokaż plan', 'pri', async () => {
      seniorUses = [...checks].filter(([, c]) => c.checked).map(([id]) => id);
      showPlan(await call('senior:plan', seniorUses));
    }, 'Przygotowuję plan…');
    if (hw.otherUser) next.disabled = true;
    body.replaceChildren(h('div', { class: 'grp' }, 'Ocena sprzętu'),
      h('div', { class: 'card' }, h('div', { class: 'row', 'data-notr': '' }, h('span', { class: 'tag' }, hw.cpu.trim()), h('span', { class: 'tag' }, 'RAM ' + fmt(hw.ram)), hw.kind ? h('span', { class: 'tag' }, hw.kind + ' ' + fmt(hw.disk)) : null),
        hw.advice.map((c) => h('div', { class: 'senior-note ' + (c === 'ok' ? 'g' : 'w') }, SENIOR_ADVICE[c]))),
      h('div', { class: 'grp' }, 'Z czego korzystasz?'),
      h('div', { class: 'card' }, h('p', { class: 'sub' }, 'Zaznacz wszystko, czego używasz. Internet i YouTube w przeglądarce działają zawsze.'), grid),
      h('div', { class: 'row' }, next, st ? undoBtn() : null));
  }

  function showPlan(p) {
    const checks = new Map(); const bank = seniorUses.includes('bank'); const kids = [];
    kids.push(h('div', { class: 'grp' }, bank ? 'Zanim zalogujesz się do banku' : 'Ochrona'), h('div', { class: 'card' },
      seniorNote('g', T('Ochrony nie wyłączamy nigdy: Defender, zapora, SmartScreen i aktualizacje zostają.')), hw.safety.map((c) => seniorNote(...seniorSafety(c, hw))),
      bank ? seniorNote('g', T('Do banku używaj aktualnej przeglądarki, na przykład Edge, Chrome albo Firefox.')) : null));
    kids.push(h('div', { class: 'grp' }, 'Co zostanie wyłączone'));
    if (p.oneDriveLinked) kids.push(h('p', { class: 'sub' }, 'OneDrive jest połączony z kontem i może trzymać Twoje pliki, więc go nie ruszamy.'));
    if (!p.items.length) kids.push(h('div', { class: 'empty' }, 'Nie ma tu nic do wyłączenia.'));
    const marks = new Map();
    for (const [g, arr] of Object.entries(grouped(p.items, 'group'))) {
      const rows = arr.map((i) => { const c = check(true); const m = h('span', { class: 'tag' }); m.hidden = true; checks.set(i.id, c); marks.set(i.id, m); return h('label', { class: 'item' }, c, h('div', { class: 't' }, h('b', {}, i.label), i.desc ? h('small', {}, i.desc) : null), m); });
      kids.push(h('details', { class: 'senior-group' }, h('summary', {}, h('span', {}, g), h('span', { class: 'cnt' }, arr.length)), h('div', { class: 'list' }, rows)));
    }
    const back = h('button', { class: 'btn', onclick: showQuestions }, 'Wróć');
    const run = button('Odchudź komputer', 'pri', async () => {
      const ids = [...checks].filter(([, c]) => c.checked).map(([id]) => id); if (!ids.length) return toast('Nic nie zaznaczono.');
      if (!(await confirmBox(T('Wyłączyć zaznaczone elementy? Zapisz pracę i zamknij inne programy. Potem trzeba będzie uruchomić komputer ponownie.')))) return;
      back.disabled = true; checks.forEach((c) => { c.disabled = true; }); const bad = []; let good = 0;
      try {
        const b = await call('senior:begin');
        for (const id of ids) {
          let ok = false; try { ok = await call('senior:step', id); } catch { ok = false; }
          const m = marks.get(id); m.hidden = false; m.className = 'tag ' + (ok ? 'g' : 'w'); m.textContent = ok ? '✓' : '!';
          if (ok) good++; else bad.push(p.items.find((i) => i.id === id).label);
        }
        const notes = h('div', { class: 'card' }, seniorNote('g', T('Wyłączono elementów: {0}', good)), bad.length ? seniorNote('w', T('Nie udało się wyłączyć: {0}', bad.map((x) => T(x)).join(', '))) : null,
          b.restorePoint ? null : seniorNote('w', T('Punkt przywracania Windows nie powstał. Zmiany i tak cofniesz tutaj przyciskiem „Cofnij wszystko”.')));
        showResult(await call('senior:status'), notes);
      } catch (e) { back.disabled = false; checks.forEach((c) => { c.disabled = false; }); throw e; }
    }, 'Odchudzam…');
    if (!p.items.length) run.disabled = true;
    body.replaceChildren(...kids, h('div', { class: 'row', style: 'margin-top:14px' }, run, back));
    $('main').scrollTop = 0;
  }
  if (st) showResult(st); else showQuestions();
  return box;
}

// ---------- ASYSTENT (tylko odczyt) ----------
async function renderAssistant() {
  const box=h('div',{},...head('Asystent Paker','Lokalny doradca tekstowy. Analiza według reguł, bez usuwania plików.'));
  const out=h('div',{'aria-live':'polite'});
  const voiceStatus=h('span',{role:'status',class:'sub'});
  const spoken=h('input',{type:'checkbox',id:'pa-spoken'});
  const read=h('button',{type:'button',class:'btn'},'Odczytaj instrukcję');
  const stop=h('button',{type:'button',class:'btn'},'Zatrzymaj głos');
  let voice;
  try { voice=window.PakerCleanerVoice?.create({
    speechFactory:window.PakerAssistantSpeech.create,
    locale:window.PakerI18n.lang,translate:T,visible:()=>box.isConnected&&!document.hidden&&document.hasFocus(),
    onState:s=>{voiceStatus.textContent=T(({checking:'Sprawdzam dostępność głosu…',speaking:'Mówię…',unavailable:'Brak lokalnego głosu. Użyj tekstu.',error:'Nie udało się użyć głosu.'})[s]||'');}
  }); } catch { /* Text remains usable if the optional adapter is absent. */ }
  const halt=()=>voice?.stop();
  window.addEventListener('blur',halt); window.addEventListener('pagehide',halt);
  document.addEventListener('visibilitychange',halt);
  assistantVoiceCleanup=()=>{voice?.dispose();window.removeEventListener('blur',halt);window.removeEventListener('pagehide',halt);document.removeEventListener('visibilitychange',halt);};
  read.addEventListener('click',()=>voice?.readGuidance()); stop.addEventListener('click',halt);
  spoken.addEventListener('change',()=>voice?.setEnabled(spoken.checked));
  const voiceRow=h('div',{class:'row'},read,stop,h('label',{class:'row'},spoken,'Odpowiedzi głosowe'),voiceStatus);
  if(!voice)voiceRow.replaceChildren(h('span',{class:'sub'},T('Brak lokalnego głosu. Użyj tekstu.')));
  const advice={
    preserve:'Zachowaj domyślnie. Mogą to być dane osobiste, diagnostyczne lub niezapisana praca.',
    review:'Sprawdź ręcznie. Czyszczenie może wpłynąć na działanie systemu lub aplikacji.',
    cache:'Pamięć podręczna. Rozważ czyszczenie po zamknięciu aplikacji.'
  };
  const names={preserve:'Zachowaj',review:'Sprawdź ręcznie',cache:'Pamięć podręczna'};
  const scan=button('Analizuj dla asystenta','pri',async()=>{
    out.replaceChildren(h('p',{class:'sub'},'Analizuję…'));
    let result;
    try { result=await call('assistant:scan'); }
    catch { out.replaceChildren(h('p',{class:'empty'},'Nie udało się przeprowadzić analizy.')); voice?.readResult('failed'); return; }
    out.replaceChildren(h('p',{class:'sub'},'Wyniki są szacunkowe i mogą pomijać niedostępne pliki. Zero nie oznacza pełnej weryfikacji.'),
      h('p',{class:'sub'},'To nie jest skan antywirusowy. Asystent nie zmienia ustawień ani zaznaczeń czyszczenia.'));
    const connectMessage = {
      'low-space':"Paker Connect: wykryto mało wolnego miejsca na dysku Windows. Obserwacja może pomóc System Repair, ale nic nie wysłano.",
      'no-low-space-signal':"Paker Connect: nie wykryto sygnału małej ilości miejsca. To nie jest pełna diagnoza.",
      'unavailable':"Paker Connect: nie można zweryfikować wolnego miejsca na dysku Windows."
    };
    out.append(h('p',{class:'sub'},T(connectMessage[result.connectStatus] || connectMessage.unavailable)));
    voice?.readResult(Object.hasOwn(connectMessage,result.connectStatus)?result.connectStatus:'unavailable');
    if(result.missing) out.append(h('p',{class:'sub'},'Nie wszystkie kategorie zwróciły wyniki.'));
    for(const risk of ['preserve','review','cache']) {
      const card=h('div',{class:'list'});
      for(const row of result.rows.filter(x=>x.risk===risk)) {
        const c=S.cats.find(x=>x.id===row.id);
        if(!c) continue;
        card.append(h('div',{class:'item'},h('div',{class:'t'},h('b',{},c.name),h('small',{},advice[risk])),
          h('span',{class:'size'},row.state==='observed'?fmt(row.bytes)+' · '+row.count:T('Brak danych'))));
      }
      out.append(h('div',{class:'grp'},names[risk]),card);
    }
    out.append(h('p',{class:'sub'},'Przed czyszczeniem sprawdź zaznaczone kategorie i wykonaj kopię ważnych danych.'));
  },'Analizuję…');
  box.append(h('div',{class:'row'},scan),voiceRow,out);
  return box;
}

const RENDER = { home: renderHome, assistant: renderAssistant, clean: renderClean, registry: renderRegistry, programs: renderPrograms, updates: renderUpdates, startup: renderStartup, browsers: renderBrowsers, ads: renderAds, privacy: renderPrivacy, debloat: renderDebloat, senior: renderSenior };
RENDER.disks = renderDisks;

// Instrukcja „Jak to działa” (wspólna: pakersoft.com/pomoc), otwarta na temacie bieżącej zakładki.
const GUIDE = { startup: 1, programs: 2, updates: 2, registry: 3, browsers: 4, ads: 4, privacy: 4, debloat: 4, disks: 5, senior: 6 };
$('#howTo').onclick = () => {
  const on = $('#nav button.on'); const net = navigator.onLine;
  const src = 'https://pakersoft.com/pomoc/?app=cleaner-pro&embed=1&g=' + ((on && GUIDE[on.dataset.id]) || 0) + '&lang=' + window.PakerI18n.lang + '&theme=' + (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  $('#guideNet').hidden = net; $('#guideBox').hidden = !net; $('#guideBox').replaceChildren(...(net ? [h('iframe', { src, title: T('Jak to działa') })] : []));
  $('#guide').showModal();
};
$('#guideClose').onclick = () => $('#guide').close();
$('#guide').addEventListener('close', () => $('#guideBox').replaceChildren()); // zatrzymuje animację

(async function init() {
  buildNav();
  try {
    // okna potwierdzeń rysuje proces główny, więc dostaje teksty w języku programu
    const texts = ['Anuluj', 'Wyczyść', 'Potwierdź', 'Potwierdź czyszczenie', 'Tak, kontynuuj', 'Usunięcia nie można cofnąć. Zamknij aplikacje korzystające z tych plików.', 'Kosz zostanie opróżniony ze wszystkich dysków.', 'Zamknij przeglądarki; czyszczenie ciasteczek wyloguje Cię ze stron.', 'Zapisz i zsynchronizuj wszystkie dokumenty Office.'];
    S.info = await call('sys:info'); S.cats = await call('clean:categories');
    await call('texts', Object.fromEntries(texts.concat(S.cats.map((c) => c.name)).map((k) => [k, T(k)])));
    $('#foot').textContent = 'v' + S.info.version + ' · ' + S.info.host;
    if (!S.info.admin) { const b = $('#banner'); b.textContent = 'Program działa bez uprawnień administratora – część funkcji (rejestr HKLM, usługi, hosts) nie zadziała. Uruchom go jako administrator.'; b.classList.remove('hidden'); }
  } catch (e) { toast('Błąd startu: ' + e.message, true); }
  go('home');
})();
