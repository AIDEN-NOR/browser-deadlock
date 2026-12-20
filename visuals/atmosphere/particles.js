// visuals/atmosphere/particles.js — Universal WebGL 1 Batched Particle System for Cursed Apple
// Features:
// - Pre-allocated Structure-of-Arrays (SoA) Object Pool (zero per-frame JS allocations)
// - Dynamic quality budgets: low (300), medium (800), high (2000), ultra (4000)
// - Batched into at most 2 WebGL 1 Draw Calls (1 alpha-blended pass + 1 additive HDR pass)
// - Distance culling & frustum-safe bounds
// - 4 procedural fragment shapes: soft cloud/fog/steam, HDR glow orb, expanding ripple ring, paper/streak
// - 4 quad orientations: camera billboard, velocity-stretched ribbon, ground-flat quad, tumbling 3D card
// - Linear HDR pipeline compatible (respects renderer / postProcess linear scene state, no double gamma)
(function () {
  'use strict';

  const QUALITY_BUDGETS = {
    low: 300,
    medium: 800,
    high: 2000,
    ultra: 4000,
  };

  const MAX_CAPACITY = 4000;
  // Vertex layout: pos(3) + uv(2) + color(4) + shape(1) = 10 floats per vertex, 4 verts per quad
  const FLOATS_PER_VERT = 10;
  const VERTS_PER_QUAD = 4;
  const FLOATS_PER_QUAD = FLOATS_PER_VERT * VERTS_PER_QUAD;
  const STRIDE_BYTES = FLOATS_PER_VERT * 4;

  // Blend modes
  const BLEND_ALPHA = 0;
  const BLEND_ADDITIVE = 1;

  // Procedural shapes
  const SHAPE_SOFT = 0;   // fog, steam, smoke, dust cloud
  const SHAPE_ORB = 1;    // mystic wisp, ember, spark, dust mote
  const SHAPE_RING = 2;   // puddle raindrop ripple
  const SHAPE_CARD = 3;   // newspaper, leaf
  const SHAPE_RAIN = 4;

  // Orientations
  const ORIENT_BILLBOARD = 0;
  const ORIENT_STREAK = 1;
  const ORIENT_GROUND = 2;
  const ORIENT_TUMBLE = 3;

  class AtmosphereParticleSystem {
    constructor(renderer, quality = 'high') {
      this.renderer = renderer;
      this.gl = renderer.gl;
      this.quality = 'high';
      this.maxParticles = QUALITY_BUDGETS.high;
      this.activeCount = 0;
      this.lastDrawCalls = 0;
      this.lastRenderedAlpha = 0;
      this.lastRenderedAdd = 0;

      // SoA particle pool (zero GC churn)
      const N = MAX_CAPACITY;
      this.x = new Float32Array(N);
      this.y = new Float32Array(N);
      this.z = new Float32Array(N);
      this.vx = new Float32Array(N);
      this.vy = new Float32Array(N);
      this.vz = new Float32Array(N);
      this.age = new Float32Array(N);
      this.life = new Float32Array(N);
      this.size0 = new Float32Array(N);
      this.size1 = new Float32Array(N);
      this.aspect = new Float32Array(N); // width/height ratio (e.g. thin raindrop or rectangular paper)
      this.rot = new Float32Array(N);
      this.rotSpd = new Float32Array(N);
      this.r = new Float32Array(N);
      this.g = new Float32Array(N);
      this.b = new Float32Array(N);
      this.a = new Float32Array(N);
      this.gravity = new Float32Array(N);
      this.drag = new Float32Array(N);
      this.windFactor = new Float32Array(N);
      this.maxDist = new Float32Array(N);
      this.blend = new Uint8Array(N);
      this.shape = new Uint8Array(N);
      this.orient = new Uint8Array(N);
      this.fadeIn = new Float32Array(N);

      // Two staging vertex buffers (alpha pass + additive pass) so each renders in 1 draw call
      this.alphaData = new Float32Array(MAX_CAPACITY * FLOATS_PER_QUAD);
      this.addData = new Float32Array(MAX_CAPACITY * FLOATS_PER_QUAD);

      // Scratch camera basis vectors
      this._camRight = new Float32Array(3);
      this._camUp = new Float32Array(3);
      this._camFwd = new Float32Array(3);

      this._initGL();
      this.setQuality(quality);
    }

    setQuality(quality) {
      const key = String(quality || 'high').toLowerCase();
      this.quality = QUALITY_BUDGETS[key] ? key : 'high';
      this.maxParticles = QUALITY_BUDGETS[this.quality];
      if (this.activeCount > this.maxParticles) {
        this.activeCount = this.maxParticles;
      }
    }

    getBudgetRatio() {
      return this.maxParticles / QUALITY_BUDGETS.high;
    }

    clear() {
      this.activeCount = 0;
    }

    // Spawn a single pooled particle. Returns index or -1 if pool is at quality budget.
    spawn(
      x, y, z,
      vx, vy, vz,
      life, size0, size1,
      r, g, b, a,
      opts
    ) {
      if (this.activeCount >= this.maxParticles) return -1;
      const i = this.activeCount++;
      this.x[i] = x;
      this.y[i] = y;
      this.z[i] = z;
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.vz[i] = vz;
      this.age[i] = 0;
      this.life[i] = life > 0.01 ? life : 0.01;
      this.size0[i] = size0;
      this.size1[i] = size1;
      this.r[i] = r;
      this.g[i] = g;
      this.b[i] = b;
      this.a[i] = a;

      if (opts) {
        this.aspect[i] = opts.aspect !== undefined ? opts.aspect : 1.0;
        this.rot[i] = opts.rot !== undefined ? opts.rot : 0.0;
        this.rotSpd[i] = opts.rotSpd !== undefined ? opts.rotSpd : 0.0;
        this.gravity[i] = opts.gravity !== undefined ? opts.gravity : 0.0;
        this.drag[i] = opts.drag !== undefined ? opts.drag : 0.0;
        this.windFactor[i] = opts.windFactor !== undefined ? opts.windFactor : 0.0;
        this.maxDist[i] = opts.maxDist !== undefined ? opts.maxDist : 95.0;
        this.blend[i] = opts.blend !== undefined ? opts.blend : BLEND_ALPHA;
        this.shape[i] = opts.shape !== undefined ? opts.shape : SHAPE_SOFT;
        this.orient[i] = opts.orient !== undefined ? opts.orient : ORIENT_BILLBOARD;
        this.fadeIn[i] = opts.fadeIn !== undefined ? opts.fadeIn : 0.15;
      } else {
        this.aspect[i] = 1.0;
        this.rot[i] = 0.0;
        this.rotSpd[i] = 0.0;
        this.gravity[i] = 0.0;
        this.drag[i] = 0.0;
        this.windFactor[i] = 0.0;
        this.maxDist[i] = 95.0;
        this.blend[i] = BLEND_ALPHA;
        this.shape[i] = SHAPE_SOFT;
        this.orient[i] = ORIENT_BILLBOARD;
        this.fadeIn[i] = 0.15;
      }
      return i;
    }

    // Swap-remove dead particle in O(1)
    _kill(i) {
      const last = --this.activeCount;
      if (i === last) return;
      this.x[i] = this.x[last];
      this.y[i] = this.y[last];
      this.z[i] = this.z[last];
      this.vx[i] = this.vx[last];
      this.vy[i] = this.vy[last];
      this.vz[i] = this.vz[last];
      this.age[i] = this.age[last];
      this.life[i] = this.life[last];
      this.size0[i] = this.size0[last];
      this.size1[i] = this.size1[last];
      this.aspect[i] = this.aspect[last];
      this.rot[i] = this.rot[last];
      this.rotSpd[i] = this.rotSpd[last];
      this.r[i] = this.r[last];
      this.g[i] = this.g[last];
      this.b[i] = this.b[last];
      this.a[i] = this.a[last];
      this.gravity[i] = this.gravity[last];
      this.drag[i] = this.drag[last];
      this.windFactor[i] = this.windFactor[last];
      this.maxDist[i] = this.maxDist[last];
      this.blend[i] = this.blend[last];
      this.shape[i] = this.shape[last];
      this.orient[i] = this.orient[last];
      this.fadeIn[i] = this.fadeIn[last];
    }

    update(dt, wind) {
      const wx = wind ? wind.x : 0;
      const wz = wind ? wind.z : 0;
      const gust = wind ? wind.gust : 0;

      let i = 0;
      while (i < this.activeCount) {
        const na = this.age[i] + dt;
        if (na >= this.life[i]) {
          this._kill(i);
          continue;
        }
        this.age[i] = na;

        const wf = this.windFactor[i];
        if (wf !== 0) {
          const flutter = 1.0 + gust * 0.45;
          this.vx[i] += (wx * flutter - this.vx[i]) * wf * dt;
          this.vz[i] += (wz * flutter - this.vz[i]) * wf * dt;
        }

        const g = this.gravity[i];
        if (g !== 0) this.vy[i] += g * dt;

        const d = this.drag[i];
        if (d > 0) {
          const damp = Math.max(0, 1 - d * dt);
          this.vx[i] *= damp;
          this.vy[i] *= damp;
          this.vz[i] *= damp;
        }

        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
        this.z[i] += this.vz[i] * dt;
        this.rot[i] += this.rotSpd[i] * dt;

        // Bounce or settle paper/leaves softly at ground
        if (this.orient[i] === ORIENT_TUMBLE && this.y[i] < 0.08) {
          this.y[i] = 0.08;
          this.vy[i] = Math.abs(this.vy[i]) * 0.25 + (gust > 0.35 ? 0.65 : 0);
        }
        i++;
      }
    }

    _initGL() {
      const gl = this.gl;
      const vs = `
        attribute vec3 aPos;
        attribute vec2 aUv;
        attribute vec4 aCol;
        attribute float aShape;
        uniform mat4 uVP;
        varying vec2 vUv;
        varying vec4 vCol;
        varying float vShape;
        varying vec3 vWorldPos;
        void main() {
          vUv = aUv;
          vCol = aCol;
          vShape = aShape;
          vWorldPos = aPos;
          gl_Position = uVP * vec4(aPos, 1.0);
        }
      `;

      const fs = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        varying vec2 vUv;
        varying vec4 vCol;
        varying float vShape;
        varying vec3 vWorldPos;
        uniform vec3 uCamPos;
        uniform vec3 uFogNear;
        uniform vec3 uFogFar;
        uniform float uFogDensity;
        uniform bool uLinearScene;
        uniform bool uAdditive;
        uniform bool uUseSoftDepth;
        uniform sampler2D uSceneDepth;
        uniform vec2 uInvScreen;
        uniform float uNear;
        uniform float uFar;
        uniform float uSoftRange;
        uniform vec4 uLightPos[8];
        uniform vec3 uLightCol[8];

        ${window.AtmosphereSoftParticles ? window.AtmosphereSoftParticles.GLSL_SOFT_PARTICLES : ''}

        // Lightweight 2D procedural FBM for realistic billowy volumetric steam/smoke clouds (WebGL 1 safe)
        float _h21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float _vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = _h21(i);
          float b = _h21(i + vec2(1.0, 0.0));
          float c = _h21(i + vec2(0.0, 1.0));
          float d = _h21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float _steamFbm(vec2 p) {
          float v = 0.0;
          v += 0.56 * _vnoise(p);
          v += 0.30 * _vnoise(p * 2.13 + vec2(3.7, 1.9));
          v += 0.14 * _vnoise(p * 4.27 + vec2(7.1, 5.3));
          return v;
        }

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r2 = dot(p, p);
          float mask = 0.0;
          float cloudShade = 1.0;

          if (vShape < 0.5) {
            // Shape 0: Realistic billowy volumetric steam / smoke / mist cloud (no circular edges!)
            if (r2 >= 1.0) discard;
            float r = sqrt(r2);
            // Stable per-puff noise offset derived from world position so puffs never look identical
            vec2 seed = fract(vWorldPos.xz * 0.073 + vec2(vWorldPos.y * 0.041)) * 11.0;
            float n = _steamFbm(p * 2.35 + seed);
            float nDetail = _vnoise(p * 5.2 - seed * 0.7);
            // Warp radius with FBM so silhouette dissolves into organic wispy tendrils well before r=1
            float edge = smoothstep(0.92, 0.16, r + (0.52 - n) * 0.58);
            float wisps = smoothstep(0.24, 0.78, n * 0.75 + nDetail * 0.25);
            mask = edge * edge * mix(0.45, 1.15, wisps);
            // Subtle 3D volumetric shading: slightly brighter upper rim, cooler denser base
            cloudShade = 0.76 + 0.34 * clamp(p.y * 0.5 + 0.5, 0.0, 1.0) * (0.65 + 0.35 * n);
          } else if (vShape < 1.5) {
            // Shape 1: Glowing HDR orb / dust mote / ember / spark
            if (r2 >= 1.0) discard;
            mask = exp(-r2 * 4.2) * (1.0 - r2);
          } else if (vShape < 2.5) {
            // Shape 2: Expanding puddle ripple ring
            if (r2 >= 1.0) discard;
            float r = sqrt(r2);
            float ring = exp(-abs(r - 0.78) * 18.0);
            float inner = exp(-abs(r - 0.44) * 22.0) * 0.42;
            mask = (ring + inner) * (1.0 - smoothstep(0.92, 1.0, r));
          } else if (vShape < 3.5) {
            // Paper and leaf cards
            float ex = 1.0 - smoothstep(0.65, 1.0, abs(p.x));
            float ey = 1.0 - smoothstep(0.75, 1.0, abs(p.y));
            mask = ex * ey;
          } else {
            // Positive Y follows velocity. Feather the tail and round the leading bead.
            float t = vUv.y;
            float width = mix(0.35, 1.0, t);
            float profile = 1.0 - smoothstep(0.0, width, abs(p.x));
            mask = profile * smoothstep(0.0, 0.78, t) * (1.0 - smoothstep(0.81, 1.0, t));
          }

          float alpha = vCol.a * mask;
          float dist = length(uCamPos - vWorldPos);
          // Smooth near-camera fade for steam/fog clouds so no puff ever slaps a giant circle onto the lens!
          if (vShape < 0.5) {
            alpha *= smoothstep(1.8, 5.4, dist);
          }
          if (alpha < 0.004) discard;

          // Soft Particles: smooth intersection fade & occlusion against WEBGL_depth_texture
          if (uUseSoftDepth) {
            vec2 screenUv = gl_FragCoord.xy * uInvScreen;
            float softRange = vShape < 0.5 ? uSoftRange : (uSoftRange * 0.28);
            float depthFade = computeSoftParticleFade(uSceneDepth, screenUv, gl_FragCoord.z, uNear, uFar, softRange);
            if (depthFade <= 0.002) discard;
            alpha *= depthFade;
          }

          vec3 col = vCol.rgb * cloudShade;
          // Illuminate smoke / steam / fog particles by nearby dynamic point lights
          if (!uAdditive && vShape < 0.5) {
            col += col * computeSmokePointLighting(vWorldPos, uLightPos, uLightCol);
          }

          float fogFactor = clamp(exp(-dist * uFogDensity), 0.0, 1.0);
          if (uAdditive) {
            col *= fogFactor;
          } else {
            vec3 fogCol = mix(uFogNear, uFogFar, clamp((vWorldPos.z + 90.0) / 200.0, 0.0, 1.0));
            col = mix(fogCol, col, fogFactor);
          }

          if (!uLinearScene) {
            col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
          }
          gl_FragColor = vec4(col, alpha);
        }
      `;

      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('AtmosphereParticleSystem shader error:', gl.getShaderInfoLog(s));
        }
        return s;
      };

      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(prog);
      this.prog = prog;

      this.locs = {
        aPos: gl.getAttribLocation(prog, 'aPos'),
        aUv: gl.getAttribLocation(prog, 'aUv'),
        aCol: gl.getAttribLocation(prog, 'aCol'),
        aShape: gl.getAttribLocation(prog, 'aShape'),
        uVP: gl.getUniformLocation(prog, 'uVP'),
        uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
        uFogNear: gl.getUniformLocation(prog, 'uFogNear'),
        uFogFar: gl.getUniformLocation(prog, 'uFogFar'),
        uFogDensity: gl.getUniformLocation(prog, 'uFogDensity'),
        uLinearScene: gl.getUniformLocation(prog, 'uLinearScene'),
        uAdditive: gl.getUniformLocation(prog, 'uAdditive'),
        uUseSoftDepth: gl.getUniformLocation(prog, 'uUseSoftDepth'),
        uSceneDepth: gl.getUniformLocation(prog, 'uSceneDepth'),
        uInvScreen: gl.getUniformLocation(prog, 'uInvScreen'),
        uNear: gl.getUniformLocation(prog, 'uNear'),
        uFar: gl.getUniformLocation(prog, 'uFar'),
        uSoftRange: gl.getUniformLocation(prog, 'uSoftRange'),
        uLightPos: gl.getUniformLocation(prog, 'uLightPos[0]'),
        uLightCol: gl.getUniformLocation(prog, 'uLightCol[0]'),
      };

      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, MAX_CAPACITY * FLOATS_PER_QUAD * 4, gl.DYNAMIC_DRAW);

      const indices = new Uint16Array(MAX_CAPACITY * 6);
      for (let i = 0; i < MAX_CAPACITY; i++) {
        const v = i * 4;
        const k = i * 6;
        indices[k] = v;
        indices[k + 1] = v + 1;
        indices[k + 2] = v + 2;
        indices[k + 3] = v;
        indices[k + 4] = v + 2;
        indices[k + 5] = v + 3;
      }
      this.ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    }

    _writeQuad(buf, qIdx, px, py, pz, rx, ry, rz, ux, uy, uz, cr, cg, cb, ca, shape) {
      let o = qIdx * FLOATS_PER_QUAD;
      // v0: (-1, -1)
      buf[o++] = px - rx - ux; buf[o++] = py - ry - uy; buf[o++] = pz - rz - uz;
      buf[o++] = 0; buf[o++] = 0;
      buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = ca; buf[o++] = shape;
      // v1: (+1, -1)
      buf[o++] = px + rx - ux; buf[o++] = py + ry - uy; buf[o++] = pz + rz - uz;
      buf[o++] = 1; buf[o++] = 0;
      buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = ca; buf[o++] = shape;
      // v2: (+1, +1)
      buf[o++] = px + rx + ux; buf[o++] = py + ry + uy; buf[o++] = pz + rz + uz;
      buf[o++] = 1; buf[o++] = 1;
      buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = ca; buf[o++] = shape;
      // v3: (-1, +1)
      buf[o++] = px - rx + ux; buf[o++] = py - ry + uy; buf[o++] = pz - rz + uz;
      buf[o++] = 0; buf[o++] = 1;
      buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = ca; buf[o++] = shape;
    }

    render(renderer, linearScene, fogDensity = 0.008, depthTex = null, softParticles = false) {
      this.lastDrawCalls = 0;
      this.lastRenderedAlpha = 0;
      this.lastRenderedAdd = 0;
      if (this.activeCount === 0) return;

      const cam = renderer.camPos;
      const vm = renderer.viewMat;
      // Extract camera right & up vectors from column-major viewMat
      const crx = vm[0], cry = vm[4], crz = vm[8];
      const cux = vm[1], cuy = vm[5], cuz = vm[9];
      const cfx = -vm[2], cfy = -vm[6], cfz = -vm[10];

      let alphaCount = 0;
      let addCount = 0;
      const alphaBuf = this.alphaData;
      const addBuf = this.addData;

      for (let i = 0; i < this.activeCount; i++) {
        const px = this.x[i], py = this.y[i], pz = this.z[i];
        const dx = px - cam[0], dy = py - cam[1], dz = pz - cam[2];
        const dist2 = dx * dx + dy * dy + dz * dz;
        const md = this.maxDist[i];
        if (dist2 > md * md) continue;

        // Cheap behind-camera cull (keep small radius around camera for rain/fog)
        if (dist2 > 16.0 && (dx * cfx + dy * cfy + dz * cfz) < -4.0) continue;

        const t = this.age[i] / this.life[i];
        const fi = this.fadeIn[i];
        const envIn = fi > 0.001 ? Math.min(1.0, t / fi) : 1.0;
        const envOut = 1.0 - t;
        // Distance fade over outer 25% of maxDist
        const dist = Math.sqrt(dist2);
        const distFade = dist > md * 0.75 ? Math.max(0, 1.0 - (dist - md * 0.75) / (md * 0.25)) : 1.0;
        const alpha = this.a[i] * envIn * envOut * distFade;
        if (alpha < 0.004) continue;

        const sz = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
        const halfH = sz * 0.5;
        const halfW = halfH * this.aspect[i];
        const orient = this.orient[i];

        let rx, ry, rz, ux, uy, uz;

        if (orient === ORIENT_BILLBOARD) {
          const rot = this.rot[i];
          if (rot !== 0) {
            const co = Math.cos(rot), si = Math.sin(rot);
            rx = (crx * co + cux * si) * halfW;
            ry = (cry * co + cuy * si) * halfW;
            rz = (crz * co + cuz * si) * halfW;
            ux = (cux * co - crx * si) * halfH;
            uy = (cuy * co - cry * si) * halfH;
            uz = (cuz * co - crz * si) * halfH;
          } else {
            rx = crx * halfW; ry = cry * halfW; rz = crz * halfW;
            ux = cux * halfH; uy = cuy * halfH; uz = cuz * halfH;
          }
        } else if (orient === ORIENT_STREAK) {
          // Velocity-aligned ribbon facing camera
          let vx = this.vx[i], vy = this.vy[i], vz = this.vz[i];
          const vl = Math.hypot(vx, vy, vz) || 1.0;
          vx /= vl; vy /= vl; vz /= vl;
          // side = normalize(cross(vel, toCam))
          const tx = cam[0] - px, ty = cam[1] - py, tz = cam[2] - pz;
          let sx = vy * tz - vz * ty;
          let sy = vz * tx - vx * tz;
          let szv = vx * ty - vy * tx;
          const sl = Math.hypot(sx, sy, szv) || 1.0;
          rx = (sx / sl) * halfW; ry = (sy / sl) * halfW; rz = (szv / sl) * halfW;
          ux = vx * halfH; uy = vy * halfH; uz = vz * halfH;
        } else if (orient === ORIENT_GROUND) {
          const co = Math.cos(this.rot[i]), si = Math.sin(this.rot[i]);
          rx = co * halfW; ry = 0; rz = si * halfW;
          ux = -si * halfH; uy = 0; uz = co * halfH;
        } else {
          // ORIENT_TUMBLE: 3D spinning paper / leaf card
          const a1 = this.rot[i];
          const a2 = a1 * 0.73 + i * 0.5;
          const c1 = Math.cos(a1), s1 = Math.sin(a1);
          const c2 = Math.cos(a2), s2 = Math.sin(a2);
          rx = c1 * halfW; ry = s2 * 0.5 * halfW; rz = s1 * halfW;
          ux = -s1 * c2 * halfH; uy = c2 * halfH; uz = c1 * s2 * halfH;
        }

        if (this.blend[i] === BLEND_ADDITIVE) {
          this._writeQuad(addBuf, addCount++, px, py, pz, rx, ry, rz, ux, uy, uz, this.r[i], this.g[i], this.b[i], alpha, this.shape[i]);
        } else {
          this._writeQuad(alphaBuf, alphaCount++, px, py, pz, rx, ry, rz, ux, uy, uz, this.r[i], this.g[i], this.b[i], alpha, this.shape[i]);
        }
      }

      if (alphaCount === 0 && addCount === 0) return;

      const gl = this.gl;
      const prevProg = gl.getParameter(gl.CURRENT_PROGRAM);
      const prevCull = gl.isEnabled(gl.CULL_FACE);

      const useSoft = Boolean(softParticles && depthTex && window.AtmosphereSoftParticles);
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.locs.uVP, false, renderer.vpMat);
      gl.uniform3fv(this.locs.uCamPos, cam);
      gl.uniform3fv(this.locs.uFogNear, renderer.fogNearCol);
      gl.uniform3fv(this.locs.uFogFar, renderer.fogFarCol);
      gl.uniform1f(this.locs.uFogDensity, fogDensity);
      gl.uniform1i(this.locs.uLinearScene, linearScene ? 1 : 0);
      gl.uniform1i(this.locs.uUseSoftDepth, useSoft ? 1 : 0);
      gl.uniform2f(this.locs.uInvScreen, 1.0 / Math.max(1, renderer.width), 1.0 / Math.max(1, renderer.height));
      gl.uniform1f(this.locs.uNear, 0.25);
      gl.uniform1f(this.locs.uFar, 360.0);
      gl.uniform1f(this.locs.uSoftRange, 1.45);
      if (this.locs.uLightPos) gl.uniform4fv(this.locs.uLightPos, renderer.pointLightsPos);
      if (this.locs.uLightCol) gl.uniform3fv(this.locs.uLightCol, renderer.pointLightsCol);
      if (useSoft) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, depthTex);
        gl.uniform1i(this.locs.uSceneDepth, 0);
        gl.disable(gl.DEPTH_TEST); // Software depth-test & soft-fade against uSceneDepth (colorOnlyFbo)
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);

      const L = this.locs;
      gl.enableVertexAttribArray(L.aPos);
      gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, STRIDE_BYTES, 0);
      gl.enableVertexAttribArray(L.aUv);
      gl.vertexAttribPointer(L.aUv, 2, gl.FLOAT, false, STRIDE_BYTES, 12);
      gl.enableVertexAttribArray(L.aCol);
      gl.vertexAttribPointer(L.aCol, 4, gl.FLOAT, false, STRIDE_BYTES, 20);
      gl.enableVertexAttribArray(L.aShape);
      gl.vertexAttribPointer(L.aShape, 1, gl.FLOAT, false, STRIDE_BYTES, 36);

      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);

      if (alphaCount > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1i(L.uAdditive, 0);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, alphaBuf.subarray(0, alphaCount * FLOATS_PER_QUAD));
        gl.drawElements(gl.TRIANGLES, alphaCount * 6, gl.UNSIGNED_SHORT, 0);
        this.lastDrawCalls++;
        this.lastRenderedAlpha = alphaCount;
      }

      if (addCount > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.uniform1i(L.uAdditive, 1);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, addBuf.subarray(0, addCount * FLOATS_PER_QUAD));
        gl.drawElements(gl.TRIANGLES, addCount * 6, gl.UNSIGNED_SHORT, 0);
        this.lastDrawCalls++;
        this.lastRenderedAdd = addCount;
      }

      // Restore GL state cleanly for engine3d.js
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
      if (useSoft) gl.enable(gl.DEPTH_TEST);
      if (prevCull) gl.enable(gl.CULL_FACE);
      gl.disableVertexAttribArray(L.aPos);
      gl.disableVertexAttribArray(L.aUv);
      gl.disableVertexAttribArray(L.aCol);
      gl.disableVertexAttribArray(L.aShape);
      gl.useProgram(prevProg);
      renderer.boundMesh = null;
    }

    dispose() {
      const gl = this.gl;
      if (this.vbo) gl.deleteBuffer(this.vbo);
      if (this.ibo) gl.deleteBuffer(this.ibo);
      if (this.prog) {
        const shaders = gl.getAttachedShaders(this.prog);
        if (shaders) shaders.forEach(s => gl.deleteShader(s));
        gl.deleteProgram(this.prog);
      }
      this.vbo = this.ibo = this.prog = null;
      this.activeCount = 0;
    }
  }

  AtmosphereParticleSystem.BLEND_ALPHA = BLEND_ALPHA;
  AtmosphereParticleSystem.BLEND_ADDITIVE = BLEND_ADDITIVE;
  AtmosphereParticleSystem.SHAPE_SOFT = SHAPE_SOFT;
  AtmosphereParticleSystem.SHAPE_ORB = SHAPE_ORB;
  AtmosphereParticleSystem.SHAPE_RING = SHAPE_RING;
  AtmosphereParticleSystem.SHAPE_RAIN = SHAPE_RAIN;
  AtmosphereParticleSystem.SHAPE_CARD = SHAPE_CARD;
  AtmosphereParticleSystem.ORIENT_BILLBOARD = ORIENT_BILLBOARD;
  AtmosphereParticleSystem.ORIENT_STREAK = ORIENT_STREAK;
  AtmosphereParticleSystem.ORIENT_GROUND = ORIENT_GROUND;
  AtmosphereParticleSystem.ORIENT_TUMBLE = ORIENT_TUMBLE;
  AtmosphereParticleSystem.QUALITY_BUDGETS = QUALITY_BUDGETS;

  window.AtmosphereParticleSystem = AtmosphereParticleSystem;
})();
