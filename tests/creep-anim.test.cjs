const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const s = { window: {}, TextDecoder, ArrayBuffer, Math };
  for (const f of ['foot-ik','gltf-loader','creep-anim']) vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/'+f+'.js'),'utf8'), s);
  return s.window;
}
const W = load();
const { parseGLB, SkeletonAnimator } = W.CursedAppleGLTF;
const fin = a => a.every(Number.isFinite);
async function creepAsset(n){const b=fs.readFileSync(require.resolve('../assets/creeps/'+n+'.glb'));return parseGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),2);}

for (const name of ['marshal','sentinel','warden']) {
  test(name+' creep animator drives the 9-bone skeleton with finite offsets', async () => {
    const asset = await creepAsset(name);
    const anim = new SkeletonAnimator(asset);
    const ca = new W.CAVisuals.CreepAnimator(asset);
    let out = null;
    for (let i=0;i<60;i++) { const o = ca.update(1/60, { speed: 5, shoot: i%20===0?1:0, hurt: i%15===0?1:0, fall: 0, dead: false }); if (o) out = o; }
    assert.ok(out, 'animator produced offsets');
    for (const j in out) assert.ok(fin(out[j]), 'finite offset '+j);
    // apply to animator and verify finite matrices
    anim.setLocomotionOffsets(out, 1); anim.evaluate(1/60,'idle');
    assert.ok(fin(anim.jointRows));
  });

  test(name+' walk cycle scales with velocity (thighs swing more at higher speed)', async () => {
    const asset = await creepAsset(name);
    const slow = new W.CAVisuals.CreepAnimator(asset), fast = new W.CAVisuals.CreepAnimator(asset);
    let sMax=0, fMax=0;
    for (let i=0;i<120;i++){ sMax=Math.max(sMax,Math.abs(slow.update(1/60,{speed:1}).ThighL[0])); fMax=Math.max(fMax,Math.abs(fast.update(1/60,{speed:6}).ThighL[0])); }
    assert.ok(fMax > sMax, 'faster walk larger stride: slow='+sMax+' fast='+fMax);
  });

  test(name+' knockdown/trip (c.fall) tips the body', async () => {
    const asset = await creepAsset(name);
    const ca = new W.CAVisuals.CreepAnimator(asset);
    let root0=0, root1=0;
    for (let i=0;i<20;i++){ const o=ca.update(1/60,{speed:0, fall:1}); root1=o.Root[0]; }
    for (let i=0;i<20;i++){ const o=ca.update(1/60,{speed:0, fall:0}); root0=o.Root[0]; }
    assert.ok(Math.abs(root1) > 0.5 && Math.abs(root0) < 0.1, 'trip tips body: fall='+root1+' stand='+root0);
  });

  test(name+' death collapse and recovery are finite & bounded', async () => {
    const asset = await creepAsset(name);
    const ca = new W.CAVisuals.CreepAnimator(asset);
    let d0;
    for (let i=0;i<60;i++){ d0 = ca.update(1/60,{dead:true}); }
    assert.ok(Math.abs(d0.Root[0]) > 0.4, 'death tips over');
    for (let i=0;i<120;i++){ const o=ca.update(1/60,{dead:false}); for (const j in o) assert.ok(fin(o[j])); }
  });

  test(name+' creep animation is frame-rate independent (30/60/120)', async () => {
    const asset = await creepAsset(name);
    function run(fps){const ca=new W.CAVisuals.CreepAnimator(asset);ca.phase=0;const dt=1/fps;let o;for(let t=0;t<1-1e-9;t+=dt)o=ca.update(dt,{speed:5});return o?o.ThighL[0]:ca.offsets.ThighL[0];}
    const a=run(30),b=run(60),c=run(120);
    assert.ok(Math.abs(a-b)<0.15 && Math.abs(b-c)<0.15, `30=${a} 60=${b} 120=${c}`);
  });

  test(name+' stationary creep has subtle idle breathing and knockdown damps stride', async () => {
    const asset = await creepAsset(name);
    const ca = new W.CAVisuals.CreepAnimator(asset);
    let idleMove = 0;
    for (let i=0;i<90;i++) {
      const o = ca.update(1/60, { speed: 0, fall: 0, dead: false });
      idleMove = Math.max(idleMove, Math.abs(o.Spine[0]), Math.abs(o.Head[1]));
    }
    assert.ok(idleMove > 0.01 && idleMove < 0.15, 'subtle idle motion: '+idleMove);
    ca.phase = 0;
    const downed = ca.update(1/60, { speed: 6, fall: 1, dead: false });
    assert.ok(Math.abs(downed.Root[0]) > 1.0, 'knocked down tips root');
  });
}
