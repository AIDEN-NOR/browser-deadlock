// tests/phase11-locomotion.test.cjs — Phase 11 locomotion & body physics regression tests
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
const LocomotionController = W.CAVisuals.LocomotionController;
const flat = { sample: () => ({ y: 0, normal: [0, 1, 0], valid: true }) };
function footQuatDelta(a, b) { let d = 0; for (let i = 0; i < 4; i++) d += Math.abs(a[i] - b[i]); return d; }

// ---------- Milestone A: stance foot leveling (previously-dead roll hook now active) ----------
test('M11-A: applyLegIK applies leg.level pitch to the planted foot', async () => {
  const file = fs.readFileSync(require.resolve('../assets/heroes/maestro.glb'));
  const asset = await parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), 2);
  const anim = new SkeletonAnimator(asset);
  anim.evaluate(1/60, 'idle');
  const I = {}; asset.nodes.forEach((n, i) => { if (n.name) I[n.name] = i; });
  const initialMatrix = Array.from(anim.localMat[I['Foot_L']]);
  const base = Array.from(anim.localR[I['Foot_L']]);
  anim.applyLegIK([{ thigh: 'ThighL', shin: 'ShinL', foot: 'Foot_L', target: [0, 0.05, 0.1], pole: [0, -0.3, 1], weight: 1, level: 0.25 }]);
  assert.notDeepEqual(Array.from(anim.localMat[I['Foot_L']]), initialMatrix);
  const withLevel = Array.from(anim.localR[I['Foot_L']]);
  assert.ok(footQuatDelta(base, withLevel) > 1e-4, 'foot rotation changed by level pitch');
  assert.ok(anim.jointRows.every(Number.isFinite), 'matrices finite');
});

test('M11-A: leg.level weight 0 leaves foot pose untouched', async () => {
  const file = fs.readFileSync(require.resolve('../assets/heroes/maestro.glb'));
  const asset = await parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), 2);
  const anim = new SkeletonAnimator(asset);
  anim.evaluate(1/60, 'idle');
  const I = {}; asset.nodes.forEach((n, i) => { if (n.name) I[n.name] = i; });
  anim.applyLegIK([{ thigh: 'ThighL', shin: 'ShinL', foot: 'Foot_L', target: [0, 0.05, 0.1], pole: [0, -0.3, 1], weight: 0, level: 0.25 }]);
  // No weight -> no leg touched; compare to a second clean animator
  const anim2 = new SkeletonAnimator(asset);
  anim2.evaluate(1/60, 'idle');
  assert.ok(Math.abs(anim.localR[I['Foot_L']][3] - anim2.localR[I['Foot_L']][3]) < 1e-9, 'weight 0 no-op');
});

test('M11-A: stance-phase leveling bias signs (heel-up early, toe-down late, neutral mid)', () => {
  function legLevel(phase) {
    const s = new W.CAVisuals.FootIKSolver('maestro_noir', flat);
    let r;
    for (let i = 0; i < 60; i++) r = s.update(1/60, {
      footL: [-0.13, 0.05, 0], footR: [0.13, 0.05, 0], hips: [0, 0.9, 0], groundY: 0,
      stanceL: true, stanceR: true, stancePhaseL: phase, stancePhaseR: phase,
    });
    return r.ikLegs[0].level;
  }
  assert.ok(legLevel(0.1) > 0.05, 'early stance -> heel-up (positive), got ' + legLevel(0.1));
  assert.ok(legLevel(0.9) < -0.05, 'late stance -> toe-down (negative), got ' + legLevel(0.9));
  assert.ok(Math.abs(legLevel(0.5)) < 0.03, 'mid stance ~ neutral, got ' + legLevel(0.5));
});

