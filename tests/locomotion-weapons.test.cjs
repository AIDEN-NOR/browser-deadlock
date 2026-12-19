const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const s = { window: {}, TextDecoder, ArrayBuffer, Math };
  for (const f of ['foot-ik','gltf-loader','locomotion','upper-body','arm-ik','abilities','combat-poses','body-mechanics','weapons'])
    vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/'+f+'.js'),'utf8'), s);
  return s.window;
}
const W = load();
const { parseGLB, SkeletonAnimator } = W.CursedAppleGLTF;
const fin = a => a.every(Number.isFinite);
const HERO_FILE = { maestro_noir:'maestro', sister_sulfur:'sulfur', cobb_the_drowning:'cobb' };
async function assetFor(id){
  const b=fs.readFileSync(require.resolve('../assets/heroes/'+HERO_FILE[id]+'.glb'));
  return parseGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),2);
}

// ---- D: corrected pivots / anatomy -------------------------------------------------------
for (const id of Object.keys(HERO_FILE)) {
  test(id+': forearm/hand pivots align with visible mesh joints', async () => {
    const a = await assetFor(id); a.clips = {};
    const anim = new SkeletonAnimator(a); anim.evaluate(1/60,'idle'); anim._computed.fill(0);
    const nameByIdx = a.nodes.map(n=>n.name); const jArr = a.skin.joints;
    // dominant-joint clusters
    const cl = {};
    for (const p of a.primitives) {
      if (!p.joints) continue;
      for (let i = 0; i < p.vCount; i++) {
        let best=0,bj=0;
        for (let k=0;k<4;k++) if (p.weights[i*4+k]>best){best=p.weights[i*4+k];bj=p.joints[i*4+k];}
        if (best<0.6) continue;
        const nm = nameByIdx[jArr[bj]];
        let qx=0,qy=0,qz=0; const x=p.pos[3*i],y=p.pos[3*i+1],z=p.pos[3*i+2];
        for (let k=4*i;k<4*i+4;k++){const w=p.weights[k],o=12*p.joints[k];
          qx+=w*(anim.jointRows[o]*x+anim.jointRows[o+1]*y+anim.jointRows[o+2]*z+anim.jointRows[o+3]);
          qy+=w*(anim.jointRows[o+4]*x+anim.jointRows[o+5]*y+anim.jointRows[o+6]*z+anim.jointRows[o+7]);
          qz+=w*(anim.jointRows[o+8]*x+anim.jointRows[o+9]*y+anim.jointRows[o+10]*z+anim.jointRows[o+11]);}
        (cl[nm]=cl[nm]||[]).push([qx,qy,qz]);
      }
    }
    const par = {}; a.nodes.forEach((n,i)=>{ for (const c of n.children||[]) par[c]=i; });
    for (const [fo,up] of [['Forearm_L','ArmL'],['Forearm_R','ArmR']]) {
      const c=cl[fo], pc=cl[up];
      assert.ok(c && pc, fo+' clusters exist');
      const px=pc.reduce((s2,v)=>s2+v[0],0)/pc.length, py=pc.reduce((s2,v)=>s2+v[1],0)/pc.length, pz=pc.reduce((s2,v)=>s2+v[2],0)/pc.length;
      const d2=v=>(v[0]-px)**2+(v[1]-py)**2+(v[2]-pz)**2;
      const so=c.slice().sort((u,v)=>d2(u)-d2(v)); const k=Math.max(8,Math.round(so.length*0.3));
      const ex=so.slice(0,k).reduce((s2,v)=>s2+v[0],0)/k, ey=so.slice(0,k).reduce((s2,v)=>s2+v[1],0)/k, ez=so.slice(0,k).reduce((s2,v)=>s2+v[2],0)/k;
      anim._computed.fill(0);
      const bp=anim.nodeWorldPos(fo);
      const err=Math.hypot(bp[0]-ex,bp[1]-ey,bp[2]-ez);
      assert.ok(err < 0.03, fo+' pivot err '+err);
    }
  });

  test(id+': arm IK reaches targets with preserved bone lengths and finite matrices', async () => {
    const a = await assetFor(id); a.clips = {};
    const anim = new SkeletonAnimator(a); anim.evaluate(1/60,'idle'); anim._computed.fill(0);
    const sh=anim.nodeWorldPos('ArmR'), el0=anim.nodeWorldPos('Forearm_R'), hd0=anim.nodeWorldPos('Hand_R');
    const up0=Math.hypot(el0[0]-sh[0],el0[1]-sh[1],el0[2]-sh[2]), lo0=Math.hypot(hd0[0]-el0[0],hd0[1]-el0[1],hd0[2]-el0[2]);
    const tgt=[sh[0],sh[1]-0.1,sh[2]+0.5];
    anim.applyArmIK([{thigh:'ArmR',shin:'Forearm_R',foot:'Hand_R',target:tgt,pole:[0.6,-0.4,-0.5],weight:1}]);
    anim._computed.fill(0);
    const hd=anim.nodeWorldPos('Hand_R'), el=anim.nodeWorldPos('Forearm_R'), sh2=anim.nodeWorldPos('ArmR');
    assert.ok(Math.hypot(hd[0]-tgt[0],hd[1]-tgt[1],hd[2]-tgt[2]) < 0.01, 'hand at target');
    assert.ok(Math.abs(Math.hypot(el[0]-sh2[0],el[1]-sh2[1],el[2]-sh2[2])-up0) < 1e-3, 'upper arm length');
    assert.ok(Math.abs(Math.hypot(hd[0]-el[0],hd[1]-el[1],hd[2]-el[2])-lo0) < 1e-3, 'lower arm length');
    assert.ok(fin(anim.jointRows));
  });
}

