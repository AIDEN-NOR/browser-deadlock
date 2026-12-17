// visuals/atmosphere/volumetric.js — Batched WebGL 1 Volumetric Lighting for Cursed Apple
// Renders ALL volumetric elements in a SINGLE Draw Call:
// - Streetlamp volumetric cones (smooth vertical + Fresnel edge fade, boosted in fog)
// - Diagonal moonbeams slanting between 1930s Manhattan skyscrapers
// - Neon sign rain halos (swelling in wet/foggy weather, feeding HDR Bloom)
// Linear HDR compliant (no double gamma when postProcess is active).
(function () {
  'use strict';

  const CONE_SEGS = 12;
  const MAX_VERTS = 1600; // comfortably holds 20 lamp cones + 6 moonbeams + 8 neon halos
  const MAX_INDICES = 3600;
  // pos(3) + normal(3) + color(4) + vFade(1) = 11 floats per vertex
  const FLOATS_PER_VERT = 11;
  const STRIDE_BYTES = FLOATS_PER_VERT * 4;

  // Fixed diagonal moonbeam gaps between tenement blocks along the avenue
  const MOONBEAM_Z = [-62, -22, 16, 54];

  class AtmosphereVolumetric {
    constructor(renderer) {
      this.renderer = renderer;
      this.gl = renderer.gl;
      this.lastDrawCalls = 0;
      this.vertData = new Float32Array(MAX_VERTS * FLOATS_PER_VERT);
      this.idxData = new Uint16Array(MAX_INDICES);
      this._vCount = 0;
      this._iCount = 0;

      // Precomputed unit circle for cone rings
      this._cos = new Float32Array(CONE_SEGS + 1);
      this._sin = new Float32Array(CONE_SEGS + 1);
      for (let i = 0; i <= CONE_SEGS; i++) {
        const a = (i / CONE_SEGS) * Math.PI * 2;
        this._cos[i] = Math.cos(a);
        this._sin[i] = Math.sin(a);
      }

      this._initGL();
    }

    _initGL() {
      const gl = this.gl;
      const vs = `
        attribute vec3 aPos;
        attribute vec3 aNorm;
        attribute vec4 aCol;
        attribute float aFade;
        uniform mat4 uVP;
        varying vec3 vWorldPos;
        varying vec3 vNorm;
        varying vec4 vCol;
        varying float vFade;
        void main() {
          vWorldPos = aPos;
          vNorm = aNorm;
          vCol = aCol;
          vFade = aFade;
          gl_Position = uVP * vec4(aPos, 1.0);
        }
      `;

      const fs = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        varying vec3 vWorldPos;
        varying vec3 vNorm;
        varying vec4 vCol;
        varying float vFade;
        uniform vec3 uCamPos;
        uniform float uTime;
        uniform float uMaxDist;
        uniform bool uLinearScene;

        void main() {
          vec3 N = normalize(vNorm);
          vec3 V = normalize(uCamPos - vWorldPos);
          // Soft Fresnel falloff: brightest in center of cone/shaft, zero at silhouette edges
          float edge = pow(abs(dot(N, V)), 1.55);
          // Distance attenuation
          float dist = length(uCamPos - vWorldPos);
          float distFade = 1.0 - smoothstep(uMaxDist * 0.55, uMaxDist, dist);
          // Subtle animated atmospheric scattering shimmer
          float scatter = 0.92 + 0.08 * sin(uTime * 2.1 + vWorldPos.z * 0.25 + vWorldPos.y * 0.4);
          float alpha = vCol.a * vFade * edge * distFade * scatter;
          if (alpha < 0.003) discard;

          vec3 col = vCol.rgb * alpha;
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
          console.error('AtmosphereVolumetric shader error:', gl.getShaderInfoLog(s));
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
        aNorm: gl.getAttribLocation(prog, 'aNorm'),
        aCol: gl.getAttribLocation(prog, 'aCol'),
        aFade: gl.getAttribLocation(prog, 'aFade'),
        uVP: gl.getUniformLocation(prog, 'uVP'),
        uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
        uTime: gl.getUniformLocation(prog, 'uTime'),
        uMaxDist: gl.getUniformLocation(prog, 'uMaxDist'),
        uLinearScene: gl.getUniformLocation(prog, 'uLinearScene'),
      };

      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, MAX_VERTS * FLOATS_PER_VERT * 4, gl.DYNAMIC_DRAW);

      this.ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, MAX_INDICES * 2, gl.DYNAMIC_DRAW);
    }

    _pushVert(x, y, z, nx, ny, nz, r, g, b, a, fade) {
      const idx = this._vCount++;
      let o = idx * FLOATS_PER_VERT;
      const d = this.vertData;
      d[o++] = x; d[o++] = y; d[o++] = z;
      d[o++] = nx; d[o++] = ny; d[o++] = nz;
      d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
      d[o++] = fade;
      return idx;
    }

    // Add a tapered volumetric frustum/cone from top (x0,y0,z0, rTop) to bottom (x1,y1,z1, rBot)
    // If softTop is true, inserts a mid-ring so the beam fades smoothly at both top and bottom ends.
    _addShaft(x0, y0, z0, rTop, x1, y1, z1, rBot, r, g, b, alpha, segs = CONE_SEGS, softTop = false) {
      const rings = softTop ? 3 : 2;
      if (this._vCount + (segs + 1) * rings >= MAX_VERTS || this._iCount + segs * 6 * (rings - 1) >= MAX_INDICES) return;
      const baseV = this._vCount;
      const xm = x0 + (x1 - x0) * 0.25;
      const ym = y0 + (y1 - y0) * 0.25;
      const zm = z0 + (z1 - z0) * 0.25;
      const rMid = rTop + (rBot - rTop) * 0.25;

      for (let i = 0; i <= segs; i++) {
        const idx = Math.round((i / segs) * CONE_SEGS);
        const co = this._cos[idx];
        const si = this._sin[idx];
        this._pushVert(x0 + co * rTop, y0, z0 + si * rTop, co, 0.25, si, r, g, b, alpha, softTop ? 0.0 : 1.0);
        if (softTop) {
          this._pushVert(xm + co * rMid, ym, zm + si * rMid, co, 0.25, si, r, g, b, alpha, 1.0);
        }
        this._pushVert(x1 + co * rBot, y1, z1 + si * rBot, co, 0.25, si, r, g, b, alpha, 0.0);
      }
      const id = this.idxData;
      let io = this._iCount;
      for (let i = 0; i < segs; i++) {
        const k = baseV + i * rings;
        if (softTop) {
          id[io++] = k; id[io++] = k + 3; id[io++] = k + 4;
          id[io++] = k; id[io++] = k + 4; id[io++] = k + 1;
          id[io++] = k + 1; id[io++] = k + 4; id[io++] = k + 5;
          id[io++] = k + 1; id[io++] = k + 5; id[io++] = k + 2;
        } else {
          id[io++] = k; id[io++] = k + 2; id[io++] = k + 3;
          id[io++] = k; id[io++] = k + 3; id[io++] = k + 1;
        }
      }
      this._iCount = io;
    }

    // Add a camera-facing soft volumetric halo quad around a neon sign
    _addHalo(cx, cy, cz, rx, ry, rz, ux, uy, uz, r, g, b, alpha) {
      if (this._vCount + 4 >= MAX_VERTS || this._iCount + 6 >= MAX_INDICES) return;
      const nx = this.renderer.camPos[0] - cx;
      const ny = this.renderer.camPos[1] - cy;
      const nz = this.renderer.camPos[2] - cz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      const bV = this._vCount;
      // Center-bright halo approximation via 4-triangle fan? Keep 1 quad with soft fade = 0.65
      this._pushVert(cx - rx - ux, cy - ry - uy, cz - rz - uz, nx / nl, ny / nl, nz / nl, r, g, b, alpha, 0.15);
      this._pushVert(cx + rx - ux, cy + ry - uy, cz + rz - uz, nx / nl, ny / nl, nz / nl, r, g, b, alpha, 0.15);
      this._pushVert(cx + rx + ux, cy + ry + uy, cz + rz + uz, nx / nl, ny / nl, nz / nl, r, g, b, alpha, 0.55);
      this._pushVert(cx - rx + ux, cy - ry + uy, cz - rz + uz, nx / nl, ny / nl, nz / nl, r, g, b, alpha, 0.55);
      const id = this.idxData;
      let io = this._iCount;
      id[io++] = bV; id[io++] = bV + 1; id[io++] = bV + 2;
      id[io++] = bV; id[io++] = bV + 2; id[io++] = bV + 3;
      this._iCount = io;
    }

    render(renderer, game, weatherState, intensity, districtProfile, quality, linearScene) {
      this.lastDrawCalls = 0;
      this._vCount = 0;
      this._iCount = 0;

      const cam = renderer.camPos;
      const maxDist = quality === 'low' ? 52 : (quality === 'medium' ? 76 : 108);
      const scatterBoost = (0.75 + weatherState.fogDensity * 0.95 + weatherState.rainRate * 0.35) * intensity;
      const lampTint = districtProfile.lampTint;
      const moonTint = districtProfile.moonTint;

      // 1. Streetlamp volumetric cones (smoothly distance-culled & flicker-aware)
      const lampDim = game.lanternDimTimer > 0
        ? (0.35 + 0.35 * Math.abs(Math.sin(game.time * 18)))
        : 1.0;
      const lampAlpha = Math.min(0.32, 0.13 * scatterBoost * lampDim * districtProfile.volumetricMult);
      const lamps = game.streetLamps || [];
      const coneSegs = quality === 'low' ? 6 : 10;

      for (let i = 0; i < lamps.length; i++) {
        const sl = lamps[i];
        if (sl.broken) continue;
        const dz = sl.z - cam[2];
        if (Math.abs(dz) > maxDist) continue;
        this._addShaft(
          sl.x, 5.05, sl.z, 0.28,
          sl.x * 0.96, 0.08, sl.z, 3.15,
          lampTint[0] * 1.35, lampTint[1] * 1.35, lampTint[2] * 1.35,
          lampAlpha, coneSegs
        );
      }

      // 2. Diagonal moonbeams slanting between buildings (skipped on Low quality)
      if (quality !== 'low') {
        const moonVis = Math.max(0.18, 1.0 - weatherState.cloudDensity * 0.55);
        const moonAlpha = Math.min(0.16, 0.065 * scatterBoost * moonVis * districtProfile.moonMult);
        if (moonAlpha > 0.008) {
          for (let i = 0; i < MOONBEAM_Z.length; i++) {
            const mz = MOONBEAM_Z[i];
            if (Math.abs(mz - cam[2]) > maxDist * 1.15) continue;
            const side = i % 2 === 0 ? -1 : 1;
            this._addShaft(
              side * 10.5, 24.0, mz + 6.0, 2.2,
              -side * 2.5, 0.1, mz - 4.0, 5.8,
              moonTint[0] * 1.1, moonTint[1] * 1.15, moonTint[2] * 1.35,
              moonAlpha, 8, true
            );
          }
        }
      }

      // 3. Neon sign rain/fog halos (boosted in rain & fog to feed HDR Bloom)
      const signs = game.neonSigns || [];
      const neonHaloStrength = Math.min(0.28, (0.06 + weatherState.rainRate * 0.12 + weatherState.fogDensity * 0.11) * intensity * districtProfile.neonMult);
      if (neonHaloStrength > 0.01) {
        const vm = renderer.viewMat;
        const crx = vm[0], cry = vm[4], crz = vm[8];
        const cux = vm[1], cuy = vm[5], cuz = vm[9];
        for (let i = 0; i < signs.length; i++) {
          const ns = signs[i];
          if (Math.abs(ns.z - cam[2]) > maxDist) continue;
          const sx = ns.x - ns.side * 1.2;
          const hw = 2.8, hh = 1.65;
          this._addHalo(
            sx, ns.y, ns.z,
            crx * hw, cry * hw, crz * hw,
            cux * hh, cuy * hh, cuz * hh,
            ns.col[0] * 1.45, ns.col[1] * 1.45, ns.col[2] * 1.45,
            neonHaloStrength
          );
        }
      }

      if (this._iCount === 0) return;

      const gl = this.gl;
      const prevProg = gl.getParameter(gl.CURRENT_PROGRAM);
      const prevCull = gl.isEnabled(gl.CULL_FACE);

      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.locs.uVP, false, renderer.vpMat);
      gl.uniform3fv(this.locs.uCamPos, cam);
      gl.uniform1f(this.locs.uTime, game.time || 0);
      gl.uniform1f(this.locs.uMaxDist, maxDist);
      gl.uniform1i(this.locs.uLinearScene, linearScene ? 1 : 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertData.subarray(0, this._vCount * FLOATS_PER_VERT));
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, this.idxData.subarray(0, this._iCount));

      const L = this.locs;
      gl.enableVertexAttribArray(L.aPos);
      gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, STRIDE_BYTES, 0);
      gl.enableVertexAttribArray(L.aNorm);
      gl.vertexAttribPointer(L.aNorm, 3, gl.FLOAT, false, STRIDE_BYTES, 12);
      gl.enableVertexAttribArray(L.aCol);
      gl.vertexAttribPointer(L.aCol, 4, gl.FLOAT, false, STRIDE_BYTES, 24);
      gl.enableVertexAttribArray(L.aFade);
      gl.vertexAttribPointer(L.aFade, 1, gl.FLOAT, false, STRIDE_BYTES, 40);

      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE); // Pre-multiplied additive HDR scatter

      gl.drawElements(gl.TRIANGLES, this._iCount, gl.UNSIGNED_SHORT, 0);
      this.lastDrawCalls = 1;

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
      if (prevCull) gl.enable(gl.CULL_FACE);
      gl.disableVertexAttribArray(L.aPos);
      gl.disableVertexAttribArray(L.aNorm);
      gl.disableVertexAttribArray(L.aCol);
      gl.disableVertexAttribArray(L.aFade);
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
    }
  }

  window.AtmosphereVolumetric = AtmosphereVolumetric;
})();
