// visuals/debris-physics.js — Pooled Lightweight Rigid-Body Debris Physics & Single-Batch WebGL Renderer
// Supports irregular material-specific geometry (glass shards, wood splinters, concrete chunks,
// metal plates, brick chips, ceramic shards), gravity, angular velocity, ground/wall/pillar collisions,
// restitution, friction, sleeping, lifetime/distance cleanup, and LOW/MEDIUM/HIGH budgets.
// Renders all active fragments in ONE WebGL1 draw call with zero per-frame heap allocations.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});

  const QUALITY_BUDGETS = { low: 40, medium: 100, high: 200 };
  const MAX_POOL = 200;

  // Material physics profiles: gravity scale, bounce restitution, ground friction, specular gloss
  const MATERIAL_PHYSICS = {
    glass:      { restitution: 0.36, friction: 0.76, angDamp: 0.58, gloss: 0.95, drag: 0.08, shape: 'glass_shard' },
    wood:       { restitution: 0.28, friction: 0.64, angDamp: 0.52, gloss: 0.12, drag: 0.12, shape: 'wood_splinter' },
    concrete:   { restitution: 0.22, friction: 0.56, angDamp: 0.45, gloss: 0.08, drag: 0.06, shape: 'concrete_chunk' },
    brick:      { restitution: 0.24, friction: 0.58, angDamp: 0.48, gloss: 0.10, drag: 0.06, shape: 'brick_chip' },
    metal:      { restitution: 0.42, friction: 0.72, angDamp: 0.64, gloss: 0.85, drag: 0.05, shape: 'metal_plate' },
    ceramic:    { restitution: 0.32, friction: 0.66, angDamp: 0.54, gloss: 0.55, drag: 0.08, shape: 'ceramic_shard' },
    electrical: { restitution: 0.38, friction: 0.68, angDamp: 0.60, gloss: 0.75, drag: 0.07, shape: 'metal_plate' },
  };

  // Build compact irregular 3D triangle templates (4 triangles = 12 verts per fragment -> 2400 verts max!)
  // Each template is an array of 4 triangles: [ [x,y,z], [x,y,z], [x,y,z] ] with outward normals precomputed.
  function makeTetraShape(v0, v1, v2, v3) {
    const tris = [
      [v0, v1, v2],
      [v0, v3, v1],
      [v1, v3, v2],
      [v2, v3, v0],
    ];
    const verts = new Float32Array(12 * 3);
    const norms = new Float32Array(12 * 3);
    let o = 0;
    for (let t = 0; t < 4; t++) {
      const a = tris[t][0], b = tris[t][1], c = tris[t][2];
      const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
      const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      for (let k = 0; k < 3; k++) {
        const p = tris[t][k];
        verts[o] = p[0]; verts[o + 1] = p[1]; verts[o + 2] = p[2];
        norms[o] = nx;   norms[o + 1] = ny;   norms[o + 2] = nz;
        o += 3;
      }
    }
    return { verts, norms, vertCount: 12 };
  }

  const SHAPES = {
    // Sharp irregular triangular glass shard (very thin in Z, jagged silhouette)
    glass_shard:    makeTetraShape([0.0, 0.62, 0.02], [-0.46, -0.34, 0.01], [0.52, -0.22, -0.02], [0.05, 0.05, -0.06]),
    // Elongated splintered wooden plank/shard
    wood_splinter:  makeTetraShape([0.85, 0.08, 0.06], [-0.82, -0.06, 0.08], [-0.55, 0.14, -0.10], [0.32, -0.12, -0.09]),
    // Chunky angular concrete rubble
    concrete_chunk: makeTetraShape([0.0, 0.44, 0.10], [-0.42, -0.26, 0.34], [0.46, -0.28, 0.22], [0.06, -0.18, -0.44]),
    // Wedge-shaped brick fragment
    brick_chip:     makeTetraShape([0.54, 0.20, 0.18], [-0.48, 0.16, 0.22], [-0.36, -0.24, -0.24], [0.38, -0.22, -0.16]),
    // Bent thin industrial metal plate
    metal_plate:    makeTetraShape([-0.55, 0.32, 0.05], [0.58, 0.18, -0.04], [0.34, -0.38, 0.06], [-0.28, -0.24, -0.09]),
    // Faceted ceramic tile shard
    ceramic_shard:  makeTetraShape([0.0, 0.48, 0.05], [-0.44, -0.16, 0.04], [0.42, -0.28, -0.03], [-0.04, 0.04, -0.10]),
  };

  const VERTS_PER_FRAG = 12;
  const FLOATS_PER_VERT = 11; // pos3 + norm3 + col4 + gloss1
  const MAX_VERTS = MAX_POOL * VERTS_PER_FRAG;

  class DebrisPhysics {
    constructor(game) {
      this.game = game || null;
      this.quality = 'medium';
      this.maxActive = QUALITY_BUDGETS.medium;
      this.cursor = 0;
      this.activeCount = 0;
      this.sleepingCount = 0;

      // Pre-allocated pool
      this.items = new Array(MAX_POOL);
      for (let i = 0; i < MAX_POOL; i++) {
        this.items[i] = {
          active: false,
          sleeping: false,
          sleepTimer: 0,
          material: 'concrete',
          shape: SHAPES.concrete_chunk,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          rx: 0, ry: 0, rz: 0,
          vrx: 0, vry: 0, vrz: 0,
          sx: 0.2, sy: 0.2, sz: 0.2,
          r: 0.5, g: 0.5, b: 0.5, a: 1.0,
          restitution: 0.25,
          friction: 0.65,
          angDamp: 0.5,
          gloss: 0.1,
          drag: 0.08,
          age: 0,
          maxAge: 4.5,
        };
      }

      // Reusable CPU vertex staging buffer (zero GC)
      this._vbuf = new Float32Array(MAX_VERTS * FLOATS_PER_VERT);
      this._gpuReady = false;
      this._prog = null;
      this._vbo = null;
      this._u = null;
      this._a = null;
    }

    setQuality(level) {
      const key = String(level || 'medium').toLowerCase();
      this.quality = QUALITY_BUDGETS[key] ? key : 'medium';
      this.maxActive = QUALITY_BUDGETS[this.quality];
      // Trim overflow if quality lowered mid-match
      for (let i = this.maxActive; i < MAX_POOL; i++) {
        this.items[i].active = false;
        this.items[i].sleeping = false;
      }
      if (this.cursor >= this.maxActive) this.cursor = 0;
    }

    reset() {
      for (let i = 0; i < MAX_POOL; i++) {
        this.items[i].active = false;
        this.items[i].sleeping = false;
        this.items[i].sleepTimer = 0;
      }
      this.cursor = 0;
      this.activeCount = 0;
      this.sleepingCount = 0;
    }

    spawn(opts) {
      if (!opts || this.maxActive <= 0) return null;
      const matKey = MATERIAL_PHYSICS[opts.material] ? opts.material : 'concrete';
      const prof = MATERIAL_PHYSICS[matKey];

      // Ring-buffer allocation within current quality budget
      const it = this.items[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxActive;

      it.active = true;
      it.sleeping = false;
      it.sleepTimer = 0;
      it.material = matKey;
      it.shape = SHAPES[opts.shape] || SHAPES[prof.shape] || SHAPES.concrete_chunk;

      it.x = opts.x || 0;
      it.y = Math.max(0.06, opts.y || 0.2);
      it.z = opts.z || 0;
      it.vx = opts.vx || 0;
      it.vy = opts.vy || 0;
      it.vz = opts.vz || 0;

      it.rx = opts.rx !== undefined ? opts.rx : Math.random() * 6.283;
      it.ry = opts.ry !== undefined ? opts.ry : Math.random() * 6.283;
      it.rz = opts.rz !== undefined ? opts.rz : Math.random() * 6.283;
      const spin = opts.spin !== undefined ? opts.spin : 11;
      it.vrx = opts.vrx !== undefined ? opts.vrx : (Math.random() - 0.5) * spin;
      it.vry = opts.vry !== undefined ? opts.vry : (Math.random() - 0.5) * spin;
      it.vrz = opts.vrz !== undefined ? opts.vrz : (Math.random() - 0.5) * spin;

      const sc = opts.scale || 0.22;
      it.sx = (opts.sx !== undefined ? opts.sx : sc * (0.85 + Math.random() * 0.4));
      it.sy = (opts.sy !== undefined ? opts.sy : sc * (0.85 + Math.random() * 0.4));
      it.sz = (opts.sz !== undefined ? opts.sz : sc * (0.85 + Math.random() * 0.4));

      const col = opts.color || [0.5, 0.5, 0.5];
      const jitter = 0.88 + Math.random() * 0.24;
      it.r = col[0] * jitter;
      it.g = col[1] * jitter;
      it.b = col[2] * jitter;
      it.a = opts.alpha !== undefined ? opts.alpha : (matKey === 'glass' ? 0.68 : 1.0);

      it.restitution = prof.restitution;
      it.friction = prof.friction;
      it.angDamp = prof.angDamp;
      it.gloss = prof.gloss;
      it.drag = prof.drag;
      it.age = 0;
      it.maxAge = opts.maxAge || (3.6 + Math.random() * 2.2);
      return it;
    }

    // Convenience burst spawner with directional impulse cone
    spawnBurst(material, x, y, z, dir, count, opts) {
      const o = opts || {};
      const speed = o.speed || 5.2;
      const spread = o.spread !== undefined ? o.spread : 2.6;
      const scale = o.scale || 0.24;
      const col = o.color || [0.46, 0.44, 0.42];
      const dx = dir ? dir[0] : 0, dy = dir ? dir[1] : 0.4, dz = dir ? dir[2] : 0;
      const cap = Math.min(count || 6, Math.max(1, Math.floor(this.maxActive * 0.35)));
      for (let i = 0; i < cap; i++) {
        const s = speed * (0.45 + Math.random() * 0.85);
        this.spawn({
          material,
          shape: o.shape,
          x: x + (Math.random() - 0.5) * (o.jitter || 0.35),
          y: y + (Math.random() - 0.35) * (o.jitter || 0.35),
          z: z + (Math.random() - 0.5) * (o.jitter || 0.35),
          vx: dx * s + (Math.random() - 0.5) * spread,
          vy: Math.max(0.6, dy * s + 1.2 + Math.random() * spread * 0.85),
          vz: dz * s + (Math.random() - 0.5) * spread,
          scale: scale * (0.65 + Math.random() * 0.75),
          color: col,
          alpha: o.alpha,
          maxAge: o.maxAge,
        });
      }
    }

    update(dt, camPos) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;

      const g = this.game;
      const interiors = g && g.interiors;
      const pillars = (g && g.pillars) || null;
      const cx = camPos ? camPos[0] : (g && g.player ? g.player.x : 0);
      const cz = camPos ? camPos[2] : (g && g.player ? g.player.z : 0);
      const maxDistSq = 78 * 78;

      let active = 0;
      let sleeping = 0;

      for (let i = 0; i < this.maxActive; i++) {
        const it = this.items[i];
        if (!it.active) continue;

        it.age += dt;
        if (it.age >= it.maxAge) {
          it.active = false;
          it.sleeping = false;
          continue;
        }
        // Distance-based cleanup
        const ddx = it.x - cx, ddz = it.z - cz;
        if (ddx * ddx + ddz * ddz > maxDistSq) {
          it.active = false;
          it.sleeping = false;
          continue;
        }

        active++;
        if (it.sleeping) {
          sleeping++;
          continue;
        }

        // Air drag + gravity
        const damp = Math.max(0, 1 - it.drag * dt);
        it.vx *= damp;
        it.vz *= damp;
        it.vy -= 17.5 * dt;

        it.x += it.vx * dt;
        it.y += it.vy * dt;
        it.z += it.vz * dt;

        it.rx += it.vrx * dt;
        it.ry += it.vry * dt;
        it.rz += it.vrz * dt;

        // Street facade wall bounce (|x| > 11.4 when outside interiors)
        if (it.x < -11.4 || it.x > 11.4) {
          if (!interiors || interiors.getGroundHeight(it.x, it.z, it.y) <= 0.01) {
            it.x = it.x < 0 ? -11.4 : 11.4;
            it.vx = -it.vx * it.restitution;
            it.vz *= it.friction;
          }
        }

        // Simple pillar bounce
        if (pillars) {
          for (let p = 0; p < pillars.length; p++) {
            const pil = pillars[p];
            const px = it.x - pil.x, pz = it.z - pil.z;
            const r = (pil.r || 1.2) + 0.08;
            const d2 = px * px + pz * pz;
            if (d2 < r * r && d2 > 1e-4) {
              const d = Math.sqrt(d2);
              const nx = px / d, nz = pz / d;
              it.x = pil.x + nx * r;
              it.z = pil.z + nz * r;
              const vn = it.vx * nx + it.vz * nz;
              if (vn < 0) {
                it.vx -= (1 + it.restitution) * vn * nx;
                it.vz -= (1 + it.restitution) * vn * nz;
              }
            }
          }
        }

        // Ground collision
        const groundY = (interiors && interiors.getGroundHeight)
          ? interiors.getGroundHeight(it.x, it.z, it.y) : 0;
        const floorY = groundY + 0.045;
        if (it.y <= floorY) {
          it.y = floorY;
          if (it.vy < -0.55) {
            it.vy = -it.vy * it.restitution;
          } else {
            it.vy = 0;
          }
          it.vx *= it.friction;
          it.vz *= it.friction;
          it.vrx *= it.angDamp;
          it.vry *= it.angDamp;
          it.vrz *= it.angDamp;

          const linSpd = Math.hypot(it.vx, it.vy, it.vz);
          const angSpd = Math.hypot(it.vrx, it.vry, it.vrz);
          if (linSpd < 0.16 && angSpd < 0.45) {
            it.sleepTimer += dt;
            if (it.sleepTimer >= 0.22) {
              it.sleeping = true;
              it.vx = it.vy = it.vz = 0;
              it.vrx = it.vry = it.vrz = 0;
              sleeping++;
            }
          } else {
            it.sleepTimer = 0;
          }
        }
      }

      this.activeCount = active;
      this.sleepingCount = sleeping;
    }

    _initGPU(gl) {
      if (this._gpuReady || !gl) return this._gpuReady;
      const vs = `
        attribute vec3 aPos;
        attribute vec3 aNorm;
        attribute vec4 aCol;
        attribute float aGloss;
        uniform mat4 uVP;
        varying vec3 vWorld;
        varying vec3 vNorm;
        varying vec4 vCol;
        varying float vGloss;
        void main() {
          vWorld = aPos;
          vNorm = aNorm;
          vCol = aCol;
          vGloss = aGloss;
          gl_Position = uVP * vec4(aPos, 1.0);
        }
      `;
      const fs = `
        precision mediump float;
        uniform vec3 uCamPos;
        uniform vec3 uFogCol;
        varying vec3 vWorld;
        varying vec3 vNorm;
        varying vec4 vCol;
        varying float vGloss;
        void main() {
          vec3 N = normalize(vNorm);
          vec3 L = normalize(vec3(0.35, 0.85, -0.4));
          vec3 V = normalize(uCamPos - vWorld);
          float ndl = max(dot(N, L), 0.0);
          float hemi = 0.36 + 0.32 * (N.y * 0.5 + 0.5);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), mix(12.0, 56.0, vGloss)) * (0.15 + 0.85 * vGloss);
          vec3 lit = vCol.rgb * (hemi + ndl * 0.72) + vec3(0.85, 0.92, 1.0) * spec;
          float dist = length(uCamPos - vWorld);
          float fog = clamp((dist - 18.0) / 72.0, 0.0, 0.82);
          gl_FragColor = vec4(mix(lit, uFogCol, fog), vCol.a);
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
        pos: gl.getAttribLocation(prog, 'aPos'),
        norm: gl.getAttribLocation(prog, 'aNorm'),
        col: gl.getAttribLocation(prog, 'aCol'),
        gloss: gl.getAttribLocation(prog, 'aGloss'),
      };
      this._u = {
        vp: gl.getUniformLocation(prog, 'uVP'),
        cam: gl.getUniformLocation(prog, 'uCamPos'),
        fog: gl.getUniformLocation(prog, 'uFogCol'),
      };
      this._gpuReady = true;
      return true;
    }

    render(r) {
      if (!r || !r.gl || !r.vpMat || this.activeCount === 0) return;
      const gl = r.gl;
      if (!this._initGPU(gl)) return;

      const cam = r.camPos || [0, 4, 0];
      const buf = this._vbuf;
      let vCount = 0;
      let o = 0;

      for (let i = 0; i < this.maxActive; i++) {
        const it = this.items[i];
        if (!it.active) continue;
        // Distance cull
        const dx = it.x - cam[0], dz = it.z - cam[2];
        if (dx * dx + dz * dz > 72 * 72) continue;

        const fade = it.age > it.maxAge - 0.85 ? Math.max(0, (it.maxAge - it.age) / 0.85) : 1.0;
        if (fade <= 0.01) continue;
        const alpha = it.a * fade;

        // Build compact 3x3 rotation from (rx, ry, rz)
        const cx = Math.cos(it.rx), sx = Math.sin(it.rx);
        const cy = Math.cos(it.ry), sy = Math.sin(it.ry);
        const cz = Math.cos(it.rz), sz = Math.sin(it.rz);
        const m00 = cy * cz, m01 = sx * sy * cz - cx * sz, m02 = cx * sy * cz + sx * sz;
        const m10 = cy * sz, m11 = sx * sy * sz + cx * cz, m12 = cx * sy * sz - sx * cz;
        const m20 = -sy,     m21 = sx * cy,                m22 = cx * cy;

        const sh = it.shape;
        const sv = sh.verts, sn = sh.norms;
        const ix = it.x, iy = it.y, iz = it.z;
        const scx = it.sx, scy = it.sy, scz = it.sz;
        const cr = it.r, cg = it.g, cb = it.b, gloss = it.gloss;

        for (let k = 0; k < VERTS_PER_FRAG; k++) {
          const vi = k * 3;
          const lx = sv[vi] * scx, ly = sv[vi + 1] * scy, lz = sv[vi + 2] * scz;
          buf[o++] = ix + m00 * lx + m01 * ly + m02 * lz;
          buf[o++] = iy + m10 * lx + m11 * ly + m12 * lz;
          buf[o++] = iz + m20 * lx + m21 * ly + m22 * lz;

          const nx = sn[vi], ny = sn[vi + 1], nz = sn[vi + 2];
          buf[o++] = m00 * nx + m01 * ny + m02 * nz;
          buf[o++] = m10 * nx + m11 * ny + m12 * nz;
          buf[o++] = m20 * nx + m21 * ny + m22 * nz;

          buf[o++] = cr; buf[o++] = cg; buf[o++] = cb; buf[o++] = alpha;
          buf[o++] = gloss;
          vCount++;
        }
      }

      if (vCount === 0) return;

      const stride = FLOATS_PER_VERT * 4;
      gl.useProgram(this._prog);
      gl.uniformMatrix4fv(this._u.vp, false, r.vpMat);
      gl.uniform3fv(this._u.cam, cam);
      gl.uniform3fv(this._u.fog, r.fogNearCol || [0.065, 0.058, 0.115]);

      gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, vCount * FLOATS_PER_VERT));

      const a = this._a;
      gl.enableVertexAttribArray(a.pos);
      gl.vertexAttribPointer(a.pos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(a.norm);
      gl.vertexAttribPointer(a.norm, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(a.col);
      gl.vertexAttribPointer(a.col, 4, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(a.gloss);
      gl.vertexAttribPointer(a.gloss, 1, gl.FLOAT, false, stride, 40);

      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLES, 0, vCount);
      gl.enable(gl.CULL_FACE);

      gl.disableVertexAttribArray(a.gloss);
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

  V.DebrisPhysics = DebrisPhysics;
  V.DEBRIS_QUALITY_BUDGETS = QUALITY_BUDGETS;
  V.DEBRIS_MATERIALS = MATERIAL_PHYSICS;
})();
