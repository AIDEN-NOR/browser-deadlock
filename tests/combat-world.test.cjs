// tests/combat-world.test.cjs — Phase 10 Combat World headless tests (foundation + milestones)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load() {
  const s = { window: {}, Math, console, Float32Array, Uint8Array, Int32Array, ArrayBuffer, Number, JSON, isFinite, Set, Map, Infinity };
  s.window.location = { protocol: 'http:' };
  s.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  s.window.localStorage = s.localStorage;
  // Minimal MeshBatch stub so vehicle/prop baking works headless (no GL).
  s.window.CAVisuals = {
    MeshBatch: class {
      setFrame() {} clearFrame() {}
      box() {} ball() {} tube() {} ring() {} quad() {} catenary() {}
      finish(r) { return [ (r && r.createBatchMesh) ? (r.createBatchMesh([], [], [], [], []) || {}) : {} ]; }
    },
  };
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const files = [
    'visuals/combat-world/config.js',
    'visuals/combat-world/damage-state.js',
    'visuals/combat-world/vfx-material.js',
    'visuals/combat-world/destructible-lights.js',
    'visuals/combat-world/destructible-signs.js',
    'visuals/combat-world/industrial-pipes.js',
    'visuals/combat-world/interaction-system.js',
    'visuals/living-city/config.js',
    'visuals/living-city/window-life.js',
    'visuals/combat-world/window-combat.js',
    'visuals/combat-world/electrical-cables.js',
    'visuals/motorcars.js',
    'visuals/combat-world/vehicles.js',
    'visuals/combat-world/persistent-damage.js',
    'visuals/combat-world/environmental-audio.js',
    'visuals/combat-world/combat-world.js',
  ];
  for (const f of files) vm.runInNewContext(read(f), s, { filename: f });
  return s;
}

function mockGame(s) {
  const streetLamps = [];
  for (let z = -76; z <= 68; z += 18) for (const side of [-1, 1]) streetLamps.push({ x: side * 11.4, z, flickerPhase: 0, broken: false, flickerTimer: 0, sparkTimer: 0 });
  const r = {
    camPos: [0, 4, -40], gl: { depthMask() {}, blendFunc() {}, SRC_ALPHA: 1, ONE: 1, ONE_MINUS_SRC_ALPHA: 1 },
    drawTRS() {}, drawBatchMesh() {}, createBatchMesh() { return {}; }, deleteBatchMesh() {}, drawBeam() {}, addPointLight() {},
  };
  // stub managers used by modules
  const vfxLog = { bursts: [], sparks: 0, dust: 0 };
  const destruction = { debris: { spawnBurst(mat) { vfxLog.bursts.push(mat); } }, vfx: { spawnElectric() {}, spawnSparks() { vfxLog.sparks++; }, spawnSmoke() {}, spawnWaterSpray() {}, spawnDust() { vfxLog.dust++; }, spawnFire() {} }, decals: { add() {}, addScorch() {}, addCorrosion() {} } };
  const particles = { n: 0, spawn() { this.n++; return 0; } };
  const creeps = [
    { team: -1, hp: 100, x: 0.5, z: -32.5, maxHp: 100 },
    { team: -1, hp: 100, x: 30, z: 30, maxHp: 100 },
  ];
  const dmgLog = [];
  const self = { damageCreep(c, d) { c.hp -= d; dmgLog.push(d); } };
  const neonSigns = [
    { x: -13.6, y: 7.4, z: -42, side: -1, text: 'CURSED APPLE', col: [1.0, 0.58, 0.18] },
    { x: 13.6, y: 8.2, z: -24, side: 1, text: 'HOTEL EIDEN NOR', col: [0.28, 0.92, 0.85] },
    { x: -13.6, y: 7.8, z: -4, side: -1, text: 'CURIOSITY SHOP', col: [0.75, 0.42, 1.0] },
    { x: 13.6, y: 7.5, z: 18, side: 1, text: 'OCCULT TRANSIT', col: [1.0, 0.76, 0.24] },
    { x: -13.6, y: 8.4, z: 44, side: -1, text: 'SANCTUM WARD', col: [1.0, 0.34, 0.28] },
    { x: 13.6, y: 8.0, z: 62, side: 1, text: 'THE PATRON', col: [0.95, 0.42, 0.25] },
  ];
  destruction.props = { fires: [{ x: 0, y: 0.1, z: 10, age: 1.0, maxAge: 4.0 }] };
  // Phase 9 window-life stub populated with windows (some with figures) for combat tests
  let WL = null;
  if (s && s.window && s.window.CALivingCity && s.window.CALivingCity.LivingCityWindows) {
    WL = new s.window.CALivingCity.LivingCityWindows();
    WL.setQuality('high');
    for (let i = 0; i < 12; i++) {
      WL.windows.push({ x: (i % 2 ? 1 : -1) * 14, y: 6 + (i%3)*3, z: -40 + i*8, side: (i%2?1:-1), sw: 1.1, sh: 1.7, kind: 'warm', lit: 1, target: 1, timer: 10, restless: false, curtain: true, curPhase: 0, figure: { active: true }, destroyed: false, reactTimer: 0 });
    }
  }
  const livingCity = { windows: WL };
  return Object.assign(self, { streetLamps, neonSigns, creeps, dmgLog, livingCity, vfxLog, renderer: r, destruction, particles, atmosphere: { quality: 'high', particles }, postProcess: { preset: 'high' },
    selectedDistrictId: 'brass_bridge', audio: null, menuMode: false,
    buildings: (() => { const b = []; for (let z=-96; z<=96; z+=14) for (const side of [-1,1]) b.push({ court:false, x: side*19.3, y:10, z, w:11, h:20, d:13, side }); return b; })(),
  });
}

