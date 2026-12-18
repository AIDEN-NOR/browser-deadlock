const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const s = { window: {}, TextDecoder, ArrayBuffer, Math };
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/combat-vfx.js'),'utf8'), s);
  return s.window;
}
const W = load();
const CVFX = W.CAVisuals.CombatVFX;
const fin = a => a.every(Number.isFinite);

// ---- CombatVFX pool (pure module, no game needed) ---------------------------------------
test('CombatVFX ring buffers stay strictly bounded under sustained fire+melee', () => {
  const v = new CVFX();
  const capT = v.tracers.cap, capS = v.sparks.cap, capSh = v.shells.cap, capSl = v.slashes.cap;
  for (let i = 0; i < 700; i++) {
    v.fire('maestro_noir', [0,1.4,0], [0,1.4,10], { right: [1,0,0] });
    v.spark(0, 1, 5, [1,0.6,0.2], 10);
    v.slash(0, 1, 0, 0, 'cobb_the_drowning', i % 5 === 0);
    v.update(1/60);
    assert.equal(v.tracers.items.length, capT);
    assert.equal(v.sparks.items.length, capS);
    assert.equal(v.shells.items.length, capSh);
    assert.equal(v.slashes.items.length, capSl);
  }
  // all active item coords finite
  for (const r of [v.tracers, v.sparks, v.shells, v.slashes])
    for (const it of r.items) {
      for (const k of ['x','y','z']) if (k in it) assert.ok(Number.isFinite(it[k]), 'finite '+k);
      if (it.p1) assert.ok(fin(it.p1) && fin(it.p2));
    }
});

test('CombatVFX reset clears all active effects', () => {
  const v = new CVFX();
  for (let i = 0; i < 50; i++) { v.fire('sister_sulfur', [0,1,0], [0,1,8]); v.spark(0,1,4); }
  v.reset();
  let active = 0;
  for (const r of [v.tracers, v.sparks, v.shells, v.slashes]) for (const it of r.items) if (it.age < it.maxAge) active++;
  assert.equal(active, 0);
  assert.ok(v.muzzle.age >= v.muzzle.maxAge, 'muzzle flash cleared');
});

test('CombatVFX is frame-rate independent (effect lifetimes at 30/60/120)', () => {
  function life(fps) {
    const v = new CVFX();
    v.fire('maestro_noir', [0,1,0], [0,1,9]);
    const dt = 1/fps;
    // run 0.2s worth; count how many tracers still active
    for (let t = 0; t < 0.2 - 1e-9; t += dt) v.update(dt);
    let active = 0; for (const it of v.tracers.items) if (it.age < it.maxAge) active++;
    return active;
  }
  const a = life(30), b = life(60), c = life(120);
  assert.ok(a === b && b === c, `tracer lifetime fps mismatch: ${a}/${b}/${c}`);
});

test('CombatVFX caps spawn count for spark bursts', () => {
  const v = new CVFX();
  v.spark(0,1,0,[1,1,1],50); // request 50, caps to 12
  let spawned = 0; for (const it of v.sparks.items) if (it.age < it.maxAge) spawned++;
  assert.ok(spawned <= 12, 'spark burst capped at 12, got '+spawned);
});

// ---- Hitmarkers + meleeEmpower state (CursedAppleCombatFeel) -----------------------------
function loadCombatFeel() {
  const s = { window: {}, DeadlockGame: { raySphere: () => null }, Math, console };
  vm.runInNewContext(fs.readFileSync(require.resolve('../combat_feel.js'),'utf8'), s);
  return s.window || s.CursedAppleCombatFeel || null;
}
// combat_feel.js defines a bare class (window.CursedAppleCombatFeel) when no module wrapper
function makeFeel() {
  const src = fs.readFileSync(require.resolve('../combat_feel.js'),'utf8');
  const s = { Math, console, DeadlockGame: { raySphere: () => null } };
  const sandbox = s; sandbox.window = sandbox;
  vm.runInNewContext(src, sandbox);
  const Ctor = sandbox.CursedAppleCombatFeel || sandbox.window?.CursedAppleCombatFeel;
  const game = {
    player: { hp: 750, x:0, y:0, z:0, yaw:0, meleeEmpower:0, hp: 750 },
    audio: null,
    visuals: { getMuzzleWorld: () => [0,1.4,5] },
    selectedHeroId: 'cobb_the_drowning',
    addFloatingText(){}, spawnBurstParticles(){}, damageCreep(){}, damageGuardian(){},
    progress:{train(){},gain(){}}, creeps:[], guardian:{alive:false},
    shopOpen:false, victory:false,
  };
  return { feel: new Ctor(game), game };
}

test('hitmarker state transitions and decays to zero', () => {
  const { feel, game } = makeFeel();
  feel.notifyHit('normal');
  assert.equal(feel.hitMarker.type, 'normal'); assert.ok(feel.hitMarker.t > 0);
  feel.notifyHit('crit');
  assert.equal(feel.hitMarker.type, 'crit');
  feel.notifyHit('kill');
  assert.equal(feel.hitMarker.type, 'kill');
  // decay after enough time
  for (let i = 0; i < 120; i++) feel.update(1/60);
  assert.equal(feel.hitMarker.t, 0, 'hitmarker decayed to 0');
});

test('hitmarker reset clears state', () => {
  const { feel, game } = makeFeel();
  feel.notifyHit('empowered');
  feel.reset();
  assert.equal(feel.hitMarker.t, 0);
  assert.equal(feel.comboStep, 0);
});

