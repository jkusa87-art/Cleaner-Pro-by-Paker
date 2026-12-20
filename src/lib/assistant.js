'use strict';
// A conservative, read-only advisor. Neither the UI nor a future model can supply paths or actions.
const POLICY = Object.freeze({
  'temp-user':'review', 'temp-win':'review', 'recycle':'preserve', 'prefetch':'review',
  'thumbs':'cache', 'recent':'preserve', 'wu':'review', 'do':'review',
  'dumps':'preserve', 'logs':'preserve', 'shader':'cache', 'dns':'unmeasured',
  'br-cache':'review', 'ff-cache':'cache', 'br-history':'preserve', 'br-cookies':'preserve',
  'ff-history':'preserve', 'app-discord':'cache', 'app-teams':'cache',
  'app-spotify':'review', 'app-steam':'cache', 'app-office':'preserve'
});
const IDS = Object.freeze(Object.keys(POLICY).filter(id=>POLICY[id]!=='unmeasured'));
const count = n=>Number.isSafeInteger(n)&&n>=0;
function summarize(results) {
  if (!Array.isArray(results) || results.length > IDS.length) throw Error('Invalid diagnostic result');
  const byId = new Map();
  for (const r of results) {
    if (!r || !IDS.includes(r.id) || byId.has(r.id) || !count(r.bytes) || !count(r.count))
      throw Error('Invalid diagnostic result');
    // Retain numeric observations only, never raw metadata, paths, or text returned by scanner.
    byId.set(r.id,{bytes:r.bytes,count:r.count});
  }
  const rows = IDS.map(id=>{
    const obs=byId.get(id);
    return {id,risk:POLICY[id],state:obs?'observed':'unavailable',bytes:obs?.bytes??null,count:obs?.count??null};
  }).sort((a,b)=>{
    const rank={preserve:0,review:1,cache:2};
    return rank[a.risk]-rank[b.risk] || (b.bytes??-1)-(a.bytes??-1);
  });
  return {rows, missing:IDS.length-byId.size};
}
async function inspect(scan) {
  // The host chooses the existing scanner. Only fixed IDs are passed; never a model-generated selection.
  return summarize(await scan([...IDS]));
}
module.exports={POLICY, IDS, summarize, inspect};
