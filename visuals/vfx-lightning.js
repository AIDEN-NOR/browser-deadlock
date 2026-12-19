// visuals/vfx-lightning.js — Procedural Branching Supernatural Lightning (Single Batched Draw Call)
// Supports Maestro Noir E ("ТЕНЬ ЗАПОНКИ") chain lightning respecting actual chain order and target
// positions, Maestro R sky-bolts, irregular procedural branches, secondary electrical arcs,
// continuously varying geometry, and short-lived afterglow.
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});

  const MAX_BOLTS = 48;
  const MAX_SEGS = 12;
  const MAX_BRANCHES = 3;
  const BRANCH_SEGS = 4;
  const STYLE_LIGHTNING = 4.0;
  // Worst-case quads per bolt: (MAX_SEGS + MAX_BRANCHES * BRANCH_SEGS) * 6 verts
  const MAX_VERTS = MAX_BOLTS * (MAX_SEGS + MAX_BRANCHES * BRANCH_SEGS) * 6;
  const FLOATS_PER_VERT = 10; // pos(3) + uv(2) + col(4) + style(1)

  class VFXLightningPool {
    constructor(shaders) {
      this.shaders = shaders || null;
      this.quality = 'high';
      this.maxBranches = 3;
      this.segCount = 10;
      this.time = 0;
      this.activeCount = 0;
      this.drawCallsLastFrame = 0;
      this.cursor = 0;

      this.bolts = new Array(MAX_BOLTS);
      for (let i = 0; i < MAX_BOLTS; i++) {
        this.bolts[i] = {
          active: false,
          p0x: 0, p0y: 0, p0z: 0,
          p1x: 0, p1y: 0, p1z: 0,
          r: 0.62, g: 0.34, b: 1.0, a: 0.95,
          width: 0.34,
          jitter: 0.85,
          delay: 0,
          age: 0,
          maxAge: 0.42,
          afterglow: 0.16,
          seed: i * 17.31,
          branches: 2,
          segs: 10,
          reseedTimer: 0,
        };
      }

      this._vbuf = new Float32Array(MAX_VERTS * FLOATS_PER_VERT);
      this._pts = new Float32Array((MAX_SEGS + 1) * 3);
      this._bpts = new Float32Array((BRANCH_SEGS + 1) * 3);
      this._vbo = null;
    }

    setQuality(level) {
      const k = String(level || 'high').toLowerCase();
      this.quality = k;
      if (k === 'low') {
        this.maxBranches = 1;
        this.segCount = 6;
      } else if (k === 'medium') {
        this.maxBranches = 2;
        this.segCount = 8;
      } else {
        this.maxBranches = 3;
        this.segCount = 10;
      }
    }

    reset() {
      for (let i = 0; i < MAX_BOLTS; i++) this.bolts[i].active = false;
      this.cursor = 0;
      this.activeCount = 0;
      this.drawCallsLastFrame = 0;
    }

    _hash(n) {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
      return s - Math.floor(s);
    }

    spawnBolt(p0, p1, opts) {
      const o = opts || {};
      const b = this.bolts[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_BOLTS;

      b.active = true;
      b.p0x = p0[0]; b.p0y = p0[1]; b.p0z = p0[2];
      b.p1x = p1[0]; b.p1y = p1[1]; b.p1z = p1[2];
      const col = o.color || [0.64, 0.34, 1.0];
      b.r = col[0]; b.g = col[1]; b.b = col[2];
      b.a = o.alpha !== undefined ? o.alpha : 0.96;
      b.width = o.width !== undefined ? o.width : 0.34;
      b.jitter = o.jitter !== undefined ? o.jitter : 0.85;
      b.delay = o.delay || 0;
      b.age = 0;
      b.maxAge = Math.max(0.12, o.maxAge || 0.44);
      b.afterglow = o.afterglow !== undefined ? o.afterglow : 0.16;
      b.seed = (o.seed !== undefined ? o.seed : Math.random() * 1000) + this.time * 13.7;
      b.branches = Math.min(this.maxBranches, o.branches !== undefined ? o.branches : this.maxBranches);
      b.segs = Math.min(MAX_SEGS, o.segs || this.segCount);
      b.reseedTimer = 0;
      return b;
    }

    // Spawn an ordered chain of lightning bolts across actual target positions [p0, p1, p2, ...]
    spawnChain(hops, opts) {
      if (!hops || hops.length < 2) return;
      const o = opts || {};
      const col = o.color || [0.62, 0.30, 1.0];
      const maxAge = o.maxAge || 0.46;
      for (let i = 0; i < hops.length - 1; i++) {
        const from = hops[i];
        const to = hops[i + 1];
        const delay = i * 0.032;
        // Primary branching arc
        this.spawnBolt(from, to, {
          color: col,
          width: 0.38 - Math.min(0.10, i * 0.025),
          jitter: 0.95,
          delay,
          maxAge,
          branches: this.maxBranches,
          seed: 100 + i * 37.1,
        });
        // Secondary thinner electrical arc weaving around the primary bolt (medium/high)
        if (this.quality !== 'low') {
          this.spawnBolt(from, to, {
            color: [0.84, 0.56, 1.0],
            alpha: 0.62,
            width: 0.18,
            jitter: 1.45,
            delay: delay + 0.015,
            maxAge: maxAge * 0.82,
            branches: 0,
            segs: Math.max(5, this.segCount - 2),
            seed: 500 + i * 53.7,
          });
        }
      }
    }

    update(dt) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;
      this.time += dt;
      let active = 0;

      for (let i = 0; i < MAX_BOLTS; i++) {
        const b = this.bolts[i];
        if (!b.active) continue;
        if (b.delay > 0) {
          b.delay -= dt;
          active++;
          continue;
        }
        b.age += dt;
        if (b.age >= b.maxAge + b.afterglow) {
          b.active = false;
          continue;
        }
        // Continuously vary geometry at ~20Hz while primary bolt is active
        b.reseedTimer += dt;
        if (b.age < b.maxAge && b.reseedTimer >= 0.048) {
          b.reseedTimer = 0;
          b.seed += 11.37;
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

    _emitPolyline(buf, o, pts, segs, width, cr, cg, cb, alpha, cam) {
      for (let s = 0; s < segs; s++) {
        const i0 = s * 3, i1 = (s + 1) * 3;
        const x0 = pts[i0], y0 = pts[i0 + 1], z0 = pts[i0 + 2];
        const x1 = pts[i1], y1 = pts[i1 + 1], z1 = pts[i1 + 2];

        const tx = x1 - x0, ty = y1 - y0, tz = z1 - z0;
        const cx = cam[0] - (x0 + x1) * 0.5;
        const cy = cam[1] - (y0 + y1) * 0.5;
        const cz = cam[2] - (z0 + z1) * 0.5;
        let sx = ty * cz - tz * cy;
        let sy = tz * cx - tx * cz;
        let sz = tx * cy - ty * cx;
        const sl = Math.hypot(sx, sy, sz) || 1;
        sx /= sl; sy /= sl; sz /= sl;

        const u0 = s / segs, u1 = (s + 1) / segs;
        const w0 = width * 0.5 * (1.0 - u0 * 0.18);
        const w1 = width * 0.5 * (1.0 - u1 * 0.18);

        const ax = x0 - sx * w0, ay = y0 - sy * w0, az = z0 - sz * w0;
        const bx = x0 + sx * w0, by = y0 + sy * w0, bz = z0 + sz * w0;
        const dx = x1 + sx * w1, dy = y1 + sy * w1, dz = z1 + sz * w1;
        const ex = x1 - sx * w1, ey = y1 - sy * w1, ez = z1 - sz * w1;

        buf[o++] = ax; buf[o++] = ay; buf[o++] = az; buf[o++] = u0; buf[o++] = 0; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = STYLE_LIGHTNING;
        buf[o++] = bx; buf[o++] = by; buf[o++] = bz; buf[o++] = u0; buf[o++] = 1; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = STYLE_LIGHTNING;
        buf[o++] = dx; buf[o++] = dy; buf[o++] = dz; buf[o++] = u1; buf[o++] = 1; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = STYLE_LIGHTNING;

        buf[o++] = ax; buf[o++] = ay; buf[o++] = az; buf[o++] = u0; buf[o++] = 0; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = STYLE_LIGHTNING;
        buf[o++] = dx; buf[o++] = dy; buf[o++] = dz; buf[o++] = u1; buf[o++] = 1; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = STYLE_LIGHTNING;
        buf[o++] = ex; buf[o++] = ey; buf[o++] = ez; buf[o++] = u1; buf[o++] = 0; buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha; buf[o++] = STYLE_LIGHTNING;
      }
      return o;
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
      const bpts = this._bpts;
      let o = 0;

      for (let i = 0; i < MAX_BOLTS; i++) {
        const b = this.bolts[i];
        if (!b.active || b.delay > 0) continue;

        const inAfterglow = b.age >= b.maxAge;
        let alpha, width;
        if (!inAfterglow) {
          const t = b.age / b.maxAge;
          alpha = b.a * (1 - t * 0.55);
          width = b.width * (1.0 - t * 0.25);
        } else {
          // Short-lived soft violet afterglow
          const gt = (b.age - b.maxAge) / Math.max(0.01, b.afterglow);
          alpha = b.a * 0.34 * (1 - gt) * (1 - gt);
          width = b.width * (1.35 + gt * 0.45);
        }
        if (alpha <= 0.01) continue;

        const segs = b.segs;
        const dx = b.p1x - b.p0x, dy = b.p1y - b.p0y, dz = b.p1z - b.p0z;
        const dist = Math.hypot(dx, dy, dz) || 1;
        const jitScale = Math.min(b.jitter, dist * 0.16);
        // Perpendicular basis
        let rx = -dz / dist, rz = dx / dist;
        const rl = Math.hypot(rx, rz);
        if (rl < 0.05) { rx = 1; rz = 0; } else { rx /= rl; rz /= rl; }

        // Build curved & jagged main bolt
        for (let s = 0; s <= segs; s++) {
          const u = s / segs;
          const bell = Math.sin(u * Math.PI);
          const h1 = this._hash(b.seed + s * 3.17) - 0.5;
          const h2 = this._hash(b.seed + s * 7.91 + 19.3) - 0.5;
          // Slight upward bow + organic lateral jag
          const bowY = bell * Math.min(1.2, dist * 0.08);
          pts[s * 3]     = b.p0x + dx * u + rx * h1 * jitScale * 2.0 * bell;
          pts[s * 3 + 1] = b.p0y + dy * u + bowY + h2 * jitScale * 1.4 * bell;
          pts[s * 3 + 2] = b.p0z + dz * u + rz * h1 * jitScale * 2.0 * bell;
        }

        o = this._emitPolyline(buf, o, pts, segs, width, b.r, b.g, b.b, alpha, cam);

        // Irregular procedural branches off intermediate nodes
        if (!inAfterglow && b.branches > 0) {
          for (let br = 0; br < b.branches; br++) {
            const nodeIdx = Math.max(1, Math.min(segs - 1, Math.floor((0.25 + br * 0.25 + this._hash(b.seed + br * 23.1) * 0.15) * segs)));
            const ox = pts[nodeIdx * 3], oy = pts[nodeIdx * 3 + 1], oz = pts[nodeIdx * 3 + 2];
            const bLen = Math.min(3.4, dist * (0.24 + this._hash(b.seed + br * 13.7) * 0.18));
            const sideSign = (br % 2 === 0 ? 1 : -1);
            const bdx = (dx / dist) * 0.55 + rx * sideSign * (0.65 + this._hash(b.seed + br * 5.3) * 0.45);
            const bdy = (this._hash(b.seed + br * 9.7) - 0.45) * 0.9;
            const bdz = (dz / dist) * 0.55 + rz * sideSign * (0.65 + this._hash(b.seed + br * 5.3) * 0.45);

            for (let k = 0; k <= BRANCH_SEGS; k++) {
              const bu = k / BRANCH_SEGS;
              const jx = (this._hash(b.seed + br * 41 + k * 6.1) - 0.5) * 0.55 * bu;
              const jy = (this._hash(b.seed + br * 41 + k * 9.3) - 0.5) * 0.45 * bu;
              const jz = (this._hash(b.seed + br * 41 + k * 12.7) - 0.5) * 0.55 * bu;
              bpts[k * 3]     = ox + bdx * bLen * bu + jx;
              bpts[k * 3 + 1] = Math.max(0.08, oy + bdy * bLen * bu + jy);
              bpts[k * 3 + 2] = oz + bdz * bLen * bu + jz;
            }
            o = this._emitPolyline(buf, o, bpts, BRANCH_SEGS, width * 0.48, b.r * 0.95, b.g * 0.95, b.b, alpha * 0.72, cam);
          }
        }
      }

      const vCount = o / FLOATS_PER_VERT;
      if (vCount === 0) return;

      const stride = FLOATS_PER_VERT * 4;
      const a = progInfo.a;
      const u = progInfo.u;

      gl.useProgram(progInfo.prog);
      gl.uniformMatrix4fv(u.vp, false, r.vpMat);
      gl.uniform1f(u.time, this.time);

      gl.bindBuffer(gl.ARRAY_BUFFER, this._ensureVBO(gl));
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, o));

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

  V.VFXLightningPool = VFXLightningPool;
})();