// ---------- Milestone A: turn-in-place stepping ----------
test('M11-A: turning while stationary raises alternating foot lifts (turn-in-place step)', () => {
  const l = new LocomotionController('maestro_noir');
  let o, maxLift = 0;
  for (let i = 0; i < 120; i++) {
    // stand still but rotate the facing ~2.2 rad/s
    const yaw = i * (2.2 / 60);
    o = l.update(1/60, { vf: 0, vs: 0, yaw, distance: 0, time: i / 60, maxSpeed: 9.5 });
    maxLift = Math.max(maxLift, Math.abs(o.ShinL[0]), Math.abs(o.ShinR[0]));
  }
  assert.ok(l.turnStep > 0.1, 'turnStep engaged while spinning in place, got ' + l.turnStep);
  assert.ok(maxLift > 0.05, 'feet lift during turn-in-place, got ' + maxLift.toFixed(3));
  for (const k in o) assert.ok(o[k].every(Number.isFinite), 'finite offsets');
});

test('M11-A: no turn-in-place stepping while idle (no jitter at rest)', () => {
  const l = new LocomotionController('maestro_noir');
  let o;
  for (let i = 0; i < 120; i++) o = l.update(1/60, { vf: 0, vs: 0, yaw: 0, distance: 0, time: i / 60, maxSpeed: 9.5 });
  assert.ok(l.turnStep < 0.05, 'no turn step at rest, got ' + l.turnStep);
  assert.ok(Math.abs(o.ShinL[0]) < 0.05 && Math.abs(o.ShinR[0]) < 0.05, 'legs quiet at rest');
});

// ---------- Milestone B: body weight & inertia ----------
test('M11-B: direction change carries momentum (overshoot lean) then recovers', () => {
  const l = new LocomotionController('cobb_the_drowning');
  // accelerate forward to a steady run
  for (let i = 0; i < 120; i++) l.update(1/60, { vf: 7, vs: 0, yaw: 0, distance: 7/60, time: i/60, maxSpeed: 9.5 });
  const steady = Math.abs(l.momF - 7);
  // hard lateral cut
  let maxLag = 0;
  for (let i = 0; i < 30; i++) { l.update(1/60, { vf: 7, vs: 6, yaw: 0, distance: 7/60, time: 2 + i/60, maxSpeed: 9.5 }); maxLag = Math.max(maxLag, Math.abs(l.momS - 6)); }
  assert.ok(maxLag > 0.5, 'lateral momentum lags the new velocity (overshoot), got ' + maxLag.toFixed(3));
  assert.ok(steady < 0.3, 'steady-state momentum tracks velocity (no residual lean), got ' + steady.toFixed(3));
});

test('M11-B: COM drop rises under acceleration and settles at constant speed', () => {
  const l = new LocomotionController('cobb_the_drowning');
  let accDrops = 0;
  for (let i = 0; i < 20; i++) l.update(1/60, { vf: i * 0.5, vs: 0, yaw: 0, distance: (i*0.5)/60, time: i/60, maxSpeed: 9.5 });
  accDrops = l.comDrop;
  for (let i = 0; i < 180; i++) l.update(1/60, { vf: 7, vs: 0, yaw: 0, distance: 7/60, time: 1 + i/60, maxSpeed: 9.5 });
  assert.ok(accDrops > 0.001, 'COM drops during acceleration, got ' + accDrops);
  assert.ok(l.comDrop < accDrops, 'COM settles back at constant speed (' + l.comDrop.toFixed(4) + ' < ' + accDrops.toFixed(4) + ')');
});

test('M11-B: momentum/COM offsets never destabilise the pose', () => {
  const l = new LocomotionController('maestro_noir');
  let o;
  for (let i = 0; i < 240; i++) {
    const vf = Math.sin(i / 20) * 7, vs = Math.cos(i / 15) * 5;
    o = l.update(1/60, { vf, vs, yaw: i * 0.01, distance: Math.hypot(vf, vs) / 60, time: i/60, maxSpeed: 9.5 });
  }
  for (const k in o) assert.ok(o[k].every(Number.isFinite), 'finite ' + k);
  assert.ok(Math.abs(o.Spine[0]) < 0.6 && Math.abs(o.Root[2]) < 0.5, 'torso tilt bounded');
});

