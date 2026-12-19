// tests/ability-vfx.test.cjs — Regression test suite for Phase 9 Cinematic Ability VFX Overhaul
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createMockGL() {
  let id = 1;
  const createdBuffers = new Set();
  const deletedBuffers = new Set();
  const createdPrograms = new Set();
  const deletedPrograms = new Set();
  const state = {
    depthMask: true,
    cullFace: true,
    blendSrc: 0x0302,
    blendDst: 0x0303,
    program: null,
    drawCalls: 0,
  };
  const gl = {
    VERTEX_SHADER: 0x8B31,
    FRAGMENT_SHADER: 0x8B30,
    COMPILE_STATUS: 0x8B81,
    LINK_STATUS: 0x8B82,
    ARRAY_BUFFER: 0x8892,
    DYNAMIC_DRAW: 0x88E8,
    STATIC_DRAW: 0x88E4,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    CULL_FACE: 0x0B44,
    BACK: 0x0405,
    DEPTH_TEST: 0x0B71,
    BLEND: 0x0BE2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    ONE: 1,
    _state: state,
    _createdBuffers: createdBuffers,
    _deletedBuffers: deletedBuffers,
    _createdPrograms: createdPrograms,
    _deletedPrograms: deletedPrograms,
    createShader: () => ({ id: id++ }),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader: () => {},
    createProgram: () => { const p = { id: id++ }; createdPrograms.add(p); return p; },
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram: (p) => { if (p) deletedPrograms.add(p); },
    getAttribLocation: (p, name) => (name.length % 6),
    getUniformLocation: (p, name) => ({ name }),
    createBuffer: () => { const b = { id: id++ }; createdBuffers.add(b); return b; },
    deleteBuffer: (b) => { if (b) deletedBuffers.add(b); },
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    useProgram: (p) => { state.program = p; },
    uniformMatrix4fv: () => {},
    uniform3fv: () => {},
    uniform4fv: () => {},
    uniform1f: () => {},
    enableVertexAttribArray: () => {},
    disableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    depthMask: (v) => { state.depthMask = v; },
    enable: (cap) => { if (cap === 0x0B44) state.cullFace = true; },
    disable: (cap) => { if (cap === 0x0B44) state.cullFace = false; },
    cullFace: () => {},
    blendFunc: (s, d) => { state.blendSrc = s; state.blendDst = d; },
    drawArrays: () => { state.drawCalls++; },
    getError: () => 0,
  };
  return gl;
}

function loadVFXEnv() {
  const gl = createMockGL();
  const mainProg = { id: 9999 };
  const lights = [];
  const renderer = {
    gl,
    prog: mainProg,
    boundMesh: 'something',
    wetness: 0.72,
    camPos: [0, 4, -55],
    viewMat: new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
    vpMat: new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
    addPointLight(x, y, z, radius, r, g, b) {
      lights.push({ x, y, z, radius, r, g, b });
    },
  };

  const scope = {
    window: {},
    Math,
    console,
    Float32Array,
    Map,
    Set,
    WeakSet,
    CursedApple3D: {
      mat4TRS(out) { out.fill(0); out[0] = out[5] = out[10] = out[15] = 1; return out; },
    },
  };
  scope.window = scope;

  for (const f of [
    'visuals/vfx-shaders.js',
    'visuals/vfx-particles.js',
    'visuals/vfx-ribbons.js',
    'visuals/vfx-lightning.js',
    'visuals/vfx-water.js',
    'visuals/vfx-magic.js',
    'visuals/ability-vfx.js',
  ]) {
    vm.runInNewContext(fs.readFileSync(require.resolve('../' + f), 'utf8'), scope);
  }

  const game = {
    selectedHeroId: 'maestro_noir',
    renderer,
    player: { x: 0, y: 0, z: -48, yaw: 0, ward: 0, hp: 500, maxHp: 750 },
    creeps: [
      { id: 1, team: -1, hp: 100, x: 0, y: 0, z: -40, markedTimer: 0 },
      { id: 2, team: -1, hp: 100, x: 2.5, y: 0, z: -36, markedTimer: 0 },
      { id: 3, team: 1, hp: 80, x: -2.0, y: 0, z: -44, markedTimer: 0 },
    ],
    storms: [],
    atmosphere: { wind: { x: 0.6, z: -0.2 }, quality: 'high' },
  };

  const vfx = new scope.AbilityVFX(game);
  return { scope, gl, renderer, lights, game, vfx, mainProg };
}

