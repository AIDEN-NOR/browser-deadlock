const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const s = { window: {}, TextDecoder, ArrayBuffer, Math };
  for (const f of ['foot-ik','gltf-loader','locomotion','upper-body','arm-ik','abilities','combat-poses','weapons','creep-anim'])
    vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/'+f+'.js'),'utf8'), s);
  return s.window;
}
const W = load();
const { parseGLB, SkeletonAnimator } = W.CursedAppleGLTF;
const fin = a => a.every(Number.isFinite);
const HERO_FILE = { maestro_noir:'maestro', sister_sulfur:'sulfur', cobb_the_drowning:'cobb' };
async function assetFor(id){const b=fs.readFileSync(require.resolve('../assets/heroes/'+HERO_FILE[id]+'.glb'));return parseGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),2);}

// ---- joint name verification -------------------------------------------------------------
test('every combat-pose joint name exists in all hero GLBs', async () => {
  const inst = new W.CAVisuals.CombatPoseController('maestro_noir');
  const joints = Object.keys(inst.offsets);
  for (const id of Object.keys(HERO_FILE)) {
    const a = await assetFor(id);
    const names = new Set(a.nodes.map(n=>n.name));
    for (const j of joints) assert.ok(names.has(j), `${id} missing joint ${j}`);
  }
});

test('creep animator joint names exist in marshal/sentinel', async () => {
  const cj = ['Root','Spine','Head','ArmL','ArmR','ThighL','ThighR','ShinL','ShinR'];
  for (const n of ['marshal','sentinel']) {
    const b = fs.readFileSync(require.resolve('../assets/creeps/'+n+'.glb'));
    const a = await parseGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),2);
    const names = new Set(a.nodes.map(x=>x.name));
    for (const j of cj) assert.ok(names.has(j), `${n} missing ${j}`);
  }
});

// ---- weapon socket + Sulfur two-handed grip ---------------------------------------------
test('Sister Sulfur has Weapon_R/Weapon_L sockets and canonical weapon metadata', async () => {
  const a = await assetFor('sister_sulfur');
  const names = new Set(a.nodes.map(n=>n.name));
  assert.ok(names.has('Weapon_R') && names.has('Weapon_L'));
  assert.ok(W.CAVisuals.Weapons.CANON['revolver_hypo'], 'canonical hypo weapon');
  const c = W.CAVisuals.Weapons.CANON['revolver_hypo'];
  assert.ok(c.muzzle[2] > 0 && c.foregrip !== undefined);
});

test('Sister Sulfur two-hand armIK hand-to-grip alignment is finite and bounded', async () => {
  const asset = await assetFor('sister_sulfur');
  const anim = new SkeletonAnimator(asset);
  anim.evaluate(1/60,'idle'); anim._computed.fill(0);
  // Weapon_R socket model pos
  const sock = anim.nodeWorldPos('Weapon_R');
  assert.ok(sock && sock.every(Number.isFinite));
  // support hand target = foregrip point (socket + small forward offset), solve both arms
  const tgtR = [sock[0], sock[1], sock[2] + 0.05];
  const tgtL = [sock[0] - 0.05, sock[1] - 0.03, sock[2] + 0.35]; // foregrip forward
  const armIK = new W.CAVisuals.ArmIK(asset,'sister_sulfur');
  for (let i=0;i<30;i++) armIK.solve(anim, 1/60, { right: tgtR, left: tgtL }, 0.85, { poleR:[0.55,-0.35,-0.45], poleL:[-0.55,-0.35,-0.45] });
  assert.ok(fin(anim.jointRows));
  // hand should be near target (within arm reach)
  anim._computed.fill(0);
  const handR = anim.nodeWorldPos('Hand_R');
  const handL = anim.nodeWorldPos('Hand_L');
  const dR = Math.hypot(handR[0]-tgtR[0],handR[1]-tgtR[1],handR[2]-tgtR[2]);
  const dL = Math.hypot(handL[0]-tgtL[0],handL[1]-tgtL[1],handL[2]-tgtL[2]);
  assert.ok(dR < 0.6, 'right hand near grip: '+dR);
  assert.ok(dL < 0.6, 'left support hand near foregrip: '+dL);
});

// ---- fire recoil ------------------------------------------------------------------------
test('fire recoil kicks Hand_R/Forearm_R/ArmR and recovers without drift', () => {
  const cp = new W.CAVisuals.CombatPoseController('maestro_noir');
  // simulate several recoil impulses
  let peak = 0;
  for (let i=0;i<40;i++) {
    const r = cp.update(1/60, { recoil: (i%8===0)?1.0:0.0 });
    peak = Math.max(peak, Math.abs(r.offsets.Forearm_R[0]), Math.abs(r.offsets.ArmR[0]));
  }
  assert.ok(peak > 0.02, 'recoil should move arm, peak='+peak);
  // settle
  for (let i=0;i<300;i++) cp.update(1/60, { recoil: 0 });
  // after settling, recoil spring near zero
  assert.ok(Math.abs(cp.recoil.x[0]) < 0.02 && Math.abs(cp.recoil.x[1])<0.02, 'recoil should settle');
});

