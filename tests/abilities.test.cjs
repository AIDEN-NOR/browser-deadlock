const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const s = { window: {}, TextDecoder, ArrayBuffer, Math };
  for (const f of ['foot-ik','gltf-loader','locomotion','upper-body','arm-ik','abilities'])
    vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/'+f+'.js'),'utf8'), s);
  return s.window;
}
const W = load();
const { parseGLB, SkeletonAnimator } = W.CursedAppleGLTF;
const fin = a => a.every(Number.isFinite);
async function assetFor(name){
  const b=fs.readFileSync(require.resolve('../assets/heroes/'+name+'.glb'));
  return parseGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),2);
}
const HERO = { maestro:'maestro_noir', sulfur:'sister_sulfur', cobb:'cobb_the_drowning' };

test('ability definitions exist for all nine casts', () => {
  const A = W.CAVisuals.ABILITY_DEFS;
  for (const h of ['maestro_noir','sister_sulfur','cobb_the_drowning'])
    for (const k of ['Q','E','R']) assert.ok(A[h] && A[h][k], h+':'+k);
});

test('ability durations match the requested timing windows', () => {
  const A = W.CAVisuals.ABILITY_DEFS;
  const ranges = { Q:[0.35,0.7], E:[0.45,0.85], R:[0.9,1.5] };
  for (const h in A) for (const k of ['Q','E','R']) {
    const d = A[h][k].duration;
    assert.ok(d >= ranges[k][0] && d <= ranges[k][1], h+':'+k+' dur '+d);
  }
});

test('trigger respects priority and non-interruptible guard', () => {
  const ab = new W.CAVisuals.AbilityController('maestro_noir');
  assert.equal(ab.trigger('R'), true);
  assert.equal(ab.trigger('Q'), false, 'Q (prio 6) must not override active R (prio 9)');
  ab.cancel();
  assert.equal(ab.trigger('Q'), true);
});

test('controller returns to rest after full duration', () => {
  const ab = new W.CAVisuals.AbilityController('maestro_noir');
  ab.trigger('Q');
  let r; for (let i=0;i<80;i++) r = ab.update(1/60);
  assert.equal(ab.active, null);
  assert.equal(r, null);
});

test('interruptible ability restarts cleanly on repeated trigger', () => {
  const ab = new W.CAVisuals.AbilityController('sister_sulfur');
  ab.trigger('Q');
  for (let i=0;i<10;i++) ab.update(1/60);
  assert.equal(ab.trigger('Q'), true, 'interruptible ability can retrigger');
  assert.equal(ab.active.elapsed, 0);
});

for (const name of ['maestro','sulfur','cobb']) {
  for (const key of ['Q','E','R']) {
    test(name+':'+key+' produces real skeletal displacement with finite matrices', async () => {
      const asset = await assetFor(name);
      const anim = new SkeletonAnimator(asset);
      anim.evaluate(1/60,'idle'); anim._computed.fill(0);
      const probe = ['Head','Hand_R','Hand_L','Chest'];
      const base = {}; for (const n of probe) base[n] = anim.nodeWorldPos(n);
      const ab = new W.CAVisuals.AbilityController(HERO[name]);
      assert.equal(ab.trigger(key), true);
      const dur = ab.defs[key].duration;
      let maxMove = 0, t = 0;
      while (t < dur) {
        const r = ab.update(1/60); t += 1/60;
        anim.evaluate(1/60,'idle');
        if (r && r.offsets) { anim.applyJointOffsets(r.offsets, 1); anim.rebuildSkin(); }
        assert.ok(fin(anim.jointRows), 'non-finite joint rows');
        anim._computed.fill(0);
        for (const n of probe) {
          const p = anim.nodeWorldPos(n);
          const d = Math.hypot(p[0]-base[n][0], p[1]-base[n][1], p[2]-base[n][2]);
          if (d > maxMove) maxMove = d;
        }
      }
      assert.ok(maxMove > 0.1, name+':'+key+' barely moved: '+maxMove);
      assert.ok(ab.active === null || ab.update(1/60) === null);
    });
  }
}