test('Quality presets strictly enforce LOW (150), MEDIUM (400), HIGH (900) particle budgets', () => {
  const { vfx } = loadVFXEnv();
  for (const [preset, cap] of [['low', 150], ['medium', 400], ['high', 900]]) {
    vfx.setQuality(preset);
    for (let i = 0; i < 1200; i++) {
      vfx.particles.spawn({ kind: 'spark', x: 0, y: 1, z: -48, maxAge: 1.5 });
    }
    vfx.update(1 / 60);
    const st = vfx.getStats();
    assert.equal(st.maxParticles, cap, `${preset} maxParticles`);
    assert.ok(st.activeParticles <= cap, `${preset} active ${st.activeParticles} <= ${cap}`);
  }
});

test('Maestro Noir Q, E, R spawn distinct VFX, respect chain order, and render with batched draw calls', () => {
  const { vfx, game, renderer, gl } = loadVFXEnv();
  game.selectedHeroId = 'maestro_noir';

  // Q — Аккорд разрыва
  vfx.spawnMaestroChord(0, 1.4, -48, 0, { range: 25, hits: [[0, 1.2, -40]] });
  // E — Тень запонки (ordered chain)
  const hops = [[0, 1.4, -48], [0, 1.3, -40], [2.5, 1.3, -36]];
  vfx.spawnMaestroChain(hops);
  // R — Триумфальный марш
  const st = { kind: 'maestro_march', x: 0, z: -40, radius: 10.5, age: 0.2, maxAge: 5.2 };
  game.storms.push(st);
  vfx.onStormStart(st);
  vfx.onStormPulse(st, 1.5, -39);

  vfx.update(1 / 60);
  const stats = vfx.getStats();
  assert.ok(stats.activeParticles > 10, 'Maestro spawned particles');
  assert.ok(stats.activeRibbons >= 4, 'Maestro spawned ribbons');
  assert.ok(stats.activeBolts >= 2, 'Maestro spawned chain lightning bolts');

  gl._state.drawCalls = 0;
  vfx.render(renderer);
  assert.ok(vfx.particles.drawCallsLastFrame <= 2, 'Particles batched into <=2 draw calls');
  assert.equal(vfx.ribbons.drawCallsLastFrame, 1, 'Ribbons batched into 1 draw call');
  assert.equal(vfx.lightning.drawCallsLastFrame, 1, 'Lightning batched into 1 draw call');
});

test('Sister Sulfur Q, E, R differentiate heal/poison, spawn flask shatter, Bezier siphon, and dome', () => {
  const { vfx, game, renderer } = loadVFXEnv();
  game.selectedHeroId = 'sister_sulfur';

  // Q — Пепельный паллиатив
  vfx.spawnSulfurFlasks(0, 1.4, -48, 0, {
    range: 23,
    allies: [[-2, 0.5, -44]],
    enemies: [[0, 1.1, -40]],
    selfPos: [0, 0.3, -48],
  });
  assert.equal(vfx.magic.flasks.length, 3, '3 rotating glass flasks spawned');
  // Step forward so flasks impact & shatter into residue/vapor/shards
  for (let i = 0; i < 40; i++) vfx.update(1 / 60);
  assert.equal(vfx.magic.flasks.length, 0, 'flasks impacted and cleared');
  assert.ok(vfx.magic.residues.length >= 3, 'chemical residue pools created on impact');

  // E — Ревизия (enemy -> player Bezier streams)
  vfx.spawnSulfurSiphon([0, 1.22, -48], [[0, 1.35, -40], [2.5, 1.35, -36]]);
  vfx.update(1 / 60);
  assert.ok(vfx.ribbons.activeCount >= 2, 'Bezier siphon streams active');
  assert.ok(vfx.magic.absorbs.length >= 1, 'torso absorption pulse active');

  // R — Анестезия
  const st = { kind: 'sulfur_anesthesia', x: 0, z: -40, radius: 12.0, age: 0.5, maxAge: 6.0 };
  game.storms.push(st);
  vfx.onStormStart(st);
  vfx.onStormPulse(st, 1, -40);
  vfx.update(1 / 60);
  vfx.render(renderer);
  assert.ok(vfx.magic.drawCallsLastFrame >= 2, 'Anesthesia dome & boundary rendered');
});