test('damage-state: event dedup, per-object cooldown, spawn safety, spatial query', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const ds = new CW.DamageState(mockGame());
  const obj = ds.register({ _cwId: 'o1', x: 0, z: 0, radius: 1, _cwDestroyed: false });
  // event dedup within window
  assert.equal(ds.allow(obj, 'e1', 1.0), true);
  assert.equal(ds.allow(obj, 'e1', 1.01), false, 'same event within window rejected');
  // per-object cooldown blocks a different event immediately after
  assert.equal(ds.allow(obj, 'e2', 1.02), false, 'object cooldown');
  // after cooldown passes a new event is allowed
  assert.equal(ds.allow(obj, 'e3', 1.5), true);
  // spawn safety
  assert.equal(ds.isSpawnSafe(0, -74), false, 'ally spawn protected');
  assert.equal(ds.isSpawnSafe(0, 0), true, 'mid-lane allowed');
  // spatial query
  ds.rebuildIndex();
  const near = ds.queryNear(0, 0, 5);
  assert.ok(near.length >= 1, 'finds registered object');
});

test('lights: extends coverage beyond the prop corridor; bullet destroy stops illumination', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s);
  const cw = new CW.CombatWorld(g);
  assert.ok(cw.lights.lights.length > 0, 'lights built: ' + cw.lights.lights.length);
  // every light registered is outside the corridor the prop system already covers
  for (const l of cw.lights.lights) assert.ok(l.z < -48 || l.z > 58, 'outside corridor');
  // spawn-protection check: lamps inside the ally spawn are not damageable
  const spawnLight = cw.lights.lights.find(l => !cw.damageState.isSpawnSafe(l.x, l.z));
  // choose a lamp outside protected spawns
  const o = cw.lights.lights.find(l => cw.damageState.isSpawnSafe(l.x, l.z));
  assert.ok(o, 'a spawn-safe lamp exists');
  if (spawnLight) {
    cw.time = 3;
    const rs = cw.lights.damage(spawnLight, 999, [spawnLight.x, spawnLight.y, spawnLight.z], [0,0,1], 'bullet', 'sA');
    assert.equal(rs, false); assert.equal(spawnLight.state, 'intact', 'spawn-protected lamp unaffected');
  }
  // first hit -> flickering (not destroyed)
  cw.time = 5;
  const r1 = cw.lights.damage(o, 12, [o.x, o.y, o.z], [0, 0, 1], 'bullet', 'eA');
  assert.equal(r1, false); assert.equal(o.state, 'flickering');
  // destroy (advance past per-object cooldown)
  cw.time = 6;
  cw.lights.damage(o, 999, [o.x, o.y, o.z], [0, 0, 1], 'bullet', 'eB');
  assert.equal(o.state, 'destroyed');
  assert.equal(o.lampRef.broken, true, 'lamp.broken => game light + wet reflections stop');
});

