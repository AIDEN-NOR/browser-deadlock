// tests/living-city.test.cjs — Phase 9 Living City headless tests
// Loads the engine namespace + living-city modules into a vm sandbox with a mock renderer and
// stub particle pool, then exercises build/update/render/district-gating/quality/accessibility.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadModules() {
  const s = { window: {}, Math, console, Float32Array, Uint8Array, ArrayBuffer, Number, JSON, isFinite };
  s.window.location = { protocol: 'http:' };
  s.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  s.window.localStorage = s.localStorage;
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const files = [
    'visuals/environment.js',
    'visuals/living-city/config.js',
    'visuals/living-city/wind.js',
    'visuals/living-city/steam.js',
    'visuals/living-city/street-motion.js',
    'visuals/living-city/window-life.js',
    'visuals/living-city/lightning.js',
    'visuals/living-city/ambient-audio.js',
    'visuals/living-city/living-city.js',
  ];
  for (const f of files) vm.runInNewContext(read(f), s, { filename: f });
  return s;
}

function mockRenderer() {
  const draws = [];
  const gl = { depthMask() {}, blendFunc() {}, SRC_ALPHA: 770, ONE: 1, ONE_MINUS_SRC_ALPHA: 771 };
  return {
    gl, camPos: [0, 4, -40], camTarget: [0, 3, -20], _draws: draws,
    createBatchMesh(pos, nor, col, mat, idx) {
      for (const v of pos) assert.ok(Number.isFinite(v), 'finite batch pos');
      return { pos, nor, col, mat, idx };
    },
    deleteBatchMesh() {},
    drawBatchMesh() { draws.push('batch'); },
    drawTRS(name, pos, rot, scale, color, mat) {
      for (const v of pos) assert.ok(Number.isFinite(v), 'finite TRS pos ' + name);
      for (const v of color) assert.ok(Number.isFinite(v), 'finite TRS color ' + name);
      draws.push('trs:' + name);
    },
    drawBeam(p1, p2) {
      for (const p of [p1, p2]) for (const v of p) assert.ok(Number.isFinite(v), 'finite beam');
      draws.push('beam');
    },
    addPointLight() { draws.push('light'); },
  };
}

function makeGame() {
  const buildings = [];
  for (let z = -96; z <= 96; z += 14) {
    for (const side of [-1, 1]) {
      const w = 11, d = 13, h = 20;
      buildings.push({ court: false, x: side * (13.8 + w * 0.5), y: h * 0.5, z, w, h, d, col: [0.3, 0.2, 0.15], side, roofTower: true });
    }
  }
  // a court building (must be skipped by window-life)
  buildings.push({ court: true, x: 29, y: 10, z: 0, w: 12, h: 20, d: 13, col: [0.2, 0.2, 0.2], side: 1, roofTower: false });
  const renderer = mockRenderer();
  const particles = { spawnCount: 0, spawn() { this.spawnCount++; return 0; }, activeCount: 0 };
  const atmWind = { x: 0.22, z: 0.1, gust: 0.4, strength: 1.0,
    sample(px, py, pz, o) { o.x = 0.22; o.z = 0.1; return o; }, update() {} };
  const atmosphere = { particles, weather: { state: { lightningFreq: 1.0 } }, wind: atmWind, quality: 'high' };
  return {
    buildings, renderer, atmosphere, audio: null, selectedDistrictId: 'brass_bridge',
    postProcess: { preset: 'high' }, neonSigns: [{ x: -13.6, y: 7.4, z: -42, side: -1, col: [1, 0.58, 0.18] }],
    _particles: particles,
  };
}

test('living city: builds deterministic emitters and renders finite geometry', () => {
  const s = loadModules();
  const LC = s.window.CALivingCity;
  assert.ok(LC && LC.LivingCity, 'LivingCity exported');
  const game = makeGame();
  const lc = new LC.LivingCity(game);
  assert.equal(lc.active, true, 'active on brass_bridge');
  assert.ok(lc.steam.sourceCount() > 10, 'steam emitters built: ' + lc.steam.sourceCount());
  assert.ok(lc.street.movers.length > 0, 'street movers built: ' + lc.street.movers.length);
  assert.ok(lc.windows.windows.length > 0, 'windows built: ' + lc.windows.windows.length);

  const r = game.renderer;
  for (let i = 0; i < 180; i++) lc.update(1 / 60);
  assert.ok(game._particles.spawnCount > 0, 'steam spawned into shared pool');
  for (let i = 0; i < 60; i++) { lc.update(1 / 60); lc.render(r); lc.injectLights(r); }
  assert.ok(r._draws.length > 0, 'drew living-city geometry');
});

