'use strict';
// Próba na prawdziwym Windows (CI): plan, wyłączenie wszystkiego, cofnięcie i porównanie stanu przed i po.
const assert = require('node:assert');
const senior = require('../src/lib/senior');
const { ps } = require('../src/lib/exec');
const SNAP = `
(Get-AppxPackage | Where-Object { -not $_.IsFramework } | ForEach-Object Name | Sort-Object -Unique) -join ','
foreach($n in 'Spooler','WSearch','MapsBroker','XblAuthManager','XblGameSave','XboxNetApiSvc','DiagTrack','dmwappushservice','WinDefend','mpssvc','wuauserv','wscsvc'){ $s=Get-CimInstance Win32_Service -Filter "Name='$n'"; "$n $($s.StartMode) $($s.StartMode -eq 'Auto' -and $s.DelayedAutoStart)" }
$p=Get-MpPreference; "def $($p.ScanAvgCPULoadFactor) $($p.ScanOnlyIfIdleEnabled) $($p.EnableLowCpuPriority)"
$t=Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'; "transp $($t.EnableTransparency)"
$t=Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced'; "task $($t.TaskbarAnimations)"
$t=Get-ItemProperty 'HKCU:\\Control Panel\\Desktop\\WindowMetrics'; "min $($t.MinAnimate)"
$t=Get-ItemProperty 'HKCU:\\Control Panel\\Desktop'; "mask $($t.UserPreferencesMask -join '.')"
`;
const snap = async () => (await ps(SNAP)).stdout.trim().split(/\r?\n/);
(async () => {
  const hw = await senior.hardware(); console.log('SPRZĘT', JSON.stringify(hw)); assert.ok(hw.ram > 0 && hw.disk > 0 && hw.build > 10000);
  const all = await senior.plan(senior.USES), none = await senior.plan([]);
  console.log('PLAN wszystko używane:', all.items.length, '| nic:', none.items.length);
  assert.ok(!all.items.some((i) => ['svc:print', 'svc:index', 'svc:xbox', 'tweak:gamedvr'].includes(i.id)));
  assert.ok(none.items.length > all.items.length);
  const before = await snap();
  console.log('PUNKT', JSON.stringify(await senior.begin()));
  const bad = [];
  for (const i of none.items) { let ok = false; try { ok = await senior.step(i.id); } catch (e) { console.log(i.id, e.message); } console.log(ok ? '  ok ' : '  BŁĄD ', i.id); if (!ok) bad.push(i.id); }
  const during = await snap(); console.log('ZMIENIONE:\n' + during.filter((x, k) => x !== before[k]).map((x) => '  ' + x.slice(0, 300)).join('\n'));
  assert.notDeepStrictEqual(during, before);
  for (const n of ['WinDefend', 'mpssvc', 'wuauserv', 'wscsvc']) assert.strictEqual(during.find((x) => x.startsWith(n)), before.find((x) => x.startsWith(n)), n);
  const left = await senior.plan([]); console.log('ZOSTAŁO W PLANIE', left.items.map((i) => i.id).join(', ') || '-');
  assert.deepStrictEqual(await senior.measureAfter(), { needsRestart: true });
  const st = await senior.status(); console.log('POMIAR PRZED', JSON.stringify(st.before)); assert.ok(st.before.ram > 0 && st.before.procs > 0);
  const r = await senior.revert(); console.log('COFNIĘCIE', JSON.stringify(r));
  const after = await snap(); after.forEach((x, k) => { if (x !== before[k]) console.log('RÓŻNICA\n  przed: ' + before[k] + '\n  po:    ' + x); });
  // Windows sam doinstalowuje aplikacje w tle, więc nowe tylko wypisujemy. Żadnej z dawnych nie może brakować, a ustawienia muszą być identyczne.
  const had = before[0].split(','), has = after[0].split(',');
  console.log('DOSZŁO W TRAKCIE:', has.filter((x) => !had.includes(x)).join(', ') || '-');
  assert.deepStrictEqual(had.filter((x) => !has.includes(x)), [], 'brakuje aplikacji po cofnięciu');
  assert.deepStrictEqual(after.slice(1), before.slice(1)); assert.deepStrictEqual(r.failed, []); assert.strictEqual(await senior.status(), null);
  assert.deepStrictEqual(bad, []);
  console.log('WSZYSTKO OK');
})().catch((e) => { console.error(e); process.exit(1); });