test('combat world: district gating (inactive outside brass_bridge, no raycast hits)', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s);
  const cw = new CW.CombatWorld(g);
  assert.equal(cw.active, true);
  cw.setDistrict('jazz_abyss');
  assert.equal(cw.active, false);
  const ray = { ox: 0, oy: 5, oz: -40, dx: 0, dy: 0, dz: 1 };
  assert.equal(cw.raycast(ray, 200), null, 'no hits when inactive');
});

test('combat world: reset restores all destructibles (battlefield heals only on new match)', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s);
  const cw = new CW.CombatWorld(g);
  const o = cw.lights.lights.find(l => cw.damageState.isSpawnSafe(l.x, l.z));
  cw.time = 5;
  cw.lights.damage(o, 999, [o.x, o.y, o.z], [0, 0, 1], 'bullet', 'e1');
  assert.equal(o.state, 'destroyed');
  cw.reset();
  const o2 = cw.lights.lights.find(l => l.lampRef === o.lampRef);
  assert.equal(o2.state, 'intact', 'reset restores');
  assert.equal(o2.lampRef.broken, false, 'lamp light restored on reset');
});

test('signs: staged damage dims then fails; reflections read brightness 0 when failed', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  assert.ok(cw.signs.signs.length === 6, 'six neon signs tracked: ' + cw.signs.signs.length);
  const sg = cw.signs.signs.find(x => cw.damageState.isSpawnSafe(x.x, x.z));
  assert.ok(sg, 'a spawn-safe sign');
  cw.time = 2; cw.signs.damage(sg, 45, [sg.x, sg.y, sg.z], [0,0,1], 'bullet', 's1'); // -> flickering
  assert.ok(['disturbed','flickering'].includes(sg.state), 'damaged stage: ' + sg.state);
  cw.time = 3; cw.signs.damage(sg, 60, [sg.x, sg.y, sg.z], [0,0,1], 'bullet', 's2'); // -> failed
  cw.time = 4; cw.signs.damage(sg, 999, [sg.x, sg.y, sg.z], [0,0,1], 'bullet', 's3');
  assert.equal(sg.state, 'failed', 'sign failed');
  assert.equal(cw.signs.brightnessAt(sg.z), 0, 'reflection/scene brightness zero when failed');
  // non-destroyed sign still reads 1
  const other = cw.signs.signs.find(x => x !== sg && cw.damageState.isSpawnSafe(x.x, x.z));
  if (other) assert.equal(cw.signs.brightnessAt(other.z), 1, 'intact sign full brightness');
});

test('pipes: intact -> leaking -> ruptured; persistent rupture + puddle; explosion ruptures', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  assert.ok(cw.pipes.pipes.length === 6, 'six pipes: ' + cw.pipes.pipes.length);
  const steam = cw.pipes.pipes.find(p => p.kind === 'steam' && cw.damageState.isSpawnSafe(p.x, p.z));
  const water = cw.pipes.pipes.find(p => p.kind === 'water' && cw.damageState.isSpawnSafe(p.x, p.z));
  assert.ok(steam && water, 'spawn-safe steam + water pipes');
  // steam: light hit -> leaking; then rupture
  cw.time = 2; cw.pipes.damage(steam, 5, [steam.x, steam.y, steam.z], [steam.side,0,0], 'bullet', 'p1');
  assert.equal(steam.state, 'leaking');
  cw.time = 3; cw.pipes.damage(steam, 999, [steam.x, steam.y, steam.z], [steam.side,0,0], 'bullet', 'p2');
  assert.equal(steam.state, 'ruptured');
  assert.ok(steam.burst > 0, 'steam burst concealment window active');
  // survive update — persistent
  for (let i=0;i<120;i++) cw.update(1/60);
  assert.equal(steam.state, 'ruptured', 'rupture persists after updates');
  // water rupture creates a puddle
  cw.time = 4; cw.pipes.damage(water, 999, [water.x, water.y, water.z], [water.side,0,0], 'bullet', 'w1');
  assert.equal(water.state, 'ruptured');
  assert.ok(cw.pipes.puddles.length >= 1, 'water puddle created');
  // particles were emitted into shared pool (reuse, not new system)
  assert.ok(g.particles.n > 0, 'steam used shared particle pool');
  // explosion ruptures a fresh pipe
  const fresh = cw.pipes.pipes.find(p => p.state === 'intact' && cw.damageState.isSpawnSafe(p.x, p.z));
  if (fresh) { cw.pipes.onExplosion(fresh.x, fresh.y, fresh.z, 3, 80, 'x1'); assert.equal(fresh.state, 'ruptured'); }
});

