// visuals/destruction-vfx.js — Noir Shader-Based Soft Radial Particles (Single Batched WebGL1 Draw Call)
// Smooth radial falloff, curved smoke turbulence, subtle emissive sparks, temporary fire wisps,
// Sister Sulfur emerald vapor, Cobb water spray, and electrical discharge arcs.
// Zero square particle edges, zero per-frame allocations, configurable LOW/MEDIUM/HIGH budgets.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});

  const QUALITY_BUDGETS = { low: 80, medium: 220, high: 500 };
  const MAX_POOL = 500;
  const VERTS_PER_PARTICLE = 6; // 2 triangles per camera-facing billboard
  const FLOATS_PER_VERT = 12;   // center3 + corner2 + size1 + rot1 + col4 + kind1

  // Kind constants encoded in shader attribute
  const KIND = {
    smoke: 0,
    dust: 1,
    spark: 2,
    fire: 3,
    vapor: 4,
    spray: 5,
    electric: 6,
  };

  const CORNERS = [
    [-1, -1], [1, -1], [1, 1],
    [-1, -1], [1, 1], [-1, 1],
  ];

  class DestructionVFX {
    constructor(game) {
      this.game = game || null;
      this.quality = 'medium';
      this.maxActive = QUALITY_BUDGETS.medium;
      this.cursor = 0;
      this.activeCount = 0;
      this.time = 0;

      this.particles = new Array(MAX_POOL);
      for (let i = 0; i < MAX_POOL; i++) {
        this.particles[i] = {
          active: false,
          kind: KIND.smoke,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          grav: 0,
          drag: 1.0,
          curl: 0,
          seed: i * 1.618,
          size0: 0.3,
          size1: 0.9,
          rot: 0,
          vrot: 0,
          r: 0.5, g: 0.5, b: 0.5, a: 0.5,
          age: 0,
          maxAge: 1.0,
        };
      }

      // Reusable CPU vertex staging buffer
      this._vbuf = new Float32Array(MAX_POOL * VERTS_PER_PARTICLE * FLOATS_PER_VERT);
      this._camRight = new Float32Array(3);
      this._camUp = new Float32Array(3);
      this._gpuReady = false;
      this._prog = null;
      this._vbo = null;
      this._a = null;
      this._u = null;
    }

    setQuality(level) {
      const key = String(level || 'medium').toLowerCase();
      this.quality = QUALITY_BUDGETS[key] ? key : 'medium';
      this.maxActive = QUALITY_BUDGETS[this.quality];
      for (let i = this.maxActive; i < MAX_POOL; i++) {
        this.particles[i].active = false;
      }
      if (this.cursor >= this.maxActive) this.cursor = 0;
    }

    reset() {
      for (let i = 0; i < MAX_POOL; i++) this.particles[i].active = false;
      this.cursor = 0;
      this.activeCount = 0;
    }

    spawn(opts) {
      if (!opts || this.maxActive <= 0) return null;
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxActive;

      p.active = true;
      p.kind = typeof opts.kind === 'number' ? opts.kind : (KIND[opts.kind] ?? KIND.smoke);
      p.x = opts.x || 0; p.y = opts.y || 0.2; p.z = opts.z || 0;
      p.vx = opts.vx || 0; p.vy = opts.vy || 0; p.vz = opts.vz || 0;
      p.grav = opts.grav !== undefined ? opts.grav : 0;
      p.drag = opts.drag !== undefined ? opts.drag : 1.2;
      p.curl = opts.curl !== undefined ? opts.curl : 0;
      p.seed = Math.random() * 6.283;
      p.size0 = opts.size0 !== undefined ? opts.size0 : 0.22;
      p.size1 = opts.size1 !== undefined ? opts.size1 : p.size0 * 2.2;
      p.rot = opts.rot !== undefined ? opts.rot : Math.random() * 6.283;
      p.vrot = opts.vrot !== undefined ? opts.vrot : (Math.random() - 0.5) * 1.4;
      const col = opts.color || [0.35, 0.34, 0.36];
      p.r = col[0]; p.g = col[1]; p.b = col[2];
      p.a = opts.alpha !== undefined ? opts.alpha : 0.45;
      p.age = 0;
      p.maxAge = opts.maxAge || 1.0;
      return p;
    }

    spawnSmoke(x, y, z, count, opts) {
      const o = opts || {};
      const n = Math.min(count || 5, Math.max(2, Math.floor(this.maxActive * 0.12)));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283;
        const sp = (o.spread || 1.1) * (0.3 + Math.random() * 0.7);
        this.spawn({
          kind: KIND.smoke,
          x: x + (Math.random() - 0.5) * 0.4,
          y: y + Math.random() * 0.3,
          z: z + (Math.random() - 0.5) * 0.4,
          vx: Math.cos(a) * sp,
          vy: (o.rise || 1.35) + Math.random() * 0.8,
          vz: Math.sin(a) * sp,
          grav: -0.35,
          drag: 1.4,
          curl: 0.95,
          size0: o.size0 || 0.38,
          size1: o.size1 || 1.55,
          color: o.color || [0.16, 0.16, 0.19],
          alpha: o.alpha !== undefined ? o.alpha : 0.42,
          maxAge: (o.maxAge || 1.8) * (0.75 + Math.random() * 0.5),
        });
      }
    }

    spawnDust(x, y, z, normal, count, color) {
      const n = Math.min(count || 5, Math.max(2, Math.floor(this.maxActive * 0.1)));
      const nx = normal ? normal[0] : 0, ny = normal ? normal[1] : 0.5, nz = normal ? normal[2] : 0;
      for (let i = 0; i < n; i++) {
        this.spawn({
          kind: KIND.dust,
          x: x + nx * 0.08 + (Math.random() - 0.5) * 0.25,
          y: y + ny * 0.08 + (Math.random() - 0.5) * 0.2,
          z: z + nz * 0.08 + (Math.random() - 0.5) * 0.25,
          vx: nx * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.3,
          vy: ny * 1.0 + 0.5 + Math.random() * 0.8,
          vz: nz * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.3,
          grav: 1.6,
          drag: 2.2,
          curl: 0.45,
          size0: 0.22,
          size1: 0.88,
          color: color || [0.46, 0.42, 0.36],
          alpha: 0.36,
          maxAge: 0.65 + Math.random() * 0.45,
        });
      }
    }

    spawnSparks(x, y, z, dir, count, color) {
      const n = Math.min(count || 8, Math.max(2, Math.floor(this.maxActive * 0.14)));
      const dx = dir ? dir[0] : 0, dy = dir ? dir[1] : 0.5, dz = dir ? dir[2] : 0;
      for (let i = 0; i < n; i++) {
        const sp = 2.6 + Math.random() * 4.2;
        this.spawn({
          kind: KIND.spark,
          x: x + (Math.random() - 0.5) * 0.12,
          y: y + (Math.random() - 0.5) * 0.12,
          z: z + (Math.random() - 0.5) * 0.12,
          vx: dx * sp + (Math.random() - 0.5) * 3.0,
          vy: dy * sp + 1.2 + Math.random() * 2.6,
          vz: dz * sp + (Math.random() - 0.5) * 3.0,
          grav: 11.5,
          drag: 1.1,
          size0: 0.14 + Math.random() * 0.08,
          size1: 0.04,
          color: color || [1.0, 0.78, 0.34],
          alpha: 0.92,
          maxAge: 0.28 + Math.random() * 0.28,
        });
      }
    }

    spawnFire(x, y, z, count, radius) {
      const n = Math.min(count || 4, Math.max(2, Math.floor(this.maxActive * 0.08)));
      const rad = radius || 0.45;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283;
        const d = Math.random() * rad;
        this.spawn({
          kind: KIND.fire,
          x: x + Math.cos(a) * d,
          y: y + 0.08,
          z: z + Math.sin(a) * d,
          vx: (Math.random() - 0.5) * 0.55,
          vy: 1.6 + Math.random() * 1.3,
          vz: (Math.random() - 0.5) * 0.55,
          grav: -0.9,
          drag: 1.2,
          curl: 1.1,
          size0: 0.34 + Math.random() * 0.16,
          size1: 0.12,
          color: [1.0, 0.46 + Math.random() * 0.24, 0.12],
          alpha: 0.72,
          maxAge: 0.42 + Math.random() * 0.32,
        });
      }
    }

    spawnElectric(x, y, z, count) {
      const n = Math.min(count || 7, Math.max(2, Math.floor(this.maxActive * 0.12)));
      for (let i = 0; i < n; i++) {
        this.spawn({
          kind: KIND.electric,
          x: x + (Math.random() - 0.5) * 0.28,
          y: y + (Math.random() - 0.5) * 0.28,
          z: z + (Math.random() - 0.5) * 0.28,
          vx: (Math.random() - 0.5) * 4.4,
          vy: (Math.random() - 0.35) * 3.2,
          vz: (Math.random() - 0.5) * 4.4,
          grav: 8.5,
          drag: 1.6,
          size0: 0.18 + Math.random() * 0.10,
          size1: 0.04,
          color: [0.55, 0.88, 1.0],
          alpha: 0.94,
          maxAge: 0.18 + Math.random() * 0.22,
        });
      }
    }

    spawnChemicalVapor(x, y, z, count, radius) {
      const n = Math.min(count || 8, Math.max(2, Math.floor(this.maxActive * 0.14)));
      const rad = radius || 1.2;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283;
        const d = Math.random() * rad;
        this.spawn({
          kind: KIND.vapor,
          x: x + Math.cos(a) * d,
          y: y + 0.15 + Math.random() * 0.3,
          z: z + Math.sin(a) * d,
          vx: Math.cos(a) * 0.65,
          vy: 0.55 + Math.random() * 0.5,
          vz: Math.sin(a) * 0.65,
          grav: -0.15,
          drag: 1.3,
          curl: 1.35,
          size0: 0.36,
          size1: 1.35,
          color: [0.22, 0.88, 0.58],
          alpha: 0.42,
          maxAge: 1.3 + Math.random() * 0.7,
        });
      }
    }

    spawnWaterSpray(x, y, z, dir, count) {
      const n = Math.min(count || 10, Math.max(2, Math.floor(this.maxActive * 0.14)));
      const dx = dir ? dir[0] : 0, dy = dir ? dir[1] : 0.6, dz = dir ? dir[2] : 0;
      for (let i = 0; i < n; i++) {
        const sp = 2.5 + Math.random() * 4.0;
        this.spawn({
          kind: KIND.spray,
          x: x + (Math.random() - 0.5) * 0.5,
          y: y + 0.15 + Math.random() * 0.3,
          z: z + (Math.random() - 0.5) * 0.5,
          vx: dx * sp + (Math.random() - 0.5) * 3.2,
          vy: dy * sp + 1.8 + Math.random() * 2.4,
          vz: dz * sp + (Math.random() - 0.5) * 3.2,
          grav: 13.0,
          drag: 0.8,
          size0: 0.16,
          size1: 0.46,
          color: [0.42, 0.82, 0.92],
          alpha: 0.52,
          maxAge: 0.45 + Math.random() * 0.35,
        });
      }
    }

    update(dt, camPos) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;
      this.time += dt;

      const cx = camPos ? camPos[0] : (this.game && this.game.player ? this.game.player.x : 0);
      const cz = camPos ? camPos[2] : (this.game && this.game.player ? this.game.player.z : 0);
      const maxDistSq = 82 * 82;
      let active = 0;

      for (let i = 0; i < this.maxActive; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.maxAge) { p.active = false; continue; }

        const ddx = p.x - cx, ddz = p.z - cz;
        if (ddx * ddx + ddz * ddz > maxDistSq) { p.active = false; continue; }

        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vz *= damp;
        p.vy -= p.grav * dt;

        // Smooth curved smoke/vapor turbulence
        if (p.curl > 0) {
          const ph = this.time * 2.4 + p.seed + p.y * 0.9;
          p.vx += Math.sin(ph) * p.curl * dt;
          p.vz += Math.cos(ph * 1.13) * p.curl * dt;
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.04) {
          p.y = 0.04;
          if (p.kind === KIND.spark || p.kind === KIND.electric) {
            p.vy = Math.abs(p.vy) * 0.35;
            p.vx *= 0.65; p.vz *= 0.65;
          } else {
            p.vy = Math.max(0, p.vy);
          }
        }
        p.rot += p.vrot * dt;
        active++;
      }
      this.activeCount = active;
    }

    _initGPU(gl) {
      if (this._gpuReady || !gl) return this._gpuReady;
      const vs = `
        attribute vec3 aCenter;
        attribute vec2 aCorner;
        attribute float aSize;
        attribute float aRot;
        attribute vec4 aCol;
        attribute float aKind;
        uniform mat4 uVP;
        uniform vec3 uCamRight;
        uniform vec3 uCamUp;
        varying vec2 vUV;
        varying vec4 vCol;
        varying float vKind;
        void main() {
          float c = cos(aRot), s = sin(aRot);
          vec2 rc = vec2(aCorner.x * c - aCorner.y * s, aCorner.x * s + aCorner.y * c);
          vec3 wp = aCenter + (uCamRight * rc.x + uCamUp * rc.y) * aSize;
          vUV = aCorner;
          vCol = aCol;
          vKind = aKind;
          gl_Position = uVP * vec4(wp, 1.0);
        }
      `;
      const fs = `
        precision mediump float;
        varying vec2 vUV;
        varying vec4 vCol;
        varying float vKind;
        void main() {
          float d = length(vUV);
          if (d > 1.0) discard;
          // Smooth radial falloff + subtle organic variation (zero harsh square edges)
          float radial = smoothstep(1.0, 0.0, d);
          float alpha = radial * radial * vCol.a;
          vec3 rgb = vCol.rgb;
          if (vKind > 1.5 && vKind < 2.5) {
            // Spark: bright pinpoint core + soft warm halo
            float core = smoothstep(0.55, 0.0, d);
            rgb = mix(rgb, vec3(1.0, 0.96, 0.85), core * 0.75);
            alpha = (radial * 0.45 + core * 0.85) * vCol.a;
          } else if (vKind > 2.5 && vKind < 3.5) {
            // Fire: warm glowing heart tapering smoothly to ember edge
            float wisp = 0.85 + 0.15 * sin(vUV.x * 5.0 + vUV.y * 4.0);
            float core = smoothstep(0.65, 0.0, d);
            rgb = mix(rgb, vec3(1.0, 0.88, 0.42), core * 0.65);
            alpha = radial * radial * wisp * vCol.a;
          } else if (vKind > 5.5) {
            // Electrical discharge: crisp cyan-white core + soft aura
            float core = smoothstep(0.48, 0.0, d);
            rgb = mix(rgb, vec3(0.92, 0.98, 1.0), core * 0.85);
            alpha = (radial * 0.35 + core * 0.95) * vCol.a;
          } else {
            // Smoke / dust / vapor / spray: soft organic cloud falloff
            float wisp = 0.88 + 0.12 * sin(vUV.x * 3.8 - vUV.y * 3.1);
            alpha = pow(radial, 1.85) * wisp * vCol.a;
          }
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(rgb, alpha);
        }
      `;
      const mk = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
        return sh;
      };
      const vsh = mk(gl.VERTEX_SHADER, vs);
      const fsh = mk(gl.FRAGMENT_SHADER, fs);
      if (!vsh || !fsh) return false;
      const prog = gl.createProgram();
      gl.attachShader(prog, vsh);
      gl.attachShader(prog, fsh);
      gl.linkProgram(prog);
      gl.deleteShader(vsh);
      gl.deleteShader(fsh);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); return false; }

      this._prog = prog;
      this._vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo);
      gl.bufferData(gl.ARRAY_BUFFER, this._vbuf.byteLength, gl.DYNAMIC_DRAW);
      this._a = {
        center: gl.getAttribLocation(prog, 'aCenter'),
        corner: gl.getAttribLocation(prog, 'aCorner'),
        size: gl.getAttribLocation(prog, 'aSize'),
        rot: gl.getAttribLocation(prog, 'aRot'),
        col: gl.getAttribLocation(prog, 'aCol'),
        kind: gl.getAttribLocation(prog, 'aKind'),
      };
      this._u = {
        vp: gl.getUniformLocation(prog, 'uVP'),
        right: gl.getUniformLocation(prog, 'uCamRight'),
        up: gl.getUniformLocation(prog, 'uCamUp'),
      };
      this._gpuReady = true;
      return true;
    }

    render(r) {
      if (!r || !r.gl || !r.vpMat || this.activeCount === 0) return;
      const gl = r.gl;
      if (!this._initGPU(gl)) return;

      // Extract camera right & up from viewMat (column-major: row 0 = right, row 1 = up)
      const vm = r.viewMat;
      if (vm) {
        this._camRight[0] = vm[0]; this._camRight[1] = vm[4]; this._camRight[2] = vm[8];
        this._camUp[0]    = vm[1]; this._camUp[1]    = vm[5]; this._camUp[2]    = vm[9];
      } else {
        this._camRight[0] = 1; this._camRight[1] = 0; this._camRight[2] = 0;
        this._camUp[0]    = 0; this._camUp[1]    = 1; this._camUp[2]    = 0;
      }

      const cam = r.camPos || [0, 4, 0];
      const buf = this._vbuf;
      let vCount = 0;
      let o = 0;

      for (let i = 0; i < this.maxActive; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        const dx = p.x - cam[0], dz = p.z - cam[2];
        if (dx * dx + dz * dz > 76 * 76) continue;

        const t = p.age / p.maxAge;
        const fadeIn = t < 0.12 ? (t / 0.12) : 1.0;
        const fadeOut = 1.0 - t;
        const alpha = p.a * fadeIn * fadeOut * fadeOut;
        if (alpha <= 0.008) continue;

        const size = p.size0 + (p.size1 - p.size0) * t;
        const px = p.x, py = p.y, pz = p.z, rot = p.rot;
        const cr = p.r, cg = p.g, cb = p.b, kind = p.kind;

        for (let k = 0; k < VERTS_PER_PARTICLE; k++) {
          const c = CORNERS[k];
          buf[o++] = px; buf[o++] = py; buf[o++] = pz;
          buf[o++] = c[0]; buf[o++] = c[1];
          buf[o++] = size;
          buf[o++] = rot;
          buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha;
          buf[o++] = kind;
          vCount++;
        }
      }

      if (vCount === 0) return;

      const stride = FLOATS_PER_VERT * 4;
      gl.useProgram(this._prog);
      gl.uniformMatrix4fv(this._u.vp, false, r.vpMat);
      gl.uniform3fv(this._u.right, this._camRight);
      gl.uniform3fv(this._u.up, this._camUp);

      gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, vCount * FLOATS_PER_VERT));

      const a = this._a;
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

      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, vCount);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);

      gl.disableVertexAttribArray(a.size);
      gl.disableVertexAttribArray(a.rot);
      gl.disableVertexAttribArray(a.kind);
      gl.useProgram(r.prog);
      r.boundMesh = null;
    }

    dispose(gl) {
      if (!gl) return;
      if (this._vbo) { gl.deleteBuffer(this._vbo); this._vbo = null; }
      if (this._prog) { gl.deleteProgram(this._prog); this._prog = null; }
      this._gpuReady = false;
    }
  }

  V.DestructionVFX = DestructionVFX;
  V.VFX_QUALITY_BUDGETS = QUALITY_BUDGETS;
  V.VFX_KINDS = KIND;
})();