// ---------- Milestone C: jumping & landing ----------
test('M11-C: takeoff extends the support legs before the tuck', () => {
  const l = new LocomotionController('maestro_noir');
  let o;
  for (let i = 0; i < 40; i++) o = l.update(1/60, { vf: 5, vs: 0, yaw: 0, distance: 5/60, time: i/60, airborne: true, vy: 6, maxSpeed: 9.5 });
  // During the first ~0.2s of rising flight the jump offsets must net-extend (negative Shin bend).
  assert.ok(l.jumpK > 0.5, 'airborne blend engaged');
  const l2 = new LocomotionController('maestro_noir');
  let o2;
  for (let i = 0; i < 8; i++) o2 = l2.update(1/60, { vf: 5, vs: 0, yaw: 0, distance: 5/60, time: i/60, airborne: true, vy: 6.5, maxSpeed: 9.5 });
  // Early rising: Shin net bend should be reduced (push-off extension active)
  assert.ok(o2.ShinL[0] < o.ShinL[0], 'early takeoff has straighter legs than tuck phase (' + o2.ShinL[0].toFixed(3) + ' < ' + o.ShinL[0].toFixed(3) + ')');
});

test('M11-C: heavy hero lands deeper than light hero at the same impact', () => {
  function landing(hero) {
    const l = new LocomotionController(hero);
    let o;
    for (let i = 0; i < 30; i++) o = l.update(1/60, { vf: 4, vs: 0, yaw: 0, distance: 0, time: i/60, landTrigger: i === 3, landLevel: 'heavy', maxSpeed: 9.5 });
    return { drop: l.landDrop, squat: Math.max(Math.abs(o.ThighL[0]), Math.abs(o.ShinL[0])) };
  }
  const cobb = landing('cobb_the_drowning');
  const sulfur = landing('sister_sulfur');
  assert.ok(cobb.drop > sulfur.drop * 1.15, 'Cobb drops deeper: ' + cobb.drop.toFixed(3) + ' vs ' + sulfur.drop.toFixed(3));
  assert.ok(cobb.squat > sulfur.squat, 'Cobb squats harder: ' + cobb.squat.toFixed(3) + ' vs ' + sulfur.squat.toFixed(3));
});

test('M11-C: heavy landing staggers asymmetrically (one leg leads)', () => {
  const l = new LocomotionController('cobb_the_drowning');
  let o;
  for (let i = 0; i < 12; i++) o = l.update(1/60, { vf: 4, vs: 0, yaw: 0, distance: 0, time: i/60, landTrigger: i === 3, landLevel: 'heavy', maxSpeed: 9.5 });
  const asym = Math.abs(o.ThighL[0] - o.ThighR[0]);
  assert.ok(asym > 0.03, 'asymmetric leg loading, got ' + asym.toFixed(4));
});

// ---------- Milestone D: Ren locomotion module ----------
function loadRen() {
  const scope = { window: W, Math, console, WeakMap, Float32Array };
  scope.window.CAVisuals = W.CAVisuals;
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/ren-locomotion.js'), 'utf8'), scope);
  return scope.window.CAVisuals.RenLocomotion;
}

test('M11-D: Ren gait is distance-driven (no slide) and cadence scales with speed', () => {
  const RL = loadRen();
  const l = new RL();
  // walking 2.5 m/s for 1s should advance phase ~2.5*(2.4..) rad
  for (let i = 0; i < 60; i++) l.update(1/60, { speed: 2.5, run: 0.36, air: 0, vy: 0, zip: false, slide: false, yaw: 0 });
  const walkPhase = Math.abs(l.phase);
  const l2 = new RL();
  for (let i = 0; i < 60; i++) l2.update(1/60, { speed: 7, run: 1, air: 0, vy: 0, zip: false, slide: false, yaw: 0 });
  assert.ok(walkPhase > 3, 'walk phase advanced ' + walkPhase.toFixed(2));
  assert.ok(Math.abs(l2.phase) > walkPhase, 'run cadence exceeds walk');
});

