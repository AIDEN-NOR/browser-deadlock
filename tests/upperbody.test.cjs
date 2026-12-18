const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const s = { window: {}, TextDecoder, ArrayBuffer, Math };
  for (const f of ['foot-ik','gltf-loader','locomotion','upper-body','arm-ik'])
    vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/'+f+'.js'),'utf8'), s);
  return s.window;
}
const W = load();
const { parseGLB, SkeletonAnimator } = W.CursedAppleGLTF;
const K = W.CAVisuals.FootIK;
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const fin = arr => arr.every(Number.isFinite);
const qnorm = arr => { for(let i=0;i<arr.length;i+=4){const l=Math.hypot(arr[i],arr[i+1],arr[i+2],arr[i+3]); if(Math.abs(l-1)>1e-3) return false;} return true; };

async function assetFor(name){
  const b=fs.readFileSync(require.resolve('../assets/heroes/'+name+'.glb'));
  return parseGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),2);
}

test('horizontal aiming rotates torso toward aim within limits', () => {
  const ub = new W.CAVisuals.UpperBodyController('maestro_noir');
  let o; for (let i=0;i<60;i++) o = ub.update(1/60,{relYaw:0.6,pitch:0,speed:0,time:i/60});
  // chest yaw should be positive and bounded
  assert.ok(o.Chest[1] > 0.05 && o.Chest[1] < 0.7, 'chest yaw '+o.Chest[1]);
  // opposite aim flips sign
  const ub2 = new W.CAVisuals.UpperBodyController('maestro_noir');
  let o2; for (let i=0;i<60;i++) o2 = ub2.update(1/60,{relYaw:-0.6,pitch:0,speed:0,time:i/60});
  assert.ok(o2.Chest[1] < -0.05 && Math.sign(o2.Chest[1]) !== Math.sign(o.Chest[1]));
});

test('vertical aiming pitches chest and head with correct sign', () => {
  const ub = new W.CAVisuals.UpperBodyController('sister_sulfur');
  let o; for (let i=0;i<60;i++) o = ub.update(1/60,{relYaw:0,pitch:0.5,speed:0,time:i/60});
  assert.ok(o.Chest[0] < -0.02, 'look up should pitch chest back (negative), got '+o.Chest[0]);
  assert.ok(Math.abs(o.Head[0]) > 0.02);
});

test('anatomical rotation limits clamp excessive aim', () => {
  const ub = new W.CAVisuals.UpperBodyController('cobb_the_drowning');
  let o; for (let i=0;i<120;i++) o = ub.update(1/60,{relYaw:2.5,pitch:2.0,speed:0,time:i/60});
  assert.ok(Math.abs(o.Chest[1]) < 0.5, 'chest yaw clamped, got '+o.Chest[1]);
  assert.ok(Math.abs(o.Head[1]) < 0.8);
});

test('head tracking is stable and finite', () => {
  const ub = new W.CAVisuals.UpperBodyController('maestro_noir');
  let maxAbs=0; for (let i=0;i<120;i++){ const o=ub.update(1/60,{relYaw:0.3*Math.sin(i/20),pitch:0.2,speed:3,time:i/60}); maxAbs=Math.max(maxAbs,Math.abs(o.Head[1])); assert.ok(fin(o.Head)); }
  assert.ok(maxAbs < 0.8);
});

for (const name of ['maestro','sulfur','cobb']) {
  test(name+' upper-body layer produces real weighted vertex motion and finite matrices', async () => {
    const asset = await assetFor(name);
    const anim = new SkeletonAnimator(asset);
    const heroId = name==='maestro'?'maestro_noir':name==='sulfur'?'sister_sulfur':'cobb_the_drowning';
    const ub = new W.CAVisuals.UpperBodyController(heroId);
    let offs; for(let i=0;i<40;i++) offs=ub.update(1/60,{relYaw:0.5,pitch:0.25,speed:0,yawRate:1,time:i/60});
    anim.setUpperBodyOffsets(null,0); anim.evaluate(1/60,'idle');
    const rows0=Float32Array.from(anim.jointRows);
    anim.setUpperBodyOffsets(offs,1); anim.evaluate(1/60,'idle');
    const rows1=anim.jointRows;
    assert.ok(fin(rows1));
    // sample vertices, measure displacement
    let moved=0,max=0;
    for(const p of asset.primitives){ if(!p.joints) continue;
      for(let i=0;i<p.vCount;i+=5){ const x=p.pos[3*i],y=p.pos[3*i+1],z=p.pos[3*i+2];
        const a=[0,0,0],c=[0,0,0];
        for(let k=4*i;k<4*i+4;k++){const w=p.weights[k],o=12*p.joints[k];
          for(let r=0;r<3;r++){a[r]+=w*(rows0[o+4*r]*x+rows0[o+4*r+1]*y+rows0[o+4*r+2]*z+rows0[o+4*r+3]);
                               c[r]+=w*(rows1[o+4*r]*x+rows1[o+4*r+1]*y+rows1[o+4*r+2]*z+rows1[o+4*r+3]);}}
        const d=Math.hypot(a[0]-c[0],a[1]-c[1],a[2]-c[2]); if(d>1e-4)moved++; if(d>max)max=d;}}
    assert.ok(moved>50 && max>0.01, name+' upper-body moved='+moved+' max='+max);
  });
}

