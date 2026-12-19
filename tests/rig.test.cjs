const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const s = { window: {}, TextDecoder, ArrayBuffer, Math };
  for (const f of ['foot-ik','gltf-loader','locomotion','upper-body','arm-ik','abilities','combat-poses','body-mechanics'])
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

// ---- Phase 7.1/7.2: skeleton & skinning --------------------------------------------------
for (const id of Object.keys(HERO_FILE)) {
  test(id+': spine/clavicle helpers now carry real vertex weights', async () => {
    const a = await assetFor(id);
    const names = new Set(a.nodes.map(n=>n.name));
    for (const j of ['Spine_01','Spine_02','Clavicle_L','Clavicle_R']) assert.ok(names.has(j));
    // count weighted vertices per helper via parsed primitives
    const counts = { Spine_01:0, Spine_02:0, Clavicle_L:0, Clavicle_R:0 };
    const nameByIdx = a.nodes.map(n=>n.name);
    const jArr = a.skin.joints;
    for (const p of a.primitives) {
      if (!p.joints || !p.weights) continue;
      for (let i = 0; i < p.weights.length; i += 4) {
        for (let k = 0; k < 4; k++) {
          const w = p.weights[i+k];
          const nm = nameByIdx[jArr[p.joints[i+k]]];
          if (w > 1e-4 && nm in counts) counts[nm]++;
        }
      }
    }
    assert.ok(counts.Spine_01 > 100, 'Spine_01 weighted: '+counts.Spine_01);
    assert.ok(counts.Spine_02 > 50,  'Spine_02 weighted: '+counts.Spine_02);
    assert.ok(counts.Clavicle_L > 50, 'Clavicle_L weighted: '+counts.Clavicle_L);
    assert.ok(counts.Clavicle_R > 50, 'Clavicle_R weighted: '+counts.Clavicle_R);
  });

  test(id+': skeleton ladder is anatomically ordered (world Y ascending)', async () => {
    const a = await assetFor(id);
    const byName = {}; a.nodes.forEach((n,i)=>{ if(n.name) byName[n.name]=i; });
    const parent = {}; a.nodes.forEach((n,i)=>{ for (const c of n.children||[]) parent[c]=i; });
    const world = {}; const memo = {};
    const wpos = (i) => { if (memo[i]!==undefined) return memo[i]; const t=a.nodes[i].t||[0,0,0];
      const w = parent[i]!==undefined ? wpos(parent[i]).map((v,k)=>v+t[k]) : t.slice(); memo[i]=w; return w; };
    const yS  = wpos(byName['Spine'])[1];
    const yS1 = wpos(byName['Spine_01'])[1];
    const yS2 = wpos(byName['Spine_02'])[1];
    const yC  = wpos(byName['Chest'])[1];
    const yN  = wpos(byName['Neck'])[1];
    assert.ok(yS < yS1 && yS1 < yS2 && yS2 < yN, `spine ladder ordered: ${yS} < ${yS1} < ${yS2} < ${yN}`);
    assert.ok(yC > yS1 && yC < yN, `chest inside upper ladder: ${yC}`);
  });

  test(id+': skinning weights normalized, non-negative, valid indices, bind pose preserved', async () => {
    const a = await assetFor(id);
    const nJ = a.jointCount || a.skin.joints.length;
    assert.ok(nJ <= 64, 'GPU budget');
    let maxErr = 0;
    for (const p of a.primitives) {
      if (!p.weights) continue;
      for (let i = 0; i < p.weights.length; i += 4) {
        let s = 0;
        for (let k = 0; k < 4; k++) {
          const w = p.weights[i+k];
          assert.ok(w >= 0, 'no negative weights');
          assert.ok(p.joints[i+k] < nJ, 'joint index in range');
          s += w;
        }
        maxErr = Math.max(maxErr, Math.abs(s - 1));
      }
    }
    assert.ok(maxErr < 1e-3, 'weights normalized (max err '+maxErr+')');
    // bind pose: with clips disabled (rest pose) the skinning must reproduce source positions
    const anim = new SkeletonAnimator(a);
    a.clips = {}; // disable baked clip -> pure rest pose
    anim.evaluate(1/60, 'idle');
    let maxBindErr = 0;
    for (const p of a.primitives) {
      if (!p.joints) continue;
      for (let i = 0; i < p.vCount; i += 9) {
        const x = p.pos[3*i], y = p.pos[3*i+1], z = p.pos[3*i+2];
        let qx=0, qy=0, qz=0;
        for (let k = 4*i; k < 4*i+4; k++) {
          const w = p.weights[k], o = 12*p.joints[k];
          qx += w*(anim.jointRows[o+0]*x+anim.jointRows[o+1]*y+anim.jointRows[o+2]*z+anim.jointRows[o+3]);
          qy += w*(anim.jointRows[o+4]*x+anim.jointRows[o+5]*y+anim.jointRows[o+6]*z+anim.jointRows[o+7]);
          qz += w*(anim.jointRows[o+8]*x+anim.jointRows[o+9]*y+anim.jointRows[o+10]*z+anim.jointRows[o+11]);
        }
        const d = Math.max(Math.abs(qx-x), Math.abs(qy-y), Math.abs(qz-z)); if (d > maxBindErr) maxBindErr = d;
      }
    }
    assert.ok(maxBindErr < 1e-3, 'bind-pose reconstruction error '+maxBindErr);
  });
}

