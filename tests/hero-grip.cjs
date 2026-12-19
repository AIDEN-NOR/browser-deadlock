const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
global.window = {};
require('../visuals/gltf-loader.js');
require('../visuals/skinned-hero.js');

async function load(name) {
  const b = fs.readFileSync(__dirname+'/../assets/heroes/'+name+'.glb');
  return window.CursedAppleGLTF.parseGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
}

for (const [file,id] of Object.entries({maestro:'maestro_noir',sulfur:'sister_sulfur',cobb:'cobb_the_drowning'})) {
  test(file+' animates weighted digits without disturbing weapon sockets',async()=>{
    const asset = await load(file);
    assert.equal(asset.jointCount,64);
    const weighted = new Set();
    for (const p of asset.primitives) {
      p.joints.forEach((j,i)=>{ if(p.weights[i]>0) weighted.add(j); });
    }
    for(let i=48;i<64;i++) assert.ok(weighted.has(i),'unused joint '+i);
    const pose = (recoil,onZipline=false) => {
      const animator = new window.CursedAppleGLTF.SkeletonAnimator(asset);
      animator.evaluate(0,'idle');
      window.CursedAppleSkinnedRenderer.prototype.articulate({animator,locomotion:{phase:1}},id,
        {hp:1,recoil,onZipline},.3,5,.05);
      animator.rebuildSkin();
      assert.ok(animator.jointRows.every(Number.isFinite));
      const rows = {};
      asset.skin.joints.forEach((n,j)=>{rows[asset.nodes[n].name]=animator.jointRows.slice(j*12,j*12+12);});
      return rows;
    };
    const rest=pose(0), firing=pose(1), rail=pose(0,true);
    for(const side of ['L','R']) {
      assert.deepEqual(rest['Weapon_'+side],firing['Weapon_'+side]);
      for(const name of ['Ring','Little','IndexTip','MiddleTip','RingTip','LittleTip','ThumbTip','Deltoid']){
        const key=name+'_'+side;
        if (name==='Deltoid' || side===(file==='cobb'?'R':'L')) assert.notDeepEqual(rest[key],rail[key],key);
        else assert.deepEqual(rest[key],rail[key],key);
      }
    }
    if(file!=='cobb') assert.notDeepEqual(rest.IndexTip_R,firing.IndexTip_R);
    if(file==='maestro') assert.deepEqual(rest.IndexTip_L,firing.IndexTip_L);
  });
}
test('Ren has separate gauntlets and shoulder plates',async()=>{
  const names=new Set((await load('ren')).primitives.map(p=>p.meshName));
  for(const side of ['L','R']) for(const part of ['grip','palm','pauldron']) assert.ok(names.has(part+side));
});
