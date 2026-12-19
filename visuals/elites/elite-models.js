// visuals/elites/elite-models.js — original procedural 3D models for the four elite creep classes.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const MAT = V.MAT || { metal:[0.93,0.38], brass:[0.96,0.29], stone:[0,0.81], leather:[0,0.53], rust:[0.18,0.84] };
  const PI = Math.PI;
  const STEEL = [0.42, 0.46, 0.5], DARK = [0.16, 0.18, 0.22], BRASS = [0.72, 0.52, 0.2], ACCENT = [0.5, 0.95, 0.88];
  function leg(b, x, hipY, len, rad) {
    b.tube([x, hipY, 0], [x, hipY - len, 0], rad, rad * 0.8, STEEL, { sides: 7, m: MAT.metal });
    b.ball(x, hipY, 0, rad * 1.15, rad * 1.15, rad * 1.15, DARK, { seg: 7, m: MAT.metal });
    b.ball(x, hipY - len, 0, rad * 0.95, rad * 0.95, rad * 0.95, DARK, { seg: 7, m: MAT.metal });
    b.box(x, hipY - len - 0.05, 0.06, rad * 1.7, 0.12, 0.34, DARK, { m: MAT.metal });
    b.box(x, hipY - len - 0.02, 0.14, rad * 1.3, 0.06, 0.14, BRASS, { m: MAT.brass });
  }
  function core(b, y, r) {
    b.ball(0, y, 0.17, r, r, r * 0.5, ACCENT, { seg: 10, g: 1.4 });
    b.ring(0, y, 0.2, r * 1.5, r * 0.18, BRASS, 'z', { segs: 12, sides: 4, m: MAT.brass });
  }
  const BUILD = {
    bastion(b) {
      const hipY = 1.05;
      for (const s of [-1, 1]) leg(b, s * 0.22, hipY, 0.95, 0.13);
      b.box(0, hipY - 0.02, 0, 0.62, 0.28, 0.4, DARK, { m: MAT.metal });
      b.box(0, hipY + 0.02, 0.02, 0.66, 0.14, 0.42, BRASS, { m: MAT.brass });
      b.tube([0, hipY + 0.1, 0], [0, hipY + 0.72, 0], 0.34, 0.42, STEEL, { sides: 12, m: MAT.metal });
      for (let i = 0; i < 3; i++) b.tube([0, hipY + 0.22 + i * 0.18, 0], [0, hipY + 0.30 + i * 0.18, 0], 0.44 - i * 0.02, 0.44 - i * 0.02, DARK, { sides: 12, m: MAT.metal });
      for (const s of [-1, 1]) { b.ball(s * 0.46, hipY + 0.66, 0, 0.22, 0.2, 0.24, STEEL, { seg: 10, m: MAT.metal }); b.ring(s * 0.46, hipY + 0.66, 0.02, 0.22, 0.03, BRASS, 'x', { segs: 10, sides: 4, m: MAT.brass }); }
      b.ball(0, hipY + 0.95, 0, 0.17, 0.19, 0.17, STEEL, { seg: 10, m: MAT.metal });
      b.box(0, hipY + 0.95, 0.15, 0.24, 0.05, 0.06, ACCENT, { g: 1.1 });
      b.box(0, hipY + 1.08, 0, 0.26, 0.06, 0.26, BRASS, { m: MAT.brass });
      b.tube([-0.46, hipY + 0.6, 0], [-0.5, hipY + 0.05, 0.05], 0.11, 0.09, STEEL, { sides: 7, m: MAT.metal });
      b.ball(-0.5, hipY + 0.02, 0.05, 0.12, 0.12, 0.12, DARK, { seg: 7 });
      b.box(-0.52, hipY + 0.28, 0.34, 0.30, 0.9, 0.10, STEEL, { m: MAT.metal });
      b.box(-0.52, hipY + 0.28, 0.40, 0.24, 0.78, 0.05, DARK, { m: MAT.metal });
      for (let i = 0; i < 3; i++) b.box(-0.52, hipY + 0.0 + i * 0.28, 0.44, 0.2, 0.04, 0.03, BRASS, { m: MAT.brass });
      b.ball(-0.52, hipY + 0.28, 0.45, 0.14, 0.14, 0.03, ACCENT, { seg: 8, g: 1.2 });
      for (const s of [-1, 1]) b.box(-0.52 + s * 0.14, hipY + 0.66, 0.34, 0.03, 0.06, 0.12, BRASS, { m: MAT.brass });
      core(b, hipY + 0.42, 0.08);
    },
    reaper(b) {
      const hipY = 1.0;
      for (const s of [-1, 1]) leg(b, s * 0.18, hipY, 0.9, 0.1);
      b.box(0, hipY, 0, 0.44, 0.24, 0.32, DARK, { m: MAT.metal });
      b.tube([0, hipY + 0.08, 0], [0, hipY + 0.66, 0], 0.24, 0.30, STEEL, { sides: 10, m: MAT.metal });
      b.box(0, hipY + 0.4, 0.14, 0.34, 0.5, 0.12, DARK, { m: MAT.metal });
      for (let i = 0; i < 6; i++) b.box(-0.12 + i * 0.05, hipY + 0.2 + i * 0.06, 0.2, 0.04, 0.04, 0.03, BRASS, { m: MAT.brass });
      b.ball(0.32, hipY + 0.55, 0.02, 0.16, 0.16, 0.16, DARK, { seg: 9, m: MAT.metal });
      b.ball(0, hipY + 0.86, 0, 0.15, 0.16, 0.15, STEEL, { seg: 9, m: MAT.metal });
      b.box(0, hipY + 0.88, 0.14, 0.2, 0.06, 0.05, ACCENT, { g: 1.2 });
      b.tube([0.0, hipY + 0.96, -0.02], [0.0, hipY + 1.06, -0.06], 0.012, 0.008, BRASS, { sides: 4, m: MAT.brass });
      b.tube([0.3, hipY + 0.55, 0], [0.66, hipY + 0.5, 0.05], 0.09, 0.09, STEEL, { sides: 8, m: MAT.metal });
      b.box(0.66, hipY + 0.5, 0.05, 0.2, 0.22, 0.24, DARK, { m: MAT.metal });
      for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; b.tube([0.66 + Math.cos(a) * 0.06, hipY + 0.5 + Math.sin(a) * 0.06, 0.16], [0.66 + Math.cos(a) * 0.06, hipY + 0.5 + Math.sin(a) * 0.06, 0.62], 0.02, 0.02, STEEL, { sides: 5, m: MAT.metal }); }
      b.tube([0.66, hipY + 0.5, 0.1], [0.66, hipY + 0.5, 0.2], 0.11, 0.11, BRASS, { sides: 10, m: MAT.brass });
      b.ball(0.66, hipY + 0.5, 0.62, 0.06, 0.06, 0.06, ACCENT, { seg: 6, g: 1.0 });
      b.tube([-0.3, hipY + 0.55, 0], [0.5, hipY + 0.45, 0.02], 0.07, 0.06, STEEL, { sides: 6, m: MAT.metal });
      core(b, hipY + 0.34, 0.07);
    },
    surgeon(b) {
      const hipY = 1.0;
      for (const s of [-1, 1]) leg(b, s * 0.16, hipY, 0.9, 0.085);
      b.box(0, hipY, 0, 0.4, 0.22, 0.28, [0.7, 0.68, 0.6], { m: MAT.metal });
      b.tube([0, hipY + 0.06, 0], [0, hipY + 0.6, 0], 0.2, 0.24, [0.78, 0.76, 0.7], { sides: 10, m: MAT.metal });
      b.box(0, hipY + 0.3, 0.16, 0.3, 0.55, 0.06, [0.86, 0.84, 0.8], { m: MAT.stone });
      b.box(0, hipY + 0.32, 0.2, 0.1, 0.03, 0.02, ACCENT, { g: 0.8 });
      b.box(0, hipY + 0.32, 0.2, 0.03, 0.1, 0.02, ACCENT, { g: 0.8 });
      b.ball(0, hipY + 0.82, 0, 0.14, 0.15, 0.14, [0.82, 0.8, 0.74], { seg: 9, m: MAT.stone });
      b.ball(0.0, hipY + 0.84, 0.12, 0.05, 0.05, 0.04, ACCENT, { seg: 6, g: 1.3 });
      b.box(0, hipY + 0.4, -0.22, 0.34, 0.5, 0.22, DARK, { m: MAT.metal });
      for (let i = 0; i < 3; i++) b.tube([-0.1 + i * 0.1, hipY + 0.18, -0.24], [-0.1 + i * 0.1, hipY + 0.62, -0.24], 0.045, 0.045, ACCENT, { sides: 7, g: 0.7 });
      b.ring(0, hipY + 0.42, -0.34, 0.12, 0.02, BRASS, 'z', { segs: 10, sides: 4, m: MAT.brass });
      b.tube([0.28, hipY + 0.55, 0], [0.5, hipY + 0.62, 0.28], 0.06, 0.05, [0.8, 0.78, 0.72], { sides: 6, m: MAT.metal });
      b.ball(0.5, hipY + 0.62, 0.32, 0.07, 0.07, 0.05, ACCENT, { seg: 7, g: 1.4 });
      b.tube([-0.28, hipY + 0.55, 0], [-0.36, hipY + 0.2, 0.1], 0.055, 0.05, [0.8, 0.78, 0.72], { sides: 6, m: MAT.metal });
      core(b, hipY + 0.36, 0.06);
    },
    siege(b) {
      const hipY = 1.1;
      for (const s of [-1, 1]) leg(b, s * 0.3, hipY, 0.95, 0.15);
      b.box(0, hipY, 0, 0.75, 0.32, 0.5, DARK, { m: MAT.metal });
      b.tube([0, hipY + 0.06, 0], [0, hipY + 0.72, 0], 0.4, 0.5, STEEL, { sides: 12, m: MAT.metal });
      for (const s of [-1, 1]) b.ball(s * 0.5, hipY + 0.7, 0, 0.22, 0.2, 0.24, STEEL, { seg: 9, m: MAT.metal });
      b.ball(0, hipY + 0.9, 0, 0.2, 0.18, 0.2, STEEL, { seg: 9, m: MAT.metal });
      b.box(0, hipY + 0.92, 0.16, 0.28, 0.08, 0.06, ACCENT, { g: 1.0 });
      b.box(0.0, hipY + 0.72, -0.1, 0.36, 0.34, 0.4, DARK, { m: MAT.metal });
      b.tube([0.0, hipY + 0.78, 0.05], [0.0, hipY + 0.86, 1.15], 0.16, 0.11, STEEL, { sides: 10, m: MAT.metal });
      b.tube([0.0, hipY + 0.86, 1.0], [0.0, hipY + 0.87, 1.16], 0.15, 0.15, BRASS, { sides: 10, m: MAT.brass });
      b.ball(0.0, hipY + 0.87, 1.17, 0.1, 0.1, 0.05, ACCENT, { seg: 8, g: 1.1 });
      for (let i = 0; i < 3; i++) b.ring(0, hipY + 0.8, 0.25 + i * 0.22, 0.18 - i * 0.02, 0.025, BRASS, 'z', { segs: 10, sides: 4, m: MAT.brass });
      for (const s of [-1, 1]) b.tube([s * 0.3, hipY - 0.4, -0.1], [s * 0.5, 0.1, -0.2], 0.06, 0.04, BRASS, { sides: 6, m: MAT.brass });
      core(b, hipY + 0.42, 0.1);
    },
  };
  const cache = {};
  V.EliteModels = {
    build(r, cls) {
      if (cache[cls] && cache[cls]._r === r) return cache[cls].mesh;
      const fn = BUILD[cls]; if (!fn) return null;
      const b = new V.MeshBatch(); fn(b);
      const mesh = b.finish(r)[0];
      cache[cls] = { _r: r, mesh };
      return mesh;
    },
    dispose() { for (const k in cache) delete cache[k]; },
    has(cls) { return !!BUILD[cls]; },
  };
})();