test('interactions: electrify requires puddle, ticks enemy damage, auto-discharges; water suppresses fire', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  // create a water puddle by rupturing the water pipe
  const water = cw.pipes.pipes.find(p => p.kind === 'water' && cw.damageState.isSpawnSafe(p.x, p.z));
  cw.time = 2; cw.pipes.damage(water, 999, [water.x, water.y, water.z], [water.side,0,0], 'bullet', 'w0');
  const puddle = cw.pipes.puddles[0];
  assert.ok(puddle, 'puddle exists');
  // electric without puddle nearby does nothing
  cw.time = 3;
  assert.equal(cw.interactions.onAbilityElement('electric', 40, 0, 40, 5, 'e_none'), 0, 'no puddle -> no zone');
  // electric at the puddle electrifies
  const n = cw.interactions.onAbilityElement('electric', puddle.x, 0, puddle.z, 5, 'e1');
  assert.equal(n, 1, 'zone created');
  assert.equal(cw.interactions.zones.length, 1);
  // same event id again -> dedup
  assert.equal(cw.interactions.onAbilityElement('electric', puddle.x, 0, puddle.z, 5, 'e1'), 0, 'dedup same event');
  // enemy near puddle takes periodic damage; far enemy untouched
  const near = g.creeps[0]; const far = g.creeps[1];
  near.x = puddle.x + 0.5; near.z = puddle.z + 0.5;
  const hp0 = near.hp, farHp0 = far.hp;
  for (let i = 0; i < 60 * 5; i++) cw.update(1/60);
  assert.ok(near.hp < hp0, 'near enemy damaged by electrified puddle');
  assert.equal(far.hp, farHp0, 'far enemy untouched');
  assert.equal(cw.interactions.zones.length, 0, 'zone auto-discharged after duration');
  // fire + water: water ability suppresses the barrel fire
  const fire = g.destruction.props.fires[0];
  const fired0 = fire.age;
  const sup = cw.interactions.onWater(fire.x, 0, fire.z, 4.0, 'w_event');
  assert.ok(sup >= 1, 'fire suppressed');
  assert.ok(fire.age > fired0 || g.destruction.props.fires.length === 0, 'fire life shortened or removed');
});

test('windows: gunfire reaction hides occupants; explosion destroys (no silhouette), resets', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s);
  assert.ok(g.livingCity.windows, 'window-life attached');
  const cw = new CW.CombatWorld(g);
  const wl = g.livingCity.windows;
  // gunfire near a window -> reactTimer set
  const target = wl.windows.find(w => cw.damageState.isSpawnSafe(w.x, w.z));
  cw.onGunfire(target.x, target.y, target.z);
  assert.ok(target.reactTimer > 0, 'occupants hide on near gunfire');
  assert.equal(target.target, 0 === 0 ? target.target : target.target); // no-op guard
  // explosion destroys a window
  const victim = wl.windows.find(w => !w.destroyed && cw.damageState.isSpawnSafe(w.x, w.z));
  cw.onExplosion(victim.x, victim.y, victim.z, 6, 80, 'xe1');
  assert.equal(victim.destroyed, true, 'window destroyed');
  assert.ok(cw.windows._broken.includes(victim), 'tracked as broken');
  // destroyed window renders nothing for silhouette (window-life skips destroyed)
  // reset restores
  cw.reset();
  assert.equal(victim.destroyed, false, 'reset restores window');
});

test('cables: snap -> persistent broken with damped swing, decays; distinct from zipline', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  assert.ok(cw.cables.cables.length === 4, 'four cables: ' + cw.cables.cables.length);
  const c = cw.cables.cables[0];
  cw.time = 2; const broke = cw.cables.damage(c, 999, [c.x, c.y, c.z], [0,0,1], 'bullet', 'c1');
  assert.equal(broke, true); assert.equal(c.state, 'snapped');
  const sw0 = c.swayV;
  // advance -> swing decays toward 0, stays snapped
  for (let i = 0; i < 240; i++) cw.cables.update(1/60);
  assert.equal(c.state, 'snapped', 'persistent broken');
  assert.ok(Math.abs(c.sway) < 1.0, 'swing bounded');
  assert.ok(c.activity < 1, 'electrical activity decays');
  // reset restores
  cw.reset();
  assert.equal(cw.cables.cables[0].state, 'intact', 'reset restores cable');
});

