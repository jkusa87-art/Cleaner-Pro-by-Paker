'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {POLICY,IDS,summarize,inspect}=require('../src/lib/assistant');
const cleaner=require('../src/lib/cleaner');
test('covers every actual category; DNS is explicitly unmeasured',()=>{
  assert.deepEqual(Object.keys(POLICY).sort(),cleaner.publicCategories().map(c=>c.id).sort());
  assert.equal(POLICY.dns,'unmeasured');assert.ok(!IDS.includes('dns'));
});
test('fixed scan allowlist; no paths or metadata carried to result',async()=>{
  let calls=0;
  const r=await inspect(async ids=>{calls++;assert.deepEqual(ids,IDS);return [{id:'thumbs',bytes:123,count:1,raw:'sensitive',path:'x'}];});
  assert.equal(calls,1);assert.equal(r.missing,IDS.length-1);
  assert.deepEqual(r.rows.find(x=>x.id==='thumbs'),{id:'thumbs',risk:'cache',state:'observed',bytes:123,count:1});
  assert.ok(!JSON.stringify(r).includes('sensitive'));assert.ok(!JSON.stringify(r).includes('path'));
});
test('preserve diagnostics, personal data and Office cache; no automatic deletion',()=>{
  for(const id of ['dumps','logs','recycle','recent','br-history','br-cookies','ff-history','app-office'])
    assert.equal(POLICY[id],'preserve');
  for(const id of ['wu','do','temp-win','temp-user','br-cache','app-spotify','prefetch'])
    assert.equal(POLICY[id],'review');
  const out=summarize(IDS.map(id=>({id,bytes:1024,count:1})));
  assert.equal(out.missing,0);assert.equal(out.rows[0].risk,'preserve');
  assert.ok(!('execute' in out));assert.ok(!('action' in out));
});
test('missing is different from zero observed',()=>{
  const r=summarize([{id:'thumbs',bytes:0,count:0}]);
  assert.equal(r.rows.find(x=>x.id==='thumbs').state,'observed');
  assert.equal(r.rows.find(x=>x.id==='app-office').state,'unavailable');
  assert.equal(r.rows.find(x=>x.id==='app-office').bytes,null);
});
for(const [name,r] of Object.entries({
  unknown:[{id:'C:/Windows',bytes:5,count:1}],dns:[{id:'dns',bytes:0,count:0}],
  negative:[{id:'thumbs',bytes:-1,count:0}],nan:[{id:'thumbs',bytes:NaN,count:0}],
  unsafe:[{id:'thumbs',bytes:Number.MAX_SAFE_INTEGER+1,count:0}],fraction:[{id:'thumbs',bytes:1,count:0.1}],
  duplicate:[{id:'thumbs',bytes:1,count:1},{id:'thumbs',bytes:1,count:1}],malformed:null
})) test('reject '+name,()=>assert.throws(()=>summarize(r)));
test('scan errors propagate without fake successful results',async()=>assert.rejects(inspect(async()=>{throw Error('offline');})));

test('new assistant translation matrix includes every supported locale',()=>{
 const fs=require('node:fs');const path=require('node:path');
 const text=fs.readFileSync(path.join(__dirname,'../renderer/i18n.js'),'utf8').replace(/\r\n/g,'\n');
 const match=text.match(/  RAW \+= ("[^\n]*");\n  var KEY/);
 assert.ok(match);const rows=JSON.parse(match[1]).trim().split('\n').map(l=>l.split('|'));
 assert.equal(rows.length,15);for(const row of rows){assert.equal(row.length,14);assert.ok(row.every(v=>v.trim()));}
});