// ---- Phase 7.3: body mechanics -----------------------------------------------------------
test('body mechanics drives weighted spine/clavicle helpers with finite transforms', async () => {
  for (const id of Object.keys(HERO_FILE)) {
    const asset = await assetFor(id);
    const anim = new SkeletonAnimator(asset);
    const bm = new W.CAVisuals.BodyMechanics(id);
    let res;
    for (let i = 0; i < 40; i++) res = bm.update(1/60, { A:1.0, phase:i*0.4, vf:6, vs:2, accelF:8, lean:0.12, grounded:true });
    anim.evaluate(1/60,'idle');
    anim.applyJointOffsets(res.rot, 1);
    anim.applyJointTranslations(res.trn, 1);
    anim.rebuildSkin();
    assert.ok(fin(anim.jointRows), id+' finite jointRows');
    anim._computed.fill(0);
    const d = (n) => { const p = anim.nodeWorldPos(n); return Math.hypot(p[0]-base[n][0], p[1]-base[n][1], p[2]-base[n][2]); };
    anim.evaluate(1/60,'idle'); anim._computed.fill(0);
    const base = {}; for (const n of ['Spine_01','Spine_02','Clavicle_L','Clavicle_R']) base[n] = anim.nodeWorldPos(n);
    anim.applyJointOffsets(res.rot, 1); anim.applyJointTranslations(res.trn, 1); anim.rebuildSkin(); anim._computed.fill(0);
    assert.ok(d('Spine_01') > 0.01, id+' Spine_01 moves: '+d('Spine_01'));
    assert.ok(d('Clavicle_L') > 0.02, id+' Clavicle_L moves: '+d('Clavicle_L'));
  }
});

test('body mechanics: landing compresses hips, braking counter-bends the spine', () => {
  const bm = new W.CAVisuals.BodyMechanics('cobb_the_drowning');
  let r;
  for (let i = 0; i < 30; i++) r = bm.update(1/60, { A:0, grounded:true, landK:1, landLevel:'heavy' });
  assert.ok(r.summary.hipDrop > 0.05, 'landing compresses hips: '+r.summary.hipDrop);
  assert.ok(r.rot.Spine_01[0] > 0.1, 'spine flexes on landing');
  const bm2 = new W.CAVisuals.BodyMechanics('maestro_noir');
  for (let i = 0; i < 40; i++) r = bm2.update(1/60, { A:1.2, phase:i*0.3, vf:-6, accelF:-20, lean:0.15, grounded:true, pelvisYaw:0.1 });
  assert.ok(Math.abs(r.summary.counter) > 0.02, 'spine counter-rotation against pelvis: '+r.summary.counter);
  assert.ok(r.summary.hipFwd < 0, 'braking drives hips backward');
});

test('body mechanics is frame-rate independent', () => {
  function run(fps){const bm=new W.CAVisuals.BodyMechanics('sister_sulfur');const dt=1/fps;let r,t=0;for(let i=0;i<Math.round(0.5*fps);i++){r=bm.update(dt,{A:1,phase:t*5,vf:5,grounded:true});t+=dt;}return r.summary.hipSide;}
  const a=run(30), b=run(60), c=run(120);
  assert.ok(Math.abs(a-b)<0.02 && Math.abs(b-c)<0.02, `30=${a} 60=${b} 120=${c}`);
});

test('body mechanics reset clears state (no accumulation across respawns)', () => {
  const bm = new W.CAVisuals.BodyMechanics('maestro_noir');
  for (let i = 0; i < 120; i++) bm.update(1/60, { A:1.2, phase:i*0.3, vf:8, ground:true });
  bm.reset();
  assert.ok(Math.abs(bm.hipDrop) < 1e-9 && Math.abs(bm.hipSide) < 1e-9 && Math.abs(bm.s1) < 1e-9);
});

test('Maestro coat offsets stay disabled in locomotion (Phase 7.5 requirement)', async () => {
  const s2 = { window: {}, Math };
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/locomotion.js'),'utf8'), s2);
  const L = s2.window.CAVisuals.LocomotionController;
  const l = new L('maestro_noir');
  let o;
  for (let i = 0; i < 60; i++) o = l.update(1/60, { vf: 7, vs: 0, yaw: 0, distance: 7/60, time: i/60, maxSpeed: 9.5 });
  assert.equal(o.Coat_1[0], 0, 'Coat_1 untouched for Maestro');
  assert.equal(o.Coat_4[0], 0, 'Coat_4 untouched for Maestro');
});
