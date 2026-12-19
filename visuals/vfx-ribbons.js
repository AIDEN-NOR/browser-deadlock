// visuals/vfx-ribbons.js — Batched Smooth Energy Ribbons, Curved Trails, Siphon Streams & Spectral Chains
// Renders all active ribbons in 1 batched WebGL 1 draw call using pre-allocated buffers (zero GC).
// Styles: 0=luminous energy ribbon, 1=golden fire streak, 2=Bezier life-drain stream, 3=spectral chain.
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});

  const MAX_RIBBONS = 64;
  const MAX_SEGMENTS = 28; // max segments per ribbon
  const MAX_VERTS = MAX_RIBBONS * MAX_SEGMENTS * 6;
  // pos(3) + uv(2) + col(4) + style(1) = 10 floats
  const FLOATS_PER_VERT = 10;

  const STYLE = {
    energy: 0,
    fire: 1,
    siphon: 2,
    chain: 3,
  };

  class VFXRibbonPool {
    constructor(shaders) {
      this.shaders = shaders || null;
      this.quality = 'high';
      this.segScale = 1.0;
      this.time = 0;
      this.activeCount = 0;
      this.drawCallsLastFrame = 0;
      this.cursor = 0;

      this.ribbons = new Array(MAX_RIBBONS);
      for (let i = 0; i < MAX_RIBBONS; i++) {
        this.ribbons[i] = {
          active: false,
          mode: 'bezier', // 'bezier' | 'spiral' | 'chain' | 'arc'
          style: STYLE.energy,
          age: 0,
          maxAge: 0.6,
          width0: 0.2,
          width1: 0.1,
          r: 1, g: 1, b: 1, a: 0.9,
          segs: 12,
          // Endpoints & control point (mutated in-place)
          p0x: 0, p0y: 0, p0z: 0,
          p1x: 0, p1y: 0, p1z: 0,
          c1x: 0, c1y: 0, c1z: 0,
          // Dynamic tracking / motion params
          spiralAmp: 0,
          spiralFreq: 2.0,
          spiralSpeed: 6.0,
          phase: 0,
          sag: 0,
          tension: 0,
          // Spiral-mode params
          radius0: 1,
          radius1: 1,
          height0: 0,
          height1: 4,
          turns: 1.5,
          rotSpeed: 1.8,
          // Optional endpoint tracking callback (returns [x,y,z] or null)
          trackEnd: null,
          trackStart: null,
        };
      }

      this._vbuf = new Float32Array(MAX_VERTS * FLOATS_PER_VERT);
      // Scratch polyline points for evaluating one ribbon without allocations
      this._pts = new Float32Array((MAX_SEGMENTS + 1) * 3);
      this._vbo = null;
    }

    setQuality(level) {
      const k = String(level || 'high').toLowerCase();
      this.quality = k;
      this.segScale = k === 'low' ? 0.65 : (k === 'medium' ? 0.85 : 1.0);
    }

    reset() {
      for (let i = 0; i < MAX_RIBBONS; i++) {
        this.ribbons[i].active = false;
        this.ribbons[i].trackEnd = null;
        this.ribbons[i].trackStart = null;
      }
      this.cursor = 0;
      this.activeCount = 0;
      this.drawCallsLastFrame = 0;
    }

    _alloc() {
      const rb = this.ribbons[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_RIBBONS;
      rb.active = true;
      rb.age = 0;
      rb.trackEnd = null;
      rb.trackStart = null;
      rb.spiralAmp = 0;
      rb.sag = 0;
      rb.tension = 0;
      return rb;
    }

    // Smooth curved Bezier stream (used for Sister Sulfur E enemy->player life drain & curved trails)
    spawnBezierStream(opts) {
      const rb = this._alloc();
      rb.mode = 'bezier';
      rb.style = opts.style !== undefined ? opts.style : STYLE.siphon;
      rb.maxAge = Math.max(0.08, opts.maxAge || 0.7);
      rb.width0 = opts.width0 !== undefined ? opts.width0 : 0.22;
      rb.width1 = opts.width1 !== undefined ? opts.width1 : 0.14;
      const c = opts.color || [0.32, 0.96, 0.78];
      rb.r = c[0]; rb.g = c[1]; rb.b = c[2];
      rb.a = opts.alpha !== undefined ? opts.alpha : 0.92;
      rb.segs = Math.max(5, Math.min(MAX_SEGMENTS, Math.round((opts.segs || 14) * this.segScale)));

      const p0 = opts.from || [0, 1, 0];
      const p1 = opts.to || [0, 1, 5];
      rb.p0x = p0[0]; rb.p0y = p0[1]; rb.p0z = p0[2];
      rb.p1x = p1[0]; rb.p1y = p1[1]; rb.p1z = p1[2];

      if (opts.ctrl) {
        rb.c1x = opts.ctrl[0]; rb.c1y = opts.ctrl[1]; rb.c1z = opts.ctrl[2];
      } else {
        const arcH = opts.arcHeight !== undefined ? opts.arcHeight : 1.6;
        const side = opts.sideOffset || 0;
        const dx = p1[0] - p0[0], dz = p1[2] - p0[2];
        const len = Math.hypot(dx, dz) || 1;
        const rx = -dz / len, rz = dx / len;
        rb.c1x = (p0[0] + p1[0]) * 0.5 + rx * side;
        rb.c1y = Math.max(p0[1], p1[1]) + arcH;
        rb.c1z = (p0[2] + p1[2]) * 0.5 + rz * side;
      }

      rb.spiralAmp = opts.spiralAmp || 0;
      rb.spiralFreq = opts.spiralFreq || 3.0;
      rb.spiralSpeed = opts.spiralSpeed || 9.0;
      rb.phase = opts.phase || 0;
      rb.trackStart = opts.trackStart || null;
      rb.trackEnd = opts.trackEnd || null;
      return rb;
    }

    // Curved spectral chain (Cobb E pull chains & Cobb R erupting abyss chains)
    spawnSpectralChain(opts) {
      const rb = this._alloc();
      rb.mode = 'chain';
      rb.style = STYLE.chain;
      rb.maxAge = Math.max(0.1, opts.maxAge || 0.65);
      rb.width0 = opts.width || 0.28;
      rb.width1 = opts.width || 0.28;
      const c = opts.color || [0.34, 0.88, 0.94];
      rb.r = c[0]; rb.g = c[1]; rb.b = c[2];
      rb.a = opts.alpha !== undefined ? opts.alpha : 0.95;
      rb.segs = Math.max(6, Math.min(MAX_SEGMENTS, Math.round((opts.segs || 14) * this.segScale)));

      const p0 = opts.from || [0, 1, 0];
      const p1 = opts.to || [0, 1, 5];
      rb.p0x = p0[0]; rb.p0y = p0[1]; rb.p0z = p0[2];
      rb.p1x = p1[0]; rb.p1y = p1[1]; rb.p1z = p1[2];
      rb.sag = opts.sag !== undefined ? opts.sag : -0.65;
      rb.tension = opts.tension !== undefined ? opts.tension : 1.0;
      rb.phase = opts.phase || Math.random() * 6.283;
      rb.trackStart = opts.trackStart || null;
      rb.trackEnd = opts.trackEnd || null;
      return rb;
    }

    // Spiraling ribbon (Maestro R rising orchestral ribbons, Maestro Q sonic streaks, Cobb R water spirals)
    spawnSpiralRibbon(opts) {
      const rb = this._alloc();
      rb.mode = 'spiral';
      rb.style = opts.style !== undefined ? opts.style : STYLE.energy;
      rb.maxAge = Math.max(0.12, opts.maxAge || 1.2);
      rb.width0 = opts.width0 !== undefined ? opts.width0 : 0.26;
      rb.width1 = opts.width1 !== undefined ? opts.width1 : 0.08;
      const c = opts.color || [1.0, 0.76, 0.26];
      rb.r = c[0]; rb.g = c[1]; rb.b = c[2];
      rb.a = opts.alpha !== undefined ? opts.alpha : 0.86;
      rb.segs = Math.max(10, Math.min(MAX_SEGMENTS, Math.round((opts.segs || 24) * this.segScale)));

      rb.p0x = opts.x || 0;
      rb.p0y = opts.y || 0.1;
      rb.p0z = opts.z || 0;
      rb.radius0 = opts.radius0 !== undefined ? opts.radius0 : 4.0;
      rb.radius1 = opts.radius1 !== undefined ? opts.radius1 : 1.5;
      rb.height0 = opts.height0 !== undefined ? opts.height0 : 0.15;
      rb.height1 = opts.height1 !== undefined ? opts.height1 : 5.5;
      rb.turns = opts.turns !== undefined ? opts.turns : 1.4;
      rb.rotSpeed = opts.rotSpeed !== undefined ? opts.rotSpeed : 2.2;
      rb.phase = opts.phase || 0;
      return rb;
    }

    update(dt) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;
      this.time += dt;
      let active = 0;

      for (let i = 0; i < MAX_RIBBONS; i++) {
        const rb = this.ribbons[i];
        if (!rb.active) continue;
        rb.age += dt;
        if (rb.age >= rb.maxAge) {
          rb.active = false;
          rb.trackStart = null;
          rb.trackEnd = null;
          continue;
        }
        if (rb.trackStart) {
          const s = rb.trackStart();
          if (s) { rb.p0x = s[0]; rb.p0y = s[1]; rb.p0z = s[2]; }
        }
        if (rb.trackEnd) {
          const e = rb.trackEnd();
          if (e) { rb.p1x = e[0]; rb.p1y = e[1]; rb.p1z = e[2]; }
        }
        active++;
      }
      this.activeCount = active;
    }

    _ensureVBO(gl) {
      if (!this._vbo) {
        this._vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo);
        gl.bufferData(gl.ARRAY_BUFFER, this._vbuf.byteLength, gl.DYNAMIC_DRAW);
      }
      return this._vbo;
    }

    render(r) {
      this.drawCallsLastFrame = 0;
      if (!r || !r.gl || !r.vpMat || this.activeCount === 0) return;
      if (!this.shaders || !this.shaders.init(r.gl)) return;

      const progInfo = this.shaders.programs.ribbon;
      if (!progInfo) return;
      const gl = r.gl;
      const cam = r.camPos || [0, 4, 0];
      const buf = this._vbuf;
      const pts = this._pts;
      let vCount = 0;
      let o = 0;

      for (let i = 0; i < MAX_RIBBONS; i++) {
        const rb = this.ribbons[i];
        if (!rb.active) continue;

        const tNorm = rb.age / rb.maxAge;
        const env = Math.min(1, rb.age / Math.min(0.08, rb.maxAge * 0.25)) * Math.max(0, 1 - tNorm * tNorm);
        const alpha = rb.a * env;
        if (alpha <= 0.01) continue;

        const segs = rb.segs;
        // Evaluate polyline points into scratch Float32Array
        if (rb.mode === 'bezier') {
          // Recompute dynamic midpoint curve when tracking
          const mx = rb.trackEnd ? (rb.p0x + rb.p1x) * 0.5 + (rb.c1x - (rb.p0x + rb.p1x) * 0.5) * 0.35 : rb.c1x;
          const my = rb.c1y;
          const mz = rb.trackEnd ? (rb.p0z + rb.p1z) * 0.5 + (rb.c1z - (rb.p0z + rb.p1z) * 0.5) * 0.35 : rb.c1z;
          const dx = rb.p1x - rb.p0x, dz = rb.p1z - rb.p0z;
          const len = Math.hypot(dx, dz) || 1;
          const sideX = -dz / len, sideZ = dx / len;

          for (let s = 0; s <= segs; s++) {
            const u = s / segs;
            const iu = 1 - u;
            let px = iu * iu * rb.p0x + 2 * iu * u * mx + u * u * rb.p1x;
            let py = iu * iu * rb.p0y + 2 * iu * u * my + u * u * rb.p1y;
            let pz = iu * iu * rb.p0z + 2 * iu * u * mz + u * u * rb.p1z;
            if (rb.spiralAmp > 0) {
              const bell = Math.sin(u * Math.PI);
              const ang = u * rb.spiralFreq * 6.28318 - this.time * rb.spiralSpeed + rb.phase;
              const sr = rb.spiralAmp * bell;
              px += sideX * Math.cos(ang) * sr;
              py += Math.sin(ang) * sr;
              pz += sideZ * Math.cos(ang) * sr;
            }
            pts[s * 3] = px;
            pts[s * 3 + 1] = py;
            pts[s * 3 + 2] = pz;
          }
        } else if (rb.mode === 'chain') {
          // Curved catenary chain that snaps taut during pull
          const taut = Math.min(1, tNorm * 2.4 * rb.tension);
          const sagNow = rb.sag * (1 - taut * 0.72);
          const vib = (1 - taut) * 0.14 * Math.sin(this.time * 28 + rb.phase);
          for (let s = 0; s <= segs; s++) {
            const u = s / segs;
            const bell = 4 * u * (1 - u);
            pts[s * 3]     = rb.p0x + (rb.p1x - rb.p0x) * u;
            pts[s * 3 + 1] = rb.p0y + (rb.p1y - rb.p0y) * u + sagNow * bell + vib * bell;
            pts[s * 3 + 2] = rb.p0z + (rb.p1z - rb.p0z) * u;
          }
        } else {
          // Spiral ribbon around (p0x, p0y, p0z)
          const spin = this.time * rb.rotSpeed + rb.phase;
          const grow = Math.min(1, rb.age * 3.0);
          for (let s = 0; s <= segs; s++) {
            const u = s / segs;
            const rad = (rb.radius0 + (rb.radius1 - rb.radius0) * u) * (0.65 + 0.35 * grow);
            const ang = spin + u * rb.turns * 6.28318;
            pts[s * 3]     = rb.p0x + Math.cos(ang) * rad;
            pts[s * 3 + 1] = rb.p0y + (rb.height0 + (rb.height1 - rb.height0) * u) * grow;
            pts[s * 3 + 2] = rb.p0z + Math.sin(ang) * rad;
          }
        }

        // Emit camera-facing triangle strip into batched vertex buffer
        const style = rb.style;
        const cr = rb.r, cg = rb.g, cb = rb.b;
        for (let s = 0; s < segs; s++) {
          const i0 = s * 3, i1 = (s + 1) * 3;
          const x0 = pts[i0], y0 = pts[i0 + 1], z0 = pts[i0 + 2];
          const x1 = pts[i1], y1 = pts[i1 + 1], z1 = pts[i1 + 2];

          const tx = x1 - x0, ty = y1 - y0, tz = z1 - z0;
          const cx = cam[0] - (x0 + x1) * 0.5;
          const cy = cam[1] - (y0 + y1) * 0.5;
          const cz = cam[2] - (z0 + z1) * 0.5;
          // side = normalize(cross(tangent, toCam))
          let sx = ty * cz - tz * cy;
          let sy = tz * cx - tx * cz;
          let sz = tx * cy - ty * cx;
          const sl = Math.hypot(sx, sy, sz) || 1;
          sx /= sl; sy /= sl; sz /= sl;

          const u0 = s / segs, u1 = (s + 1) / segs;
          const w0 = (rb.width0 + (rb.width1 - rb.width0) * u0) * 0.5;
          const w1 = (rb.width0 + (rb.width1 - rb.width0) * u1) * 0.5;

          const ax = x0 - sx * w0, ay = y0 - sy * w0, az = z0 - sz * w0;
          const bx = x0 + sx * w0, by = y0 + sy * w0, bz = z0 + sz * w0;
          const dx = x1 + sx * w1, dy = y1 + sy * w1, dz = z1 + sz * w1;
          const ex = x1 - sx * w1, ey = y1 - sy * w1, ez = z1 - sz * w1;

          // Tri 1: a, b, d
          buf[o++] = ax; buf[o++] = ay; buf[o++] = az; buf[o++] = u0; buf[o++] = 0; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = style;
          buf[o++] = bx; buf[o++] = by; buf[o++] = bz; buf[o++] = u0; buf[o++] = 1; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = style;
          buf[o++] = dx; buf[o++] = dy; buf[o++] = dz; buf[o++] = u1; buf[o++] = 1; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = style;
          // Tri 2: a, d, e
          buf[o++] = ax; buf[o++] = ay; buf[o++] = az; buf[o++] = u0; buf[o++] = 0; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = style;
          buf[o++] = dx; buf[o++] = dy; buf[o++] = dz; buf[o++] = u1; buf[o++] = 1; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = style;
          buf[o++] = ex; buf[o++] = ey; buf[o++] = ez; buf[o++] = u1; buf[o++] = 0; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = style;
          vCount += 6;
        }
      }

      if (vCount === 0) return;

      const stride = FLOATS_PER_VERT * 4;
      const a = progInfo.a;
      const u = progInfo.u;

      gl.useProgram(progInfo.prog);
      gl.uniformMatrix4fv(u.vp, false, r.vpMat);
      gl.uniform1f(u.time, this.time);

      gl.bindBuffer(gl.ARRAY_BUFFER, this._ensureVBO(gl));
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, vCount * FLOATS_PER_VERT));

      gl.enableVertexAttribArray(a.pos);
      gl.vertexAttribPointer(a.pos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(a.uv);
      gl.vertexAttribPointer(a.uv, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(a.col);
      gl.vertexAttribPointer(a.col, 4, gl.FLOAT, false, stride, 20);
      gl.enableVertexAttribArray(a.style);
      gl.vertexAttribPointer(a.style, 1, gl.FLOAT, false, stride, 36);

      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArrays(gl.TRIANGLES, 0, vCount);
      this.drawCallsLastFrame++;

      gl.disableVertexAttribArray(a.style);
      this.shaders.restoreState(r);
    }

    dispose(gl) {
      if (gl && this._vbo) gl.deleteBuffer(this._vbo);
      this._vbo = null;
    }
  }

  V.VFXRibbonPool = VFXRibbonPool;
  V.VFX_RIBBON_STYLES = STYLE;
})();