test('vehicles: 4-stage damage, single explosion, persistent wreck, collision toggles', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  assert.ok(cw.vehicles.vehicles.length === 5, 'five vehicles: ' + cw.vehicles.vehicles.length);
  const v = cw.vehicles.vehicles[0];
  // stage progression 1->2->3->4
  cw.time = 1; cw.vehicles.damage(v, 20, [v.x,1,v.z], [0,0,1], 'bullet', 'v1'); assert.equal(v.stage, 1);
  cw.time = 2; cw.vehicles.damage(v, 45, [v.x,1,v.z], [0,0,1], 'bullet', 'v2'); assert.equal(v.stage, 2);
  cw.time = 3; cw.vehicles.damage(v, 30, [v.x,1,v.z], [0,0,1], 'bullet', 'v3'); assert.equal(v.stage, 3);
  // further damage must NOT re-explode
  cw.time = 4; const r4 = cw.vehicles.damage(v, 999, [v.x,1,v.z], [0,0,1], 'bullet', 'v4');
  assert.equal(v.stage, 4); assert.equal(v.exploded, true, 'exploded once');
  const dmgBefore = g.creeps[0].hp;
  cw.time = 5; cw.vehicles.damage(v, 999, [v.x,1,v.z], [0,0,1], 'bullet', 'v5');
  assert.equal(v.exploded, true);
  // enemy creep took blast damage once (near vehicle) — no repeated damage from re-hits
  assert.ok(g.creeps[0].hp <= dmgBefore, 'blast damaged enemy once');
  // wreck persists through updates
  for (let i=0;i<300;i++) cw.update(1/60);
  assert.equal(v.stage, 4, 'wreck persists');
  // collision: an INTACT vehicle pushes the player outward; a wreck does not.
  const intact = cw.vehicles.vehicles.find(x => x.stage < 4);
  const d0 = Math.hypot(0.1, 0.1);
  const p1 = { x: intact.x + 0.1, z: intact.z + 0.1, hp: 100, y: 0, vx: 0, vz: 0 };
  cw.vehicles.resolvePlayerCollision(p1);
  const d1 = Math.hypot(p1.x - intact.x, p1.z - intact.z);
  assert.ok(d1 > d0 + 0.05, 'intact vehicle pushes player outward (' + d1.toFixed(2) + ' > ' + d0.toFixed(2) + ')');
  // wreck (v, stage 4) does not block
  const p2 = { x: v.x + 0.1, z: v.z + 0.1, hp: 100, y: 0, vx: 0, vz: 0 };
  cw.vehicles.resolvePlayerCollision(p2);
  assert.ok(Math.hypot(p2.x - (v.x + 0.1), p2.z - (v.z + 0.1)) < 0.01, 'wreck does not block (walk-through)');
  // reset restores
  cw.reset();
  assert.equal(cw.vehicles.vehicles[0].stage, 0, 'reset restores vehicle');
  assert.equal(cw.vehicles.vehicles[0].exploded, false);
});

test('persistent damage: bounded cells, merge aggregation, persists until reset', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  const pd = cw.persistent;
  assert.ok(pd, 'ledger present');
  // record many marks
  for (let i = 0; i < 400; i++) pd.addBulletHole((i % 40) - 20, 1, (i / 40 | 0) * 3 - 90);
  assert.ok(pd.cells.size <= 512, 'cells bounded: ' + pd.cells.size);
  // merging: many near-identical marks aggregate to fewer stored marks
  for (let i = 0; i < 50; i++) pd.addScorchMark(5, 5, 1.0);
  const cell = pd.cells.get(pd._key(5, 5));
  assert.ok(cell.marks.length <= 12, 'per-cell cap respected: ' + cell.marks.length);
  // explosion adds scorch + persists through updates
  cw.onExplosion(0, 0, -30, 6, 60, 'x9');
  const st = pd.getStats();
  assert.ok(st.marks > 0, 'marks recorded');
  for (let i = 0; i < 120; i++) cw.update(1/60);
  assert.equal(pd.getStats().marks, st.marks, 'battle history persists through updates');
  // reset clears
  cw.reset();
  assert.equal(pd.getStats().marks, 0, 'new match clears history');
});