test('Cobb the Drowning Q, E, R spawn crescent wave, shield absorb/deplete, chains, and ocean vortex', () => {
  const { vfx, game, renderer } = loadVFXEnv();
  game.selectedHeroId = 'cobb_the_drowning';

  // Q — Прилив долга
  vfx.spawnCobbCleave(0, 0, -48, 0, 4.6, { hits: [[0, 1.1, -45]] });
  assert.equal(vfx.water.cleaves.length, 1, 'Cobb crescent wave spawned');

  // E — Соляная броня + pull chains + shield absorb + shield depletion
  game.player.ward = 240;
  vfx.spawnCobbArmor([0, 1.25, -48], [{ pos: [0, 1.2, -42], entity: game.creeps[0] }], { pullRadius: 9.0 });
  vfx.update(1 / 60);
  assert.ok(vfx.ribbons.activeCount >= 1, 'Spectral pull chain active');

  // Absorb damage -> water burst
  game.player.ward = 150;
  vfx.update(1 / 60);
  const lightsAfterAbsorb = vfx.getStats().activeTempLights;
  assert.ok(lightsAfterAbsorb >= 1, 'Shield absorb triggered temporary light & water burst');

  // Deplete shield -> fragmentation shockwave
  const ringsBefore = vfx.magic.rings.length;
  game.player.ward = 0;
  vfx.update(1 / 60);
  assert.ok(vfx.magic.rings.length > ringsBefore, 'Shield depletion spawned fragmentation shockwave');

  // R — Похороны на пирсе
  const st = { kind: 'cobb_abyss', x: 0, z: -48, radius: 8.5, age: 0.4, maxAge: 5.5 };
  game.storms.push(st);
  vfx.onStormStart(st);
  vfx.onStormPulse(st, 2.0, -46);
  vfx.update(1 / 60);
  vfx.render(renderer);
  assert.ok(vfx.water.geysers.length >= 2, 'Water geysers active');
  assert.ok(vfx.water.drawCallsLastFrame >= 4, 'Whirlpool + water sheets + geysers rendered');
});

test('Temporary dynamic lights expire automatically (no permanent dynamic lights)', () => {
  const { vfx, renderer, lights } = loadVFXEnv();
  vfx.addTempLight(0, 1, -48, 12, [1, 0.7, 0.2], 0.25);
  vfx.addDynamicLights(renderer);
  assert.equal(lights.length, 1, 'Temporary light injected while active');

  for (let i = 0; i < 20; i++) vfx.update(1 / 60);
  lights.length = 0;
  vfx.addDynamicLights(renderer);
  assert.equal(lights.length, 0, 'Temporary light expired cleanly');
});

test('WebGL state restoration, reset(), and GPU resource disposal prevent leaks', () => {
  const { vfx, game, renderer, gl, mainProg } = loadVFXEnv();
  vfx.spawnMaestroChord(0, 1.4, -48, 0, { range: 25 });
  vfx.spawnMaestroChain([[0, 1.4, -48], [0, 1.3, -40]]);
  vfx.spawnCobbCleave(0, 0, -48, 0, 4.6);
  vfx.update(1 / 60);
  vfx.render(renderer);

  // Verify WebGL state restored to engine3d defaults
  assert.equal(gl._state.depthMask, true, 'depthMask restored');
  assert.equal(gl._state.cullFace, true, 'CULL_FACE restored');
  assert.equal(gl._state.blendSrc, gl.SRC_ALPHA, 'blendSrc restored');
  assert.equal(gl._state.blendDst, gl.ONE_MINUS_SRC_ALPHA, 'blendDst restored');
  assert.equal(gl._state.program, mainProg, 'main shader program restored');
  assert.equal(renderer.boundMesh, null, 'boundMesh invalidated');

  // Verify reset clears all pools
  vfx.reset();
  const st = vfx.getStats();
  assert.equal(st.activeParticles, 0);
  assert.equal(st.activeRibbons, 0);
  assert.equal(st.activeBolts, 0);
  assert.equal(st.activeTempLights, 0);

  // Verify dispose frees every created buffer and shader program
  vfx.dispose(gl);
  assert.equal(gl._deletedBuffers.size, gl._createdBuffers.size, 'All GPU VBOs deleted');
  assert.equal(gl._deletedPrograms.size, gl._createdPrograms.size, 'All GPU shader programs deleted');
});
