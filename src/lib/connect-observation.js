'use strict';
// A single real signal from the verified Windows volume. Not a malware or disk-health detector.
// The free-space threshold is a conservative product policy, not a Windows diagnostic verdict.
const GIB = 1024 ** 3;
function classifyDisk(stats, observedAt) {
  const unknown=()=>Object.freeze({status:'unavailable',candidate:null});
  if (!stats || !Number.isSafeInteger(observedAt) || observedAt < 0 ||
      !Number.isSafeInteger(stats.bavail) || stats.bavail < 0 ||
      !Number.isSafeInteger(stats.blocks) || stats.blocks <= 0 ||
      !Number.isSafeInteger(stats.bsize) || stats.bsize <= 0 ||
      stats.bavail > stats.blocks) return unknown();
  const free=stats.bavail*stats.bsize, total=stats.blocks*stats.bsize;
  if (!Number.isSafeInteger(free) || !Number.isSafeInteger(total)) return unknown();
  if (free > 5*GIB && free/total > .05) return Object.freeze({status:'no-low-space-signal',candidate:null});
  // No path, size, hostname, filenames, arbitrary strings, or consent. The broker supplies a fresh ID.
  return Object.freeze({status:'low-space',candidate:Object.freeze({
    source:'cleaner',target:'system-repair',kind:'system-issue',observedAt,state:'observed',count:1
  })});
}
async function inspectSystemVolume(verifiedRoots, statfs, clock=Date.now) {
  try {
    const roots=await verifiedRoots();
    // verifiedRoots() returns Local, Roaming, Common, Windows, in that exact order.
    if (!Array.isArray(roots)||roots.length!==4||typeof roots[3]!=='string'||!roots[3]) throw Error('unavailable');
    const before=clock();
    const stats=await statfs(roots[3]);
    const after=clock();
    if (!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||before<0||after<before||after-before>=120000)
      throw Error('unavailable');
    return classifyDisk(stats,after);
  } catch { return Object.freeze({status:'unavailable',candidate:null}); }
}
module.exports={classifyDisk,inspectSystemVolume};
