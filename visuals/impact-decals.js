// visuals/impact-decals.js — Persistent Bounded Normal-Aligned Impact Decals (Single Batched WebGL1 Call)
// Supports bullet holes, concrete/brick chips, metal scratches, scorch marks, surface cracks,
// and chemical corrosion stains oriented to actual surface normals with polygon offset (no z-fighting).
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});

  const QUALITY_BUDGETS = { low: 48, medium: 96, high: 160 };
  const MAX_DECALS = 160;
  const VERTS_PER_DECAL = 6;
  const FLOATS_PER_VERT = 10; // pos3 + uv2 + col4 + kind1

  const DECAL_KIND = {
    concrete: 0,
    brick: 0,
    metal: 1,
    electrical: 1,
    wood: 2,
    ceramic: 2,
    scorch: 3,
    corrosion: 4,
    crack: 5,
    glass: 5,
  };

  const QUAD_UV = [
    [-1, -1], [1, -1], [1, 1],
    [-1, -1], [1, 1], [-1, 1],
  ];

  class ImpactDecals {
    constructor(game) {
      this.game = game || null;
      this.quality = 'medium';
      this.maxActive = QUALITY_BUDGETS.medium;
      this.cursor = 0;
      this.activeCount = 0;

      this.items = new Array(MAX_DECALS);
      for (let i = 0; i < MAX_DECALS; i++) {
        this.items[i] = {
          active: false,
          kind: 0,
          x: 0, y: 0, z: 0,
          // Precomputed tangent & bitangent scaled by radius
          tx: 0.2, ty: 0, tz: 0,
          bx: 0, by: 0, bz: 0.2,
          r: 0.1, g: 0.1, b: 0.1, a: 0.85,
          age: 0,
          maxAge: 32,
        };
      }

      this._vbuf = new Float32Array(MAX_DECALS * VERTS_PER_DECAL * FLOATS_PER_VERT);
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
      for (let i = this.maxActive; i < MAX_DECALS; i++) this.items[i].active = false;
      if (this.cursor >= this.maxActive) this.cursor = 0;
    }

    reset() {
      for (let i = 0; i < MAX_DECALS; i++) this.items[i].active = false;
      this.cursor = 0;
      this.activeCount = 0;
    }

    add(point, normal, material, opts) {
      if (!point || this.maxActive <= 0) return null;
      const o = opts || {};
      const it = this.items[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxActive;

      // Normalize surface normal
      let nx = normal ? normal[0] : 0;
      let ny = normal ? normal[1] : 1;
      let nz = normal ? normal[2] : 0;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;

      // Build orthonormal tangent basis from actual surface normal
      const upX = Math.abs(ny) > 0.9 ? 1 : 0;
      const upY = Math.abs(ny) > 0.9 ? 0 : 1;
      const upZ = 0;
      let ux = upY * nz - upZ * ny;
      let uy = upZ * nx - upX * nz;
      let uz = upX * ny - upY * nx;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;

      const vx = ny * uz - nz * uy;
      const vy = nz * ux - nx * uz;
      const vz = nx * uy - ny * ux;

      // Random roll around surface normal so repeated impacts never look identical
      const rot = o.rot !== undefined ? o.rot : Math.random() * 6.283;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      const rad = o.radius || (material === 'scorch' ? 1.85 : material === 'corrosion' ? 1.35 : (0.16 + Math.random() * 0.12));

      it.active = true;
      it.kind = DECAL_KIND[material] !== undefined ? DECAL_KIND[material] : 0;
      const bias = o.bias !== undefined ? o.bias : 0.022;
      it.x = point[0] + nx * bias;
      it.y = point[1] + ny * bias;
      it.z = point[2] + nz * bias;

      it.tx = (ux * cr + vx * sr) * rad;
      it.ty = (uy * cr + vy * sr) * rad;
      it.tz = (uz * cr + vz * sr) * rad;
      it.bx = (-ux * sr + vx * cr) * rad;
      it.by = (-uy * sr + vy * cr) * rad;
      it.bz = (-uz * sr + vz * cr) * rad;

      const defaultColors = {
        concrete:  [0.14, 0.13, 0.13],
        brick:     [0.24, 0.11, 0.09],
        metal:     [0.62, 0.66, 0.72],
        electrical:[0.35, 0.52, 0.62],
        wood:      [0.16, 0.10, 0.06],
        ceramic:   [0.28, 0.27, 0.25],
        scorch:    [0.04, 0.035, 0.035],
        corrosion: [0.16, 0.78, 0.48],
        crack:     [0.08, 0.08, 0.09],
      };
      const col = o.color || defaultColors[material] || [0.12, 0.12, 0.12];
      it.r = col[0]; it.g = col[1]; it.b = col[2];
      it.a = o.alpha !== undefined ? o.alpha : (material === 'scorch' ? 0.78 : material === 'corrosion' ? 0.62 : 0.84);
      it.age = 0;
      it.maxAge = o.maxAge || (material === 'scorch' ? 40 : 28);
      return it;
    }

    addScorch(x, y, z, radius) {
      return this.add([x, y, z], [0, 1, 0], 'scorch', { radius: radius || 2.1, bias: 0.026, maxAge: 42 });
    }

    addCorrosion(x, y, z, normal, radius) {
      return this.add([x, y, z], normal || [0, 1, 0], 'corrosion', { radius: radius || 1.35, bias: 0.028, maxAge: 26 });
    }

    update(dt) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;
      let active = 0;
      for (let i = 0; i < this.maxActive; i++) {
        const it = this.items[i];
        if (!it.active) continue;
        it.age += dt;
        if (it.age >= it.maxAge) { it.active = false; continue; }
        active++;
      }
      this.activeCount = active;
    }

    _initGPU(gl) {
      if (this._gpuReady || !gl) return this._gpuReady;
      const vs = `
        attribute vec3 aPos;
        attribute vec2 aUV;
        attribute vec4 aCol;
        attribute float aKind;
        uniform mat4 uVP;
        varying vec2 vUV;
        varying vec4 vCol;
        varying float vKind;
        void main() {
          vUV = aUV;
          vCol = aCol;
          vKind = aKind;
          gl_Position = uVP * vec4(aPos, 1.0);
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
          float ang = atan(vUV.y, vUV.x);
          float alpha = 0.0;
          vec3 rgb = vCol.rgb;

          if (vKind < 0.5) {
            // Concrete / brick bullet hole + chipped outer rim + fine radial cracks
            float edge = d*(1.0+.065*sin(ang*7.0)+.045*cos(ang*11.0));
            float hole = 1.0-smoothstep(0.14, 0.36, edge);
            float rim = (1.0-smoothstep(0.34, 0.62, edge)) * smoothstep(0.18, 0.35, d);
            float crack = pow(abs(sin(ang * 3.0 + 0.5)), 16.0) * (1.0-smoothstep(0.25, 0.95, d)) * 0.55;
            rgb = mix(vCol.rgb * 1.65, vec3(0.03, 0.03, 0.035), hole);
            alpha = clamp(hole * 0.95 + rim * 0.45 + crack, 0.0, 1.0) * vCol.a;
          } else if (vKind < 1.5) {
            // Metal scratch / ricochet gouge
            float streak = smoothstep(0.24, 0.04, abs(vUV.y)) * smoothstep(0.92, 0.1, abs(vUV.x));
            float dent = smoothstep(0.35, 0.08, d);
            rgb = mix(vec3(0.08, 0.09, 0.11), vCol.rgb * 1.35, streak * 0.85);
            alpha = clamp(streak * 0.85 + dent * 0.75, 0.0, 1.0) * vCol.a;
          } else if (vKind < 2.5) {
            // Wood / ceramic splintered puncture
            float hole = smoothstep(0.40, 0.12, d);
            float spl = pow(abs(cos(ang * 2.0)), 8.0) * smoothstep(0.92, 0.2, d) * 0.5;
            alpha = clamp(hole * 0.9 + spl, 0.0, 1.0) * vCol.a;
          } else if (vKind < 3.5) {
            // Scorch mark: dark charred core + soft smoky radial falloff
            float n = 0.82 + 0.18 * sin(ang * 5.0 + d * 6.0);
            alpha = pow(smoothstep(1.0, 0.05, d), 1.6) * n * vCol.a;
          } else if (vKind < 4.5) {
            // Chemical corrosion (Sister Sulfur): etched dark center + glowing emerald border
            float edge = smoothstep(0.95, 0.58, d) * smoothstep(0.22, 0.65, d);
            float core = smoothstep(0.65, 0.0, d);
            rgb = mix(vec3(0.06, 0.14, 0.10), vCol.rgb * 1.25, edge);
            alpha = (core * 0.55 + edge * 0.85) * vCol.a;
          } else {
            // Surface spiderweb cracks
            float rays = pow(abs(sin(ang * 4.0 + 0.3)), 18.0) + pow(abs(cos(ang * 2.5 - 0.7)), 22.0);
            alpha = clamp(rays * smoothstep(0.98, 0.1, d) + smoothstep(0.22, 0.04, d) * 0.6, 0.0, 1.0) * vCol.a;
          }

          if (alpha < 0.01) discard;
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
        pos: gl.getAttribLocation(prog, 'aPos'),
        uv: gl.getAttribLocation(prog, 'aUV'),
        col: gl.getAttribLocation(prog, 'aCol'),
        kind: gl.getAttribLocation(prog, 'aKind'),
      };
      this._u = { vp: gl.getUniformLocation(prog, 'uVP') };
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
        const dx = it.x - cam[0], dz = it.z - cam[2];
        if (dx * dx + dz * dz > 74 * 74) continue;

        const fade = it.age > it.maxAge - 3.5 ? Math.max(0, (it.maxAge - it.age) / 3.5) : 1.0;
        const alpha = it.a * fade;
        if (alpha <= 0.01) continue;

        for (let k = 0; k < VERTS_PER_DECAL; k++) {
          const u = QUAD_UV[k][0], v = QUAD_UV[k][1];
          buf[o++] = it.x + it.tx * u + it.bx * v;
          buf[o++] = it.y + it.ty * u + it.by * v;
          buf[o++] = it.z + it.tz * u + it.bz * v;
          buf[o++] = u; buf[o++] = v;
          buf[o++] = it.r; buf[o++] = it.g; buf[o++] = it.b; buf[o++] = alpha;
          buf[o++] = it.kind;
          vCount++;
        }
      }

      if (vCount === 0) return;

      const stride = FLOATS_PER_VERT * 4;
      gl.useProgram(this._prog);
      gl.uniformMatrix4fv(this._u.vp, false, r.vpMat);

      gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, vCount * FLOATS_PER_VERT));

      const a = this._a;
      gl.enableVertexAttribArray(a.pos);
      gl.vertexAttribPointer(a.pos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(a.uv);
      gl.vertexAttribPointer(a.uv, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(a.col);
      gl.vertexAttribPointer(a.col, 4, gl.FLOAT, false, stride, 20);
      gl.enableVertexAttribArray(a.kind);
      gl.vertexAttribPointer(a.kind, 1, gl.FLOAT, false, stride, 36);

      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1.5, -1.5);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, vCount);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.POLYGON_OFFSET_FILL);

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

  V.ImpactDecals = ImpactDecals;
  V.DECAL_QUALITY_BUDGETS = QUALITY_BUDGETS;
})();
