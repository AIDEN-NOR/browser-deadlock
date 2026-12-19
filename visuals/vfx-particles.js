// visuals/vfx-particles.js — GPU-Batched Pooled Soft Particle System for Phase 9 Ability VFX
// Supports LOW (150), MEDIUM (400), HIGH/ULTRA (900) particle budgets with fixed-capacity pools,
// zero per-frame allocations, two batched draw calls (alpha pass + additive pass), distance culling,
// seeded variation, and weather/wind integration.
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});

  const QUALITY_BUDGETS = {
    low: 150,
    medium: 400,
    high: 900,
    ultra: 900,
  };

  const MAX_POOL = 900;
  const VERTS_PER_PARTICLE = 6;
  // center(3) + corner(2) + size(1) + rot(1) + col(4) + kind(1) + vel(3) = 15 floats
  const FLOATS_PER_VERT = 15;

  const KIND = {
    smoke: 0,
    spark: 1,
    ember: 2,
    note: 3,
    vapor: 4,
    droplet: 5,
    bubble: 6,
    heal_mote: 7,
    crystal: 8,
    flash: 9,
    foam: 10,
  };

  const CORNERS = [
    [-1, -1], [1, -1], [1, 1],
    [-1, -1], [1, 1], [-1, 1],
  ];

  // Fast deterministic PRNG (Mulberry32-style LCG) for seeded variation
  function seededRand(state) {
    state.s = (state.s * 1664525 + 1013904223) >>> 0;
    return state.s / 4294967296;
  }

  class VFXParticlePool {
    constructor(shaders) {
      this.shaders = shaders || null;
      this.quality = 'high';
      this.maxActive = QUALITY_BUDGETS.high;
      this.maxDistSq = 86 * 86;
      this.cursor = 0;
      this.activeCount = 0;
      this.time = 0;
      this.drawCallsLastFrame = 0;
      this._rng = { s: 0x9E3779B9 };

      this.particles = new Array(MAX_POOL);
      for (let i = 0; i < MAX_POOL; i++) {
        this.particles[i] = {
          active: false,
          additive: true,
          kind: KIND.spark,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          grav: 0,
          drag: 1.0,
          curl: 0,
          wind: 0,
          bounce: 0,
          seed: i * 1.6180339,
          size0: 0.25,
          size1: 0.5,
          rot: 0,
          vrot: 0,
          r: 1, g: 1, b: 1, a: 0.8,
          r1: 1, g1: 1, b1: 1,
          hasColorEnd: false,
          age: 0,
          maxAge: 1.0,
          fadeIn: 0.10,
        };
      }

      // Two reusable staging buffers: alpha pass & additive pass
      this._alphaBuf = new Float32Array(MAX_POOL * VERTS_PER_PARTICLE * FLOATS_PER_VERT);
      this._addBuf = new Float32Array(MAX_POOL * VERTS_PER_PARTICLE * FLOATS_PER_VERT);
      this._camRight = new Float32Array(3);
      this._camUp = new Float32Array(3);
      this._camPos = new Float32Array(3);
      this._vbo = null;
      this._vboBytes = 0;
    }

    setQuality(level) {
      const k = String(level || 'high').toLowerCase();
      this.quality = QUALITY_BUDGETS[k] ? k : 'medium';
      this.maxActive = QUALITY_BUDGETS[this.quality];
      this.maxDistSq = this.quality === 'low' ? (58 * 58) : (this.quality === 'medium' ? (74 * 74) : (92 * 92));
      for (let i = this.maxActive; i < MAX_POOL; i++) {
        this.particles[i].active = false;
      }
      if (this.cursor >= this.maxActive) this.cursor = 0;
    }

    reset() {
      for (let i = 0; i < MAX_POOL; i++) this.particles[i].active = false;
      this.cursor = 0;
      this.activeCount = 0;
      this.drawCallsLastFrame = 0;
    }

    seed(val) {
      this._rng.s = (val >>> 0) || 1;
    }

    rand() {
      return seededRand(this._rng);
    }

    // Scale spawn counts cleanly by quality preset
    scaleCount(n) {
      if (this.quality === 'low') return Math.max(1, Math.round(n * 0.35));
      if (this.quality === 'medium') return Math.max(1, Math.round(n * 0.65));
      return n;
    }

    spawn(opts) {
      if (!opts || this.maxActive <= 0) return null;
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxActive;

      const kind = typeof opts.kind === 'number' ? opts.kind : (KIND[opts.kind] ?? KIND.spark);
      p.active = true;
      p.kind = kind;
      // Default blend mode: smoke/vapor/foam/droplet use alpha blend unless overridden
      const defaultAdd = !(kind === KIND.smoke || kind === KIND.vapor || kind === KIND.foam);
      p.additive = opts.additive !== undefined ? !!opts.additive : defaultAdd;

      p.x = opts.x || 0; p.y = opts.y || 0.1; p.z = opts.z || 0;
      p.vx = opts.vx || 0; p.vy = opts.vy || 0; p.vz = opts.vz || 0;
      p.grav = opts.grav !== undefined ? opts.grav : 0;
      p.drag = opts.drag !== undefined ? opts.drag : 1.0;
      p.curl = opts.curl !== undefined ? opts.curl : 0;
      p.wind = opts.wind !== undefined ? opts.wind : (kind === KIND.smoke || kind === KIND.vapor || kind === KIND.ember ? 0.55 : 0.15);
      p.bounce = opts.bounce !== undefined ? opts.bounce : (kind === KIND.spark || kind === KIND.droplet ? 0.32 : 0);
      p.seed = opts.seed !== undefined ? opts.seed : this.rand() * 6.28318;
      p.size0 = opts.size0 !== undefined ? opts.size0 : 0.24;
      p.size1 = opts.size1 !== undefined ? opts.size1 : p.size0 * 1.4;
      p.rot = opts.rot !== undefined ? opts.rot : (kind === KIND.note ? (this.rand() - 0.5) * 0.45 : this.rand() * 6.28318);
      p.vrot = opts.vrot !== undefined ? opts.vrot : (kind === KIND.note ? (this.rand() - 0.5) * 0.8 : (this.rand() - 0.5) * 2.0);

      const c = opts.color || [1, 1, 1];
      p.r = c[0]; p.g = c[1]; p.b = c[2];
      p.a = opts.alpha !== undefined ? opts.alpha : 0.85;
      if (opts.colorEnd) {
        p.r1 = opts.colorEnd[0]; p.g1 = opts.colorEnd[1]; p.b1 = opts.colorEnd[2];
        p.hasColorEnd = true;
      } else {
        p.hasColorEnd = false;
      }
      p.age = 0;
      p.maxAge = Math.max(0.05, opts.maxAge || 0.8);
      p.fadeIn = opts.fadeIn !== undefined ? opts.fadeIn : 0.10;
      return p;
    }

    update(dt, camPos, windX, windZ) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;
      this.time += dt;

      const cx = camPos ? camPos[0] : 0;
      const cz = camPos ? camPos[2] : 0;
      const wx = windX || 0;
      const wz = windZ || 0;
      const cullSq = this.maxDistSq * 1.15;
      let active = 0;

      for (let i = 0; i < this.maxActive; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.maxAge) {
          p.active = false;
          continue;
        }
        const ddx = p.x - cx, ddz = p.z - cz;
        if (camPos && (ddx * ddx + ddz * ddz > cullSq)) {
          p.active = false;
          continue;
        }

        const damp = Math.exp(-p.drag * dt);
        p.vx = p.vx * damp + wx * p.wind * dt;
        p.vz = p.vz * damp + wz * p.wind * dt;
        p.vy -= p.grav * dt;

        if (p.curl > 0) {
          const ph = this.time * 2.6 + p.seed + p.y * 0.85;
          p.vx += Math.sin(ph) * p.curl * dt;
          p.vz += Math.cos(ph * 1.17) * p.curl * dt;
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        if (p.y < 0.04) {
          p.y = 0.04;
          if (p.bounce > 0 && p.vy < -0.5) {
            p.vy = -p.vy * p.bounce;
            p.vx *= 0.65;
            p.vz *= 0.65;
          } else {
            p.vy = Math.max(0, p.vy);
          }
        }
        p.rot += p.vrot * dt;
        active++;
      }
      this.activeCount = active;
    }

    _ensureVBO(gl) {
      if (!this._vbo) {
        this._vbo = gl.createBuffer();
        this._vboBytes = this._addBuf.byteLength;
        gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo);
        gl.bufferData(gl.ARRAY_BUFFER, this._vboBytes, gl.DYNAMIC_DRAW);
      }
      return this._vbo;
    }

    render(r) {
      this.drawCallsLastFrame = 0;
      if (!r || !r.gl || !r.vpMat || this.activeCount === 0) return;
      if (!this.shaders || !this.shaders.init(r.gl)) return;

      const progInfo = this.shaders.programs.particle;
      if (!progInfo) return;
      const gl = r.gl;

      // Camera basis from viewMat (column-major)
      const vm = r.viewMat;
      if (vm) {
        this._camRight[0] = vm[0]; this._camRight[1] = vm[4]; this._camRight[2] = vm[8];
        this._camUp[0]    = vm[1]; this._camUp[1]    = vm[5]; this._camUp[2]    = vm[9];
      } else {
        this._camRight[0] = 1; this._camRight[1] = 0; this._camRight[2] = 0;
        this._camUp[0]    = 0; this._camUp[1]    = 1; this._camUp[2]    = 0;
      }
      const cam = r.camPos || [0, 4, 0];
      this._camPos[0] = cam[0]; this._camPos[1] = cam[1]; this._camPos[2] = cam[2];

      const aBuf = this._alphaBuf;
      const dBuf = this._addBuf;
      let aVerts = 0, dVerts = 0;
      let ao = 0, doff = 0;
      const cullSq = this.maxDistSq;

      for (let i = 0; i < this.maxActive; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        const dx = p.x - cam[0], dz = p.z - cam[2];
        if (dx * dx + dz * dz > cullSq) continue;

        const t = p.age / p.maxAge;
        const fi = p.fadeIn > 0.001 ? Math.min(1, t / p.fadeIn) : 1;
        const fo = 1 - t;
        const alpha = p.a * fi * fo * fo;
        if (alpha <= 0.008) continue;

        const size = p.size0 + (p.size1 - p.size0) * t;
        const cr = p.hasColorEnd ? (p.r + (p.r1 - p.r) * t) : p.r;
        const cg = p.hasColorEnd ? (p.g + (p.g1 - p.g) * t) : p.g;
        const cb = p.hasColorEnd ? (p.b + (p.b1 - p.b) * t) : p.b;
        const px = p.x, py = p.y, pz = p.z, rot = p.rot, kind = p.kind;
        const vx = p.vx, vy = p.vy, vz = p.vz;

        if (p.additive) {
          for (let k = 0; k < VERTS_PER_PARTICLE; k++) {
            const c = CORNERS[k];
            dBuf[doff++] = px; dBuf[doff++] = py; dBuf[doff++] = pz;
            dBuf[doff++] = c[0]; dBuf[doff++] = c[1];
            dBuf[doff++] = size;
            dBuf[doff++] = rot;
            dBuf[doff++] = cr; dBuf[doff++] = cg; dBuf[doff++] = cb; dBuf[doff++] = alpha;
            dBuf[doff++] = kind;
            dBuf[doff++] = vx; dBuf[doff++] = vy; dBuf[doff++] = vz;
            dVerts++;
          }
        } else {
          for (let k = 0; k < VERTS_PER_PARTICLE; k++) {
            const c = CORNERS[k];
            aBuf[ao++] = px; aBuf[ao++] = py; aBuf[ao++] = pz;
            aBuf[ao++] = c[0]; aBuf[ao++] = c[1];
            aBuf[ao++] = size;
            aBuf[ao++] = rot;
            aBuf[ao++] = cr; aBuf[ao++] = cg; aBuf[ao++] = cb; aBuf[ao++] = alpha;
            aBuf[ao++] = kind;
            aBuf[ao++] = vx; aBuf[ao++] = vy; aBuf[ao++] = vz;
            aVerts++;
          }
        }
      }

      if (aVerts === 0 && dVerts === 0) return;

      const stride = FLOATS_PER_VERT * 4;
      const a = progInfo.a;
      const u = progInfo.u;

      gl.useProgram(progInfo.prog);
      gl.uniformMatrix4fv(u.vp, false, r.vpMat);
      gl.uniform3fv(u.right, this._camRight);
      gl.uniform3fv(u.up, this._camUp);
      gl.uniform3fv(u.camPos, this._camPos);
      gl.uniform1f(u.time, this.time);

      gl.bindBuffer(gl.ARRAY_BUFFER, this._ensureVBO(gl));
      gl.enableVertexAttribArray(a.center);
      gl.vertexAttribPointer(a.center, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(a.corner);
      gl.vertexAttribPointer(a.corner, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(a.size);
      gl.vertexAttribPointer(a.size, 1, gl.FLOAT, false, stride, 20);
      gl.enableVertexAttribArray(a.rot);
      gl.vertexAttribPointer(a.rot, 1, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(a.col);
      gl.vertexAttribPointer(a.col, 4, gl.FLOAT, false, stride, 28);
      gl.enableVertexAttribArray(a.kind);
      gl.vertexAttribPointer(a.kind, 1, gl.FLOAT, false, stride, 44);
      gl.enableVertexAttribArray(a.vel);
      gl.vertexAttribPointer(a.vel, 3, gl.FLOAT, false, stride, 48);

      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);

      // Pass 1: Alpha-blended smoke / vapor / foam
      if (aVerts > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, aBuf.subarray(0, aVerts * FLOATS_PER_VERT));
        gl.drawArrays(gl.TRIANGLES, 0, aVerts);
        this.drawCallsLastFrame++;
      }

      // Pass 2: Additive sparks / embers / musical notes / heal motes / flashes
      if (dVerts > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, dBuf.subarray(0, dVerts * FLOATS_PER_VERT));
        gl.drawArrays(gl.TRIANGLES, 0, dVerts);
        this.drawCallsLastFrame++;
      }

      gl.disableVertexAttribArray(a.size);
      gl.disableVertexAttribArray(a.rot);
      gl.disableVertexAttribArray(a.kind);
      gl.disableVertexAttribArray(a.vel);
      this.shaders.restoreState(r);
    }

    dispose(gl) {
      if (gl && this._vbo) {
        gl.deleteBuffer(this._vbo);
      }
      this._vbo = null;
    }
  }

  V.VFXParticlePool = VFXParticlePool;
  V.VFX_PARTICLE_KINDS = KIND;
  V.VFX_PARTICLE_BUDGETS = QUALITY_BUDGETS;
})();
