// visuals/buildings.js — procedural multi-storey buildings: four archetypes (tenement, art-deco,
// industrial warehouse, brownstone) with fire escapes, balconies, cornices, shopfronts, awnings,
// water tanks, antennas, rooftop billboards and varied lit windows.
// Every building is baked into two merged meshes (full detail + simplified), so a building costs
// 2-4 draw calls instead of hundreds.
(function () {
  'use strict';
  const V = window.CAVisuals;
  const PI = Math.PI, MAT = V.MAT;
  const IRON = [0.06, 0.058, 0.07], FRAME = [0.045, 0.04, 0.045], GOLD = [0.92, 0.66, 0.24];

  const STYLE = {
    tenement: { spacing: 3.0, ww: 1.2, wh: 1.75, fh: 3.2, base: 4.4 },
    artdeco: { spacing: 2.6, ww: 0.95, wh: 2.15, fh: 3.4, base: 4.6 },
    industrial: { spacing: 4.0, ww: 2.5, wh: 2.2, fh: 3.8, base: 4.6 },
    brownstone: { spacing: 3.1, ww: 1.3, wh: 1.9, fh: 3.4, base: 4.0 },
  };
  const ARCH = ['tenement', 'artdeco', 'industrial', 'brownstone'];

  function pickArch(rnd, w) {
    let r = rnd() * (w[0] + w[1] + w[2] + w[3]);
    for (let i = 0; i < 4; i++) { r -= w[i]; if (r <= 0) return ARCH[i]; }
    return 'tenement';
  }

  function build(mgr) {
    const game = mgr.game, cfg = mgr.cfg, out = [];
    for (const bd of game.buildings) {
      const rnd = V.rng(Math.floor((bd.z + 300) * 31) * 2 + (bd.side > 0 ? 1 : 0) + cfg.seed * 1009);
      out.push(gen(mgr, bd, pickArch(rnd, cfg.archW), rnd));
    }
    return out;
  }

  function gen(mgr, bd, arch, rnd) {
    const r = mgr.r, cfg = mgr.cfg, side = bd.side, W = bd.w, D = bd.d, S = STYLE[arch];
    let H = bd.h;
    if (arch === 'brownstone') H = 13.6 + Math.floor(rnd() * 3) * 3.4;
    else if (arch === 'artdeco') H = bd.h + 8 + rnd() * 10;
    else if (arch === 'industrial') H = bd.h * 0.85 + 2;
    const yaw = side < 0 ? PI / 2 : -PI / 2, ox = side * (bd.quarter ? (V.Cellars?.end ?? V.Quarters.back) : bd.court ? 23.8 : 13.8), fs = Math.sin(yaw), fc = Math.cos(yaw);
    const toWorld = (u, y, zl) => [ox + fs * zl + fc * u, y, bd.z - fs * u + fc * zl];

    const tiers = arch === 'artdeco'
      ? [{ y0: 0, y1: H * 0.58, off: 0, half: D / 2 }, { y0: H * 0.58, y1: H * 0.82, off: 1.4, half: D / 2 - 1.2 }, { y0: H * 0.82, y1: H, off: 2.8, half: D / 2 - 2.4 }]
      : [{ y0: 0, y1: H, off: 0, half: D / 2 }];

    const brick = bd.col;
    const body = arch === 'artdeco' ? V.mix(brick, [0.5, 0.45, 0.42], 0.55) : arch === 'industrial' ? V.mul(brick, 0.82) : brick;
    const stone = V.mul([0.36, 0.33, 0.34], 0.85 + rnd() * 0.3);

    const hi = new V.MeshBatch(), mi = new V.MeshBatch();
    [hi, mi].forEach(b => b.setFrame(ox, 0, bd.z, yaw));
    const both = fn => { fn(hi); fn(mi); };
    const signs = [];
    const bodyTiers = tiers.map(t => ({ x: 0, y: (t.y0 + t.y1) / 2, z: bd.z, sx: W - t.off, sy: t.y1 - t.y0, sz: t.half * 2, col: body }));
    bodyTiers.forEach((bt, i) => { bt.x = ox + side * (W + tiers[i].off) / 2; });

    // ------------------------------------------------------------ facade per tier
    tiers.forEach((t, ti) => {
      const half = t.half, z0 = -t.off, baseH = ti === 0 ? S.base : 0.7;
      const floors = Math.max(1, Math.floor((t.y1 - t.y0 - baseH - 0.8) / S.fh));
      const cols = Math.max(2, Math.round((half * 2) / S.spacing)), sp = (half * 2) / cols;
      for (let f = 0; f < floors; f++) {
        const yb = t.y0 + baseH + f * S.fh + (S.fh - S.wh) / 2;
        for (let c = 0; c < cols; c++) windowAt(hi, mi, -half + sp * (c + 0.5), yb, z0, S, rnd, cfg, arch, stone);
      }
      // cornice (merged in both LODs) + extra mouldings
      both(b => b.box(0, t.y1 - 0.18, z0 + 0.25, half * 2 + 0.5, 0.36, 0.5, stone, { m: MAT.stone }));
      hi.box(0, t.y1 + 0.1, z0 + 0.45, half * 2 + 0.9, 0.2, 0.9, V.mul(stone, 1.15), { m: MAT.stone });
      for (let u = -half + 0.5; u < half; u += 0.95) hi.box(u, t.y1 - 0.52, z0 + 0.12, 0.42, 0.3, 0.26, stone, { m: MAT.stone });
      if (arch !== 'industrial') {
        for (let f = 3; f < floors; f += 3) hi.box(0, t.y0 + baseH + f * S.fh - 0.1, z0 + 0.07, half * 2 + 0.1, 0.22, 0.14, V.mul(stone, 1.1), { m: MAT.stone });
      }
      if (arch === 'artdeco') {
        const len = t.y1 - t.y0 - baseH;
        for (let c = 0; c <= cols; c++) {
          const u = -half + sp * c;
          hi.box(u, t.y0 + baseH + len / 2, z0 + 0.2, 0.34, len, 0.4, stone, { m: MAT.stone });
          hi.box(u, t.y0 + baseH + len / 2, z0 + 0.42, 0.07, len, 0.04, GOLD, { m: MAT.brass, g: 0.25 });
        }
        hi.box(0, t.y1 - 0.9, z0 + 0.3, half * 2, 0.16, 0.12, GOLD, { m: MAT.brass });
      }
    });

    const t0 = tiers[0], half0 = t0.half, tTop = tiers[tiers.length - 1];
    hi.box(0, 0.45, 0.12, half0 * 2 + 0.3, 0.9, 0.26, V.mul(stone, 0.8), { m: MAT.stone });
    mi.box(0, 0.45, 0.12, half0 * 2 + 0.3, 0.9, 0.26, V.mul(stone, 0.8), { m: MAT.stone });

    // Art Deco rounded/chamfered corner columns & arched portal framing (reduces boxy silhouette)
    for (const edgeU of [-half0 + 0.12, half0 - 0.12]) {
      hi.tube([edgeU, 0, 0.08], [edgeU, t0.y1 - 0.2, 0.08], 0.34, 0.30, V.mul(stone, 1.05), { sides: 8, m: MAT.stone });
      hi.tube([edgeU, 0.9, 0.28], [edgeU, t0.y1 - 0.6, 0.28], 0.06, 0.06, GOLD, { sides: 6, m: MAT.brass });
    }
    // Arched stone entryway crown + 1949 vintage poster frame on facade
    const archSteps = 5;
    for (let k = 0; k < archSteps; k++) {
      const a = -PI * 0.42 + (k / (archSteps - 1)) * PI * 0.84;
      const au = Math.sin(a) * 1.45, ay = 3.25 + Math.cos(a) * 0.65;
      hi.box(au, ay, 0.22, 0.62, 0.24, 0.24, V.mul(stone, 1.12), { m: MAT.stone });
    }
    if (rnd() < 0.72) {
      const pu = (rnd() < 0.5 ? -1 : 1) * (half0 * 0.58);
      const pCol = rnd() < 0.5 ? [0.85, 0.28, 0.20] : [0.22, 0.68, 0.76];
      hi.box(pu, 2.2, 0.15, 1.35, 1.85, 0.06, FRAME, { m: MAT.dull });
      hi.box(pu, 2.2, 0.19, 1.18, 1.65, 0.04, pCol, { g: 0.45 });
    }

    // ------------------------------------------------------------ ground floor
    if (arch === 'industrial') dock(hi, mi, half0, rnd, cfg);
    else shopfronts(hi, mi, half0, rnd, cfg, arch, toWorld, signs, stone);
    if (arch === 'brownstone') stoop(hi, half0, rnd, stone);

    // ------------------------------------------------------------ fire escapes / balconies / pipes
    if ((arch === 'tenement' && rnd() < 0.85) || (arch === 'industrial' && rnd() < 0.6) || (arch === 'brownstone' && rnd() < 0.3)) {
      const cols = Math.max(2, Math.round((half0 * 2) / S.spacing)), sp = (half0 * 2) / cols;
      const c0 = 1 + Math.floor(rnd() * Math.max(1, cols - 2));
      fireEscape(hi, -half0 + sp * (c0 + 0.5), sp * 1.9, S.base + 0.3, Math.min(t0.y1, H) - S.fh * 0.4, S.fh, rnd);
    }
    if (arch === 'artdeco' || arch === 'brownstone') {
      const cols = Math.max(2, Math.round((half0 * 2) / S.spacing)), sp = (half0 * 2) / cols;
      const n = Math.max(1, Math.floor((t0.y1 - S.base - 0.8) / S.fh));
      for (let f = 1; f < n; f += 2) if (rnd() < 0.8) balcony(hi, -half0 + sp * (1 + Math.floor(rnd() * (cols - 1)) + 0.5), t0.y0 + S.base + f * S.fh - 0.05, S.ww, stone);
    }
    for (const u of [-half0 + 0.35, half0 - 0.35]) {
      hi.tube([u, 0, 0.2], [u, t0.y1 - 0.3, 0.2], 0.085, 0.085, IRON, { sides: 6, m: MAT.metal });
      for (let y = 2; y < t0.y1; y += 3.4) hi.box(u, y, 0.14, 0.2, 0.1, 0.12, IRON);
    }
    if (arch === 'industrial' || rnd() < 0.3) {
      const y = 2.9;
      hi.tube([-half0 + 0.5, y, 0.26], [half0 - 0.5, y, 0.26], 0.075, 0.075, [0.3, 0.15, 0.1], { sides: 6, m: MAT.rust });
      for (let u = -half0 + 2; u < half0 - 1; u += 3.3) { hi.box(u, y, 0.26, 0.12, 0.3, 0.3, IRON); hi.tube([u, y, 0.26], [u, 0.3, 0.26], 0.06, 0.06, [0.3, 0.15, 0.1], { sides: 5, m: MAT.rust }); }
      hi.tube([half0 * 0.4, y + 0.3, 0.3], [half0 * 0.4, y + 0.3, 0.5], 0.2, 0.2, [0.7, 0.12, 0.1], { sides: 8, m: MAT.metal });
    }

    // ------------------------------------------------------------ roof
    // Playable terraces provide their own fittings and perimeter.
    const terrace=V.Rooftops?.decks.find(d=>d.kind==='roof' && d.side===side &&
      bd.z>=d.zMin && bd.z<=d.zMax && Math.abs(ox)<Math.max(Math.abs(d.xMin),Math.abs(d.xMax)));
    if (!terrace) roof(hi, tTop, tiers, W, D, arch, rnd, stone, H, toWorld, signs, mgr, bd);

    const rec = {
      pos: [bd.x, H / 2, bd.z], radius: Math.hypot(W * 0.5, H * 0.5, D * 0.5) + 6, tiers: bodyTiers, arch, H,
      high: hi.finish(r), mid: mi.finish(r), signs, lowCol: brick, lowBox: { x: bd.x, y: H / 2, z: bd.z, sx: W, sy: H, sz: D },
    };
    return rec;
  }

  // ------------------------------------------------------------ elements
  function windowAt(hi, mi, u, y, z0, S, rnd, cfg, arch, stone) {
    const lit = rnd() < cfg.litFrac + 0.1, ww = S.ww, wh = S.wh;
    let col, g = 0;
    if (lit) {
      const k = rnd(), I = 0.55 + rnd() * 1.0;
      col = k < 0.1 ? [0.3 * I, 0.95 * I, 0.85 * I] : k < 0.14 ? [1.0 * I, 0.34 * I, 0.3 * I] : [1.0 * I, 0.66 * I + 0.05, 0.27 * I];
      g = 1.9;
    } else col = [0.04 + rnd() * 0.03, 0.06 + rnd() * 0.03, 0.11 + rnd() * 0.04];
    const curtain = lit && rnd() < 0.55, cf = 0.2 + rnd() * 0.5, person = lit && rnd() < 0.1;
    for (const b of [hi, mi]) {
      b.box(u, y + wh / 2, z0 + 0.05, ww + 0.22, wh + 0.22, 0.1, FRAME, { m: MAT.dull });
      b.box(u, y + wh / 2, z0 + 0.11, ww, wh, 0.05, col, { g, m: lit ? undefined : MAT.glass });
    }
    hi.box(u, y - 0.06, z0 + 0.17, ww + 0.42, 0.12, 0.3, stone, { m: MAT.stone });
    if (arch !== 'artdeco') hi.box(u, y + wh + 0.16, z0 + 0.12, ww + 0.3, 0.12, 0.2, stone, { m: MAT.stone });
    hi.box(u, y + wh / 2, z0 + 0.15, 0.045, wh, 0.035, FRAME);
    hi.box(u, y + wh * 0.62, z0 + 0.15, ww, 0.04, 0.035, FRAME);
    if (arch === 'industrial') { hi.box(u - ww * 0.25, y + wh / 2, z0 + 0.15, 0.04, wh, 0.035, FRAME); hi.box(u + ww * 0.25, y + wh / 2, z0 + 0.15, 0.04, wh, 0.035, FRAME); }
    if (curtain) hi.box(u, y + wh - (wh * cf) / 2, z0 + 0.138, ww - 0.02, wh * cf, 0.02, [0.2, 0.12, 0.08], { m: MAT.cloth });
    if (person) hi.box(u + (rnd() - 0.5) * ww * 0.4, y + wh * 0.4, z0 + 0.13, 0.32, wh * 0.7, 0.02, [0.03, 0.02, 0.03]);
  }

  function shopfronts(hi, mi, half, rnd, cfg, arch, toWorld, signs, stone) {
    const n = Math.max(1, Math.round((half * 2) / 6.5)), sw = (half * 2) / n;
    const glows = [[1, 0.72, 0.35], [0.4, 0.95, 0.85], [1, 0.45, 0.35], [0.95, 0.9, 0.7]];
    for (let s = 0; s < n; s++) {
      const u0 = -half + sw * (s + 0.5), gcol = glows[Math.floor(rnd() * 4)], I = 0.7 + rnd() * 0.6;
      for (const b of [hi, mi]) {
        b.box(u0 - sw * 0.1, 1.95, 0.08, sw * 0.58, 2.0, 0.05, [gcol[0] * I, gcol[1] * I, gcol[2] * I], { g: 1.9 });
        b.box(u0 + sw * 0.32, 1.5, 0.08, 1.15, 2.5, 0.06, [0.05, 0.04, 0.045]);
      }
      hi.box(u0 + sw * 0.32, 1.7, 0.1, 0.8, 1.8, 0.03, [gcol[0] * 0.8, gcol[1] * 0.8, gcol[2] * 0.8], { g: 1.4 });
      for (const k of [-0.2, 0.2]) hi.box(u0 - sw * 0.1 + k * sw * 0.58, 1.95, 0.12, 0.05, 2.0, 0.05, FRAME);
      hi.box(u0 - sw * 0.1, 3.0, 0.12, sw * 0.58, 0.1, 0.05, FRAME);
      hi.box(u0 - sw * 0.1, 0.9, 0.12, sw * 0.62, 0.18, 0.16, stone, { m: MAT.stone });
      // striped awning
      const stripes = 5, ac = cfg.awn, aw = sw * 0.92;
      for (let k = 0; k < stripes; k++) {
        const col = k % 2 ? ac[0] : ac[1], fabric = { m: MAT.cloth, two: true };
        const x = u0 - aw / 2 + k * aw / stripes, w = aw / stripes;
        // Quarter ellipse over the shop window, with a scalloped valance.
        const canopy = (u, angle) => [u, 3.29 + .55*Math.cos(angle), .04 + 1.46*Math.sin(angle)];
        const hem = t => [x + w*t, 3.2 - .18*Math.sin(t*PI), 1.5];
        for (let j = 0; j < 6; j++) {
          const a = j * PI/12, b = (j+1) * PI/12;
          hi.quad(canopy(x,a), canopy(x,b), canopy(x+w,b), canopy(x+w,a), col, fabric);
          hi.quad(hem(j/6), hem((j+1)/6), [x+w*(j+1)/6,3.29,1.5], [x+w*j/6,3.29,1.5], col, fabric);
        }
      }
      mi.box(u0, 3.55, 0.78, aw, 0.05, 1.56, ac[0], { rot: [0.3, 0, 0], m: MAT.cloth });
      if (rnd() < 0.5) {  // vertical blade sign on a bracket
        const slot = Math.floor(rnd() * 8), uu = u0 + (rnd() < 0.5 ? -1 : 1) * sw * 0.4;
        hi.box(uu, 5.9, 0.62, 0.08, 0.08, 1.24, IRON, { m: MAT.metal });
        hi.box(uu, 4.2, 0.95, 0.05, 0.05, 0.05, IRON);
        const p = toWorld(uu, 4.0, 0.9);
        signs.push({ pos: p, scale: [0.95, 3.8, 0.14], rect: V.SignAtlas.tallRect(slot), tint: [0.1, 0.1, 0.12, 1], z: p[2] });
        p[1] = 4.0;
      }
    }
  }

  function dock(hi, mi, half, rnd, cfg) {
    const n = Math.max(1, Math.floor(half * 2 / 7)), sw = (half * 2) / n;
    for (let s = 0; s < n; s++) {
      const u0 = -half + sw * (s + 0.5);
      for (const b of [hi, mi]) {
        b.box(u0, 1.9, 0.08, sw * 0.62, 3.6, 0.1, [0.07, 0.065, 0.07], { m: MAT.metal });
        b.box(u0, 3.9, 0.9, sw * 0.7, 0.18, 1.8, [0.1, 0.09, 0.11], { m: MAT.metal });
      }
      for (let k = 0; k < 6; k++) hi.box(u0, 0.3 + k * 0.6, 0.15, sw * 0.62, 0.05, 0.05, [0.12, 0.11, 0.13], { m: MAT.metal });
      hi.box(u0, 3.2, 1.6, 0.3, 0.3, 0.3, [1.7, 1.05, 0.4], { g: 1.9 });
      hi.tube([u0, 3.8, 1.6], [u0, 3.35, 1.6], 0.03, 0.03, IRON, { sides: 3 });
      hi.box(u0 - sw * 0.38, 0.7, 0.6, 0.9, 1.3, 0.9, [0.22, 0.15, 0.09], { m: MAT.wood });    // crates
      hi.box(u0 + sw * 0.4, 0.45, 0.7, 0.8, 0.9, 0.8, [0.2, 0.13, 0.08], { m: MAT.wood });
    }
  }

  function stoop(hi, half, rnd, stone) {
    const u0 = (rnd() - 0.5) * half;
    for (let k = 0; k < 5; k++) hi.box(u0, 0.2 + k * 0.28, 2.4 - k * 0.45, 2.2, 0.3, 0.5, stone, { m: MAT.stone });
    for (const s of [-1.15, 1.15]) { hi.box(u0 + s, 0.9, 1.6, 0.14, 1.2, 2.4, stone, { m: MAT.stone }); hi.ball(u0 + s, 1.6, 2.7, 0.18, 0.18, 0.18, [1.7, 1.1, 0.4], { g: 1.9, seg: 5 }); }
    hi.box(u0, 2.9, 0.16, 1.5, 2.1, 0.12, [0.16, 0.06, 0.05], { m: MAT.wood });
  }

  function fireEscape(hi, u0, wF, y0, y1, fh, rnd) {
    const RU = [0.2, 0.1, 0.06], depth = 1.15;
    let dir = 1;
    for (let y = y0; y + fh * 0.5 <= y1; y += fh) {
      const py = y + 0.3, mat = rnd() < 0.2 ? RU : IRON;
      hi.box(u0, py, depth / 2 + 0.05, wF, 0.07, depth, mat, { m: MAT.metal });
      hi.box(u0, py - 0.08, depth / 2 + 0.05, wF, 0.05, depth, [0.03, 0.03, 0.04]);
      hi.box(u0, py + 0.98, depth + 0.05, wF, 0.045, 0.045, IRON);
      hi.box(u0, py + 0.5, depth + 0.05, wF, 0.035, 0.035, IRON);
      for (const s of [-1, 1]) hi.box(u0 + s * wF / 2, py + 0.98, depth / 2 + 0.05, 0.045, 0.045, depth, IRON);
      for (let k = 0; k <= 5; k++) hi.box(u0 - wF / 2 + (k * wF) / 5, py + 0.5, depth + 0.05, 0.04, 1.0, 0.04, IRON);
      if (y + fh * 1.5 <= y1 + 0.01) {
        const run = wF - 0.7, ang = Math.atan2(fh, run) * dir, L = Math.hypot(run, fh);
        hi.box(u0, py + fh / 2, depth * 0.5, L, 0.07, 0.6, mat, { rot: [0, 0, ang], m: MAT.metal });
        hi.box(u0, py + fh / 2 + 0.95, depth * 0.78, L, 0.04, 0.04, IRON, { rot: [0, 0, ang] });
        for (let k = 0; k < 7; k++) hi.box(u0 + (k / 6 - 0.5) * run * dir * 0.96, py + fh / 2 + (k / 6 - 0.5) * fh * 0.96, depth * 0.5, 0.04, 0.05, 0.6, [0.02, 0.02, 0.03]);
        dir = -dir;
      }
    }
    // drop ladder
    for (const s of [-0.22, 0.22]) hi.tube([u0 + s, y0 - 0.1, depth - 0.05], [u0 + s - 0.1, 0.4, depth + 0.6], 0.03, 0.03, IRON, { sides: 4 });
    for (let k = 0; k < 6; k++) hi.box(u0 - 0.06, y0 - 0.3 - k * ((y0 - 0.6) / 6), depth + 0.1 + k * 0.1, 0.44, 0.03, 0.03, IRON);
  }

  function balcony(hi, u, y, ww, stone) {
    hi.box(u, y, 0.45, ww * 1.7, 0.12, 0.9, stone, { m: MAT.stone });
    hi.box(u, y + 0.95, 0.88, ww * 1.7, 0.05, 0.05, GOLD, { m: MAT.brass });
    for (let k = 0; k < 8; k++) hi.box(u - ww * 0.85 + (k * ww * 1.7) / 7, y + 0.5, 0.88, 0.035, 0.95, 0.035, GOLD, { m: MAT.brass });
    for (const s of [-1, 1]) hi.box(u + s * ww * 0.85, y + 0.95, 0.45, 0.05, 0.05, 0.9, GOLD, { m: MAT.brass });
    hi.box(u, y + 0.04, 0.9, ww * 1.7, 0.18, 0.06, V.mul(stone, 1.2), { m: MAT.stone });
  }

  function roof(hi, t, tiers, W, D, arch, rnd, stone, H, toWorld, signs, mgr, bd) {
    const y = t.y1, half = t.half, depth = W - t.off, zc = -(W + t.off) / 2;
    hi.box(0, y + 0.35, -t.off - 0.15, half * 2, 0.7, 0.3, stone, { m: MAT.stone });
    for (const s of [-1, 1]) hi.box(s * (half - 0.15), y + 0.35, zc, 0.3, 0.7, depth, stone, { m: MAT.stone });
    const spot = () => [(rnd() - 0.5) * (half * 2 - 4), zc + (rnd() - 0.3) * (depth - 5)];
    const items = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < items; i++) {
      const [u, z] = spot(), k = rnd();
      if (k < 0.3) {          // wooden water tank
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) hi.tube([u + dx, y, z + dz], [u + dx, y + 2.4, z + dz], 0.09, 0.09, IRON, { sides: 4 });
        hi.tube([u, y + 2.4, z], [u, y + 5.1, z], 1.5, 1.5, [0.2, 0.13, 0.08], { sides: 12, m: MAT.wood });
        for (const yy of [3.0, 4.0, 4.9]) hi.tube([u, y + yy, z], [u, y + yy + 0.07, z], 1.55, 1.55, IRON, { sides: 12 });
        hi.tube([u, y + 5.1, z], [u, y + 6.4, z], 1.6, 0.05, [0.16, 0.11, 0.08], { sides: 12, m: MAT.wood });
      } else if (k < 0.55) {  // chimney
        hi.box(u, y + 1.8, z, 1.1, 3.6, 1.1, [0.22, 0.12, 0.1], { m: MAT.stone });
        hi.box(u, y + 3.7, z, 1.4, 0.3, 1.4, stone, { m: MAT.stone });
      } else if (k < 0.75) {  // vents
        hi.tube([u, y, z], [u, y + 1.4, z], 0.28, 0.28, [0.25, 0.25, 0.28], { sides: 8, m: MAT.metal });
        hi.tube([u, y + 1.4, z], [u, y + 1.9, z], 0.55, 0.05, [0.22, 0.22, 0.25], { sides: 8, m: MAT.metal });
      } else {                // antenna with beacon
        hi.tube([u, y, z], [u, y + 7.5, z], 0.06, 0.03, IRON, { sides: 4 });
        for (const yy of [4, 5.5, 6.8]) hi.box(u, y + yy, z, 1.4 - (yy - 4) * 0.25, 0.04, 0.04, IRON);
        hi.ball(u, y + 7.6, z, 0.18, 0.18, 0.18, [1.7, 0.18, 0.14], { seg: 4, g: 1.95 });
      }
    }
    hi.box(-half * 0.4, y + 0.55, zc, 2.0, 1.1, 1.4, [0.2, 0.2, 0.22], { m: MAT.metal });   // AC unit
    const top = tiers[tiers.length - 1] === t;
    if (arch === 'artdeco' && top) {
      hi.box(0, y + 1.3, zc, half * 1.3, 2.6, depth * 0.62, V.mul(stone, 1.1), { m: MAT.stone });
      hi.box(0, y + 3.2, zc, half * 0.8, 1.6, depth * 0.4, V.mul(stone, 1.2), { m: MAT.stone });
      hi.tube([0, y + 4, zc], [0, y + 15, zc], 0.55, 0.04, GOLD, { sides: 6, m: MAT.brass });
      for (const s of [-1, 1]) hi.box(s * half * 0.62, y + 3.2, zc, 0.5, 5.5, 0.5, GOLD, { m: MAT.brass });
      hi.ball(0, y + 15.4, zc, 0.35, 0.35, 0.35, [1.7, 0.2, 0.15], { seg: 5, g: 1.95 });
      for (const s of [-1, 1]) hi.box(s * half * 0.62, y + 0.7, zc + depth * 0.3, 0.6, 0.5, 0.4, [0.5, 1.5, 1.4], { g: 1.6 });
    }
    if (arch === 'industrial') {
      hi.tube([half * 0.6, y, zc - 2], [half * 0.6, y + 9, zc - 2], 0.9, 0.7, [0.18, 0.1, 0.09], { sides: 10, m: MAT.stone });
      hi.ball(half * 0.6, y + 9.2, zc - 2, 0.25, 0.25, 0.25, [1.7, 0.18, 0.14], { seg: 4, g: 1.95 });
    }
    if (arch === 'brownstone') {   // mansard roof
      hi.box(0, y + 1.1, -t.off - 0.9, half * 2 - 0.5, 0.2, 2.3, [0.1, 0.1, 0.13], { rot: [0.78, 0, 0], m: MAT.stone });
    }
    // rooftop billboard on a steel frame (faces the avenue)
    if (rnd() < 0.3 && arch !== 'brownstone') {
      const zz = zc, slot = rnd() < 0.5 ? 7 : Math.floor(rnd() * 6);
      for (const dz of [-3.0, 3.0]) { hi.tube([0, y, zz + dz], [0, y + 3.4, zz + dz], 0.1, 0.1, IRON, { sides: 5 }); }
      hi.tube([0, y, zz - 3], [0, y + 3, zz + 3], 0.05, 0.05, IRON, { sides: 4 }); hi.tube([0, y, zz + 3], [0, y + 3, zz - 3], 0.05, 0.05, IRON, { sides: 4 });
      const p = toWorld(0, y + 4.4, zz);
      signs.push({ pos: p, scale: [7.4, 1.85, 0.3], rect: V.SignAtlas.wideRect(slot), tint: [0.12, 0.1, 0.1, 1], z: p[2] });
    }
  }

  function draw(r, rec, level) {
    const mt = level === 'low' ? 1 : 11;
    if (level === 'low') {
      for (const t of rec.tiers) r.drawTRS('box', [t.x, t.y, t.z], 0, [t.sx, t.sy, t.sz], t.col, 1);
      return;
    }
    for (const t of rec.tiers) r.drawTRS('box', [t.x, t.y, t.z], 0, [t.sx, t.sy, t.sz], t.col, mt);
    const meshes = level === 'high' ? rec.high : rec.mid;
    for (const m of meshes) r.drawBatchMesh(m, null, null);
  }

  V.Buildings = { build, draw };
})();
