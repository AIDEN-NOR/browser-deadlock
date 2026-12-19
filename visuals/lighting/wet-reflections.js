// visuals/lighting/wet-reflections.js — Phase 8.0B Physically Plausible Wet Surface Reflections
// Hybrid 1-draw-call WebGL 1 wet-asphalt & cobblestone reflection pass reflecting real scene neon
// signs, unbroken streetlamps, illuminated storefronts, Guardian/base lights, and active abilities.
// Features Fresnel intensity, roughness-controlled elongated reflection tails, animated raindrop
// ripple distortion, weather/wetness response, visible stone relief, and Low/Medium/High/Ultra presets.
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});
  const MAX_REFLECTORS = 16;

  const REFL_VS = `
    precision highp float;
    attribute vec3 aPos;
    uniform mat4 uVP;
    varying vec3 vWorldPos;
    void main() {
      vWorldPos = aPos;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const REFL_FS = `
    precision highp float;
    varying vec3 vWorldPos;

    uniform vec3 uCamPos;
    uniform float uTime;
    uniform float uWetness;
    uniform float uRain;
    uniform float uBasin;
    uniform vec4 uParams;      // x: intensity, y: rippleLayers (1 or 2), z: maxDist, w: linearScene
    uniform vec3 uFogNear;
    uniform vec3 uFogFar;
    uniform int uNumRefl;
    uniform vec4 uReflPos[16]; // xyz: world pos, w: radius/extent
    uniform vec4 uReflCol[16]; // rgb: color, w: strength

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float valueNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float rippleLayer(vec2 xz, float freq, float speed, float seedOff, out vec2 grad) {
      vec2 g = xz * freq;
      vec2 id = floor(g);
      vec2 cell = fract(g) - 0.5;
      float rnd = hash21(id + vec2(seedOff, seedOff * 1.7));
      float phase = fract(uTime * speed + rnd);
      vec2 off = (vec2(hash21(id + 3.1), hash21(id + 9.7)) - 0.5) * 0.28;
      vec2 dvec = cell - off;
      float dist = length(dvec);
      float ring = exp(-abs(dist - phase * 0.44) * 26.0) * (1.0 - phase) * smoothstep(0.0, 0.08, phase);
      grad = (dist > 0.001) ? (dvec / dist) * ring : vec2(0.0);
      return ring;
    }

    vec3 linearRGB(vec3 c) {
      c = max(c, vec3(0.0));
      return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
    }

    void main() {
      float wet = clamp(uWetness, 0.0, 1.0);
      if (wet < 0.04 || uNumRefl <= 0) discard;

      vec3 toCam = uCamPos - vWorldPos;
      float camDist = length(toCam);
      if (camDist > uParams.z) discard;
      vec3 V = toCam / max(camDist, 0.001);

      // 1. Cobblestone micro-relief (preserves visible stone texture beneath reflections!)
      vec2 ruv = vWorldPos.xz * vec2(1.35, 2.3);
      ruv.x += hash21(vec2(floor(ruv.y), 5.7));
      float stoneSeed = hash21(floor(ruv));
      vec2 local = (fract(ruv) - 0.5) * vec2(1.7, 1.0);
      float stoneMask = smoothstep(0.02, 0.14, 0.5 - max(abs(local.x) * 0.58, abs(local.y)));
      vec2 stoneTilt = local * (1.0 - stoneMask) * 0.28 + (vec2(stoneSeed, fract(stoneSeed * 7.3)) - 0.5) * 0.08;

      // 2. Organic puddle distribution (matches engine3d.js pavement puddles)
      float n1 = valueNoise(vWorldPos.xz * 0.16 + vec2(3.1, 1.7));
      float n2 = valueNoise(vWorldPos.xz * 0.42 - vec2(1.4, 5.2));
      float puddle = smoothstep(0.64 - wet * 0.28, 0.82 - wet * 0.18, n1 * 0.72 + n2 * 0.28) * wet;
      // Curb gutters collect slightly more water
      float gutter = smoothstep(8.2, 11.4, abs(vWorldPos.x)) * (1.0 - smoothstep(11.6, 12.2, abs(vWorldPos.x))) * wet * 0.55;
      float basin = uBasin*(1.0-smoothstep(7.5,9.0,abs(vWorldPos.z)));
      float puddleMask = max(basin,clamp(max(puddle, gutter), 0.0, 1.0));

      // 3. Animated raindrop ripples (1 or 2 layers based on quality preset & live rain)
      vec2 ripGrad1;
      float rip1 = rippleLayer(vWorldPos.xz, 0.72, 0.85, 1.3, ripGrad1);
      vec2 ripGrad = ripGrad1;
      if (uParams.y > 1.5) {
        vec2 ripGrad2;
        rippleLayer(vWorldPos.xz + vec2(4.7, 2.9), 1.35, 1.15, 7.9, ripGrad2);
        ripGrad += ripGrad2 * 0.65;
      }
      float rainFactor = clamp(uRain * 0.85 + wet * 0.35, 0.0, 1.2);

      // Surface normal: damp cobblestone retains stone micro-tilt; puddles flatten & ripple
      vec2 surfPerturb = mix(stoneTilt, ripGrad * 0.26 * rainFactor, puddleMask * 0.85);
      vec3 N = normalize(vec3(surfPerturb.x, 1.0, surfPerturb.y));

      // Material roughness controls reflection sharpness (never a plastic chrome mirror!)
      float roughness = mix(mix(0.76, 0.46, wet), 0.14, puddleMask);
      float sharpness = mix(1.0, 0.18, roughness);

      // Schlick Fresnel: subtle when looking down, naturally brighter at grazing angles
      float ndv = max(dot(N, V), 0.0);
      float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);

      // Reflection ray projected upward toward scene lights
      vec3 R = reflect(-V, N);
      float ry = max(R.y, 0.055);

      vec3 reflAccum = vec3(0.0);

      // Evaluate actual live neon signs, streetlamps, storefronts & combat lights
      for (int i = 0; i < 16; i++) {
        if (i >= uNumRefl) break;
        vec3 lp = uReflPos[i].xyz;
        float extent = uReflPos[i].w;
        vec3 lc = uReflCol[i].rgb;
        float strength = uReflCol[i].w;

        // Distance from surface point to light source
        vec3 toL = lp - vWorldPos;
        float horizDist = length(toL.xz);
        float maxReach = extent * 9.5 + 16.0;
        if (horizDist > maxReach) continue;

        // Intersect reflection ray with horizontal plane of the light source (elongates along camera view!)
        float dy = max(0.35, lp.y - vWorldPos.y);
        float tHit = dy / ry;
        vec2 hitXZ = vWorldPos.xz + R.xz * tHit;
        vec2 diff = hitXZ - lp.xz;

        // Anisotropic roughness lobe: tighter laterally, naturally elongated along view direction
        vec2 viewDirXZ = normalize(vec2(V.x, V.z) + vec2(0.0001, 0.0));
        vec2 sideDirXZ = vec2(-viewDirXZ.y, viewDirXZ.x);
        float along = dot(diff, viewDirXZ);
        float across = dot(diff, sideDirXZ);

        float spreadAcross = extent * (0.42 + roughness * 1.45);
        float spreadAlong  = extent * (1.35 + roughness * 4.20);
        float lobe = exp(-((across * across) / max(0.08, spreadAcross * spreadAcross)
                         + (along * along)   / max(0.25, spreadAlong * spreadAlong)));

        // Gentle distance attenuation + vertical incidence falloff
        float att = 1.0 / (1.0 + horizDist * horizDist * 0.0042);
        // Preserve cobblestone mortar grain subtly inside the reflection
        float stoneGrain = mix(0.76 + 0.24 * stoneMask, 0.94 + 0.06 * stoneMask, puddleMask);

        reflAccum += lc * (lobe * att * strength * stoneGrain);
      }

      // Restrained physical scaling (prevents blown-out / mirror-like roads)
      float wetScale = (0.14 * wet + 0.56 * puddleMask) * fresnel * (0.55 + 0.45 * sharpness) * uParams.x;
      vec3 col = reflAccum * wetScale;

      // Subtle cool moonlit puddle glint on rain ripples
      col += vec3(0.20, 0.36, 0.48) * rip1 * puddleMask * rainFactor * fresnel * 0.16 * uParams.x;

      // Distance & atmospheric fog fade matching engine3d.js
      float distFade = 1.0 - smoothstep(uParams.z * 0.72, uParams.z, camDist);
      float fog = clamp(exp(-camDist * 0.0078), 0.0, 1.0);
      col *= distFade * fog;

      // Soft side-edge fade at outer sidewalks
      float edgeFade = 1.0 - smoothstep(11.4, 12.2, abs(vWorldPos.x));
      col *= edgeFade;

      // Clamp maximum luminance so wet reflections never blow out bloom
      col = min(col, vec3(0.82, 0.80, 0.85));
      float luma = max(col.r, max(col.g, col.b));
      if (luma < 0.004) discard;

      vec3 outCol = (uParams.w > 0.5) ? linearRGB(col) : col;
      gl_FragColor = vec4(outCol, clamp(luma * 1.15, 0.0, 0.86));
    }
  `;

  function buildProgram(gl, vsSrc, fsSrc) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[WetReflections] Shader compile error:', gl.getShaderInfoLog(sh));
        }
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[WetReflections] Program link error:', gl.getProgramInfoLog(prog));
      }
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  // Static road-corridor quad (2 triangles covering x = -12.2..12.2, z = -88..82 at y = 0.015)
  const ROAD_VERTS = new Float32Array([
    -12.2, 0.015, -88.0,
     12.2, 0.015, -88.0,
     12.2, 0.015,  82.0,
    -12.2, 0.015, -88.0,
     12.2, 0.015,  82.0,
    -12.2, 0.015,  82.0,
  ]);

  class WetReflections {
    constructor(renderer, quality) {
      this.renderer = renderer || null;
      this.gl = renderer ? renderer.gl : null;
      this.preset = V.resolveLightingQuality ? V.resolveLightingQuality(quality || 'high') : {
        name: 'high', reflEnabled: true, reflMaxLights: 12, reflRippleLayers: 2,
        reflStorefronts: true, reflIntensity: 1.0, reflMaxDist: 80,
      };
      this.quality = this.preset.name;
      this.enabled = true;
      this.available = false;

      // Pre-allocated uniform & sorting scratch buffers (zero per-frame allocations)
      this._reflPos = new Float32Array(MAX_REFLECTORS * 4);
      this._reflCol = new Float32Array(MAX_REFLECTORS * 4);
      this._params = new Float32Array(4);
      this._pool = new Array(64);
      for (let i = 0; i < 64; i++) {
        this._pool[i] = { x: 0, y: 0, z: 0, ext: 1, r: 1, g: 1, b: 1, s: 1, d2: 0 };
      }
      this._poolCount = 0;

      this.prog = null;
      this.vbo = null;
      this.activeReflectorsLastFrame = 0;
      this.drawCallsLastFrame = 0;

      if (this.gl) this._initGPU();
    }

    _initGPU() {
      const gl = this.gl;
      if (!gl) return;
      this.prog = buildProgram(gl, REFL_VS, REFL_FS);
      if (!this.prog) return;

      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, ROAD_VERTS, gl.STATIC_DRAW);

      const p = this.prog;
      this._aPos = gl.getAttribLocation(p, 'aPos');
      this._u = {
        vp: gl.getUniformLocation(p, 'uVP'),
        camPos: gl.getUniformLocation(p, 'uCamPos'),
        time: gl.getUniformLocation(p, 'uTime'),
        wetness: gl.getUniformLocation(p, 'uWetness'),
        basin: gl.getUniformLocation(p, 'uBasin'),
        rain: gl.getUniformLocation(p, 'uRain'),
        params: gl.getUniformLocation(p, 'uParams'),
        fogNear: gl.getUniformLocation(p, 'uFogNear'),
        fogFar: gl.getUniformLocation(p, 'uFogFar'),
        numRefl: gl.getUniformLocation(p, 'uNumRefl'),
        reflPos: gl.getUniformLocation(p, 'uReflPos[0]'),
        reflCol: gl.getUniformLocation(p, 'uReflCol[0]'),
      };
      this.available = true;
    }

    setQuality(level) {
      const next = V.resolveLightingQuality ? V.resolveLightingQuality(level) : this.preset;
      this.preset = next;
      this.quality = next.name;
    }

    _pushCandidate(x, y, z, ext, r, g, b, strength, camX, camZ) {
      if (this._poolCount >= this._pool.length) return;
      const dx = x - camX, dz = z - camZ;
      const d2 = dx * dx + dz * dz;
      const maxD = this.preset.reflMaxDist + 24;
      if (d2 > maxD * maxD) return;
      const it = this._pool[this._poolCount++];
      it.x = x; it.y = y; it.z = z; it.ext = ext;
      it.r = r; it.g = g; it.b = b; it.s = strength;
      it.d2 = d2;
    }

    _collectReflectors(game, camPos) {
      this._poolCount = 0;
      const cx = camPos[0], cz = camPos[2];
      const time = game.time || 0;

      // 1. Actual Neon Signs (real world positions & colors!)
      if (game.neonSigns) {
        for (let i = 0; i < game.neonSigns.length; i++) {
          const ns = game.neonSigns[i];
          // Phase 10: damaged/failed signs stop reflecting (same brightness the scene uses).
          const cwS = game.combatWorld && game.combatWorld.signs;
          if (cwS) {
            const b = cwS.brightnessAt(ns.z);
            if (b <= 0.01) continue;
          }
          const c = ns.col || [0.3, 0.9, 0.85];
          const flick = 0.92 + 0.08 * Math.sin(time * 5.0 + ns.z * 0.4);
          const bmul = cwS ? cwS.brightnessAt(ns.z) : 1;
          this._pushCandidate(ns.x, ns.y, ns.z, 2.8, c[0], c[1], c[2], 1.35 * flick * bmul, cx, cz);
        }
      }

      // 2. Actual Streetlights (warm amber, respects broken lamps & lantern flicker!)
      if (game.streetLamps) {
        const lampDim = (game.lanternDimTimer > 0) ? (0.35 + 0.35 * Math.abs(Math.sin(time * 18))) : 1.0;
        for (let i = 0; i < game.streetLamps.length; i++) {
          const sl = game.streetLamps[i];
          if (sl.broken) continue;
          const flk = (sl.flickerTimer > 0) ? (Math.sin(time * 52 + sl.z) > 0 ? 0.95 : 0.12) : 1.0;
          this._pushCandidate(sl.x * 0.92, 4.9, sl.z, 2.2, 1.0, 0.72, 0.34, 1.10 * lampDim * flk, cx, cz);
        }
      }

      // 3. Illuminated Storefront Windows along both sidewalks (Medium / High / Ultra)
      if (this.preset.reflStorefronts) {
        const zBase = Math.round(cz / 18) * 18;
        for (let k = -2; k <= 2; k++) {
          const sz = zBase + k * 18;
          if (sz < -78 || sz > 64) continue;
          const alt = ((Math.abs(Math.round(sz / 18)) % 3) === 0);
          // Warm amber or subtle turquoise Art-Deco storefront glow
          const r = alt ? 0.32 : 0.96, g = alt ? 0.86 : 0.66, b = alt ? 0.78 : 0.28;
          this._pushCandidate(-12.6, 2.4, sz, 3.0, r, g, b, 0.62, cx, cz);
          this._pushCandidate( 12.6, 2.4, sz + 7.0, 3.0, 0.95, 0.64, 0.28, 0.58, cx, cz);
        }
      }

      // 4. Guardian Boss crimson-gold aura & Active Ability Storms
      if (game.guardian && game.guardian.alive) {
        const g = game.guardian;
        const bc = g.phase === 3 ? [1.0, 0.24, 0.16] : [1.0, 0.44, 0.20];
        this._pushCandidate(g.x, g.y + 3.4, g.z - 1.5, 4.2, bc[0], bc[1], bc[2], 1.25, cx, cz);
      }
      if (game.storms && game.storms.length > 0) {
        for (let i = 0; i < Math.min(2, game.storms.length); i++) {
          const st = game.storms[i];
          const sc = st.kind === 'sulfur_anesthesia' ? [0.34, 0.96, 0.80]
            : (st.kind === 'cobb_abyss' ? [0.20, 0.78, 1.0] : [0.95, 0.72, 0.32]);
          this._pushCandidate(st.x, 3.2, st.z, Math.max(3.5, st.radius * 0.45), sc[0], sc[1], sc[2], 1.15, cx, cz);
        }
      }

      // Partial selection sort for nearest N reflectors (zero allocation, tiny N <= 16)
      const cap = Math.min(MAX_REFLECTORS, this.preset.reflMaxLights, this._poolCount);
      for (let i = 0; i < cap; i++) {
        let best = i;
        let bestD = this._pool[i].d2;
        for (let j = i + 1; j < this._poolCount; j++) {
          if (this._pool[j].d2 < bestD) {
            bestD = this._pool[j].d2;
            best = j;
          }
        }
        if (best !== i) {
          const tmp = this._pool[i];
          this._pool[i] = this._pool[best];
          this._pool[best] = tmp;
        }
        const it = this._pool[i];
        this._reflPos[i * 4 + 0] = it.x;
        this._reflPos[i * 4 + 1] = it.y;
        this._reflPos[i * 4 + 2] = it.z;
        this._reflPos[i * 4 + 3] = it.ext;
        this._reflCol[i * 4 + 0] = it.r;
        this._reflCol[i * 4 + 1] = it.g;
        this._reflCol[i * 4 + 2] = it.b;
        this._reflCol[i * 4 + 3] = it.s;
      }
      this.activeReflectorsLastFrame = cap;
      return cap;
    }

    _getRainIntensity(game) {
      const atm = game && game.atmosphere;
      if (atm && atm.weather) {
        if (typeof atm.weather.rainIntensity === 'number') return atm.weather.rainIntensity;
        if (atm.state && typeof atm.state.rain === 'number') return atm.state.rain;
      }
      return (game && game.renderer) ? game.renderer.wetness * 0.85 : 0.6;
    }

    render(r, game) {
      this.drawCallsLastFrame = 0;
      if (!this.available || !this.enabled || !this.preset.reflEnabled || !r || !r.gl || !game) return;

      // Sync quality automatically
      const q = (game.atmosphere && game.atmosphere.quality) || (game.postProcess && game.postProcess.preset);
      if (q && q !== this.quality) this.setQuality(q);

      const wet = typeof r.wetness === 'number' ? r.wetness : 0.65;
      if (wet < 0.04) {
        this.activeReflectorsLastFrame = 0;
        return;
      }

      const count = this._collectReflectors(game, r.camPos || [0, 4, 0]);
      if (count <= 0) return;

      const gl = r.gl;
      const u = this._u;
      const linearScene = (game.postProcess && game.postProcess.capturing) ? 1.0 : 0.0;

      this._params[0] = this.preset.reflIntensity;
      this._params[1] = this.preset.reflRippleLayers;
      this._params[2] = this.preset.reflMaxDist;
      this._params[3] = linearScene;

      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(u.vp, false, r.vpMat);
      gl.uniform3fv(u.camPos, r.camPos);
      gl.uniform1f(u.time, game.time || 0);
      gl.uniform1f(u.wetness, wet);
      gl.uniform1f(u.basin,game.road?.flooded ? 1 : 0);
      gl.uniform1f(u.rain, game.atmosphere?.weather?.state?.rainRate ?? this._getRainIntensity(game));
      gl.uniform4fv(u.params, this._params);
      gl.uniform3fv(u.fogNear, r.fogNearCol);
      gl.uniform3fv(u.fogFar, r.fogFarCol);
      gl.uniform1i(u.numRefl, count);
      gl.uniform4fv(u.reflPos, this._reflPos);
      gl.uniform4fv(u.reflCol, this._reflCol);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.enableVertexAttribArray(this._aPos);
      gl.vertexAttribPointer(this._aPos, 3, gl.FLOAT, false, 0, 0);

      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1.0, -2.0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      this.drawCallsLastFrame = 1;

      // Restore engine3d WebGL state cleanly
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.depthMask(true);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (r.prog) gl.useProgram(r.prog);
      r.boundMesh = null;
    }

    getStats() {
      return {
        quality: this.quality,
        available: this.available,
        enabled: this.enabled,
        activeReflectors: this.activeReflectorsLastFrame,
        maxReflectors: this.preset.reflMaxLights,
        drawCalls: this.drawCallsLastFrame,
      };
    }

    dispose() {
      const gl = this.gl;
      if (!gl) return;
      if (this.vbo) { gl.deleteBuffer(this.vbo); this.vbo = null; }
      if (this.prog) { gl.deleteProgram(this.prog); this.prog = null; }
      this.available = false;
    }
  }

  V.WetReflections = WetReflections;
})();
