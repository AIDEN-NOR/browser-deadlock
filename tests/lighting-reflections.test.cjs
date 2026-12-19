// tests/lighting-reflections.test.cjs — Regression test suite for Phase 8.0A Dynamic Shadows & 8.0B Wet Surface Reflections
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createMockGL(opts) {
  const o = opts || {};
  let id = 1;
  const created = { buffers: new Set(), textures: new Set(), fbos: new Set(), programs: new Set() };
  const deleted = { buffers: new Set(), textures: new Set(), fbos: new Set(), programs: new Set() };
  const state = { depthMask: true, cullFace: true, polyOffset: false, blendSrc: 0x0302, blendDst: 0x0303, program: null, draws: 0, viewport: [0,0,1280,720] };
  const gl = {
    VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30, COMPILE_STATUS: 0x8B81, LINK_STATUS: 0x8B82,
    ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893, STATIC_DRAW: 0x88E4, FLOAT: 0x1406,
    UNSIGNED_SHORT: 0x1403, TRIANGLES: 0x0004, DEPTH_TEST: 0x0B71, CULL_FACE: 0x0B44, BACK: 0x0405,
    BLEND: 0x0BE2, POLYGON_OFFSET_FILL: 0x8037, SRC_ALPHA: 0x0302, ONE_MINUS_SRC_ALPHA: 0x0303, ONE: 1,
    TEXTURE0: 0x84C0, TEXTURE3: 0x84C3, TEXTURE_2D: 0x0DE1, DEPTH_COMPONENT: 0x1902,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, NEAREST: 0x2600,
    TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, CLAMP_TO_EDGE: 0x812F,
    FRAMEBUFFER: 0x8D40, DEPTH_ATTACHMENT: 0x8D00, FRAMEBUFFER_COMPLETE: 0x8CD5,
    FRAMEBUFFER_BINDING: 0x8CA6, DEPTH_BUFFER_BIT: 0x0100,
    _created: created, _deleted: deleted, _state: state,
    getExtension: (name) => (o.noDepthTex && name === 'WEBGL_depth_texture') ? null : {},
    createShader: () => ({ id: id++ }),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader: () => {},
    createProgram: () => { const p = { id: id++ }; created.programs.add(p); return p; },
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram: (p) => { if (p) deleted.programs.add(p); },
    getAttribLocation: (p, n) => n.length % 5,
    getUniformLocation: (p, n) => ({ n }),
    createBuffer: () => { const b = { id: id++ }; created.buffers.add(b); return b; },
    deleteBuffer: (b) => { if (b) deleted.buffers.add(b); },
    createTexture: () => { const t = { id: id++ }; created.textures.add(t); return t; },
    deleteTexture: (t) => { if (t) deleted.textures.add(t); },
    createFramebuffer: () => { const f = { id: id++ }; created.fbos.add(f); return f; },
    deleteFramebuffer: (f) => { if (f) deleted.fbos.add(f); },
    bindBuffer: () => {},
    bufferData: () => {},
    activeTexture: () => {},
    bindTexture: () => {},
    texImage2D: () => {},
    texParameteri: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8CD5,
    getParameter: () => null,
    viewport: (x, y, w, h) => { state.viewport = [x, y, w, h]; },
    clear: () => {},
    useProgram: (p) => { state.program = p; },
    uniformMatrix4fv: () => {},
    uniform4fv: () => {},
    uniform3fv: () => {},
    uniform1f: () => {},
    uniform1i: () => {},
    enableVertexAttribArray: () => {},
    disableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    depthMask: (v) => { state.depthMask = v; },
    enable: (c) => { if (c === 0x0B44) state.cullFace = true; if (c === 0x8037) state.polyOffset = true; },
    disable: (c) => { if (c === 0x0B44) state.cullFace = false; if (c === 0x8037) state.polyOffset = false; },
    cullFace: () => {},
    polygonOffset: () => {},
    blendFunc: (s, d) => { state.blendSrc = s; state.blendDst = d; },
    drawElements: () => { state.draws++; },
    drawArrays: () => { state.draws++; },
  };
  return gl;
}