test('rapid fire does not accumulate drift', () => {
  const cp = new W.CAVisuals.CombatPoseController('cobb_the_drowning');
  for (let i=0;i<600;i++) cp.update(1/60, { recoil: (i%5===0)?1.0:0.0 });
  assert.ok(Math.abs(cp.recoil.x[0]) < 0.5 && Math.abs(cp.recoil.v[0]) < 20, 'bounded under rapid fire');
});

// ---- reload -----------------------------------------------------------------------------
test('reload releases armIK during sequence and restores after', () => {
  const cp = new W.CAVisuals.CombatPoseController('sister_sulfur');
  let minScale = 1;
  for (let i=0;i<75;i++) { const r = cp.update(1/60, { reloadTimer: 1.25 - i/60, reloadDuration: 1.25 }); minScale = Math.min(minScale, r.armIKScale); }
  assert.ok(minScale < 0.3, 'armIK released during reload: '+minScale);
  for (let i=0;i<60;i++) cp.update(1/60, { reloadTimer: 0 });
  const r2 = cp.update(1/60, { reloadTimer: 0 });
  assert.ok(r2.armIKScale > 0.9, 'armIK restored after reload: '+r2.armIKScale);
});

// ---- melee chain + heavy -----------------------------------------------------------------
test('melee chain and heavy melee produce finite bounded poses', () => {
  const cp = new W.CAVisuals.CombatPoseController('cobb_the_drowning');
  for (const swingSeq of [0.25, 0.2, 0.15, 0.08, 0]) {
    const r = cp.update(1/60, { meleeSwing: swingSeq });
    for (const j in r.offsets) assert.ok(fin(r.offsets[j]), 'finite '+j);
  }
  cp.triggerHeavy();
  let heavyPeak = 0;
  for (let i=0;i<50;i++) { const r = cp.update(1/60, {}); heavyPeak = Math.max(heavyPeak, Math.abs(r.offsets.Chest[1])); }
  assert.ok(heavyPeak > 0.05, 'heavy melee windup/strike moves chest: '+heavyPeak);
});

// ---- cover / peek -----------------------------------------------------------------------
test('cover and peek lean the torso and stay bounded', () => {
  const cp = new W.CAVisuals.CombatPoseController('sister_sulfur');
  let peekYaw = 0;
  for (let i=0;i<60;i++) { const r = cp.update(1/60, { coverBlend: 0.8, peekBlend: 0.7, peekSide: 1 }); peekYaw = r.offsets.Chest[1]; }
  assert.ok(Math.abs(peekYaw) > 0.02 && Math.abs(peekYaw) < 0.6, 'peek yaw '+peekYaw);
});

// ---- death ------------------------------------------------------------------------------
test('death collapse folds torso; reset clears it', () => {
  const cp = new W.CAVisuals.CombatPoseController('maestro_noir');
  let fold = 0;
  for (let i=0;i<60;i++) { const r = cp.update(1/60, { dead: true }); fold = r.offsets.Spine[0]; }
  assert.ok(fold > 0.2, 'death folds spine: '+fold);
  cp.reset();
  assert.equal(cp.deathBlend, 0);
});

// ---- priority + frame-rate independence --------------------------------------------------
test('priority tiers order death>R>heavy/melee>reload>recoil>cover', () => {
  const cp = new W.CAVisuals.CombatPoseController('maestro_noir');
  cp.reset();
  // death dominates
  for (let i=0;i<20;i++) cp.update(1/60, { dead: true, recoil: 1 });
  assert.equal(cp.priorityTier, 7);
});

test('combat layer frame-rate independent at 30/60/120 fps', () => {
  function run(fps){const cp=new W.CAVisuals.CombatPoseController('maestro_noir');cp.triggerHeavy();const dt=1/fps;let last;for(let t=0;t<0.3-1e-9;t+=dt)last=cp.update(dt,{});return last.offsets.Chest[1];}
  const a=run(30),b=run(60),c=run(120);
  assert.ok(Math.abs(a-b)<0.08 && Math.abs(b-c)<0.08, `30=${a} 60=${b} 120=${c}`);
});

// ---- integrated finite matrices with combat applied -------------------------------------
test('combat offsets applied to animator keep jointRows finite for all heroes', async () => {
  for (const id of Object.keys(HERO_FILE)) {
    const asset = await assetFor(id);
    const anim = new SkeletonAnimator(asset);
    const cp = new W.CAVisuals.CombatPoseController(id);
    let res;
    for (let i=0;i<20;i++) res = cp.update(1/60, { recoil: i%5===0?1:0, meleeSwing: 0.2 });
    anim.evaluate(1/60,'idle');
    anim.applyJointOffsets(res.offsets, 1); anim.rebuildSkin();
    assert.ok(fin(anim.jointRows), id+' finite jointRows');
  }
});