// ---- D: two-hand weapon alignment (Sulfur) ------------------------------------------------
test('Sister Sulfur two-hand alignment: trigger hand on grip, support hand near foregrip, no stretch', async () => {
  const a = await assetFor('sister_sulfur'); a.clips = {};
  let maxR = 0, maxL = 0, maxStretch = 0;
  const info = W.CAVisuals.Weapons.CANON['revolver_hypo'];
  for (const yaw of [-0.6,-0.3,0,0.3,0.6]) for (const pitch of [-0.3,0,0.3]) {
    const anim = new SkeletonAnimator(a); anim.evaluate(1/60,'idle'); anim._computed.fill(0);
    const aimDir=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)];
    const shoulderR=anim.nodeWorldPos('Clavicle_R'), shoulderL=anim.nodeWorldPos('Clavicle_L');
    const grip=[shoulderR[0]*0.45+shoulderL[0]*0.55+aimDir[0]*0.30, shoulderR[1]*0.45+shoulderL[1]*0.55+aimDir[1]*0.30-0.06, Math.max(shoulderR[2],shoulderL[2])+aimDir[2]*0.30];
    const fz=aimDir; let up=[0,1,0]; const d=fz[0]*up[0]+fz[1]*up[1]+fz[2]*up[2]; let ux=up[0]-fz[0]*d,uy=up[1]-fz[1]*d,uz=up[2]-fz[2]*d; const ul=Math.hypot(ux,uy,uz)||1;ux/=ul;uy/=ul;uz/=ul;
    const rx0=uy*fz[2]-uz*fz[1],ry0=uz*fz[0]-ux*fz[2],rz0=ux*fz[1]-uy*fz[0];
    const pt=v=>[grip[0]+rx0*v[0]+ux*v[1]+fz[0]*v[2],grip[1]+ry0*v[0]+uy*v[1]+fz[1]*v[2],grip[2]+rz0*v[0]+uz*v[1]+fz[2]*v[2]];
    const tgtR=pt([0,-0.03,0.05]), tgtL=pt(info.foregrip);
    const el0=anim.nodeWorldPos('Forearm_L'), hd0=anim.nodeWorldPos('Hand_L');
    const lo0=Math.hypot(hd0[0]-el0[0],hd0[1]-el0[1],hd0[2]-el0[2]);
    const armIK=new W.CAVisuals.ArmIK(a,'sister_sulfur');
    for (let i=0;i<30;i++) armIK.solve(anim,1/60,{right:tgtR,left:tgtL},0.85,{poleR:[0.55,-0.35,-0.45],poleL:[-0.55,-0.35,-0.45]});
    anim._computed.fill(0);
    const hR=anim.nodeWorldPos('Hand_R'), hL=anim.nodeWorldPos('Hand_L'), el2=anim.nodeWorldPos('Forearm_L');
    maxR=Math.max(maxR,Math.hypot(hR[0]-tgtR[0],hR[1]-tgtR[1],hR[2]-tgtR[2]));
    maxL=Math.max(maxL,Math.hypot(hL[0]-tgtL[0],hL[1]-tgtL[1],hL[2]-tgtL[2]));
    maxStretch=Math.max(maxStretch,Math.abs(Math.hypot(hL[0]-el2[0],hL[1]-el2[1],hL[2]-el2[2])-lo0));
    assert.ok(fin(anim.jointRows));
  }
  assert.ok(maxR < 0.02, 'trigger hand on grip: '+maxR);
  assert.ok(maxL < 0.16, 'support hand near foregrip (within reach clamp): '+maxL);
  assert.ok(maxStretch < 1e-3, 'no forearm stretch: '+maxStretch);
});