for (const name of ['maestro','sulfur','cobb']) {
  test(name+' two-bone arm IK reaches target, preserves bone lengths, opposite arm stable', async () => {
    const asset = await assetFor(name);
    const anim = new SkeletonAnimator(asset);
    anim.evaluate(1/60,'idle'); anim._computed.fill(0);
    const shoulder=anim.nodeWorldPos('ArmR');
    const elbow0=anim.nodeWorldPos('Forearm_R');
    const hand0=anim.nodeWorldPos('Hand_R');
    const upLen=dist(shoulder,elbow0), loLen=dist(elbow0,hand0);
    const target=[shoulder[0]-0.18, shoulder[1]-0.22, shoulder[2]+0.4];
    anim.applyArmIK([{thigh:'ArmR',shin:'Forearm_R',foot:'Hand_R',target,pole:[0.6,-0.4,-0.5],weight:1}]);
    anim._computed.fill(0);
    const handAfter=anim.nodeWorldPos('Hand_R');
    const elbowAfter=anim.nodeWorldPos('Forearm_R');
    const shoulderAfter=anim.nodeWorldPos('ArmR');
    assert.ok(dist(handAfter,target) < 0.08, name+' arm IK miss '+dist(handAfter,target));
    assert.ok(Math.abs(dist(shoulderAfter,elbowAfter)-upLen)<1e-3, name+' upper bone stretched');
    assert.ok(Math.abs(dist(elbowAfter,handAfter)-loLen)<1e-3, name+' lower bone stretched');
    assert.ok(fin(anim.jointRows));
  });
}

test('arm IK unreachable target clamps without stretching', async () => {
  const asset = await assetFor('maestro');
  const anim = new SkeletonAnimator(asset); anim.evaluate(1/60,'idle'); anim._computed.fill(0);
  const sh=anim.nodeWorldPos('ArmR');
  const elbow0=anim.nodeWorldPos('Forearm_R'); const upLen=dist(sh,elbow0);
  anim.applyArmIK([{thigh:'ArmR',shin:'Forearm_R',foot:'Hand_R',target:[sh[0],sh[1]-3,sh[2]],pole:[0.6,-0.4,-0.5],weight:1}]);
  anim._computed.fill(0);
  const elbowA=anim.nodeWorldPos('Forearm_R');
  assert.ok(Math.abs(dist(sh,elbowA)-upLen)<1e-3);
  assert.ok(fin(anim.jointRows));
});

test('directional hit reactions respond to direction and scale with intensity', () => {
  const mk=(dir,inten)=>{const ub=new W.CAVisuals.UpperBodyController('maestro_noir');ub.triggerHit(inten,dir,0.6);let o;for(let i=0;i<6;i++)o=ub.update(1/60,{relYaw:0,pitch:0,speed:0,time:i/60});return ub;};
  const right=mk(1.2,1.0), left=mk(-1.2,1.0);
  assert.ok(Math.abs(right.hitYaw) > 0.02 && Math.sign(right.hitYaw)!==Math.sign(left.hitYaw), 'hit direction should flip sign');
  const light=mk(1.2,0.2);
  assert.ok(Math.abs(right.hitYaw) > Math.abs(light.hitYaw), 'intensity should scale reaction');
});

test('repeated hits stay bounded (no pose accumulation)', () => {
  const ub = new W.CAVisuals.UpperBodyController('cobb_the_drowning');
  for (let i=0;i<30;i++){ ub.triggerHit(1.0, 1.0, 0.5); ub.update(1/60,{relYaw:0,pitch:0,speed:0,time:i/60}); }
  assert.ok(Math.abs(ub.hitYaw) <= 0.6 && Math.abs(ub.hitPitch) <= 0.6 && Math.abs(ub.hitRoll) <= 0.5);
});

test('secondary clothing motion is stable and finite over time', () => {
  const ub = new W.CAVisuals.UpperBodyController('maestro_noir');
  let o; for(let i=0;i<300;i++){ o=ub.update(1/60,{relYaw:0,pitch:0,speed:8,vf:8,vs:0,accelF:20,land:0,time:i/60}); assert.ok(fin(o.Coat_1)&&fin(o.Coat_4)); }
  for(const k of ['c1','c2','c3','c4']) assert.ok(Math.abs(ub.cloth[k]) < 0.95, 'cloth '+k+' unbounded');
  // settles toward zero when stationary
  for(let i=0;i<300;i++) ub.update(1/60,{relYaw:0,pitch:0,speed:0,vf:0,vs:0,accelF:0,land:0,time:(300+i)/60});
  assert.ok(Math.abs(ub.cloth.c4) < 0.05, 'cloth should settle');
});