function loadLightingEnv(opts) {
  const gl = createMockGL(opts);
  const mainProg = { id: 9999 };
  const renderer = {
    gl,
    prog: mainProg,
    width: 1280,
    height: 720,
    wetness: 0.75,
    camPos: [0, 5, -45],
    vpMat: new Float32Array(16),
    fogNearCol: [0.06, 0.05, 0.11],
    fogFarCol: [0.16, 0.09, 0.12],
    meshes: {
      box: { vboPos: { id: 100 }, ibo: { id: 101 }, count: 36 },
      cylinder: { vboPos: { id: 102 }, ibo: { id: 103 }, count: 48 },
    },
  };
  const scope = {
    window: {}, Math, console, Float32Array, Uint16Array,
    CursedApple3D: {
      identity: new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
      mat4LookAt(out) { out.fill(0); out[0]=out[5]=out[10]=out[15]=1; return out; },
      mat4TRS(out) { out.fill(0); out[0]=out[5]=out[10]=out[15]=1; return out; },
    },
  };
  scope.window = scope;
  for (const f of [
    'visuals/lighting/lighting-quality.js',
    'visuals/lighting/dynamic-shadows.js',
    'visuals/lighting/wet-reflections.js',
  ]) {
    vm.runInNewContext(fs.readFileSync(require.resolve('../' + f), 'utf8'), scope);
  }
  return { scope, gl, renderer, mainProg };
}

test('Lighting quality presets cover Low, Medium, High, Ultra with monotonic budgets', () => {
  const { scope } = loadLightingEnv();
  const P = scope.CAVisuals.LIGHTING_PRESETS;
  assert.equal(P.low.shadowSize, 512);
  assert.equal(P.medium.shadowSize, 1024);
  assert.equal(P.high.shadowSize, 1536);
  assert.equal(P.ultra.shadowSize, 2048);
  assert.ok(P.low.reflMaxLights < P.medium.reflMaxLights);
  assert.ok(P.medium.reflMaxLights < P.high.reflMaxLights);
  assert.ok(P.high.reflMaxLights < P.ultra.reflMaxLights);
});

test('Phase 8.0A DynamicShadows renders skinned heroes, creeps, landmarks, intact props, and restores GL state', () => {
  const { scope, gl, renderer, mainProg } = loadLightingEnv();
  const sh = new scope.CAVisuals.DynamicShadows(renderer, 'high');
  assert.equal(sh.available, true);
  assert.equal(sh.size, 1536);

  const gpuPrim = { vboPos: { id: 1 }, vboJoints: { id: 2 }, vboWeights: { id: 3 }, ibo: { id: 4 }, drawCount: 120, skinned: true };
  const fakeEntry = {
    status: 'ready',
    asset: { autoScale: 1, bounds: { centerX: 0, minY: 0, centerZ: 0 } },
    animator: { jointRows: new Float32Array(192 * 4) },
    gpuPrims: [gpuPrim],
  };

  let landmarkShadowCalls = 0;
  const game = {
    renderer,
    selectedHeroId: 'maestro_noir',
    player: { x: 0, y: 0, z: -40, yaw: 0, hp: 600 },
    creeps: [
      { id: 1, team: -1, kind: 'sniper', hp: 100, x: 2, y: 0, z: -32, yaw: 3.14 },
      { id: 2, team: -1, kind: 'sniper', hp: 0,   x: 2, y: 0, z: -30, yaw: 3.14 }, // dead -> skipped
    ],
    guardian: { alive: true, z: 81 },
    visuals: { recs: [], chunks: [], skinned: { heroes: { maestro_noir: fakeEntry }, creeps: { sniper: fakeEntry } } },
    landmarks: { render: () => { landmarkShadowCalls++; } },
    destruction: {
      props: {
        props: [
          { x: 3, y: 0, z: -35, w: 1, h: 1.2, d: 1, state: 'intact' },
          { x: -3, y: 0, z: -35, w: 1, h: 1.2, d: 1, state: 'destroyed' }, // destroyed -> skipped
        ],
      },
    },
  };

  sh.render(game);
  const st = sh.getStats();
  assert.equal(landmarkShadowCalls, 1, 'landmarks rendered into shadow pass');
  assert.equal(st.skinnedCasters, 2, 'player hero + 1 alive creep cast skinned shadows');
  assert.ok(st.drawCalls >= 3, 'props + skinned casters drew');
  assert.equal(gl._state.program, mainProg, 'main shader program restored');
  assert.equal(gl._state.polyOffset, false, 'polygon offset disabled after pass');
  assert.deepEqual(gl._state.viewport, [0, 0, 1280, 720], 'viewport restored');

  // Dynamic quality switch + clean disposal
  sh.setQuality('low');
  assert.equal(sh.size, 512);
  sh.dispose();
  assert.equal(gl._deleted.textures.size, gl._created.textures.size);
  assert.equal(gl._deleted.fbos.size, gl._created.fbos.size);
  assert.equal(gl._deleted.programs.size, gl._created.programs.size);
});