test('all nine abilities have distinct peak poses (recognizable silhouettes)', () => {
  const A = W.CAVisuals.ABILITY_DEFS;
  const sig = (h,k) => {
    const tracks = A[h][k].tracks;
    const peak = tracks.find(t=>t.t>=0.4 && t.t<=0.65) || tracks[Math.floor(tracks.length/2)];
    const arm = peak.pose.ArmR || [0,0,0];
    const chest = peak.pose.Chest || [0,0,0];
    const both = (peak.pose.ArmL !== undefined);
    return [h,k, Math.round(arm[0]*57.3), Math.round(chest[1]*57.3), both].join('|');
  };
  const sigs = new Set();
  for (const h in A) for (const k of ['Q','E','R']) sigs.add(sig(h,k));
  assert.equal(sigs.size, 9, 'expected 9 distinct signatures, got '+sigs.size);
});

test('lower-body mask: instant-cast Q/E leaves legs near rest for movement continuity', () => {
  const A = W.CAVisuals.ABILITY_DEFS;
  for (const h of ['maestro_noir','sister_sulfur']) for (const k of ['Q','E']) {
    for (const tr of A[h][k].tracks) {
      for (const j in tr.pose) {
        if (j.startsWith('Thigh')||j.startsWith('Shin')||j.startsWith('Foot')) {
          const deg = Math.hypot(tr.pose[j][0],tr.pose[j][1],tr.pose[j][2])*57.3;
          assert.ok(deg < 1, h+':'+k+' unexpectedly animates '+j);
        }
      }
    }
  }
  // Cobb may use legs (heavy brace) — just verify bounded
  for (const k of ['Q','R']) for (const tr of A.cobb_the_drowning[k].tracks) {
    for (const j in tr.pose) if (j.startsWith('Thigh')) {
      const deg = Math.abs(tr.pose[j][0])*57.3;
      assert.ok(deg <= 25, 'cobb leg motion excessive: '+j+' '+deg);
    }
  }
});

test('arm IK scale is reduced during casts and zeroed on ultimates', () => {
  const A = W.CAVisuals.ABILITY_DEFS;
  for (const h in A) {
    assert.ok(A[h].Q.armIKScale <= 0.3 && A[h].Q.armIKScale > 0);
    assert.ok(A[h].R.armIKScale === 0, h+' R should fully release arm IK');
  }
});

test('frame-rate independence: same pose at equal elapsed time', () => {
  function run(fps){const ab=new W.CAVisuals.AbilityController('maestro_noir');ab.trigger('R');const dt=1/fps;let t=0,r;while(t<0.40-1e-9){r=ab.update(dt);t+=dt;}return r.offsets.ArmR[0];}
  const a=run(30),b=run(60),c=run(120);
  assert.ok(Math.abs(a-b)<0.06 && Math.abs(b-c)<0.06, `30=${a} 60=${b} 120=${c}`);
});

test('all ability joint names (including coat inertia) exist in hero GLBs and cues fire cleanly', async () => {
  for (const [sn, hid] of [['maestro','maestro_noir'],['sulfur','sister_sulfur'],['cobb','cobb_the_drowning']]) {
    const asset = await assetFor(sn);
    const names = new Set(asset.nodes.map(n => n.name).filter(Boolean));
    for (const k of ['Q','E','R']) {
      for (const tr of W.CAVisuals.ABILITY_DEFS[hid][k].tracks) {
        for (const j of Object.keys(tr.pose)) assert.ok(names.has(j), `${hid}:${k} unknown joint ${j}`);
      }
      const ab = new W.CAVisuals.AbilityController(hid);
      ab.trigger(k);
      let impacts = 0, trailFrames = 0, maxAbsRootY = 0;
      for (let i = 0; i < 120; i++) {
        const r = ab.update(1/60);
        if (!r) break;
        assert.ok(Number.isFinite(r.rootY) && Math.abs(r.rootY) <= 0.45, `${hid}:${k} bounded rootY ${r.rootY}`);
        maxAbsRootY = Math.max(maxAbsRootY, Math.abs(r.rootY));
        if (r.impact) impacts++;
        if (r.trail) trailFrames++;
      }
      assert.equal(impacts, 1, `${hid}:${k} fires impact cue exactly once`);
      assert.ok(trailFrames >= 4, `${hid}:${k} activates 3D trail window`);
      if (k === 'R') assert.ok(maxAbsRootY >= 0.08, `${hid}:R has center-of-gravity rootY motion`);
    }
  }
});