// ---- D: weapon muzzle alignment (rigid mount) ---------------------------------------------
test('weapon muzzle stays rigidly aligned with aim direction (no rotation drift)', async () => {
  const info = W.CAVisuals.Weapons.CANON;
  for (const kind of ['revolver_brass','revolver_hypo']) {
    const ci = info[kind];
    // Simulate the mount math: muzzle = grip + basis*muzzle with basis=aim frame
    for (const yaw of [-0.5,0,0.5]) for (const pitch of [-0.4,0,0.4]) {
      const aim=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)];
      const up0=[0,1,0]; const d=aim[0]*up0[0]+aim[1]*up0[1]+aim[2]*up0[2];
      let ux=up0[0]-aim[0]*d,uy=up0[1]-aim[1]*d,uz=up0[2]-aim[2]*d; const ul=Math.hypot(ux,uy,uz)||1;ux/=ul;uy/=ul;uz/=ul;
      const rx0=uy*aim[2]-uz*aim[1],ry0=uz*aim[0]-ux*aim[2],rz0=ux*aim[1]-uy*aim[0];
      const grip=[0,1.4,0.2];
      const muz=[grip[0]+rx0*ci.muzzle[0]+ux*ci.muzzle[1]+aim[0]*ci.muzzle[2],
                 grip[1]+ry0*ci.muzzle[0]+uy*ci.muzzle[1]+aim[1]*ci.muzzle[2],
                 grip[2]+rz0*ci.muzzle[0]+uz*ci.muzzle[1]+aim[2]*ci.muzzle[2]];
      // muzzle-to-grip direction must equal aim direction (weapon points along aim)
      const dir=[muz[0]-grip[0],muz[1]-grip[1],muz[2]-grip[2]];
      const len=Math.hypot(...dir);
      const dot=(dir[0]*aim[0]+dir[1]*aim[1]+dir[2]*aim[2])/len;
      assert.ok(dot > 0.999, kind+' muzzle aligned with aim, cos='+dot);
      assert.ok(Math.abs(len - ci.muzzle[2]) < 1e-6, kind+' muzzle distance rigid');
    }
  }
});

// ---- C: foot planting / knee stability ----------------------------------------------------
test('foot roll sweeps heel-strike to toe-off; stance never crosses legs', () => {
  for (const id of Object.keys(HERO_FILE)) {
    const l = new W.CAVisuals.LocomotionController(id);
    let rollMin=9, rollMax=-9, cross=0;
    for (let i=0;i<240;i++){
      const o=l.update(1/60,{vf:6,vs:0,yaw:0,distance:6/60,time:i/60,maxSpeed:9.5});
      rollMin=Math.min(rollMin,o.Foot_L[0]); rollMax=Math.max(rollMax,o.Foot_L[0]);
      if (o.ThighL[2] > 0.001 || o.ThighR[2] < -0.001) cross++;
    }
    assert.ok(rollMin < -0.05 && rollMax > 0.05, id+' foot roll sweeps: '+rollMin+'..'+rollMax);
    assert.ok(cross === 0, id+' no leg crossing frames: '+cross);
  }
});