test('M11-D: Ren direction change smooths (no instant gait teleport)', () => {
  const RL = loadRen();
  const l = new RL();
  for (let i = 0; i < 60; i++) l.update(1/60, { speed: 6, run: 0.85, air: 0, vy: 0, zip: false, slide: false, yaw: 0, dirSign: 1 });
  const before = l.dirSmooth;
  for (let i = 0; i < 4; i++) l.update(1/60, { speed: 6, run: 0.85, air: 0, vy: 0, zip: false, slide: false, yaw: 0, dirSign: -1 });
  assert.ok(Math.abs(l.dirSmooth) < before, 'dirSmooth eases across zero (got ' + l.dirSmooth.toFixed(3) + ')');
  assert.ok(l.dirSmooth > -1, 'did not snap to -1 immediately');
});

test('M11-D: Ren landing absorption triggers and decays', () => {
  const RL = loadRen();
  const l = new RL();
  for (let i = 0; i < 30; i++) l.update(1/60, { speed: 4, run: 0.6, air: 1, vy: -12, zip: false, slide: false, yaw: 0 });
  assert.ok(l.peakFall <= -12, 'tracked fall velocity');
  l.update(1/60, { speed: 4, run: 0.6, air: 0, vy: 0, zip: false, slide: false, yaw: 0 });
  assert.equal(l.landLevel, 'heavy');
  assert.ok(l.landDrop > 0.05 && l.landBend > 0.3, 'heavy landing drop+bend: ' + l.landDrop.toFixed(3) + '/' + l.landBend.toFixed(3));
  for (let i = 0; i < 240; i++) l.update(1/60, { speed: 4, run: 0.6, air: 0, vy: 0, zip: false, slide: false, yaw: 0 });
  assert.ok(l.landK < 0.05, 'landing decays fully');
});

test('M11-D: Ren foot roll sweeps heel-to-toe with the stride', () => {
  const RL = loadRen();
  const l = new RL();
  let mn = 1e9, mx = -1e9;
  for (let i = 0; i < 240; i++) { l.update(1/60, { speed: 5, run: 0.7, air: 0, vy: 0, zip: false, slide: false, yaw: 0 }); mn = Math.min(mn, l.footRollL); mx = Math.max(mx, l.footRollL); }
  assert.ok(mn < -0.05 && mx > 0.05, 'foot roll sweeps both directions: ' + mn.toFixed(3) + '..' + mx.toFixed(3));
});

test('M11-D: per-hero landing weight ordering (Cobb > Maestro > Sulfur)', () => {
  function dropFor(hero) {
    const l = new LocomotionController(hero);
    let o;
    for (let i = 0; i < 12; i++) o = l.update(1/60, { vf: 4, vs: 0, yaw: 0, distance: 0, time: i/60, landTrigger: i === 3, landLevel: 'heavy', maxSpeed: 9.5 });
    return l.landDrop;
  }
  const cobb = dropFor('cobb_the_drowning'), maestro = dropFor('maestro_noir'), sulfur = dropFor('sister_sulfur');
  assert.ok(cobb > maestro && maestro > sulfur, 'weight ordering cobb>maestro>sulfur: ' + cobb.toFixed(3) + '/' + maestro.toFixed(3) + '/' + sulfur.toFixed(3));
});

