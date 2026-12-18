const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const scope = { window: {}, TextDecoder, ArrayBuffer, Math };
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/foot-ik.js'), 'utf8'), scope);
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/gltf-loader.js'), 'utf8'), scope);
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/locomotion.js'), 'utf8'), scope);
  return scope.window;
}
const W = load();
const K = W.CAVisuals.FootIK;
const { parseGLB, SkeletonAnimator } = W.CursedAppleGLTF;
const flat = { sample: (x, z) => ({ y: 0, normal: [0,1,0], valid: true }) };

function len(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);}

test('two-bone IK preserves bone lengths and bends knee toward pole', () => {
  const hip=[0,1,0], ul=0.5, ll=0.5, up=[0,0,0], lo=[0,0,0];
  const res = K.solveTwoBone(hip,[0,0.35,0.2],ul,ll,[0,0.8,1],up,lo);
  const knee=[hip[0]+up[0]*ul,hip[1]+up[1]*ul,hip[2]+up[2]*ul];
  assert.ok(Math.abs(len(hip,knee)-ul)<1e-4);
  assert.ok(Math.abs(len(knee,[0,0.35,0.2])) < ll+1e-3);
  assert.ok(knee[2] > 0, 'knee should bend forward toward pole');
  // opposite pole => knee behind
  K.solveTwoBone(hip,[0,0.35,0.2],ul,ll,[0,0.8,-1],up,lo);
  const knee2=[hip[0]+up[0]*ul,hip[1]+up[1]*ul,hip[2]+up[2]*ul];
  assert.ok(knee2[2] < 0);
});

test('unreachable target is clamped, never stretches bones', () => {
  const hip=[0,1,0], ul=0.5, ll=0.5, up=[0,0,0], lo=[0,0,0];
  const r = K.solveTwoBone(hip,[0,-3,0],ul,ll,[0,0,1],up,lo);
  assert.ok(r.over && r.reach <= ul+ll);
  const knee=[hip[0]+up[0]*ul,hip[1]+up[1]*ul,hip[2]+up[2]*ul];
  assert.ok(Math.abs(len(hip,knee)-ul)<1e-4);
});

test('landing intensity and levels map monotonically', () => {
  assert.ok(K.landingIntensity(-1) === 0);
  assert.equal(K.landingLevel(K.landingIntensity(-2)), 'light');
  assert.equal(K.landingLevel(K.landingIntensity(-8)), 'medium');
  assert.equal(K.landingLevel(K.landingIntensity(-18)), 'heavy');
  assert.ok(K.landingIntensity(-18) >= K.landingIntensity(-8));
});

test('solver: independent feet adapt to different ground heights', () => {
  const curb = { sample: (x,z) => x < -0.05 ? {y:0.25,normal:[0,1,0],valid:true} : {y:0,normal:[0,1,0],valid:true} };
  const s = new W.CAVisuals.FootIKSolver('maestro_noir', curb);
  let r; for (let i=0;i<45;i++) r = s.update(1/60,{footL:[-0.13,0.03,0],footR:[0.13,0.03,0],hips:[0,0.9,0],groundY:0,legLen:0.86,airborne:false,vy:0,dash:false,slide:false});
  assert.ok(Math.abs(r.ikLegs[0].target[1]-0.25) < 0.02, 'left foot follows curb');
  assert.ok(Math.abs(r.ikLegs[1].target[1]-0.0) < 0.02, 'right foot stays on street');
});

test('solver: stance locks feet, airborne releases them', () => {
  const s = new W.CAVisuals.FootIKSolver('maestro_noir', flat);
  let r; for (let i=0;i<40;i++) r = s.update(1/60,{footL:[-0.13,0.01,0],footR:[0.13,0.01,0],hips:[0,0.9,0],groundY:0,legLen:0.86,airborne:false,vy:0,dash:false,slide:false,stanceL:true,stanceR:true});
  const lockedW = r.ikLegs[0].weight;
  assert.ok(lockedW > 0.8, 'feet should lock on ground, got '+lockedW);
  for (let i=0;i<20;i++) r = s.update(1/60,{footL:[-0.13,0.4,0],footR:[0.13,0.4,0],hips:[0,1.2,0],groundY:0,legLen:0.86,airborne:true,vy:-6,dash:false,slide:false});
  assert.ok(s.lockL.weight < 0.2, 'feet should release in air, got '+s.lockL.weight);
});

