'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {classifyDisk,inspectSystemVolume}=require('../src/lib/connect-observation');
const now=1800000000000;
const disk=(free,total=100)=>({bavail:free,blocks:total,bsize:1024**3});
test('policy: 5 GiB or 5 percent, inclusive',()=>{
 for(const s of [disk(0),disk(5),disk(6,200)]) assert.equal(classifyDisk(s,now).status,'low-space');
 for(const s of [disk(6),disk(20,200)]) assert.equal(classifyDisk(s,now).status,'no-low-space-signal');
});
test('only allowlisted observation, no ID, path or permission',()=>{
 const r=classifyDisk({...disk(1),path:'secret',host:'private',action:'delete'},now);
 assert.deepEqual(r.candidate,{source:'cleaner',target:'system-repair',kind:'system-issue',observedAt:now,state:'observed',count:1});
 assert.ok(Object.isFrozen(r.candidate)); assert.ok(Object.isFrozen(r));
});
test('invalid / missing numbers never produce an alarm or reassurance',()=>{
 for(const s of [null,{},disk(-1),disk(5,0),disk(101),disk(NaN),disk(0.1),{...disk(5),bsize:0},{...disk(5),bsize:Number.MAX_SAFE_INTEGER}]) {
  assert.deepEqual(classifyDisk(s,now),{status:'unavailable',candidate:null});
 }
 assert.equal(classifyDisk(disk(1),-1).status,'unavailable');
});
test('verified Windows root only, successful measurement',async()=>{
 let path;
 const r=await inspectSystemVolume(async()=>['a','b','c','verified-Windows'],async p=>{path=p;return disk(1);},()=>now);
 assert.equal(path,'verified-Windows');assert.equal(r.candidate.observedAt,now);
});
test('unverified root, failed IO, expired or backward clock fail closed',async()=>{
 for(const roots of [async()=>{throw Error('secret');},async()=>['bad'],async()=>['a','b','c','']]) {
  const r=await inspectSystemVolume(roots,async()=>assert.fail('must not read'),()=>now);
  assert.equal(r.status,'unavailable');
 }
 const roots=async()=>['a','b','c','verified'];
 assert.equal((await inspectSystemVolume(roots,async()=>{throw Error('private');},()=>now)).status,'unavailable');
 for(const end of [now-1,now+120000]) {
  const times=[now,end];
  assert.equal((await inspectSystemVolume(roots,async()=>disk(1),()=>times.shift())).status,'unavailable');
 }
});