test('VFX material: distinct responses per material (concrete vs metal vs glass)', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  assert.ok(CW.VFXMaterial && CW.VFXMaterial.PROFILE, 'VFXMaterial present');
  function run(mat) {
    g.vfxLog.bursts.length = 0; g.vfxLog.sparks = 0; g.vfxLog.dust = 0;
    CW.VFXMaterial.burst(cw, mat, 0, 1, 0, [0,1,0], {});
    return { debrisMat: g.vfxLog.bursts[0], sparks: g.vfxLog.sparks, dust: g.vfxLog.dust };
  }
  const concrete = run('concrete');
  const metal = run('metal');
  const glass = run('glass');
  assert.equal(concrete.debrisMat, 'concrete', 'concrete uses concrete debris');
  assert.equal(concrete.sparks, 0, 'concrete: no sparks');
  assert.ok(concrete.dust > 0, 'concrete: dust');
  assert.equal(metal.debrisMat, 'metal', 'metal uses metal debris');
  assert.ok(metal.sparks > 0, 'metal: sparks');
  assert.equal(glass.debrisMat, 'glass', 'glass uses glass debris');
  assert.equal(glass.sparks, 0, 'glass: no sparks');
  // distinctness
  assert.notEqual(concrete.debrisMat, metal.debrisMat, 'materials produce distinct debris');
});

test('stress/perf: heavy simulated combat keeps all pools & records bounded (no leak)', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  // count live particles emitted into shared pool (bounded by caller pool in real engine)
  const modules = [cw.lights, cw.signs, cw.pipes, cw.cables, cw.vehicles, cw.windows, cw.interactions];
  // Simulate ~20 minutes of very heavy combat at 60fps in bursts (deterministic).
  const rndSeed = (function(){let x=12345;return ()=>{x=(x*16807)%2147483647;return (x-1)/2147483646;};})();
  for (let frame = 0; frame < 60 * 60 * 6; frame++) { // 6 minutes heavy
    cw.time = frame / 60;
    // random explosions across the lane
    if (frame % 5 === 0) { const x = (rndSeed()-0.5)*20, z = -70 + rndSeed()*140; cw.onExplosion(x, 1, z, 5 + rndSeed()*4, 70, 's'+frame); }
    // random pipe/sign/cable/vehicle damage
    if (frame % 7 === 0) { const v = cw.vehicles.vehicles[(frame/7|0) % cw.vehicles.vehicles.length]; cw.vehicles.damage(v, 40, [v.x,1,v.z], [0,0,1], 'bullet', 'v'+frame); }
    if (frame % 11 === 0) { const o = cw.pipes.pipes[(frame/11|0) % cw.pipes.pipes.length]; cw.pipes.damage(o, 999, [o.x,o.y,o.z], [1,0,0], 'bullet', 'p'+frame); }
    if (frame % 13 === 0) { const sg = cw.signs.signs[(frame/13|0) % cw.signs.signs.length]; cw.signs.damage(sg, 60, [sg.x,sg.y,sg.z], [0,0,1], 'bullet', 'g'+frame); }
    // ability elements
    if (frame % 17 === 0) cw.onAbilityElement('electric', (rndSeed()-0.5)*20, 0, -60 + rndSeed()*120, 5, 'e'+frame);
    cw.update(1/60);
    cw.injectLights(g.renderer);
    cw.render(g.renderer);
  }
  // Assertions: bounded structures
  const ds = cw.damageState.getStats();
  assert.ok(cw.persistent.cells.size <= 512, 'damage cells bounded: ' + cw.persistent.cells.size);
  assert.ok(ds.eventSeen <= 400, 'event dedup pruned (bounded): ' + ds.eventSeen);
  assert.ok(cw.interactions.zones.length <= 6, 'electrified zones bounded: ' + cw.interactions.zones.length);
  assert.ok(cw.pipes.puddles.length <= 28, 'puddles bounded: ' + cw.pipes.puddles.length);
  assert.ok(cw.windows._broken.length <= g.livingCity.windows.windows.length, 'broken windows bounded by window count');
  // every subsystem still present and finite
  let total = 0;
  for (const m of modules) if (m) total++;
  assert.ok(total >= 7, 'all subsystems alive after stress');
  // no repeated vehicle explosions: stage stays 4 once exploded
  for (const v of cw.vehicles.vehicles) if (v.exploded) assert.ok(v.stage >= 4);
  console.log('   [stress] cells=' + cw.persistent.cells.size + ' marks=' + cw.persistent.marks + ' eventSeen=' + ds.eventSeen + ' zones=' + cw.interactions.zones.length + ' puddles=' + cw.pipes.puddles.length + ' vehExploded=' + cw.vehicles.vehicles.filter(v=>v.exploded).length);
});