test('Phase 8.0A DynamicShadows falls back gracefully when WEBGL_depth_texture is unsupported', () => {
  const { scope, renderer } = loadLightingEnv({ noDepthTex: true });
  const sh = new scope.CAVisuals.DynamicShadows(renderer, 'high');
  assert.equal(sh.available, false);
  sh.render({ renderer, player: { x: 0, y: 0, z: 0, yaw: 0 } });
  assert.equal(sh.getStats().drawCalls, 0);
});

test('Phase 8.0B WetReflections reflects live neon & unbroken lamps, skips dry road, and restores GL state', () => {
  const { scope, gl, renderer, mainProg } = loadLightingEnv();
  const wr = new scope.CAVisuals.WetReflections(renderer, 'high');
  assert.equal(wr.available, true);

  const game = {
    time: 4.2,
    renderer,
    neonSigns: [
      { x: -13.6, y: 7.4, z: -42, col: [1.0, 0.58, 0.18] },
      { x:  13.6, y: 8.2, z: -24, col: [0.28, 0.92, 0.85] },
    ],
    streetLamps: [
      { x: -11.4, z: -40, broken: false, flickerTimer: 0 },
      { x:  11.4, z: -40, broken: true,  flickerTimer: 0 }, // broken -> must not reflect!
    ],
    guardian: { alive: true, x: 0, y: 1.8, z: 81, phase: 1 },
    storms: [],
    atmosphere: { quality: 'high', weather: { rainIntensity: 0.8 } },
  };

  wr.render(renderer, game);
  const st = wr.getStats();
  assert.equal(st.drawCalls, 1, 'WetReflections renders in 1 batched draw call');
  assert.ok(st.activeReflectors >= 3 && st.activeReflectors <= 12, 'Collected neon + unbroken lamp + storefronts');
  assert.equal(gl._state.program, mainProg, 'main shader restored');
  assert.equal(gl._state.depthMask, true, 'depthMask restored');
  assert.equal(gl._state.cullFace, true, 'CULL_FACE restored');
  assert.equal(gl._state.blendDst, gl.ONE_MINUS_SRC_ALPHA, 'blendFunc restored');

  // Dry weather -> 0 draw calls
  renderer.wetness = 0.0;
  wr.render(renderer, game);
  assert.equal(wr.getStats().drawCalls, 0, 'Dry weather skips wet reflection pass');

  // Quality switch to LOW caps reflectors to 4
  renderer.wetness = 0.8;
  game.atmosphere.quality = 'low';
  wr.render(renderer, game);
  assert.ok(wr.getStats().activeReflectors <= 4, 'LOW quality caps reflectors to <= 4');

  // Clean GPU disposal
  wr.dispose();
  assert.equal(gl._deleted.buffers.size, gl._created.buffers.size);
  assert.equal(gl._deleted.programs.size, gl._created.programs.size);
});
