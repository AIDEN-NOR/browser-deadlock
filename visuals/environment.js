// visuals/environment.js — Cursed Apple visual overhaul: core batching, neon atlas, skyline,
// district landmarks and the Manager that wires every visual module into DeadlockGame.
// Load order: environment.js, animations.js, weapons.js, characters.js, buildings.js, street-details.js
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const PI = Math.PI;

  // ---------------------------------------------------------------- utilities
  V.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  V.lerp = (a, b, t) => a + (b - a) * t;
  V.mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  V.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  V.rng = function (seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  };
  V.strHash = function (str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  };
  // Vertex material channels: metallic fraction, perceptual roughness.
  V.MAT = {
    cloth: [0, 0.88], leather: [0, 0.53], metal: [0.93, 0.38], brass: [0.96, 0.29],
    stone: [0, 0.81], skin: [0, 0.61], glass: [0, 0.23], dull: [0, 0.95], wood: [0, 0.73],
    rust: [0.18, 0.84], wax: [0, 0.45],
  };
  const DEF_M = [0, 0.75];

  // ---------------------------------------------------------------- MeshBatch
  // Merges boxes / tubes / ellipsoids / quads into vertex-coloured meshes (<= 60k verts each).
  // Colour alpha channel = emissive amount (0 lit, 0..1 glow, 1..2 flickering glow).
  const FACES = [
    { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
    { n: [1, 0, 0], v: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    { n: [-1, 0, 0], v: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, 1, 0], v: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, -1, 0], v: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
  ];
  const ROT = new Float32Array(16);
  function eulerMat(rot) {
    CursedApple3D.mat4TRS(ROT, [0, 0, 0], rot[0], rot[1], rot[2], [1, 1, 1]);
    return ROT;
  }

  class MeshBatch {
    constructor() { this.pending = []; this.frame = null; this._reset(); }
    _reset() { this.pos = []; this.nor = []; this.col = []; this.mat = []; this.idx = []; }
    _vc() { return this.pos.length / 3; }
    _flush() {
      if (!this.idx.length) return;
      this.pending.push({ pos: this.pos, nor: this.nor, col: this.col, mat: this.mat, idx: this.idx });
      this._reset();
    }
    _room(n) { if (this._vc() + n > 60000) this._flush(); }
    setFrame(ox, oy, oz, yaw) { this.frame = { ox, oy, oz, c: Math.cos(yaw), s: Math.sin(yaw) }; }
    clearFrame() { this.frame = null; }
    _v(x, y, z, nx, ny, nz, c, g, m) {
      const f = this.frame;
      if (f) {
        const X = f.c * x + f.s * z + f.ox, Z = -f.s * x + f.c * z + f.oz;
        const NX = f.c * nx + f.s * nz, NZ = -f.s * nx + f.c * nz;
        this.pos.push(X, y + f.oy, Z); this.nor.push(NX, ny, NZ);
      } else { this.pos.push(x, y, z); this.nor.push(nx, ny, nz); }
      this.col.push(c[0], c[1], c[2], g); this.mat.push(m[0], m[1]);
    }

    box(cx, cy, cz, sx, sy, sz, c, o) {
      o = o || {}; this._room(24);
      const g = o.g || 0, m = o.m || DEF_M, R = o.rot ? eulerMat(o.rot) : null, b = this._vc();
      for (let f = 0; f < 6; f++) {
        const F = FACES[f];
        let nx = F.n[0], ny = F.n[1], nz = F.n[2];
        if (R) {
          const a = R[0] * nx + R[4] * ny + R[8] * nz, bb = R[1] * nx + R[5] * ny + R[9] * nz, cc = R[2] * nx + R[6] * ny + R[10] * nz;
          nx = a; ny = bb; nz = cc;
        }
        for (const p of F.v) {
          let x = p[0] * sx, y = p[1] * sy, z = p[2] * sz;
          if (R) {
            const a = R[0] * x + R[4] * y + R[8] * z, bb = R[1] * x + R[5] * y + R[9] * z, cc = R[2] * x + R[6] * y + R[10] * z;
            x = a; y = bb; z = cc;
          }
          this._v(cx + x, cy + y, cz + z, nx, ny, nz, c, g, m);
        }
        const k = b + f * 4;
        this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
    }

    ball(cx, cy, cz, rx, ry, rz, c, o) {
      o = o || {};
      const seg = o.seg || 8, lat = Math.max(3, Math.round(seg * 0.75));
      this._room((lat + 1) * (seg + 1));
      const g = o.g || 0, m = o.m || DEF_M, R = o.rot ? eulerMat(o.rot) : null, b = this._vc();
      for (let i = 0; i <= lat; i++) {
        const th = (i * PI) / lat, st = Math.sin(th), ct = Math.cos(th);
        for (let j = 0; j <= seg; j++) {
          const ph = (j * 2 * PI) / seg;
          const ux = Math.cos(ph) * st, uy = ct, uz = Math.sin(ph) * st;
          let x = ux * rx, y = uy * ry, z = uz * rz;
          let nx = ux / rx, ny = uy / ry, nz = uz / rz;
          const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          if (R) {
            let a = R[0] * x + R[4] * y + R[8] * z, bb = R[1] * x + R[5] * y + R[9] * z, cc = R[2] * x + R[6] * y + R[10] * z;
            x = a; y = bb; z = cc;
            a = R[0] * nx + R[4] * ny + R[8] * nz; bb = R[1] * nx + R[5] * ny + R[9] * nz; cc = R[2] * nx + R[6] * ny + R[10] * nz;
            nx = a; ny = bb; nz = cc;
          }
          this._v(cx + x, cy + y, cz + z, nx, ny, nz, c, g, m);
        }
      }
      for (let i = 0; i < lat; i++) {
        for (let j = 0; j < seg; j++) {
          const first = b + i * (seg + 1) + j, second = first + seg + 1;
          this.idx.push(first, first + 1, second, second, first + 1, second + 1);
        }
      }
    }

    // Tapered tube from p1 (radius r1) to p2 (radius r2); su/sv stretch the cross-section.
    tube(p1, p2, r1, r2, c, o) {
      o = o || {};
      const sides = o.sides || 8; this._room((sides + 1) * 4 + 4);
      const g = o.g || 0, m = o.m || DEF_M, su = o.su || 1, sv = o.sv || 1;
      let ax = p2[0] - p1[0], ay = p2[1] - p1[1], az = p2[2] - p1[2];
      const len = Math.hypot(ax, ay, az); if (len < 1e-5) return;
      ax /= len; ay /= len; az /= len;
      const h = Math.abs(ay) > 0.9 ? [0, 0, 1] : [0, 1, 0];
      const hd = h[0] * ax + h[1] * ay + h[2] * az;
      let vx = h[0] - ax * hd, vy = h[1] - ay * hd, vz = h[2] - az * hd;
      const vl = Math.hypot(vx, vy, vz) || 1; vx /= vl; vy /= vl; vz /= vl;
      const ux = ay * vz - az * vy, uy = az * vx - ax * vz, uz = ax * vy - ay * vx;
      const slope = (r1 - r2) / len, b = this._vc();
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const dx = (ca * ux * su + sa * vx * sv), dy = (ca * uy * su + sa * vy * sv), dz = (ca * uz * su + sa * vz * sv);
        let nx = ca * ux / su + sa * vx / sv, ny = ca * uy / su + sa * vy / sv, nz = ca * uz / su + sa * vz / sv;
        nx += ax * slope; ny += ay * slope; nz += az * slope;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        this._v(p1[0] + dx * r1, p1[1] + dy * r1, p1[2] + dz * r1, nx, ny, nz, c, g, m);
        this._v(p2[0] + dx * r2, p2[1] + dy * r2, p2[2] + dz * r2, nx, ny, nz, c, g, m);
      }
      for (let i = 0; i < sides; i++) { const k = b + i * 2; this.idx.push(k, k + 3, k + 2, k, k + 1, k + 3); }
      if (o.noCaps) return;
      const cap = (p, r, dir) => {
        if (r < 0.002) return;
        const cb = this._vc();
        this._v(p[0], p[1], p[2], ax * dir, ay * dir, az * dir, c, g, m);
        for (let i = 0; i <= sides; i++) {
          const a = (i / sides) * PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          this._v(p[0] + (ca * ux * su + sa * vx * sv) * r, p[1] + (ca * uy * su + sa * vy * sv) * r,
            p[2] + (ca * uz * su + sa * vz * sv) * r, ax * dir, ay * dir, az * dir, c, g, m);
        }
        for (let i = 0; i < sides; i++) {
          if (dir > 0) this.idx.push(cb, cb + 2 + i, cb + 1 + i);
          else this.idx.push(cb, cb + 1 + i, cb + 2 + i);
        }
      };
      cap(p2, r2, 1); cap(p1, r1, -1);
    }

    // Quad a,b,c,d (counter-clockwise seen from the front). two=true also emits the back face.
    quad(a, b, c, d, col, o) {
      o = o || {}; this._room(8);
      const g = o.g || 0, m = o.m || DEF_M;
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      let k = this._vc();
      [a, b, c, d].forEach(p => this._v(p[0], p[1], p[2], nx, ny, nz, col, g, m));
      this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      if (o.two) {
        k = this._vc();
        [a, b, c, d].forEach(p => this._v(p[0], p[1], p[2], -nx, -ny, -nz, col, g, m));
        this.idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
    }

    // Closed ring made of short tubes. axis: 'x' | 'y' | 'z' (ring plane normal)
    ring(cx, cy, cz, R, r, c, axis, o) {
      o = o || {};
      const n = o.segs || 18; const pts = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * PI * 2, ca = Math.cos(a) * R, sa = Math.sin(a) * R;
        pts.push(axis === 'x' ? [cx, cy + ca, cz + sa] : axis === 'y' ? [cx + ca, cy, cz + sa] : [cx + ca, cy + sa, cz]);
      }
      this.poly(pts, r, c, o);
    }
    poly(pts, r, c, o) {
      o = Object.assign({ sides: 5, noCaps: true }, o || {});
      for (let i = 0; i < pts.length - 1; i++) this.tube(pts[i], pts[i + 1], r, r, c, o);
    }
    catenary(p1, p2, sag, segs, r, c, o) {
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        pts.push([V.lerp(p1[0], p2[0], t), V.lerp(p1[1], p2[1], t) - 4 * sag * t * (1 - t), V.lerp(p1[2], p2[2], t)]);
      }
      this.poly(pts, r, c, Object.assign({ sides: 4 }, o || {}));
      return pts;
    }

    finish(r) {
      this._flush();
      const meshes = this.pending.map(p => r.createBatchMesh(p.pos, p.nor, p.col, p.mat, p.idx));
      this.pending = [];
      return meshes;
    }
  }
  V.MeshBatch = MeshBatch;

  // ---------------------------------------------------------------- Neon sign atlas
  // 2048x2048: left half = 8 wide slots (1024x256), right half = 8 tall slots (256x1024).
  const css = (c, k) => `rgb(${Math.min(255, Math.round(c[0] * 255 * (k || 1)))},${Math.min(255, Math.round(c[1] * 255 * (k || 1)))},${Math.min(255, Math.round(c[2] * 255 * (k || 1)))})`;
  const hotCol = c => css([c[0] * 0.35 + 0.65, c[1] * 0.35 + 0.65, c[2] * 0.35 + 0.65]);
  const FONT = '"Arial Black","Helvetica Neue",Arial,sans-serif';
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  class SignAtlas {
    constructor() {
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.canvas.height = 2048;
      this.ctx = this.canvas.getContext('2d');
    }
    static wideRect(i) { return [0, i * 0.125, 0.5, 0.125]; }
    static tallRect(j) { return [0.5 + (j % 4) * 0.125, Math.floor(j / 4) * 0.5, 0.125, 0.5]; }
    clear() { this.ctx.clearRect(0, 0, 2048, 2048); }
    _tube(ctx, color, lw, fn) {
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.shadowColor = css(color); ctx.shadowBlur = 26; ctx.strokeStyle = css(color); ctx.lineWidth = lw + 4; fn();
      ctx.shadowBlur = 0; ctx.lineWidth = lw; ctx.strokeStyle = css(color, 1.1); fn();
      ctx.lineWidth = Math.max(2, lw * 0.38); ctx.strokeStyle = hotCol(color); fn();
    }
    wide(i, text, color) {
      const ctx = this.ctx, x = 0, y = i * 256, w = 1024, h = 256;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.clearRect(x, y, w, h);
      this._tube(ctx, color, 9, () => { rrect(ctx, x + 24, y + 26, w - 48, h - 52, 36); ctx.stroke(); });
      let size = 150; ctx.font = `900 ${size}px ${FONT}`;
      while (ctx.measureText(text).width > w - 130 && size > 20) { size -= 5; ctx.font = `900 ${size}px ${FONT}`; }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      this._tube(ctx, color, 8, () => { ctx.strokeText(text, x + w / 2, y + h / 2 + 6); });
      ctx.restore();
    }
    tall(j, text, color) {
      const ctx = this.ctx, w = 256, h = 1024, x = 1024 + (j % 4) * 256, y = Math.floor(j / 4) * 1024;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.clearRect(x, y, w, h);
      this._tube(ctx, color, 9, () => { rrect(ctx, x + 18, y + 18, w - 36, h - 36, 30); ctx.stroke(); });
      const chars = Array.from(text), n = chars.length;
      const size = Math.min(150, ((h - 110) / n) * 0.92);
      ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      chars.forEach((ch, k) => this._tube(ctx, color, 7, () => ctx.strokeText(ch, x + w / 2, y + 55 + (k + 0.5) * ((h - 110) / n))));
      ctx.restore();
    }
    ad(i, l1, l2, color) {
      const ctx = this.ctx, x = 0, y = i * 256, w = 1024, h = 256;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.clearRect(x, y, w, h);
      ctx.fillStyle = 'rgba(20,6,6,0.82)'; ctx.fillRect(x, y, w, h);
      this._tube(ctx, color, 7, () => { rrect(ctx, x + 14, y + 14, w - 28, h - 28, 20); ctx.stroke(); });
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let size = 96; ctx.font = `900 ${size}px ${FONT}`;
      while (ctx.measureText(l1).width > w - 110 && size > 20) { size -= 4; ctx.font = `900 ${size}px ${FONT}`; }
      ctx.fillStyle = css(color); ctx.shadowColor = css(color); ctx.shadowBlur = 18; ctx.fillText(l1, x + w / 2, y + 86);
      size = 64; ctx.font = `900 ${size}px ${FONT}`;
      while (ctx.measureText(l2).width > w - 110 && size > 18) { size -= 3; ctx.font = `900 ${size}px ${FONT}`; }
      ctx.fillStyle = '#ffe9c4'; ctx.shadowColor = '#ffb347'; ctx.fillText(l2, x + w / 2, y + 176);
      ctx.restore();
    }
  }
  V.SignAtlas = SignAtlas;

  // ---------------------------------------------------------------- District configuration
  V.DISTRICTS = {
    brass_bridge: {
      landmark: 'bridge', lit: 0.5, seed: 11, archW: [0.36, 0.14, 0.40, 0.10], sky: [0.085, 0.078, 0.14], ground: [0.025, 0.027, 0.045], litFrac: 0.42,
      marquee: 'BRASS & CO', marqueeCol: [1.0, 0.72, 0.28], ads: ['ПЛАТИ ВОВРЕМЯ', 'СЧЁТЧИК ВИДИТ ВСЁ'],
      tall: ['ОТЕЛЬ', 'ЛОМБАРД', 'JAZZ', 'КАФЕ', 'ТАБАК', 'БАР', 'ДУШИ', 'ЗАЛОГ'],
      awn: [[0.62, 0.12, 0.12], [0.92, 0.86, 0.7]],
    },
    jazz_abyss: {
      landmark: 'jazz', lit: 0.62, seed: 23, archW: [0.28, 0.34, 0.04, 0.34], sky: [0.11, 0.06, 0.15], ground: [0.04, 0.02, 0.05], litFrac: 0.5,
      marquee: 'BLUE SAX', marqueeCol: [0.35, 0.65, 1.0], ads: ['ДЖАЗ ДО РАССВЕТА', 'ДОЛГИ СПИСЫВАЕМ НОЧЬЮ'],
      tall: ['SAXOPHONE', 'VELVET', 'BLUES', 'КЛУБ', 'НОЧЬ', 'BAR', 'ДЖАЗ', 'ОТЕЛЬ'],
      awn: [[0.35, 0.12, 0.5], [0.95, 0.55, 0.2]],
    },
    ash_heartland: {
      landmark: 'ash', lit: 0.4, seed: 37, archW: [0.3, 0.0, 0.62, 0.08], sky: [0.1, 0.085, 0.09], ground: [0.032, 0.03, 0.03], litFrac: 0.36,
      marquee: 'СВЕЧНОЙ ЗАВОД', marqueeCol: [1.0, 0.55, 0.2], ads: ['ВОСК И СОЛЬ', 'СВЕТ — ЭТО ДОЛГ'],
      tall: ['ВОСК', 'ЗАВОД', 'ЛАВКА', 'ПЕПЕЛ', 'СВЕЧИ', 'ХЛЕБ', 'ДУШИ', 'ОТЕЛЬ'],
      awn: [[0.5, 0.3, 0.12], [0.85, 0.78, 0.6]],
    },
    fools_gate: {
      landmark: 'gate', lit: 0.45, seed: 41, archW: [0.3, 0.1, 0.42, 0.18], sky: [0.05, 0.1, 0.13], ground: [0.01, 0.04, 0.06], litFrac: 0.4,
      marquee: 'ПИРС 1609', marqueeCol: [0.4, 1.0, 0.9], ads: ['ВЕЧНЫЙ ФОНАРЬ', 'НЕ ГАСИ ОГОНЬ'],
      tall: ['ПИРС', 'ПОРТ', 'ТАМОЖНЯ', 'РЫБА', 'ОТЕЛЬ', 'БАР', 'ДУШИ', 'ЗАЛОГ'],
      awn: [[0.1, 0.35, 0.4], [0.9, 0.85, 0.7]],
    },
    glass_sidewalk: {
      landmark: 'glass', lit: 0.58, seed: 53, archW: [0.1, 0.6, 0.1, 0.2], sky: [0.07, 0.085, 0.16], ground: [0.025, 0.03, 0.06], litFrac: 0.55,
      marquee: 'БАНК ПАМЯТИ', marqueeCol: [0.7, 0.8, 1.0], ads: ['ПАМЯТЬ ПОД ЗАЛОГ', 'ПРОЦЕНТЫ ПО ДУШЕ'],
      tall: ['БАНК', 'ВАЛЮТА', 'РЕЕСТР', 'ТРАСТ', 'ОТЕЛЬ', 'БАР', 'ДУШИ', 'ЗАЛОГ'],
      awn: [[0.15, 0.2, 0.4], [0.85, 0.85, 0.9]],
    },
  };

  // ---------------------------------------------------------------- Skyline + landmarks
  function winQuad(b, axis, s, c0, c1, y0, y1, plane, col, g) {
    if (axis === 'z') {
      const a = s < 0 ? c0 : c1, e = s < 0 ? c1 : c0;
      b.quad([a, y0, plane], [a, y1, plane], [e, y1, plane], [e, y0, plane], col, { g });
    } else {
      const a = s > 0 ? c0 : c1, e = s > 0 ? c1 : c0;
      b.quad([plane, y0, a], [plane, y1, a], [plane, y1, e], [plane, y0, e], col, { g });
    }
  }
  function warmCol(rnd, k) {
    const q = rnd();
    const I = (0.6 + rnd() * 0.9) * (k || 1);
    return q < 0.1 ? [0.3 * I, 0.95 * I, 0.85 * I] : [1.0 * I, (0.62 + rnd() * 0.1) * I, 0.26 * I];
  }
  function towerWindows(b, x, z, cw, cd, ya, yb, rnd, cfg) {
    const fh = 3.7, cols = Math.max(2, Math.floor(cw / 2.6)), step = cw / cols, sgn = x >= 0 ? 1 : -1;
    for (let y = ya + 1.4; y < yb - 1.2; y += fh) {
      for (let c = 0; c < cols; c++) {
        if (rnd() > cfg.litFrac) continue;
        const x0 = x - cw / 2 + c * step + step * 0.2;
        winQuad(b, 'z', -1, x0, x0 + step * 0.58, y, y + 1.6, z - cd / 2 - 0.05, warmCol(rnd, 1.3), 1.9);
      }
      const colsZ = Math.max(2, Math.floor(cd / 2.6)), stepZ = cd / colsZ;
      for (let c = 0; c < colsZ; c++) {
        if (rnd() > cfg.litFrac) continue;
        const z0 = z - cd / 2 + c * stepZ + stepZ * 0.2;
        winQuad(b, 'x', -sgn, z0, z0 + stepZ * 0.58, y, y + 1.6, x - sgn * (cw / 2 + 0.05), warmCol(rnd, 1.3), 1.9);
      }
    }
  }
  function tower(b, x, z, w, d, h, rnd, cfg, gold) {
    const tiers = 2 + ((rnd() * 2) | 0);
    let y0 = 0, cw = w, cd = d;
    for (let t = 0; t < tiers; t++) {
      const hh = h * (t === 0 ? 0.56 : t === 1 ? 0.27 : 0.17);
      const col = V.mul(cfg.sky, 0.8 + rnd() * 0.5);
      b.box(x, y0 + hh / 2, z, cw, hh, cd, col, { m: V.MAT.stone });
      towerWindows(b, x, z, cw, cd, y0, y0 + hh, rnd, cfg);
      b.box(x, y0 + hh + 0.3, z, cw + 0.8, 0.6, cd + 0.8, V.mul(col, 1.5), { m: V.MAT.stone });
      y0 += hh; cw *= 0.72; cd *= 0.72;
    }
    if (rnd() > 0.35) {
      const sp = h * 0.13 + 3;
      b.tube([x, y0, z], [x, y0 + sp, z], cw * 0.2, 0.06, gold ? [0.9, 0.66, 0.28] : V.mul(cfg.sky, 2), { sides: 6, m: V.MAT.brass });
      b.ball(x, y0 + sp + 0.4, z, 0.5, 0.5, 0.5, [1.6, 0.2, 0.16], { seg: 5, g: 1.95 });
    }
    // vertical gold fins catching the moon on art-deco crowns
    if (gold) for (const sx of [-1, 1]) b.box(x + sx * cw * 0.5, y0 - 4, z - cd * 0.5 - 0.1, 0.25, 8, 0.2, [1.4, 1.0, 0.4], { g: 0.6 });
  }

  function skyline(b, rnd, cfg) {
    for (let k = 0; k < 24; k++) {                         // far end (behind the Meter's arena)
      const x = -190 + k * 16.5 + (rnd() - 0.5) * 6, z = 128 + rnd() * 110;
      tower(b, x, z, 9 + rnd() * 9, 9 + rnd() * 8, 34 + rnd() * 62 * (Math.abs(x) < 60 ? 1.2 : 0.9), rnd, cfg, rnd() > 0.6);
    }
    for (let k = 0; k < 9; k++) {                          // behind the player spawn
      const x = -120 + k * 30 + (rnd() - 0.5) * 8;
      tower(b, x, -140 - rnd() * 60, 10 + rnd() * 8, 10 + rnd() * 6, 34 + rnd() * 50, rnd, cfg, rnd() > 0.5);
    }
    for (const side of [-1, 1]) {                          // second row above the street roofs
      for (let z = -120; z <= 124; z += 17) {
        const x = side * (36 + rnd() * 44);
        tower(b, x, z + (rnd() - 0.5) * 5, 9 + rnd() * 8, 9 + rnd() * 8, 46 + rnd() * 70, rnd, cfg, rnd() > 0.55);
      }
    }
    // The Apple Spire (final lore location): tallest tower with a glowing apple crown
    const sx = 0, sz = 205;
    let y = 0, w = 30;
    [[56, 30], [44, 22], [34, 16], [26, 10]].forEach(([hh, ww], i) => {
      b.box(sx, y + hh / 2, sz, ww, hh, ww, [0.12, 0.11, 0.19], { m: V.MAT.stone });
      for (let f = 6 + i; f < hh - 3; f += 5) {
        for (const q of [-1, 1]) winQuad(b, 'z', -1, sx + q * ww * 0.18 - 1.2, sx + q * ww * 0.18 + 1.2, y + f, y + f + 2.4, sz - ww / 2 - 0.06, [1.3, 0.78, 0.3], 1.9);
      }
      b.box(sx, y + hh + 0.5, sz, ww + 1.5, 1, ww + 1.5, [0.24, 0.2, 0.18], { m: V.MAT.brass });
      y += hh; w = ww;
    });
    b.tube([sx, y, sz], [sx, y + 26, sz], 3.2, 0.2, [0.9, 0.66, 0.26], { sides: 8, m: V.MAT.brass });
    b.ball(sx, y + 31, sz, 6, 5.6, 6, [1.7, 0.2, 0.15], { seg: 12, g: 1.95 });           // apple
    b.ball(sx + 3.4, y + 36.5, sz, 3.0, 1.0, 1.6, [0.3, 1.2, 0.5], { seg: 6, g: 1.7, rot: [0, 0, 0.5] }); // leaf
    b.tube([sx, y + 35, sz], [sx, y + 38.5, sz], 0.4, 0.3, [0.4, 0.25, 0.1], { sides: 5 });
    b.ring(sx, y + 31, sz - 0.5, 10.5, 0.3, [1.5, 1.0, 0.4], 'z', { segs: 28, g: 1.8 });
    for (const q of [-1, 1]) b.box(sx + q * 10, 34, sz - 17.2, 0.5, 52, 0.4, [1.5, 1.0, 0.4], { g: 1.6 });
  }

  const BRASS = [0.74, 0.54, 0.2], DARK = [0.05, 0.05, 0.08];
  // Central span, with a matching clock on each approach.
  function bridgeClock(b, dyn) {
    const gold = [1.65, 1.03, .37], iron = [.09,.11,.14], teal = [.09,.32,.31];
    const lit = {g:1.75, sides:6}, metal = {m:V.MAT.brass, sides:8};
    for (const side of [-1,1]) {
      const z = side*2.7;
      b.box(0,10.48,z,24.5,.28,.36,BRASS,metal);
      b.box(0,9.78,z,24.5,.06,.18,gold,lit);
      for (const s of [-1,1]) {
        // Curved brackets never enter the central rail corridor.
        const point = a => [s*(5+5.9*Math.cos(a)),5.6+3.95*Math.sin(a),z];
        b.box(s*11.44,7.8,z,1.14,5.6,.6,iron);
        for (let i=0;i<16;i++) {
          const a = i*PI/32, p = point(a), q = point(a+PI/32);
          b.tube(p,q,.21,.21,BRASS,metal);
          b.tube([p[0],p[1],z+side*.21],[q[0],q[1],z+side*.21],.045,.045,gold,lit);
          if (i%2===1) b.tube(p,[p[0],9.6,z],.085,.085,teal,metal);
        }
        for (let i=0;i<3;i++) {
          const x=s*(11.44+(i-1)*.31);
          b.box(x,8.35,z+side*.32,.105,3.8-Math.abs(i-1),.09,gold,lit);
        }
        for (let i=0;i<5;i++) {
          const w=9-i*1.35;
          b.box(s*(2+w/2),10.85+i*.35,z,w,.35,.42,teal);
          b.box(s*(2+w/2),11+i*.35,z+side*.22,w,.055,.08,BRASS,metal);
        }
      }
      const faceZ = z + side * .56;
      const y=12.65;
      b.tube([0,y,0],[0,y,faceZ],2.96,2.96,iron,{sides:48});
      for (const radius of [2.91,2.48,1.87]) {
        b.ring(0,y,faceZ,radius,radius>2.8?.12:.044,radius>2.8?BRASS:gold,'z',{segs:48,sides:5,g:radius>2.8?0:1.55});
      }
      for(let i=0;i<60;i++) {
        const a=i*PI/30, major=i%5===0;
        const tick = radius => [radius*Math.sin(a),y+radius*Math.cos(a),faceZ+side*.07];
        b.tube(tick(major?1.98:2.31),tick(2.42),major?.08:.027,major?.06:.027,gold,lit);
      }
      b.ball(0,y,faceZ+side*.26,.19,.19,.14,gold,lit);
      dyn.push((r,t)=>{
        if ((r.camPos[2]-faceZ)*side<0) return;
        // Start at 10:10, then advance at real time.
        for (const [angle,len,width] of [[-11*PI/36+t*PI/21600,1.32,.16],[PI/3+t*PI/1800,1.76,.095]]) {
          const a=angle*side;
          r.drawTRS('box',[-Math.sin(a)*len/2,y+Math.cos(a)*len/2,faceZ+side*.2],0,[width,len,.09],[1.6,1.21,.68],4,0,a);
        }
      });
    }
  }

  function landmark(b, rnd, cfg, ctx) {
    const mk = ctx.mk, dyn = ctx.dyn, id = ctx.id;
    if (id === 'bridge') {
      bridgeClock(b, dyn);
      for (const x0 of [-40, 40]) {                          // suspension bridge towers
        for (const lx of [-5.5, 5.5]) b.box(x0 + lx, 36, 152, 3, 72, 3, [0.16, 0.14, 0.16], { m: V.MAT.metal });
        for (const y of [18, 36, 54]) b.box(x0, y, 152, 14, 1.8, 2.6, [0.2, 0.17, 0.15], { m: V.MAT.metal });
        for (let y = 0; y < 3; y++) { b.tube([x0 - 5.5, 18 * y + 2, 150.6], [x0 + 5.5, 18 * y + 18, 150.6], 0.3, 0.3, [0.22, 0.17, 0.14], { sides: 4 }); b.tube([x0 + 5.5, 18 * y + 2, 150.6], [x0 - 5.5, 18 * y + 18, 150.6], 0.3, 0.3, [0.22, 0.17, 0.14], { sides: 4 }); }
        b.box(x0, 74, 152, 15, 4, 4, BRASS, { m: V.MAT.brass });
        for (const lx of [-1, 1]) b.ball(x0 + lx * 6.5, 77.5, 152, 0.9, 0.9, 0.9, [1.7, 0.2, 0.15], { seg: 5, g: 1.95 });
        for (let y = 6; y < 70; y += 6) for (const lx of [-1, 1]) b.box(x0 + lx * 5.5, y, 150.4, 0.7, 0.7, 0.5, [1.5, 1.0, 0.4], { g: 1.9 });
      }
      b.box(0, 22, 152, 250, 2, 9, [0.1, 0.09, 0.12], { m: V.MAT.metal });
      for (let x = -120; x < 120; x += 6) {
        b.tube([x, 22, 147.3], [x + 3, 26.5, 147.3], 0.18, 0.18, [0.2, 0.17, 0.15], { sides: 4 }); b.tube([x + 3, 26.5, 147.3], [x + 6, 22, 147.3], 0.18, 0.18, [0.2, 0.17, 0.15], { sides: 4 });
        b.ball(x, 24.2, 147.2, 0.35, 0.35, 0.35, [1.6, 1.05, 0.4], { seg: 4, g: 1.95 });
      }
      for (const cz of [147.8, 156.2]) {
        const sagPts = [[-120, 24], [-40, 72], [0, 30], [40, 72], [120, 24]];
        for (let i = 0; i < sagPts.length - 1; i++) {
          const a = sagPts[i], e = sagPts[i + 1];
          const dip = (i === 1 || i === 2) ? 26 : 12;
          const pts = b.catenary([a[0], a[1], cz], [e[0], e[1], cz], dip, 14, 0.28, [0.18, 0.15, 0.14], { sides: 4 });
          for (let k = 2; k < pts.length - 1; k += 2) b.tube(pts[k], [pts[k][0], 23, cz], 0.08, 0.08, [0.2, 0.18, 0.16], { sides: 3, noCaps: true });
        }
      }
      ctx.gear(-58, 54, 112, 15, 0.12); ctx.gear(-37, 40, 112, 8, -0.23);
    } else if (id === 'jazz') {
      b.box(0, 20, 132, 78, 40, 12, [0.1, 0.06, 0.13], { m: V.MAT.stone });
      b.box(0, 11, 125, 34, 1.4, 7, [0.35, 0.1, 0.12], { m: V.MAT.brass });
      for (let x = -16; x <= 16; x += 1.1) for (const [y, zz] of [[10.2, 121.7], [11.8, 121.7]]) b.ball(x, y, zz, 0.2, 0.2, 0.2, [1.7, 1.2, 0.5], { seg: 4, g: 1.95 });
      for (let k = 0; k < 4; k++) b.box(-30 + k * 20, 28, 125.8, 12, 6, 0.3, [1.3, 0.35 + rnd() * 0.4, 0.8], { g: 1.6 });
      // neon saxophone sign
      const sax = [[0, 0], [0.5, -6], [1.5, -11], [4, -15], [8, -16.5], [12, -14.5], [14, -9], [14.5, -3], [15.5, 3], [19, 8], [23, 8.5], [25, 5]];
      const pts = sax.map(p => [46 - p[0] * 1.1, 70 + p[1] * 1.1, 114]);
      b.poly(pts, 0.34, [1.8, 0.7, 1.1], { sides: 5, g: 1.9 });
      b.poly(pts.map(p => [p[0], p[1], p[2] + 0.5]), 0.12, [1.8, 1.7, 1.5], { sides: 4, g: 1.9 });
      for (let k = 2; k < 8; k++) b.ball(pts[k][0] - 1.2, pts[k][1], 113.4, 0.45, 0.45, 0.45, [1.7, 1.3, 0.5], { seg: 5, g: 1.95 });
      b.ring(pts[11][0], pts[11][1] - 1, 113.6, 3.2, 0.3, [1.8, 0.7, 1.1], 'z', { segs: 18, g: 1.9 });
      ctx.sign({ pos: [0, 24, 124.4], scale: [26, 6.5, 0.4], rect: SignAtlas.wideRect(6), tint: [0.12, 0.1, 0.16, 1] });
      ctx.sign({ pos: [-38, 38, 124.4], scale: [14, 3.5, 0.4], rect: SignAtlas.wideRect(7), tint: [0.2, 0.05, 0.05, 1] });
      dyn.push((r, t) => {
        for (let k = 0; k < 3; k++) {
          const a = Math.sin(t * 0.6 + k * 2.1) * 0.5, bx = -30 + k * 30;
          r.gl.depthMask(false); r.gl.disable(r.gl.CULL_FACE); r.gl.blendFunc(r.gl.SRC_ALPHA, r.gl.ONE);
          r.drawTRS('cone', [bx + Math.sin(a) * 34, 34, 118 + (k - 1) * 4], 0, [18, 70, 18], [0.6, 0.55, 0.95, 0.09], 6, 0, PI - a);
          r.gl.blendFunc(r.gl.SRC_ALPHA, r.gl.ONE_MINUS_SRC_ALPHA); r.gl.enable(r.gl.CULL_FACE); r.gl.depthMask(true);
        }
      });
    } else if (id === 'ash') {
      b.box(0, 14, 132, 84, 28, 24, [0.14, 0.09, 0.08], { m: V.MAT.stone });
      for (let x = -38; x <= 38; x += 6) for (let row = 0; row < 3; row++) b.box(x, 8 + row * 7, 119.8, 3.6, 1.3, 0.4, [1.7, 0.6 + row * 0.12, 0.2], { g: 1.9 });
      for (let k = 0; k < 6; k++) { const x = -36 + k * 14.4; b.box(x, 29, 132, 12, 4, 24, [0.12, 0.08, 0.08], { m: V.MAT.stone, rot: [0, 0, 0.06] }); }
      [-26, -9, 9, 26].forEach((x, i) => {
        const hh = 64 + (i % 2) * 8;
        b.tube([x, 24, 136], [x, hh, 136], 3.6, 2.6, [0.22, 0.12, 0.1], { sides: 10, m: V.MAT.stone });
        for (let y = 30; y < hh; y += 9) b.tube([x, y, 136], [x, y + 1.2, 136], 3.4, 3.4, [0.34, 0.3, 0.28], { sides: 10 });
        b.ball(x, hh + 1, 136, 0.9, 0.9, 0.9, [1.7, 0.2, 0.15], { seg: 5, g: 1.95 });
        ctx.smoke.push([x, hh, 136]);
      });
      // giant candle
      b.tube([-54, 0, 96], [-54, 50, 96], 5.6, 5.2, [0.92, 0.86, 0.68], { sides: 14, m: V.MAT.wax });
      for (let k = 0; k < 9; k++) { const a = k * 0.7; b.tube([-54 + Math.cos(a) * 5.3, 50, 96 + Math.sin(a) * 5.3], [-54 + Math.cos(a) * 5.45, 50 - 4 - (k % 3) * 3, 96 + Math.sin(a) * 5.45], 0.55, 0.45, [0.95, 0.9, 0.74], { sides: 5, m: V.MAT.wax }); }
      b.tube([-54, 50, 96], [-54, 52, 96], 0.15, 0.1, DARK, { sides: 4 });
      ctx.flame = [-54, 52.4, 96];
      ctx.sign({ pos: [0, 40, 119.6], scale: [30, 7, 0.4], rect: SignAtlas.wideRect(6), tint: [0.14, 0.07, 0.05, 1] });
    } else if (id === 'gate') {
      for (const sx of [-1, 1]) {
        b.tube([sx * 17, 0, 116], [sx * 17, 36, 116], 3.7, 3.1, [0.3, 0.27, 0.3], { sides: 14, m: V.MAT.stone });
        for (let y = 5; y < 34; y += 6) b.tube([sx * 17, y, 116], [sx * 17, y + 1, 116], 4.0, 4.0, [0.42, 0.38, 0.38], { sides: 14, m: V.MAT.stone });
        b.box(sx * 17, 36.8, 116, 8.5, 1.8, 8.5, [0.36, 0.32, 0.34], { m: V.MAT.stone });
        b.box(sx * 17, 40.5, 116, 4.6, 6, 4.6, [1.7, 1.0, 0.36], { g: 1.9 });
        b.tube([sx * 17, 43.5, 116], [sx * 17, 47.5, 116], 3.0, 0.1, [0.2, 0.16, 0.14], { sides: 4, m: V.MAT.brass });
      }
      b.box(0, 40, 116, 44, 6, 8, [0.34, 0.3, 0.33], { m: V.MAT.stone });
      b.box(0, 44.4, 116, 48, 2.4, 9.4, [0.4, 0.36, 0.38], { m: V.MAT.stone });
      for (let k = -2; k <= 2; k++) {
        b.tube([k * 7, 37, 111.6], [k * 7, 33.5, 111.6], 0.1, 0.1, [0.2, 0.17, 0.15], { sides: 3 });
        b.box(k * 7, 32.2, 111.6, 1.6, 2.6, 1.6, [1.8, 1.05, 0.38], { g: 1.95 });
        b.box(k * 7, 33.8, 111.6, 2.0, 0.4, 2.0, [0.15, 0.12, 0.1], { m: V.MAT.brass });
      }
      ctx.sign({ pos: [0, 40, 111.8], scale: [18, 4.4, 0.4], rect: SignAtlas.wideRect(6), tint: [0.08, 0.14, 0.15, 1] });
      for (const sx of [-1, 1]) {                            // harbour cranes
        const cx = sx * 62;
        for (const lx of [-3, 3]) b.tube([cx + lx, 0, 142], [cx + lx * 0.3, 46, 142], 0.5, 0.35, [0.2, 0.17, 0.15], { sides: 5, m: V.MAT.metal });
        b.tube([cx, 46, 142], [cx - sx * 30, 40, 142], 0.45, 0.3, [0.2, 0.17, 0.15], { sides: 5, m: V.MAT.metal });
        b.tube([cx, 46, 142], [cx + sx * 12, 40, 142], 0.3, 0.3, [0.2, 0.17, 0.15], { sides: 5 });
        b.ball(cx - sx * 30, 39, 142, 0.7, 0.7, 0.7, [1.7, 0.2, 0.15], { seg: 5, g: 1.95 });
      }
      b.box(-8, 2.2, 168, 62, 4.4, 14, [0.04, 0.05, 0.08], { m: V.MAT.dull });   // ship hull
      [-26, -8, 10].forEach(x => { b.tube([x, 4, 168], [x, 44, 168], 0.7, 0.25, [0.07, 0.06, 0.07], { sides: 5 }); b.box(x, 34, 168, 14, 7, 0.2, [0.55, 0.5, 0.42], { m: V.MAT.cloth }); });
      for (let x = -34; x < 20; x += 4) b.box(x, 3.4, 160.9, 1.2, 1.0, 0.2, [1.5, 0.9, 0.35], { g: 1.9 });
      // lighthouse with a rotating beam
      b.tube([70, 0, 104], [70, 52, 104], 5.6, 3.4, [0.7, 0.68, 0.66], { sides: 12, m: V.MAT.stone });
      for (let y = 8; y < 48; y += 16) b.tube([70, y, 104], [70, y + 7, 104], 5.2 - y * 0.04, 4.8 - y * 0.04, [0.6, 0.1, 0.1], { sides: 12 });
      b.box(70, 55, 104, 5, 5, 5, [1.9, 1.7, 1.1], { g: 1.95 });
      b.tube([70, 57.5, 104], [70, 61, 104], 3.4, 0.2, [0.3, 0.1, 0.1], { sides: 8 });
      dyn.push((r, t) => {
        const a = t * 0.7;
        r.gl.depthMask(false); r.gl.disable(r.gl.CULL_FACE); r.gl.blendFunc(r.gl.SRC_ALPHA, r.gl.ONE);
        for (const s of [0, PI]) r.drawTRS('cone', [70 + Math.cos(a + s) * 40, 55, 104 + Math.sin(a + s) * 40], -(a + s), [9, 80, 9], [1.0, 0.95, 0.7, 0.12], 6, 0, PI / 2);
        r.gl.blendFunc(r.gl.SRC_ALPHA, r.gl.ONE_MINUS_SRC_ALPHA); r.gl.enable(r.gl.CULL_FACE); r.gl.depthMask(true);
      });
    } else if (id === 'glass') {
      const towers = [[-48, 116, 15, 82], [-70, 138, 17, 104], [-30, 160, 14, 120], [50, 120, 16, 96], [72, 142, 18, 112], [32, 166, 14, 130]];
      towers.forEach(([x, z, w, h], i) => {
        b.box(x, h / 2, z, w, h, w, [0.06, 0.09, 0.17], { m: V.MAT.glass });
        for (let y = 4; y < h; y += 4.6) {
          const k = 0.7 + rnd() * 0.8;
          winQuad(b, 'z', -1, x - w / 2 + 0.6, x + w / 2 - 0.6, y, y + 2.4, z - w / 2 - 0.06, [0.38 * k, 0.62 * k, 1.1 * k], 1.0 + (rnd() > 0.7 ? 0.9 : 0));
          winQuad(b, 'x', -Math.sign(x), z - w / 2 + 0.6, z + w / 2 - 0.6, y, y + 2.4, x - Math.sign(x) * (w / 2 + 0.06), [0.3 * k, 0.5 * k, 0.95 * k], 1.0);
        }
        b.box(x, h + 1, z, w * 0.7, 2, w * 0.7, [0.2, 0.22, 0.3], { m: V.MAT.metal });
        b.tube([x, h + 2, z], [x, h + 14 + (i % 3) * 5, z], 0.5, 0.05, [0.4, 0.45, 0.6], { sides: 4, m: V.MAT.metal });
        b.ball(x, h + 14.5 + (i % 3) * 5, z, 0.6, 0.6, 0.6, [1.7, 0.2, 0.15], { seg: 5, g: 1.95 });
      });
      // round bank-vault gate
      b.ring(0, 20, 120, 17, 1.8, [0.34, 0.33, 0.37], 'z', { segs: 30, sides: 8, m: V.MAT.metal });
      b.ring(0, 20, 119.6, 13.5, 0.7, [1.5, 1.05, 0.4], 'z', { segs: 30, sides: 5, g: 1.8 });
      b.ball(0, 20, 119, 11.5, 11.5, 0.8, [0.03, 0.03, 0.06], { seg: 14 });
      for (let k = 0; k < 12; k++) { const a = (k / 12) * PI * 2; b.box(Math.cos(a) * 17, 20 + Math.sin(a) * 17, 118.4, 1.6, 1.6, 1.4, BRASS, { m: V.MAT.brass, rot: [0, 0, a] }); }
      for (let k = 0; k < 6; k++) { const a = (k / 6) * PI; b.tube([Math.cos(a) * 10.5, 20 + Math.sin(a) * 10.5, 118.6], [-Math.cos(a) * 10.5, 20 - Math.sin(a) * 10.5, 118.6], 0.5, 0.5, [0.4, 0.38, 0.42], { sides: 6, m: V.MAT.metal }); }
      b.ball(0, 20, 118.2, 3, 3, 1.4, BRASS, { seg: 10, m: V.MAT.brass });
      ctx.sign({ pos: [0, 44, 119.5], scale: [24, 6, 0.4], rect: SignAtlas.wideRect(6), tint: [0.08, 0.1, 0.16, 1] });
    }
  }

  // ---------------------------------------------------------------- Manager
  V.Manager = class Manager {
    constructor(game) {
      this.game = game; this.r = game.renderer; this.ready = false;
      this.atlas = new SignAtlas();
      this.recs = []; this.chunks = []; this.backdrop = []; this.dyn = []; this.signs = [];
      this.gears = []; this.smoke = []; this._sigKey = ''; this.districtId = null;
      this.chars = V.Characters ? new V.Characters(this.r) : null;
    }

    _dispose() {
      const del = m => this.r.deleteBatchMesh(m);
      this.recs.forEach(rec => { (rec.high || []).forEach(del); (rec.mid || []).forEach(del); });
      this.chunks.forEach(c => (c.meshes || []).forEach(del));
      this.backdrop.forEach(del);
      this.gears.forEach(g => del(g.mesh));
      this.recs = []; this.chunks = []; this.backdrop = []; this.dyn = []; this.signs = []; this.gears = []; this.smoke = [];
    }

    setDistrict(dist) {
      const id = dist && V.DISTRICTS[dist.id] ? dist.id : 'brass_bridge';
      const sigKey = (this.game.neonSigns || []).map(s => s.text).join('|');
      if (this.ready && id === this.districtId && sigKey === this._sigKey) return;
      this.districtId = id; this._sigKey = sigKey; this.dist = dist; this.cfg = V.DISTRICTS[id];
      this._dispose();
      this._buildAtlas();
      this._buildWorld();
      this.ready = true;
    }

    _buildAtlas() {
      const cfg = this.cfg, at = this.atlas, signs = this.game.neonSigns || [];
      at.clear();
      signs.slice(0, 6).forEach((ns, i) => at.wide(i, ns.text, ns.col));
      at.wide(6, cfg.marquee, cfg.marqueeCol);
      at.ad(7, cfg.ads[0], cfg.ads[1], [1.0, 0.3, 0.25]);
      const tallCols = [[1, 0.6, 0.2], [0.4, 0.95, 0.9], [0.9, 0.45, 1], [1, 0.8, 0.3], [1, 0.4, 0.35], [0.5, 1, 0.6], [1, 0.55, 0.8], [0.45, 0.75, 1]];
      cfg.tall.forEach((t, j) => at.tall(j, t, tallCols[j]));
      this.r.setAtlas(at.canvas);
    }

    sign(s) { this.signs.push(s); }

    _buildWorld() {
      const r = this.r, cfg = this.cfg, id = cfg.landmark;
      const rnd = V.rng(V.strHash(this.districtId) + 7);
      this.recs = V.Buildings ? V.Buildings.build(this) : [];
      const street = V.StreetDetails ? V.StreetDetails.build(this) : { chunks: [], dynamic: null };
      this.chunks = street.chunks.concat(V.Avenue ? V.Avenue.build(r) : []); this.streetDyn = street.dynamic;
      // projecting neon signs over the avenue (face +-Z so they read when looking down the street)
      (this.game.neonSigns || []).slice(0, 6).forEach((ns, i) => {
        this.signs.push({ pos: [ns.side * (13.8 - 2.2), ns.y, ns.z], scale: [4.4, 1.1, 0.18], rect: SignAtlas.wideRect(i), tint: [0.1, 0.1, 0.13, 1], z: ns.z, glow: ns.col });
      });
      // backdrop: skyline + landmark + Apple Spire
      const sb = new MeshBatch();
      skyline(sb, rnd, cfg);
      const ctx = {
        id, dyn: this.dyn, smoke: this.smoke, flame: null,
        mk: fn => { const b = new MeshBatch(); fn(b); return b.finish(r)[0]; },
        sign: s => this.signs.push(Object.assign({ z: s.pos[2] }, s)),
        gear: (x, y, z, R, speed) => {
          const g = new MeshBatch(); const teeth = Math.round(R * 1.5);
          g.ring(0, 0, 0, R, R * 0.07, BRASS, 'z', { segs: 36, sides: 6, m: V.MAT.brass });
          g.ring(0, 0, 0, R * 0.72, R * 0.04, [0.5, 0.36, 0.14], 'z', { segs: 30, sides: 5, m: V.MAT.brass });
          for (let k = 0; k < teeth; k++) { const a = (k / teeth) * PI * 2; g.box(Math.cos(a) * (R + R * 0.06), Math.sin(a) * (R + R * 0.06), 0, R * 0.12, R * 0.09, R * 0.1, BRASS, { m: V.MAT.brass, rot: [0, 0, a] }); }
          for (let k = 0; k < 8; k++) { const a = (k / 8) * PI * 2; g.tube([0, 0, 0], [Math.cos(a) * R, Math.sin(a) * R, 0], R * 0.045, R * 0.035, [0.6, 0.44, 0.17], { sides: 5, m: V.MAT.brass }); }
          g.ball(0, 0, 0, R * 0.16, R * 0.16, R * 0.08, BRASS, { m: V.MAT.brass });
          g.ring(0, 0, 0.3, R * 0.9, R * 0.02, [1.5, 1.0, 0.4], 'z', { segs: 36, sides: 4, g: 1.8 });
          this.gears.push({ mesh: g.finish(r)[0], pos: [x, y, z], speed });
        },
      };
      landmark(sb, rnd, cfg, ctx);
      this.backdrop = sb.finish(r);
      this.flame = ctx.flame;
      // buildings' own signs
      this.recs.forEach(rec => { (rec.signs || []).forEach(s => this.signs.push(s)); });
      this.signs.sort((a, b) => a.z - b.z);
    }

    registerLOD(lod) {
      if (!this.ready || !lod) return;
      this.recs.forEach(rec => {
        lod.register({
          position: rec.pos, radius: rec.radius, levels: { high: 'box', mid: 'box', low: 'box' }, distances: [58, 118],
          onDraw: (r, _o, level) => V.Buildings.draw(r, rec, level),
        });
      });
      this.chunks.forEach(c => {
        lod.register({
          position: c.pos, radius: c.radius, levels: { high: 'box', mid: 'box', low: 'box' }, distances: [90, 170],
          onDraw: (r) => c.meshes.forEach(m => r.drawBatchMesh(m, null, null)),
        });
      });
    }

    drawStaticNoLOD(r) {
      const cam = r.camPos;
      this.recs.forEach(rec => { if (Math.abs(rec.pos[2] - cam[2]) < 150) V.Buildings.draw(r, rec, Math.abs(rec.pos[2] - cam[2]) < 55 ? 'high' : 'mid'); });
      this.chunks.forEach(c => { if (Math.abs(c.pos[2] - cam[2]) < 160) c.meshes.forEach(m => r.drawBatchMesh(m, null, null)); });
    }

    drawBackdrop(r) {
      if (!this.ready) return;
      const g = this.cfg.ground, gate = this.cfg.landmark === 'gate';
      r.drawTRS('box', [r.camPos[0], -0.62, r.camPos[2]], 0, [900, 0.5, 900], g, gate ? 7 : 0);
      this.backdrop.forEach(m => r.drawBatchMesh(m, null, null));
      if (gate) {   // moon glitter on the harbour water
        const t = this.game.time;
        r.gl.depthMask(false);
        for (let k = 0; k < 9; k++) r.drawTRS('box', [-28 + Math.sin(t * 0.8 + k) * 4 + k * 0.6, -0.3, 120 + k * 9], 0, [2.6 - k * 0.2, 0.01, 1.6], [1.0, 0.9, 0.62, 0.3], 4);
        r.gl.depthMask(true);
      }
    }

    drawDynamic(r) {
      if (!this.ready) return;
      const t = this.game.time, cam = r.camPos, gl = r.gl;
      // textured neon signs & billboards (opaque)
      const cwB = this.game && this.game.combatWorld && this.game.combatWorld.signs
        ? this.game.combatWorld.signs.brightnessAt.bind(this.game.combatWorld.signs) : null;
      for (const s of this.signs) {
        const dz = s.z - cam[2];
        if (dz < -30 || dz > 175) continue;
        // Phase 10: destructible neon signs dim/flicker/go dark (original geometry & atlas preserved).
        if (cwB) {
          const b = cwB(s.z);
          if (b < 0.999) {
            if (b <= 0.01) continue;   // fully failed: no draw at all
            const tint = s.tint;
            r.drawSign(s.pos, s.rotY || 0, s.scale, s.rect, [tint[0] * b, tint[1] * b, tint[2] * b, tint[3]]);
            continue;
          }
        }
        r.drawSign(s.pos, s.rotY || 0, s.scale, s.rect, s.tint);
      }
      // rotating brass gears
      for (const g of this.gears) {
        CursedApple3D.mat4TRS(CursedApple3D.tempMat, g.pos, 0, 0, t * g.speed, [1, 1, 1]);
        r.drawBatchMesh(g.mesh, CursedApple3D.tempMat, null);
      }
      if (this.streetDyn) this.streetDyn(r, t, cam);
      // neon reflections on the wet road
      gl.depthMask(false);
      for (const ns of (this.game.neonSigns || [])) {
        if (Math.abs(ns.z - cam[2]) > 90) continue;
        const k = 0.9 + 0.1 * Math.sin(t * 3 + ns.z);
        r.drawTRS('box', [ns.side * 9.6, 0.03, ns.z - 3], 0, [3.4, 0.004, 9], [ns.col[0] * 0.5 * k, ns.col[1] * 0.5 * k, ns.col[2] * 0.5 * k, 0.13], 4);
      }
      // smoke plumes (ash district) and candle flame
      for (const s of this.smoke) {
        for (let k = 0; k < 6; k++) {
          const ph = (t * 0.1 + k / 6 + s[0] * 0.01) % 1;
          r.drawTRS('sphere', [s[0] + Math.sin(ph * 6 + k) * 2 + ph * 6, s[1] + ph * 34, s[2] + Math.cos(ph * 5 + k) * 1.5], 0, [4 + ph * 12, 4 + ph * 11, 4 + ph * 12], [0.17, 0.15, 0.16, 0.3 * (1 - ph)], 4);
        }
      }
      gl.depthMask(true);
      if (this.flame) {
        const f = 1 + 0.12 * Math.sin(t * 17) + 0.08 * Math.sin(t * 29), p = this.flame;
        r.drawTRS('sphere', [p[0], p[1] + 2.4, p[2]], 0, [2.6 * f, 5.6 * f, 2.6 * f], [1.6, 0.62, 0.15, 0.95], 4);
        r.drawTRS('sphere', [p[0], p[1] + 1.8, p[2]], 0, [1.2, 3.1 * f, 1.2], [1.8, 1.6, 1.0, 1.0], 4);
      }
      for (const fn of this.dyn) fn(r, t);
    }

    // ---- characters
    drawHero(r, x, y, z, yaw) { return this.chars ? this.chars.drawHero(r, this.game, x, y, z, yaw) : false; }
    _heroEntry() {
      const hd = this.game?.getHeroData ? this.game.getHeroData() : null;
      const id = hd ? hd.id : (this.game?.selectedHeroId);
      const sk = this.chars && this.chars.skinned;
      return sk && sk.heroes ? sk.heroes[id] : null;
    }
    notifyHeavyMelee() { const e = this._heroEntry(); if (e && e.combat) { e.combat.triggerHeavy(); return true; } return false; }
    // Menu showcase: subtle stance flourish on hero switch (tiny heavy-melee-ish settle).
    menuFlourish() { const e = this._heroEntry(); if (e && e.combat && e.combat.triggerHeavy) { e.combat.triggerHeavy(); return true; } return false; }
    // Live animated weapon barrel tip for the active hero (world space), or null when unavailable.
    getMuzzleWorld(maxAge) {
      const e = this._heroEntry();
      if (!e || !e.muzzleWorld) return null;
      const m = e.muzzleWorld;
      if (!(Number.isFinite(m[0]) && Number.isFinite(m[1]) && Number.isFinite(m[2]))) return null;
      if (maxAge !== undefined && e.muzzleWorldTime !== undefined) {
        const age = (this.game?.time ?? 0) - e.muzzleWorldTime;
        if (age > maxAge) return null;
      }
      return [m[0], m[1], m[2]];
    }
    // Live active ability visual state (color, glow, camBoost, handWorld) for lighting & camera punch.
    getAbilityState(maxAge = 0.25) {
      const e = this._heroEntry();
      if (!e || !e.abilityState) return null;
      const st = e.abilityState;
      if (maxAge !== undefined && st.time !== undefined && ((this.game?.time ?? 0) - st.time) > maxAge) return null;
      return st;
    }
    notifyShot() { /* recoil is read live from p.recoil each frame */ return true; }
    notifyReload() { return true; }
    notifyMelee() { return true; }
    // Called by game only after an ability cast returns success. Queues the pose animation.
    notifyAbility(key) {
      const hd = this.game?.getHeroData ? this.game.getHeroData() : null;
      const id = hd ? hd.id : (this.game?.selectedHeroId);
      const sk = this.chars && this.chars.skinned;
      const entry = sk && sk.heroes ? sk.heroes[id] : null;
      if (entry && entry.ability && entry.ability.has(key)) { entry.abilityPending = key; return true; }
      return false;
    }
    drawCreeps(r, creeps) { return this.chars ? this.chars.drawCreeps(r, this.game, creeps) : false; }
  };
})();
