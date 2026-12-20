const test=require('node:test');const assert=require('node:assert/strict');const H=require('../renderer/deferred-profile-host.js');
function fixture(locale='pl'){
 const elements={'#paker-profile-apply':{},'#paker-profile-status':{},'#paker-profile':{prepend(n){this.note=n}}};
 let params,disposed=false;
 const container={querySelector:s=>elements[s]};const doc={createElement:()=>({})};
 const ui={mount(p){params=p;return ()=>{disposed=true;}}};
 const cleanup=H.mount({container,locale,storage:{},format:()=>'',ui,doc});
 return {elements,params,cleanup,disposed:()=>disposed};
}
test('all common locales get translated deferred-apply label and note',()=>{
 assert.equal(H.locales.length,14);assert.equal(new Set(H.locales).size,14);
 for(const l of H.locales){const f=fixture(l);assert.ok(f.elements['#paker-profile-apply'].textContent);assert.ok(f.elements['#paker-profile'].note.textContent);f.params.onApplied();assert.ok(f.elements['#paker-profile-status'].textContent);f.cleanup();assert.ok(f.disposed());}
});
test('PL deferred wording, feedback, and cleanup preserve the active host',()=>{
 const f=fixture();assert.equal(f.elements['#paker-profile-apply'].textContent,'Zapisz profil');assert.match(f.elements['#paker-profile'].note.textContent,/po ponownym otwarciu/);f.params.onApplied();assert.match(f.elements['#paker-profile-status'].textContent,/Zapisano/);f.cleanup();assert.ok(f.disposed());
});
test('unsupported locale falls back to English without triggering an application action',()=>{
 const f=fixture('xx');assert.equal(f.elements['#paker-profile-apply'].textContent,'Save profile');f.params.onApplied();assert.match(f.elements['#paker-profile-status'].textContent,/Saved/);
});