test('living city: deterministic across two independent builds', () => {
  const s = loadModules();
  const LC = s.window.CALivingCity;
  const a = new LC.LivingCity(makeGame());
  const b = new LC.LivingCity(makeGame());
  assert.equal(a.steam.sourceCount(), b.steam.sourceCount());
  assert.equal(a.street.movers.length, b.street.movers.length);
  assert.equal(a.windows.windows.length, b.windows.windows.length);
  // first steam emitter coordinates identical (deterministic placement)
  if (a.steam.emitters.length && b.steam.emitters.length) {
    assert.equal(a.steam.emitters[0].x.toFixed(4), b.steam.emitters[0].x.toFixed(4));
    assert.equal(a.steam.emitters[0].z.toFixed(4), b.steam.emitters[0].z.toFixed(4));
  }
});

test('living city: district gating isolates other districts', () => {
  const s = loadModules();
  const LC = s.window.CALivingCity;
  const game = makeGame();
  const lc = new LC.LivingCity(game);
  const r = game.renderer;
  lc.setDistrict('jazz_abyss');
  assert.equal(lc.active, false, 'inactive outside brass_bridge');
  const before = r._draws.length;
  lc.update(1 / 60); lc.render(r); lc.injectLights(r);
  assert.equal(r._draws.length, before, 'no draws when inactive');
  lc.setDistrict('brass_bridge');
  assert.equal(lc.active, true, 'reactivates on brass_bridge');
  lc.update(1 / 60); lc.render(r);
  assert.ok(r._draws.length > before, 'draws again when active');
});

test('living city: quality presets scale budgets', () => {
  const s = loadModules();
  const LC = s.window.CALivingCity;
  const lc = new LC.LivingCity(makeGame());
  lc.setQuality('low');
  assert.equal(lc.steam.preset.maxSources, LC.config.PRESETS.low.steam.maxSources);
  assert.equal(lc.quality, 'low');
  lc.setQuality('high');
  assert.equal(lc.quality, 'high');
});

test('living city: lightning accessibility switch disables flashes & draws', () => {
  const s = loadModules();
  const LC = s.window.CALivingCity;
  const game = makeGame();
  const lc = new LC.LivingCity(game);
  const r = game.renderer;
  // Force a strike, then render.
  lc.lightning.timer = 0;
  for (let i = 0; i < 5; i++) { lc.lightning.update(1 / 60, game.renderer.camPos, 1.0, null, game.atmosphere); }
  const before = r._draws.length;
  lc.lightning.render(r);
  assert.ok(r._draws.length > before, 'bolt/flash rendered while enabled');
  // Disable flashes -> no draws, and legacy flash neutralised.
  lc.setLightningFlashes(false);
  game.atmosphere.lightning = { flashIntensity: 0.9, bolts: [{ active: true }] };
  lc.lightning.update(1 / 60, game.renderer.camPos, 1.0, null, game.atmosphere);
  const n0 = r._draws.length;
  lc.lightning.render(r);
  assert.equal(r._draws.length, n0, 'no flashes drawn when disabled');
  assert.equal(game.atmosphere.lightning.flashIntensity, 0, 'legacy flash suppressed');
  assert.equal(game.atmosphere.lightning.bolts[0].active, false, 'legacy bolt suppressed');
});

test('living city: owns strike cadence - legacy lightning held back while active', () => {
  const s = loadModules();
  const LC = s.window.CALivingCity;
  const game = makeGame();
  const lc = new LC.LivingCity(game);
  const legacy = { _timer: 3.0, flashIntensity: 0, bolts: [] };
  game.atmosphere.lightning = legacy;
  // simulate storm frames: legacy would normally strike within ~5s, must be held back.
  for (let i = 0; i < 60 * 30; i++) {
    lc.lightning.update(1 / 60, game.renderer.camPos, 1.0, null, game.atmosphere);
    assert.ok(legacy._timer > 60, 'legacy timer clamped while living city active');
    assert.equal(legacy.flashIntensity, 0, 'legacy never flashes while gated');
  }
});

test('living city releases thunder timer and audio on leaving the bridge', () => {
  const LC = loadModules().window.CALivingCity;
  const game = makeGame();
  const legacy = game.atmosphere.lightning = { _timer: 4, bolts: [] };
  const city = new LC.LivingCity(game);
  assert.ok(Number.isFinite(city.audio.preset.ambientGain));
  city.update(.033);
  let disconnected = false;
  city.audio._playing.add(() => { disconnected = true; });
  city.setDistrict('jazz_abyss');
  assert.equal(legacy._timer, 4);
  assert.ok(disconnected);
  city.setDistrict('brass_bridge');
  city.update(.033);
  legacy._timer = 2;
  city.setEnabled(false);
  assert.equal(legacy._timer, 2);
});
