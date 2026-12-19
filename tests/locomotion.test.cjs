const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const scope = { window: {}, TextDecoder, ArrayBuffer, Math };
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/gltf-loader.js'), 'utf8'), scope);
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/locomotion.js'), 'utf8'), scope);
  return { GLTF: scope.window.CursedAppleGLTF, V: scope.window.CAVisuals };
}
const { GLTF, V } = load();
const { parseGLB, SkeletonAnimator } = GLTF;
const LocomotionController = V.LocomotionController;

async function assetFor(name) {
  const file = fs.readFileSync(require.resolve('../assets/heroes/' + name + '.glb'));
  return parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), 2);
}
function maxOffset(o) { let m = 0; for (const k in o) m = Math.max(m, Math.abs(o[k][0]), Math.abs(o[k][1]), Math.abs(o[k][2])); return m; }
function run(loco, seconds, inp, fps = 60) {
  const dt = 1 / fps; let o; const n = Math.round(seconds * fps);
  for (let i = 0; i < n; i++) o = loco.update(dt, Object.assign({ time: i * dt, maxSpeed: 9.5 }, inp));
  return o;
}

test('locomotion controller idle is subtle and grounded', () => {
  const l = new LocomotionController('maestro_noir');
  const o = run(l, 3, { vf: 0, vs: 0, yaw: 0, distance: 0 });
  assert.ok(maxOffset(o) < 0.04, 'idle offsets too large: ' + maxOffset(o));
  assert.ok(Math.abs(l.speed) < 1e-3);
});

test('walking and running phase progress with distance and speed', () => {
  const walk = new LocomotionController('maestro_noir'); walk.phase = 0;
  run(walk, 1, { vf: 2.5, vs: 0, yaw: 0, distance: 2.5 / 60 });
  const runC = new LocomotionController('maestro_noir'); runC.phase = 0;
  run(runC, 1, { vf: 7, vs: 0, yaw: 0, distance: 7 / 60 });
  assert.ok(Math.abs(walk.phase) > 0.5, 'walk did not progress');
  assert.ok(Math.abs(runC.phase) > Math.abs(walk.phase), 'run cadence should exceed walk');
  assert.ok(runC.speed > walk.speed);
});

test('backward movement drives a distinct reversed gait', () => {
  const fwd = new LocomotionController('maestro_noir'); fwd.phase = 0;
  run(fwd, 1, { vf: 5, vs: 0, yaw: 0, distance: 5 / 60 });
  const back = new LocomotionController('maestro_noir'); back.phase = 0;
  run(back, 1, { vf: -5, vs: 0, yaw: 0, distance: 5 / 60 });
  assert.ok(fwd.phase > 0 && back.phase < 0, 'backward gait should reverse phase direction');
});

test('acceleration produces forward lean and braking settles', () => {
  const l = new LocomotionController('cobb_the_drowning');
  run(l, 0.2, { vf: 0, vs: 0, yaw: 0, distance: 0 });
  run(l, 0.3, { vf: 7, vs: 0, yaw: 0, distance: 7 / 60 });
  const leanAccel = l.lean;
  assert.ok(leanAccel > 0.02, 'expected forward lean under acceleration, got ' + leanAccel);
  // now brake hard
  for (let i = 0; i < 24; i++) l.update(1 / 60, { vf: 0, vs: 0, yaw: 0, distance: 0, time: i / 60, maxSpeed: 9.5 });
  assert.ok(l.lean < leanAccel, 'lean should reduce when braking/stopped');
});

test('lateral movement produces lateral leaning bound', () => {
  const l = new LocomotionController('maestro_noir');
  run(l, 0.6, { vf: 0, vs: 6, yaw: 0, distance: 6 / 60 });
  assert.ok(Math.abs(l.lateral) > 0.01 && Math.abs(l.lateral) <= 0.17, 'lateral lean out of range: ' + l.lateral);
});