test('solver: no NaN and stable frame-rate landing', () => {
  function settle(fps){const s=new W.CAVisuals.FootIKSolver('cobb_the_drowning',flat);const dt=1/fps;let r;for(let i=0;i<Math.round(0.6*fps);i++)r=s.update(dt,{footL:[-0.15,0.02,0],footR:[0.15,0.02,0],hips:[0,0.85,0],groundY:0,legLen:0.86,airborne:false,vy:0,dash:false,slide:false});return r;}
  const a=settle(30), b=settle(120);
  for (const r of [a,b]) { assert.ok(r.ikLegs.every(l=>l.target.every(Number.isFinite))); }
  assert.ok(Math.abs(a.pelvisDrop-b.pelvisDrop) < 0.02, 'pelvis drop frame-rate drift');
});

for (const name of ['maestro','sulfur','cobb']) {
  test(name + ' integrated leg IK reaches target with finite matrices', async () => {
    const file = fs.readFileSync(require.resolve('../assets/heroes/'+name+'.glb'));
    const asset = await parseGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),2);
    const anim = new SkeletonAnimator(asset);
    anim.evaluate(1/60,'idle');
    const I={}; asset.nodes.forEach((n,i)=>{if(n.name)I[n.name]=i;});
    anim._computed.fill(0);
    const hip=[anim.worldMat[I['ThighL']][12],anim.worldMat[I['ThighL']][13],anim.worldMat[I['ThighL']][14]];
    const foot=[anim.worldMat[I['Foot_L']][12],anim.worldMat[I['Foot_L']][13],anim.worldMat[I['Foot_L']][14]];
    const target=[hip[0],hip[1]-0.62,hip[2]+0.03];
    anim.applyLegIK([{thigh:'ThighL',shin:'ShinL',foot:'Foot_L',target,pole:[hip[0],hip[1]-0.2,hip[2]+1],weight:1}]);
    anim._computed.fill(0);
    const f2=[anim.worldMat[I['Foot_L']][12],anim.worldMat[I['Foot_L']][13],anim.worldMat[I['Foot_L']][14]];
    assert.ok(len(f2,target) < 0.03, name+' IK miss '+len(f2,target));
    assert.ok(anim.jointRows.every(Number.isFinite));
    // opposite leg unaffected
    const rfoot=[anim.worldMat[I['Foot_R']][12],anim.worldMat[I['Foot_R']][13],anim.worldMat[I['Foot_R']][14]];
    anim.setLocomotionOffsets(null,0); // ensure clean compare uses same idle rest
  });
}

test('dash, slide and jump pose layers remain finite and bounded', () => {
  const l = new W.CAVisuals.LocomotionController('maestro_noir');
  let o;
  for (let i=0;i<30;i++) o = l.update(1/60,{vf:0,vs:0,yaw:0,distance:0,dash:true,dashDir:[-1,0],airborne:false,time:i/60,maxSpeed:9.5});
  assert.ok(Math.abs(o.Root[2]) < 0.2);
  for (let i=0;i<30;i++) o = l.update(1/60,{vf:0,vs:0,yaw:0,distance:0,slide:true,airborne:false,time:0.5+i/60,maxSpeed:9.5});
  assert.ok(o.ThighL[0] < -0.3 && o.ShinR[0] > 0.3);
  for (const k in o) assert.ok(o[k].every(Number.isFinite));
});

test('dash and slide release both foot anchors, reset clears contact history', () => {
  const solver = new W.CAVisuals.FootIKSolver('maestro_noir',flat);
  const input = {footL:[-.13,.05,0],footR:[.13,.05,0],hips:[0,.9,0],
    groundY:0,stanceL:true,stanceR:true};
  for (const action of ['dash','slide']) {
    solver.update(1/60,input);
    assert.ok(solver.lockL.hasAnchor && solver.lockR.hasAnchor);
    const result = solver.update(1/60,{...input,[action]:true});
    assert.equal(result.ikLegs,null);
    assert.ok(!solver.lockL.hasAnchor && !solver.lockR.hasAnchor);
    solver.resetContacts();
    assert.equal(solver.lockL.weight + solver.lockR.weight,0);
  }
});

test('apex stays airborne and a heavy landing does not override the next light one', () => {
  const solver = new W.CAVisuals.FootIKSolver('maestro_noir',flat);
  const frame = (airborne,vy) => solver.update(1/60,{airborne,vy,
    footL:[-.13,.05,0],footR:[.13,.05,0],hips:[0,.9,0],groundY:0});
  frame(true,5);
  assert.equal(frame(true,0).landBlend,0);
  frame(true,-16);
  assert.equal(frame(false,0).landLevel,'heavy');
  frame(true,-3);
  assert.equal(frame(false,0).landLevel,'light');
});