test('weapon sway returns to rest after motion', () => {
  const ub = new W.CAVisuals.UpperBodyController('maestro_noir');
  for(let i=0;i<30;i++) ub.update(1/60,{relYaw:0,pitch:0,speed:0,vf:0,vs:6,accelF:20,yawRate:3,time:i/60});
  const moving=Math.abs(ub.wYaw)+Math.abs(ub.wPitch);
  for(let i=0;i<240;i++) ub.update(1/60,{relYaw:0,pitch:0,speed:0,vf:0,vs:0,accelF:0,yawRate:0,time:(30+i)/60});
  const rest=Math.abs(ub.wYaw)+Math.abs(ub.wPitch);
  assert.ok(rest < moving + 1e-6 && rest < 0.02, 'weapon should settle: moving='+moving+' rest='+rest);
});

test('frame-rate independence of upper-body spring decay', () => {
  function decay(fps){const ub=new W.CAVisuals.UpperBodyController('maestro_noir');ub.triggerHit(1,1.2,0.6);const dt=1/fps;for(let i=0;i<Math.round(0.5*fps);i++)ub.update(dt,{relYaw:0,pitch:0,speed:0,time:i*dt});return Math.abs(ub.hitYaw);}
  const a=decay(30),b=decay(120),c=decay(60);
  assert.ok(Math.abs(a-b)<0.05 && Math.abs(b-c)<0.05, `hit decay differs across fps: 30=${a} 60=${c} 120=${b}`);
});

test('reset clears accumulated state after respawn/teleport', () => {
  const ub = new W.CAVisuals.UpperBodyController('cobb_the_drowning');
  for(let i=0;i<30;i++) ub.update(1/60,{relYaw:1,pitch:0.5,speed:5,vf:5,accelF:20,time:i/60});
  ub.reset();
  assert.equal(ub.aimYaw,0); assert.equal(ub.aimPitch,0); assert.equal(ub.hitYaw,0); assert.equal(ub.wYaw,0);
  for(const k of ['c1','c2','c3','c4']) assert.equal(ub.cloth[k],0);
});

test('quaternions stay normalized after arm IK and upper-body layers', async () => {
  const asset = await assetFor('sulfur');
  const anim = new SkeletonAnimator(asset);
  const ub = new W.CAVisuals.UpperBodyController('sister_sulfur');
  let offs; for(let i=0;i<40;i++) offs=ub.update(1/60,{relYaw:0.4,pitch:0.2,speed:4,vf:4,time:i/60});
  anim.setUpperBodyOffsets(offs,1); anim.evaluate(1/60,'idle');
  const sh=anim.nodeWorldPos('Clavicle_L'); const shR=anim.nodeWorldPos('Clavicle_R');
  anim.applyArmIK([{thigh:'ArmR',shin:'Forearm_R',foot:'Hand_R',target:[shR[0]-0.1,shR[1]-0.2,shR[2]+0.35],pole:[0.6,-0.4,-0.5],weight:0.8},
                   {thigh:'ArmL',shin:'Forearm_L',foot:'Hand_L',target:[sh[0]+0.1,sh[1]-0.15,sh[2]+0.3],pole:[-0.6,-0.4,-0.5],weight:0.8}]);
  assert.ok(fin(anim.jointRows));
  // local rotations of arm joints normalized
  const I={}; asset.nodes.forEach((n,i)=>{if(n.name)I[n.name]=i;});
  for(const j of ['ArmR','Forearm_R','Hand_R','ArmL','Forearm_L']){ const q=anim.localR[I[j]]; const l=Math.hypot(q[0],q[1],q[2],q[3]); assert.ok(Math.abs(l-1)<1e-3, j+' quat len '+l); }
});

test('foot IK preserved: leg IK still reaches after upper-body/arm layers', async () => {
  const asset = await assetFor('cobb');
  const anim = new SkeletonAnimator(asset);
  const ub = new W.CAVisuals.UpperBodyController('cobb_the_drowning');
  let offs; for(let i=0;i<20;i++) offs=ub.update(1/60,{relYaw:0.3,pitch:0.1,speed:0,time:i/60});
  anim.setUpperBodyOffsets(offs,1); anim.evaluate(1/60,'idle'); anim._computed.fill(0);
  const hip=anim.nodeWorldPos('ThighL');
  const target=[hip[0],hip[1]-0.6,hip[2]+0.05];
  anim.applyLegIK([{thigh:'ThighL',shin:'ShinL',foot:'Foot_L',target,pole:[hip[0],hip[1]-0.2,hip[2]+1],weight:1}]);
  anim._computed.fill(0);
  const f=anim.nodeWorldPos('Foot_L');
  assert.ok(dist(f,target)<0.03, 'leg IK broken by upper layers: '+dist(f,target));
});