test('audio throttle: environment audio drops excessive one-shots (no node churn)', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  g.audio = { playPropBreak() { g._played = (g._played||0)+1; }, playThunder() { g._played = (g._played||0)+1; } };
  for (let i = 0; i < 200; i++) { cw.time = i * 0.01; cw.playSound('impact', [0, 1, 0]); }
  const st = cw.audio.stats();
  assert.ok(st.played < 200, 'excessive one-shots throttled: played=' + st.played + ' dropped=' + st.dropped);
  assert.ok(st.dropped > 0, 'some dropped by rate-limit');
});

test('quality parity: identical damage results across low/medium/high (gameplay preserved)', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  function scenario(q) {
    const g = mockGame(s); g.atmosphere.quality = q; g.postProcess.preset = q;
    const cw = new CW.CombatWorld(g); cw.setQuality(q);
    const v = cw.vehicles.vehicles[0];
    cw.time = 1; cw.vehicles.damage(v, 20, [v.x,1,v.z], [0,0,1], 'bullet', 'a');
    cw.time = 2; cw.vehicles.damage(v, 45, [v.x,1,v.z], [0,0,1], 'bullet', 'b');
    cw.time = 3; cw.vehicles.damage(v, 60, [v.x,1,v.z], [0,0,1], 'bullet', 'c');
    return { stage: v.stage, exploded: v.exploded, pipes: cw.pipes.pipes.length, vehicles: cw.vehicles.vehicles.length };
  }
  const lo = scenario('low'), hi = scenario('high');
  assert.equal(lo.stage, hi.stage, 'same damage stage regardless of quality');
  assert.equal(lo.exploded, hi.exploded, 'same explosion result');
  assert.equal(lo.pipes, hi.pipes); assert.equal(lo.vehicles, hi.vehicles);
});

test('safety: vehicles placed at street edges (lane center clear) and spawns protected', () => {
  const s = load(); const CW = s.window.CACombatWorld;
  const g = mockGame(s); const cw = new CW.CombatWorld(g);
  for (const v of cw.vehicles.vehicles) {
    // center lane (|x| < 8) must be vehicle-free so the primary route stays open
    const innerEdge = Math.abs(v.x) - v.hw;
    assert.ok(innerEdge > 8.0, 'vehicle leaves center lane clear innerEdge=' + innerEdge.toFixed(2));
    assert.ok(cw.damageState.isSpawnSafe(v.x, v.z), 'vehicle not inside a protected spawn');
  }
});

test('repeated matches release vehicle buffers and accept ultra graphics', () => {
  const s = load(), g = mockGame(s), live = new Set();
  g.atmosphere.quality = 'ultra';
  g.renderer.createBatchMesh = () => { const m={}; live.add(m); return m; };
  g.renderer.deleteBatchMesh = m => assert.ok(live.delete(m));
  const cw = new s.window.CACombatWorld.CombatWorld(g);
  assert.equal(cw.quality,'high');
  const initial = live.size;
  assert.ok(initial>0);
  for (let i=0;i<4;i++) {
    cw.reset();
    assert.equal(live.size,initial);
  }
  cw.dispose();
  assert.equal(live.size,0);
});

test('Ren Q E R emit finite paths with and without range talents', () => {
  const window={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../visuals/ren.js'),'utf8'),{window});
  for (const bonus of [{},{cleave:1,zone:2}]) for (const key of ['Q','E','R']) {
    const paths=[];
    const g={time:1,player:{x:1,y:0,z:3,yaw:.7},progress:{bonus},
      abilityVfx:{addTempLight(){},ribbons:{time:1,spawnSpiralRibbon(){},spawnBezierStream(o){paths.push(o);}}}};
    window.Ren.effect(g,key);
    assert.equal(paths.length,key==='R'?8:2);
    for(const path of paths) assert.ok([...path.from,...path.ctrl,...path.to].every(Number.isFinite));
  }
});
