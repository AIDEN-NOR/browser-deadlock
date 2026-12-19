// visuals/vfx-water.js — Procedural Abyssal Water Surfaces, Tidal Wave Crests, Salt Shield & Ocean Vortex
// Smooth curved WebGL 1 meshes (zero boxy water geometry!) driven by the animated water shader:
//   - Cobb Q: Curved crescent tidal wave with animated foam lip & anchor water buildup
//   - Cobb E: Flowing spectral water shield shell + rotating translucent salt-crystal armor fragments
//   - Cobb R: Rotating ground-level abyssal whirlpool + curved rising water sheets + erupting geysers
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});
  const PI = Math.PI;
  const M4 = new Float32Array(16);

  const COL_DEEP = new Float32Array([0.03, 0.16, 0.34]);
  const COL_MID  = new Float32Array([0.12, 0.68, 0.84]);
  const COL_FOAM = new Float32Array([0.92, 0.98, 1.00]);
  const PARAMS   = new Float32Array(4);

  function createStaticMesh(gl, data) {
    const arr = new Float32Array(data);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    return { vbo, count: arr.length / 8 };
  }

  function pushTri(out, p0, n0, uv0, p1, n1, uv1, p2, n2, uv2) {
    out.push(
      p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], uv0[0], uv0[1],
      p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], uv1[0], uv1[1],
      p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], uv2[0], uv2[1]
    );
  }

  function pushQuad(out, p0, n0, uv0, p1, n1, uv1, p2, n2, uv2, p3, n3, uv3) {
    pushTri(out, p0, n0, uv0, p1, n1, uv1, p2, n2, uv2);
    pushTri(out, p0, n0, uv0, p2, n2, uv2, p3, n3, uv3);
  }

  // 1. Curved C-shaped curling crescent wave mesh matching Cobb's ~70° half-angle melee cleave
  function buildCrescentWaveData() {
    const out = [];
    const segsX = 48;
    const prof = [
      // [rFactor, y, curlZ, ny, nz]
      [0.42, 0.04, -0.35, 0.3, -0.9],
      [0.62, 0.32, -0.18, 0.5, -0.8],
      [0.80, 0.78, -0.02, 0.7, -0.6],
      [0.94, 1.24,  0.18, 0.85, 0.3],
      [1.00, 1.48,  0.42, 0.92, 0.4],
      [0.99, 1.44,  0.66, 0.35, 0.9],
      [0.96, 1.27,  0.82, -0.3, 0.92],
      [0.94, 1.08,  0.81, -0.8, 0.5], // foaming curling crest lip
    ];
    const halfAng = 1.22; // ~70 deg half-angle
    const baseR = 1.0;

    for (let ix = 0; ix < segsX; ix++) {
      const u0 = ix / segsX;
      const u1 = (ix + 1) / segsX;
      const a0 = -halfAng + u0 * halfAng * 2;
      const a1 = -halfAng + u1 * halfAng * 2;
      const h0 = Math.sin(u0 * PI);
      const h1 = Math.sin(u1 * PI);
      const s0 = Math.sin(a0), c0 = Math.cos(a0);
      const s1 = Math.sin(a1), c1 = Math.cos(a1);

      for (let ip = 0; ip < prof.length - 1; ip++) {
        const v0 = ip / (prof.length - 1);
        const v1 = (ip + 1) / (prof.length - 1);
        const A = prof[ip], B = prof[ip + 1];

        const r00 = baseR * A[0] + A[2] * 0.16;
        const r10 = baseR * A[0] + A[2] * 0.16;
        const r11 = baseR * B[0] + B[2] * 0.16;
        const r01 = baseR * B[0] + B[2] * 0.16;

        const p00 = [s0 * r00, A[1] * (0.25 + 0.75 * h0), c0 * r00];
        const p10 = [s1 * r10, A[1] * (0.25 + 0.75 * h1), c1 * r10];
        const p11 = [s1 * r11, B[1] * (0.25 + 0.75 * h1), c1 * r11];
        const p01 = [s0 * r01, B[1] * (0.25 + 0.75 * h0), c0 * r01];

        const n00 = [s0 * A[4], A[3], c0 * A[4]];
        const n10 = [s1 * A[4], A[3], c1 * A[4]];
        const n11 = [s1 * B[4], B[3], c1 * B[4]];
        const n01 = [s0 * B[4], B[3], c0 * B[4]];

        pushQuad(out, p00, n00, [u0, v0], p10, n10, [u1, v0], p11, n11, [u1, v1], p01, n01, [u0, v1]);
      }
    }
    return out;
  }

  // 2. Multi-ring ground whirlpool disc (unit radius 1.0, subdivided for smooth vertex churn)
  function buildWhirlpoolDiscData() {
    const out = [];
    const rings = 10;
    const segs = 32;
    for (let ir = 0; ir < rings; ir++) {
      const r0 = ir / rings;
      const r1 = (ir + 1) / rings;
      for (let is = 0; is < segs; is++) {
        const a0 = (is / segs) * PI * 2;
        const a1 = ((is + 1) / segs) * PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        // Funnel dip near center
        const y0 = 0.04 + 0.14 * r0 * r0 - 0.10 * (1 - r0) * (1 - r0);
        const y1 = 0.04 + 0.14 * r1 * r1 - 0.10 * (1 - r1) * (1 - r1);

        const p00 = [c0 * r0, y0, s0 * r0];
        const p10 = [c1 * r0, y0, s1 * r0];
        const p11 = [c1 * r1, y1, s1 * r1];
        const p01 = [c0 * r1, y1, s0 * r1];
        const n = [0, 1, 0];
        const uv00 = [0.5 + c0 * r0 * 0.5, 0.5 + s0 * r0 * 0.5];
        const uv10 = [0.5 + c1 * r0 * 0.5, 0.5 + s1 * r0 * 0.5];
        const uv11 = [0.5 + c1 * r1 * 0.5, 0.5 + s1 * r1 * 0.5];
        const uv01 = [0.5 + c0 * r1 * 0.5, 0.5 + s0 * r1 * 0.5];
        pushQuad(out, p00, n, uv00, p10, n, uv10, p11, n, uv11, p01, n, uv01);
      }
    }
    return out;
  }

  // 3. Curved rising water sheet (swept spiral wall for Cobb R ocean vortex)
  function buildWaterSheetData() {
    const out = [];
    const segsX = 12;
    const segsY = 6;
    const span = 1.15;
    for (let ix = 0; ix < segsX; ix++) {
      const u0 = ix / segsX, u1 = (ix + 1) / segsX;
      const a0 = u0 * span, a1 = u1 * span;
      for (let iy = 0; iy < segsY; iy++) {
        const v0 = iy / segsY, v1 = (iy + 1) / segsY;
        const r0 = 0.92 - v0 * 0.28 + Math.sin(v0 * PI) * 0.14;
        const r1 = 0.92 - v1 * 0.28 + Math.sin(v1 * PI) * 0.14;
        const twist0 = v0 * 0.55;
        const twist1 = v1 * 0.55;
        const h0 = Math.sin(u0 * PI);
        const h1 = Math.sin(u1 * PI);

        const p00 = [Math.cos(a0 + twist0) * r0, v0 * (0.25 + 0.75 * h0), Math.sin(a0 + twist0) * r0];
        const p10 = [Math.cos(a1 + twist0) * r0, v0 * (0.25 + 0.75 * h1), Math.sin(a1 + twist0) * r0];
        const p11 = [Math.cos(a1 + twist1) * r1, v1 * (0.25 + 0.75 * h1), Math.sin(a1 + twist1) * r1];
        const p01 = [Math.cos(a0 + twist1) * r1, v1 * (0.25 + 0.75 * h0), Math.sin(a0 + twist1) * r1];

        const n0 = [Math.cos(a0 + twist0), 0.35, Math.sin(a0 + twist0)];
        const n1 = [Math.cos(a1 + twist0), 0.35, Math.sin(a1 + twist0)];
        pushQuad(out, p00, n0, [u0, v0], p10, n1, [u1, v0], p11, n1, [u1, v1], p01, n0, [u0, v1]);
      }
    }
    return out;
  }

  // 4. Tapered water geyser column (erupting from ground during Cobb R)
  function buildGeyserData() {
    const out = [];
    const segsA = 12;
    const segsY = 6;
    for (let iy = 0; iy < segsY; iy++) {
      const v0 = iy / segsY, v1 = (iy + 1) / segsY;
      // Wide splashy base, narrow waist, flaring foamy crown
      const r0 = 0.55 * (1 - v0 * 0.5) + 0.35 * v0 * v0;
      const r1 = 0.55 * (1 - v1 * 0.5) + 0.35 * v1 * v1;
      for (let ia = 0; ia < segsA; ia++) {
        const u0 = ia / segsA, u1 = (ia + 1) / segsA;
        const a0 = u0 * PI * 2, a1 = u1 * PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p00 = [c0 * r0, v0, s0 * r0];
        const p10 = [c1 * r0, v0, s1 * r0];
        const p11 = [c1 * r1, v1, s1 * r1];
        const p01 = [c0 * r1, v1, s0 * r1];
        pushQuad(out, p00, [c0, 0.2, s0], [u0, v0], p10, [c1, 0.2, s1], [u1, v0], p11, [c1, 0.2, s1], [u1, v1], p01, [c0, 0.2, s0], [u0, v1]);
      }
    }
    return out;
  }

  // 5. Flowing spectral water shield shell + 6 rotating faceted salt-crystal armor fragments (Cobb E)
  function buildSaltShieldShellData() {
    const out = [];
    const segsA = 20;
    const segsY = 6;
    for (let iy = 0; iy < segsY; iy++) {
      const v0 = iy / segsY, v1 = (iy + 1) / segsY;
      const phi0 = (v0 - 0.5) * PI * 0.72;
      const phi1 = (v1 - 0.5) * PI * 0.72;
      const r0 = Math.cos(phi0), y0 = Math.sin(phi0);
      const r1 = Math.cos(phi1), y1 = Math.sin(phi1);
      for (let ia = 0; ia < segsA; ia++) {
        const u0 = ia / segsA, u1 = (ia + 1) / segsA;
        const a0 = u0 * PI * 2, a1 = u1 * PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        pushQuad(
          out,
          [c0 * r0, y0, s0 * r0], [c0 * r0, y0, s0 * r0], [u0, v0],
          [c1 * r0, y0, s1 * r0], [c1 * r0, y0, s1 * r0], [u1, v0],
          [c1 * r1, y1, s1 * r1], [c1 * r1, y1, s1 * r1], [u1, v1],
          [c0 * r1, y1, s0 * r1], [c0 * r1, y1, s0 * r1], [u0, v1]
        );
      }
    }
    return out;
  }

  function buildArmorPlatesData() {
    const out = [];
    const count = 6;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const tx = -sa, tz = ca;
      const R = 1.24;
      const cx = ca * R, cz = sa * R;
      const hw = 0.28, hh = 0.46;
      const n = [ca, 0.15, sa];
      // Hexagonal / diamond crystalline armor shard (2 quads forming tapered crystal plate)
      const top = [cx, hh * 1.15, cz];
      const bot = [cx, -hh * 1.15, cz];
      const ul = [cx - tx * hw, hh * 0.45, cz - tz * hw];
      const ur = [cx + tx * hw, hh * 0.45, cz + tz * hw];
      const bl = [cx - tx * hw * 0.85, -hh * 0.45, cz - tz * hw * 0.85];
      const br = [cx + tx * hw * 0.85, -hh * 0.45, cz + tz * hw * 0.85];
      pushTri(out, top, n, [0.5, 1.0], ul, n, [0.0, 0.72], ur, n, [1.0, 0.72]);
      pushQuad(out, bl, n, [0.0, 0.28], br, n, [1.0, 0.28], ur, n, [1.0, 0.72], ul, n, [0.0, 0.72]);
      pushTri(out, bot, n, [0.5, 0.0], br, n, [1.0, 0.28], bl, n, [0.0, 0.28]);
    }
    return out;
  }

  class VFXWaterSystem {
    constructor(shaders) {
      this.shaders = shaders || null;
      this.quality = 'high';
      this.time = 0;
      this.drawCallsLastFrame = 0;
      this._meshes = null;

      // Pooled transient water effects
      this.cleaves = [];  // Cobb Q tidal crescents
      this.geysers = [];  // Cobb R erupting water geysers
    }

    setQuality(level) {
      this.quality = String(level || 'high').toLowerCase();
    }

    reset() {
      this.cleaves.length = 0;
      this.geysers.length = 0;
      this.drawCallsLastFrame = 0;
    }

    _ensureMeshes(gl) {
      if (this._meshes || !gl) return this._meshes;
      this._meshes = {
        crescent: createStaticMesh(gl, buildCrescentWaveData()),
        whirlpool: createStaticMesh(gl, buildWhirlpoolDiscData()),
        sheet: createStaticMesh(gl, buildWaterSheetData()),
        geyser: createStaticMesh(gl, buildGeyserData()),
        shieldShell: createStaticMesh(gl, buildSaltShieldShellData()),
        armorPlates: createStaticMesh(gl, buildArmorPlatesData()),
      };
      return this._meshes;
    }

    spawnCleave(x, y, z, yaw, radius) {
      if (this.cleaves.length >= 6) this.cleaves.shift();
      this.cleaves.push({
        x, y: y || 0.02, z, yaw,
        radius: radius || 4.6,
        age: 0,
        maxAge: 0.48,
      });
    }

    spawnGeyser(x, z, height, radius) {
      const cap = this.quality === 'low' ? 4 : (this.quality === 'medium' ? 8 : 14);
      if (this.geysers.length >= cap) this.geysers.shift();
      this.geysers.push({
        x, z,
        height: height || (3.8 + Math.random() * 2.4),
        radius: radius || (0.95 + Math.random() * 0.45),
        rot: Math.random() * PI * 2,
        age: 0,
        maxAge: 0.62,
      });
    }

    update(dt) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;
      this.time += dt;

      for (let i = this.cleaves.length - 1; i >= 0; i--) {
        this.cleaves[i].age += dt;
        if (this.cleaves[i].age >= this.cleaves[i].maxAge) this.cleaves.splice(i, 1);
      }
      for (let i = this.geysers.length - 1; i >= 0; i--) {
        this.geysers[i].age += dt;
        if (this.geysers[i].age >= this.geysers[i].maxAge) this.geysers.splice(i, 1);
      }
    }

    _drawMesh(gl, progInfo, mesh, modelMat, alpha, flowSpeed, foamAmount, mode) {
      if (!mesh || !mesh.vbo || alpha <= 0.01) return;
      const a = progInfo.a;
      const u = progInfo.u;
      PARAMS[0] = alpha;
      PARAMS[1] = flowSpeed;
      PARAMS[2] = foamAmount;
      PARAMS[3] = mode;

      gl.uniformMatrix4fv(u.model, false, modelMat);
      gl.uniform4fv(u.params, PARAMS);

      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
      gl.enableVertexAttribArray(a.pos);
      gl.vertexAttribPointer(a.pos, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(a.norm);
      gl.vertexAttribPointer(a.norm, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(a.uv);
      gl.vertexAttribPointer(a.uv, 2, gl.FLOAT, false, 32, 24);

      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      this.drawCallsLastFrame++;
    }

    render(r, game) {
      this.drawCallsLastFrame = 0;
      if (!r || !r.gl || !r.vpMat) return;
      if (!this.shaders || !this.shaders.init(r.gl)) return;

      const progInfo = this.shaders.programs.water;
      if (!progInfo) return;
      const gl = r.gl;

      const hasStorm = game && game.storms && game.storms.some(st => st.kind === 'cobb_abyss');
      const hasShield = game && game.player && game.player.ward > 0 && game.selectedHeroId === 'cobb_the_drowning';
      if (!hasStorm && !hasShield && this.cleaves.length === 0 && this.geysers.length === 0) return;

      const meshes = this._ensureMeshes(gl);
      if (!meshes) return;

      const u = progInfo.u;
      gl.useProgram(progInfo.prog);
      gl.uniformMatrix4fv(u.vp, false, r.vpMat);
      gl.uniform3fv(u.camPos, r.camPos || [0, 4, 0]);
      gl.uniform1f(u.time, this.time);
      gl.uniform3fv(u.colorDeep, COL_DEEP);
      gl.uniform3fv(u.colorMid, COL_MID);
      gl.uniform3fv(u.colorFoam, COL_FOAM);

      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      // 1. Cobb Q — Crescent Tidal Wave Cleaves
      for (let i = 0; i < this.cleaves.length; i++) {
        const cl = this.cleaves[i];
        const t = cl.age / cl.maxAge;
        const surge = Math.sin(Math.min(1, t * 2.2) * PI * 0.5);
        const alpha = Math.max(0, 1 - t * t) * 0.92;
        const rad = cl.radius * (0.52 + 0.52 * surge);
        const hScale = (.55 + .82 * Math.sin(Math.sqrt(t) * PI)) * (1 - .68*t*t);
        CursedApple3D.mat4TRS(M4, [cl.x, cl.y, cl.z], 0, cl.yaw, 0, [rad, hScale, rad]);
        this._drawMesh(gl, progInfo, meshes.crescent, M4, alpha, 4.5, 1.15, 0.0);
      }

      // 2. Cobb R — Massive Supernatural Ocean Vortex (Whirlpool + Curved Water Sheets + Geysers)
      if (hasStorm) {
        const sheetCount = this.quality === 'low' ? 2 : (this.quality === 'medium' ? 3 : 4);
        for (let i = 0; i < game.storms.length; i++) {
          const st = game.storms[i];
          if (st.kind !== 'cobb_abyss') continue;
          const t = st.age / st.maxAge;
          const fadeIn = Math.min(1, st.age / 0.32);
          const fadeOut = t > 0.80 ? Math.max(0, 1 - (t - 0.80) / 0.20) : 1.0;
          // Final eruption surge at t = 0.82..0.95
          const finalSurge = (t > 0.78 && t < 0.96) ? (1.0 + 0.32 * Math.sin(((t - 0.78) / 0.18) * PI)) : 1.0;
          const env = fadeIn * fadeOut;
          const rad = st.radius * (0.85 + 0.15 * fadeIn) * (t > 0.88 ? (1.0 - (t - 0.88) * 1.5) : 1.0);

          // Ground-level rotating whirlpool
          CursedApple3D.mat4TRS(M4, [st.x, 0.03, st.z], 0, -this.time * 1.25, 0, [rad, 1.0, rad]);
          this._drawMesh(gl, progInfo, meshes.whirlpool, M4, env * 0.92, 5.2, 1.25, 1.0);

          // Large curved rising water sheets spiraling around the vortex rim
          for (let s = 0; s < sheetCount; s++) {
            const ang = -this.time * (1.55 + (s % 2) * 0.25) + (s / sheetCount) * PI * 2;
            const shH = (2.6 + (s % 2) * 0.9) * env * finalSurge;
            CursedApple3D.mat4TRS(M4, [st.x, 0.04, st.z], 0, ang, 0, [rad * 0.92, shH, rad * 0.92]);
            this._drawMesh(gl, progInfo, meshes.sheet, M4, env * 0.76, 5.8, 1.1, 2.0);
          }
        }
      }

      // 3. Erupting Water Geysers
      for (let i = 0; i < this.geysers.length; i++) {
        const gy = this.geysers[i];
        const t = gy.age / gy.maxAge;
        const rise = Math.sin(Math.min(1, t * 1.65) * PI * 0.5);
        const alpha = Math.max(0, 1 - t * t) * 0.85;
        const h = gy.height * rise;
        const rad = gy.radius * (0.65 + 0.55 * t);
        CursedApple3D.mat4TRS(M4, [gy.x, 0.02, gy.z], 0, gy.rot + this.time * 2.4, 0, [rad, Math.max(0.2, h), rad]);
        this._drawMesh(gl, progInfo, meshes.geyser, M4, alpha, 7.0, 1.3, 2.0);
      }

      // 4. Cobb E — Spectral Salt-Water Shield Surface & Rotating Translucent Armor Fragments
      if (hasShield) {
        const p = game.player;
        const pulse = 1.0 + 0.04 * Math.sin(this.time * 7.0);
        // Flowing spectral water shell
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        CursedApple3D.mat4TRS(M4, [p.x, p.y + 1.08, p.z], 0, this.time * 0.9, 0, [1.12 * pulse, 1.08, 1.12 * pulse]);
        this._drawMesh(gl, progInfo, meshes.shieldShell, M4, 0.62, 3.2, 0.9, 3.0);

        // Rotating translucent salt-crystal armor plates
        CursedApple3D.mat4TRS(M4, [p.x, p.y + 1.12, p.z], 0, -this.time * 1.65, 0, [pulse, 1.0, pulse]);
        this._drawMesh(gl, progInfo, meshes.armorPlates, M4, 0.82, 4.0, 1.2, 3.0);
      }

      this.shaders.restoreState(r);
    }

    dispose(gl) {
      if (gl && this._meshes) {
        for (const k in this._meshes) {
          if (this._meshes[k] && this._meshes[k].vbo) {
            gl.deleteBuffer(this._meshes[k].vbo);
          }
        }
      }
      this._meshes = null;
    }
  }

  V.VFXWaterSystem = VFXWaterSystem;
})();