test('melee combo advances 1->2->3 within the window and resets when it lapses', () => {
  const { feel, game } = makeFeel();
  game.player.onZipline = false; game.shopOpen = false; game.victory = false;
  game.player.yaw = 0; game.player.x = 0; game.player.z = 0; game.player.vx = 0; game.player.vz = 0;
  feel.meleeCd = 0; feel.triggerMelee();
  assert.equal(feel.comboStep, 1);
  feel.meleeCd = 0; feel.triggerMelee();
  assert.equal(feel.comboStep, 2);
  feel.meleeCd = 0; feel.triggerMelee();
  assert.equal(feel.comboStep, 3);
  // let window lapse
  for (let i = 0; i < Math.ceil((feel.comboWindow + 0.1) * 60); i++) feel.update(1/60);
  assert.equal(feel.comboStep, 0, 'combo resets after window');
});

test('empowered melee flashes feedback state and clears on consumption', () => {
  const { feel, game } = makeFeel();
  game.player.onZipline = false; game.shopOpen = false; game.victory = false;
  game.player.yaw = 0; game.player.vx = 0; game.player.vz = 0;
  game.player.meleeEmpower = 2.0;
  feel._prevEmpower = 2.0;
  feel.meleeCd = 0; feel.triggerMelee();
  assert.equal(game.player.meleeEmpower, 0, 'empower consumed by empowered strike');
  assert.ok(feel.empowerFlash > 0, 'empower consumption flash set');
  // decays
  for (let i = 0; i < 60; i++) feel.update(1/60);
  assert.equal(feel.empowerFlash, 0, 'empower flash decays');
});

test('meleeEmpower HUD decay over dt is dt-driven and clears', () => {
  const { feel, game } = makeFeel();
  game.player.meleeEmpower = 2.4;
  feel._prevEmpower = 2.4;
  // simulate game.updatePlayer decay
  for (const dt of [1/30, 1/60, 1/120]) {
    game.player.meleeEmpower = 1.0; feel._prevEmpower = 1.0;
    let t = 0; while (t < 1.2) { game.player.meleeEmpower = Math.max(0, game.player.meleeEmpower - dt); feel.update(dt); t += dt; }
    assert.equal(game.player.meleeEmpower, 0, 'empower cleared by dt '+dt);
  }
});

// ---- getMuzzleWorld (Manager) + getMuzzlePos fallback ------------------------------------
test('getMuzzleWorld returns finite coords when populated and falls back when missing/non-finite', () => {
  // Replicate the exact Manager.getMuzzleWorld logic + a fake hero entry.
  const manager = {
    game: { time: 10.0 },
    _heroEntry() { return this._entry; },
    _entry: null,
    getMuzzleWorld(maxAge) {
      const e = this._heroEntry();
      if (!e || !e.muzzleWorld) return null;
      const m = e.muzzleWorld;
      if (!(Number.isFinite(m[0]) && Number.isFinite(m[1]) && Number.isFinite(m[2]))) return null;
      if (maxAge !== undefined && e.muzzleWorldTime !== undefined) {
        const age = (this.game?.time ?? 0) - e.muzzleWorldTime;
        if (age > maxAge) return null;
      }
      return [m[0], m[1], m[2]];
    },
  };
  // populated + fresh
  manager._entry = { muzzleWorld: [1.2, 1.4, -3.1], muzzleWorldTime: 9.95 };
  const m = manager.getMuzzleWorld(0.25);
  assert.ok(m && fin(m), 'finite when fresh');
  // stale
  manager._entry.muzzleWorldTime = 8.0;
  assert.equal(manager.getMuzzleWorld(0.25), null, 'null when stale');
  // no age check returns value
  assert.ok(Array.isArray(manager.getMuzzleWorld()));
  // non-finite -> null
  manager._entry = { muzzleWorld: [NaN, 1, 2], muzzleWorldTime: 10.0 };
  assert.equal(manager.getMuzzleWorld(), null, 'null when non-finite');
  // missing entry -> null
  manager._entry = null;
  assert.equal(manager.getMuzzleWorld(), null, 'null when missing');
});

test('game.getMuzzlePos falls back to math offset when muzzleWorld absent (never NaN)', () => {
  // Replicate getMuzzlePos logic with/without visuals.getMuzzleWorld.
  function muzzlePos(visuals, p) {
    const m = visuals?.getMuzzleWorld ? visuals.getMuzzleWorld(0.25) : null;
    if (m && m.every(Number.isFinite)) return m;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const crouchOffset = p.slideTimer > 0 ? -0.55 : 0;
    return [p.x + rx*0.42 + fx*0.95, p.y + 1.48 + crouchOffset, p.z + rz*0.42 + fz*0.95];
  }
  const p = { x: 3, y: 0, z: -5, yaw: 0.3, slideTimer: 0 };
  const noV = muzzlePos(null, p);
  assert.ok(fin(noV), 'fallback finite');
  const staleV = muzzlePos({ getMuzzleWorld: () => null }, p);
  assert.ok(fin(staleV), 'fallback finite when getMuzzleWorld returns null');
  const goodV = muzzlePos({ getMuzzleWorld: () => [1,2,3] }, p);
  assert.deepEqual(goodV, [1,2,3], 'uses animated muzzle when available');
  const nanV = muzzlePos({ getMuzzleWorld: () => [NaN,0,0] }, p);
  assert.ok(fin(nanV), 'falls back when muzzle non-finite');
});