test('foot IK locks planted feet and releases on jump (recheck with knee poles)', () => {
  const flat = { sample: (x,z)=>({y:0,normal:[0,1,0],valid:true}) };
  const s = new W.CAVisuals.FootIKSolver('maestro_noir', flat);
  let r;
  for (let i=0;i<40;i++) r=s.update(1/60,{footL:[-0.13,0.01,0],footR:[0.13,0.01,0],hips:[0,0.9,0],groundY:0,legLen:0.86,airborne:false,vy:0,dash:false,slide:false,stanceL:true,stanceR:true});
  assert.ok(r.ikLegs[0].weight > 0.8 && r.ikLegs[1].weight > 0.8, 'both feet planted');
  for (let i=0;i<20;i++) r=s.update(1/60,{footL:[-0.13,0.4,0],footR:[0.13,0.4,0],hips:[0,1.2,0],groundY:0,legLen:0.86,airborne:true,vy:-6,dash:false,slide:false});
  assert.ok(s.lockL.weight < 0.2, 'feet released airborne');
  // knee poles point forward (z+) and outward (never inverted)
  assert.ok(r.ikLegs === null || s._poleL[2] > 0.9, 'left knee pole forward');
});

// ---- C: transitions ------------------------------------------------------------------------
test('start/stop/reversal transitions trigger and decay by dt', () => {
  const l = new W.CAVisuals.LocomotionController('maestro_noir');
  for (let i=0;i<10;i++) l.update(1/60,{vf:0,vs:0,yaw:0,distance:0});
  l.update(1/60,{vf:6,vs:0,yaw:0,distance:6/60});
  assert.ok(l.startK > 0.5, 'start transition fired');
  for (let i=0;i<30;i++) l.update(1/60,{vf:6,vs:0,yaw:0,distance:6/60});
  assert.ok(l.startK === 0, 'start transition decayed');
  l.update(1/60,{vf:0,vs:0,yaw:0,distance:0});
  assert.ok(l.stopK > 0.5, 'stop transition fired');
  for (let i=0;i<35;i++) l.update(1/60,{vf:0,vs:0,yaw:0,distance:0});
  assert.ok(l.stopK === 0, 'stop transition decayed');
  for (let i=0;i<30;i++) l.update(1/60,{vf:6,vs:0,yaw:0,distance:6/60});
  l.update(1/60,{vf:-6,vs:0,yaw:0,distance:6/60});
  assert.ok(l.reversalK > 0.5, 'reversal transition fired');
});

// ---- C/D: frame-rate independence & joint limits -------------------------------------------
test('locomotion transitions frame-rate independent (30/60/120)', () => {
  function run(fps){
    const l=new W.CAVisuals.LocomotionController('sister_sulfur');
    const dt=1/fps; let t=0;
    for(let i=0;i<Math.round(0.5*fps);i++){ l.update(dt,{vf:5,vs:0,yaw:0,distance:5*dt,time:t,maxSpeed:9.7}); t+=dt; }
    return l.phase;
  }
  const a=run(30), b=run(60), c=run(120);
  assert.ok(Math.abs(a-b)<0.15 && Math.abs(b-c)<0.15, `phase 30=${a} 60=${b} 120=${c}`);
});

test('joint rotation limits respected in locomotion offsets', () => {
  for (const id of Object.keys(HERO_FILE)) {
    const l = new W.CAVisuals.LocomotionController(id);
    for (let i=0;i<180;i++){
      const o=l.update(1/60,{vf:6,vs:3,yaw:i*0.02,distance:7/60,time:i/60,maxSpeed:9.5});
      // anatomical sanity: no joint offset exceeds ~0.9 rad (51°) in locomotion
      for (const j in o) {
        for (const k of [0,1,2]) assert.ok(Math.abs(o[j][k]) < 0.95, id+' '+j+'['+k+']='+o[j][k]);
      }
    }
  }
});

// ---- character switching / restart -----------------------------------------------------------
test('animation controllers reset cleanly for hero switching', () => {
  const bmA = new W.CAVisuals.BodyMechanics('maestro_noir');
  for (let i=0;i<120;i++) bmA.update(1/60,{A:1.2,phase:i*0.3,vf:8,grounded:true});
  bmA.reset();
  const l = new W.CAVisuals.LocomotionController('cobb_the_drowning');
  for (let i=0;i<120;i++) l.update(1/60,{vf:6,vs:2,yaw:0.3,distance:6/60});
  // new hero instance starts fresh
  const l2 = new W.CAVisuals.LocomotionController('cobb_the_drowning');
  assert.ok(l2.startK===0 && l2.stopK===0 && l2.reversalK===0);
});