// ---------- Milestone E: performance & validation ----------
test('M11-E: turn-in-place stepping is frame-rate independent (30/60/120 fps)', () => {
  function settle(fps) {
    const l = new LocomotionController('maestro_noir');
    for (let i = 0; i < Math.round(1.0 * fps); i++) {
      const yaw = i * (2.0 / fps);
      l.update(1 / fps, { vf: 0, vs: 0, yaw, distance: 0, time: i / fps, maxSpeed: 9.5 });
    }
    return l.turnStep;
  }
  const a = settle(30), b = settle(60), c = settle(120);
  assert.ok(Math.abs(a - b) < 0.08 && Math.abs(b - c) < 0.08, 'turnStep fps drift ' + a.toFixed(3) + '/' + b.toFixed(3) + '/' + c.toFixed(3));
});

test('M11-E: momentum & COM are frame-rate independent', () => {
  function run(fps) {
    const l = new LocomotionController('cobb_the_drowning');
    for (let i = 0; i < Math.round(0.5 * fps); i++) l.update(1 / fps, { vf: 7, vs: 0, yaw: 0, distance: 7/fps, time: i/fps, maxSpeed: 9.5 });
    return l.comDrop;
  }
  const a = run(30), b = run(60), c = run(120);
  assert.ok(Math.abs(a - b) < 0.004 && Math.abs(b - c) < 0.004, 'comDrop fps drift ' + a.toFixed(4) + '/' + b.toFixed(4) + '/' + c.toFixed(4));
});

test('M11-E: Ren update reuses its output object (no per-frame allocation)', () => {
  const RL = loadRen();
  const l = new RL();
  const a = l.update(1/60, { speed: 5, run: 0.7, air: 0, vy: 0, zip: false, slide: false, yaw: 0 });
  const b = l.update(1/60, { speed: 5, run: 0.7, air: 0, vy: 0, zip: false, slide: false, yaw: 0 });
  assert.equal(a, b, 'same output object reused (zero per-frame alloc)');
});

test('M11-E: long-run stability — 30000 frames of varied input stays finite & bounded', () => {
  const l = new LocomotionController('cobb_the_drowning');
  const RL = loadRen(); const ren = new RL();
  let o;
  for (let i = 0; i < 30000; i++) {
    const vf = Math.sin(i * 0.013) * 8, vs = Math.cos(i * 0.009) * 6;
    const yaw = Math.sin(i * 0.004) * 3;
    o = l.update(1/60, { vf, vs, yaw, distance: Math.hypot(vf, vs) / 60, time: i/60, maxSpeed: 9.5,
      airborne: (i % 300) < 20, vy: (i % 300) < 20 ? 5 : 0, landTrigger: (i % 300) === 20, landLevel: 'medium' });
    ren.update(1/60, { speed: Math.hypot(vf, vs), run: 0.8, air: (i%300)<20?1:0, vy: 0, yaw, zip: false, slide: false });
  }
  for (const k in o) assert.ok(o[k].every(Number.isFinite), 'finite ' + k);
  assert.ok(Math.abs(o.Spine[0]) < 0.7 && Math.abs(o.Root[1]) < 0.6, 'bounded torso');
  assert.ok(Number.isFinite(ren.phase) && Number.isFinite(ren.landK), 'ren state finite');
  assert.ok(Math.abs(ren.phase) <= 1e4, 'ren phase wrapped (no precision blow-up)');
});

test('M11-E: landing recovery returns to a clean locomotion pose (no residual crouch)', () => {
  const l = new LocomotionController('maestro_noir');
  for (let i = 0; i < 12; i++) l.update(1/60, { vf: 4, vs: 0, yaw: 0, distance: 0, time: i/60, landTrigger: i === 3, landLevel: 'heavy', maxSpeed: 9.5 });
  let o;
  for (let i = 0; i < 300; i++) o = l.update(1/60, { vf: 0, vs: 0, yaw: 0, distance: 0, time: 2 + i/60, maxSpeed: 9.5 });
  assert.ok(l.landK < 0.02, 'landing fully recovered');
  assert.ok(Math.abs(l.landDrop) < 0.01, 'no residual body drop');
});