test('gait phase is frame-rate independent', () => {
  const a = new LocomotionController('maestro_noir'); a.phase = 0;
  run(a, 1, { vf: 6, vs: 0, yaw: 0, distance: 6 / 30 }, 30);
  const b = new LocomotionController('maestro_noir'); b.phase = 0;
  run(b, 1, { vf: 6, vs: 0, yaw: 0, distance: 6 / 120 }, 120);
  assert.ok(Math.abs(a.phase - b.phase) < 0.6, '30 vs 120fps phase differ too much: ' + Math.abs(a.phase - b.phase));
  assert.ok(Math.abs(a.speed - b.speed) < 0.02, 'speed drifted across frame rates');
});

for (const name of ['maestro', 'sulfur', 'cobb']) {
  test(name + ' locomotion layer deforms weighted joints with finite matrices', async () => {
    const asset = await assetFor(name);
    const anim = new SkeletonAnimator(asset);
    const heroId = name === 'maestro' ? 'maestro_noir' : name === 'sulfur' ? 'sister_sulfur' : 'cobb_the_drowning';
    const loco = new LocomotionController(heroId);
    const offs = run(loco, 1, { vf: 6, vs: 0, yaw: 0, distance: 6 / 60 });
    anim.setLocomotionOffsets(null, 0); anim.evaluate(1 / 60, 'run'); const base = Float32Array.from(anim.jointRows);
    anim.setLocomotionOffsets(offs, 1); anim.evaluate(0, 'run'); const lay = anim.jointRows;
    let delta = 0, finite = true;
    for (let i = 0; i < base.length; i++) { if (!Number.isFinite(lay[i])) finite = false; delta = Math.max(delta, Math.abs(base[i] - lay[i])); }
    assert.ok(finite, name + ' produced non-finite matrices');
    assert.ok(delta > 0.02, name + ' locomotion had no measurable effect: ' + delta);
    // Actual vertex displacement on skinned primitives.
    let moved = 0, max = 0;
    anim.setLocomotionOffsets(null, 0); anim.evaluate(1 / 60, 'run');
    const rows0 = Float32Array.from(anim.jointRows);
    anim.setLocomotionOffsets(offs, 1); anim.evaluate(0, 'run');
    const rows1 = anim.jointRows;
    for (const p of asset.primitives) {
      if (!p.joints) continue;
      for (let i = 0; i < p.vCount; i += 7) {
        const x = p.pos[3 * i], y = p.pos[3 * i + 1], z = p.pos[3 * i + 2];
        const qa = [0, 0, 0], qb = [0, 0, 0];
        for (let k = 4 * i; k < 4 * i + 4; k++) {
          const w = p.weights[k], o = 12 * p.joints[k];
          for (let r = 0; r < 3; r++) {
            qa[r] += w * (rows0[o + 4 * r] * x + rows0[o + 4 * r + 1] * y + rows0[o + 4 * r + 2] * z + rows0[o + 4 * r + 3]);
            qb[r] += w * (rows1[o + 4 * r] * x + rows1[o + 4 * r + 1] * y + rows1[o + 4 * r + 2] * z + rows1[o + 4 * r + 3]);
          }
        }
        const d = Math.hypot(qa[0] - qb[0], qa[1] - qb[1], qa[2] - qb[2]);
        if (d > 1e-4) moved++; if (d > max) max = d;
      }
    }
    assert.ok(moved > 20 && max > 0.002, name + ' vertex displacement too small: moved=' + moved + ' max=' + max);
  });

  test(name + ' preserves all gameplay animations with locomotion active', async () => {
    const asset = await assetFor(name);
    const anim = new SkeletonAnimator(asset);
    const loco = new LocomotionController('maestro_noir');
    const offs = run(loco, 0.5, { vf: 5, vs: 1, yaw: 0.3, distance: 5 / 60 });
    for (const clip of ['idle', 'run', 'jump', 'dash', 'shoot', 'melee']) {
      anim.setLocomotionOffsets(offs, clip === 'idle' || clip === 'run' ? 1 : 0.35);
      anim.evaluate(1 / 60, clip);
      assert.ok(anim.jointRows.every(Number.isFinite), name + ' ' + clip + ' non-finite');
    }
  });
}

