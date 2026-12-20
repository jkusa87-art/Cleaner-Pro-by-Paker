const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../renderer',f),'utf8');
test('SDK scripts load before existing settings gear, CSS is local',()=>{
 const index=read('index.html');
 const names=['paker-settings-sdk.js','settings-profile-ui.js','deferred-profile-host.js','paker-theme.js'];
 for(const n of names)assert.ok(index.includes('src="'+n+'"'));
 assert.ok(index.indexOf(names[0])<index.indexOf(names[1])&&index.indexOf(names[1])<index.indexOf(names[2])&&index.indexOf(names[2])<index.indexOf(names[3]));
 assert.match(index,/href="settings-profile\.css"/);
 assert.ok(read('paker-theme.js').includes('profileCleanup = window.PakerDeferredProfile.mount'));
 assert.ok(read('paker-theme.js').includes('profileCleanup(); profileCleanup = null'));
});
test('all profile UI locale rows are complete',()=>{
 const src=read('settings-profile-ui.js').replace(/\r\n/g,'\n');
 const m=src.match(/const labels=([\s\S]+?);\n  function mount/);
 assert.ok(m);const labels=JSON.parse(m[1]);
 assert.equal(Object.keys(labels).length,14);
 for(const values of Object.values(labels)){assert.equal(values.length,10);assert.ok(values.every(x=>typeof x==='string'&&x.trim()));}
});