test('shooting while moving keeps legs animated and damps arms', () => {
  const l = new LocomotionController('sister_sulfur');
  run(l, 1, { vf: 6, vs: 0, yaw: 0, distance: 6 / 60 });
  const offs = l.update(1 / 60, { vf: 6, vs: 0, yaw: 0, distance: 0.1, aimWeight: 1, maxSpeed: 9.5, time: 1 });
  const legMove = Math.max(Math.abs(offs.ThighL[0]), Math.abs(offs.ThighR[0]));
  const armMove = Math.max(Math.abs(offs.ArmL[0]), Math.abs(offs.ArmR[0]));
  assert.ok(legMove > 0.05, 'legs should keep moving while shooting');
  assert.ok(armMove < legMove, 'arms should be damped by aim weight');
});

test('strafe mirrors lateral steps and stopping freezes phase', () => {
  // Milestone C: legs now carry a symmetric anatomical base stance (splay) to prevent crossing,
  // so the *step component* mirrors between directions while the stance width is symmetric.
  const stepL = [];
  for (const sign of [-1,1]) {
    const l = new LocomotionController('maestro_noir');
    run(l, .6, {vf:0, vs:6*sign, yaw:0, distance:.1});
    l.phase = Math.PI / 2;
    const o = l.update(1/60,{vf:0,vs:6*sign,yaw:0,distance:.1});
    // lateral step magnitude is non-trivial in both directions
    assert.ok(Math.abs(o.ThighL[2]) > .1);
    // stance is symmetric: the two legs are always equal & opposite (no crossing) in any direction
    assert.ok(Math.abs(o.ThighL[2] + o.ThighR[2]) < 1e-6, 'legs mirror left/right');
    stepL.push(o.ThighL[2]);
    const phase = l.phase;
    run(l, 1, {vf:0,vs:0,yaw:0,distance:0});
    assert.equal(l.phase,phase);
    assert.equal(l.stride,0);
  }
  // both strafe directions produce a non-trivial, opposite-signed lateral step
  assert.ok(stepL[0] > 0.05 && stepL[1] < -0.05, 'strafe steps opposite: '+stepL);
});

test('forward recovery releases the bending knee from ground lock on both sides', () => {
  for (const id of ['maestro_noir','sister_sulfur','cobb_the_drowning']) {
    const l = new LocomotionController(id);
    const input = {vf:9, vs:0, yaw:0, distance:.15, maxSpeed:9.5};
    run(l, 1, input);
    for (const phase of [0, Math.PI]) {
      l.phase = phase;
      const pose = l.update(1/60, input);
      assert.equal(l.stanceL, phase !== 0);
      assert.equal(l.stanceR, phase === 0);
      assert.equal(pose.ShinL[0] > pose.ShinR[0], phase === 0);
    }
  }
});

test('Maestro banks into turns, releases both feet in flight and settles on stop', () => {
  for (const fps of [30,60,120]) {
    const l = new LocomotionController('maestro_noir');
    const move = { vf:9, vs:0, maxSpeed:9.5 };
    for(let i=0;i<fps;i++) l.update(1/fps,{...move,yaw:i*2/fps});
    assert.ok(l.bank > .035 && l.bank <= .05);
    l.update(1/fps,{...move,airborne:true,vy:6});
    assert.ok(!l.stanceL && !l.stanceR);
    l.update(1/fps,{...move,landTrigger:true,landLevel:'heavy'});
    assert.ok(l.landDrop > .08);
    run(l,2,{vf:0,vs:0,yaw:0},fps);
    assert.ok(l.stanceL && l.stanceR && Math.abs(l.bank)<.001);
  }
});

test('Maestro keeps a quiet upper body and a moving free arm during steady running', () => {
  const l = new LocomotionController('maestro_noir');
  const input = {vf:9.5, vs:0, yaw:0, maxSpeed:9.5};
  run(l, 1, input);
  let min = Infinity, max = -Infinity;
  for (let i=0; i<60; i++) {
    const o = l.update(1/60,input);
    assert.ok(Math.abs(o.Root[2]) < .02);
    assert.ok(Math.abs(o.Chest[1]) < .10);
    min = Math.min(min,o.ArmL[0]);
    max = Math.max(max,o.ArmL[0]);
  }
  assert.ok(max-min > .3 && max-min < .55);
});
