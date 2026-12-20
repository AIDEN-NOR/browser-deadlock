// visuals/characters.js — fully rigged, hierarchical character models.
// Each hero / creep is a set of limb meshes (merged vertex-coloured geometry) posed every frame by
// animations.js, so a hero costs ~17 draw calls and a distant creep only 1.
//   Heroes : Maestro Noir (tall, fedora, brass trombone arm), Sister Sulfur (slender, flared gown,
//            nurse-cap + half mask, glowing syringe-gun), Cobb the Drowning (hulking, crab-shell
//            pauldrons, swinging chains, harpoon-pistol).
//   Creeps : allied brass-and-teal clockwork soldiers (dome helmet + lantern backpack) vs enemy
//            receipt-collectors (top hat, long black tailcoat, glowing red eyes, streaming receipts).
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const MAT = V.MAT, PI = Math.PI;
  const GOLD = [0.92, 0.66, 0.24];
  const POS = [0, 0, 0], SC = [1, 1, 1];
  const TM = new Float32Array(16);
  const ROOT = new Float32Array(16), HIPS = new Float32Array(16), TORSO = new Float32Array(16), HEADM = new Float32Array(16);
  const MA = new Float32Array(16), MB = new Float32Array(16), MC = new Float32Array(16), MD = new Float32Array(16);

  function child(out, parent, x, y, z, rx, ry, rz) {
    POS[0] = x; POS[1] = y; POS[2] = z;
    CursedApple3D.mat4TRS(TM, POS, rx, ry, rz, SC);
    CursedApple3D.mat4Mul(out, parent, TM);
  }

  // hanging cloth panel: hinge at origin, two-segment taper, hem trim strip, double sided
  function panel(b, yaw, w0, w1, len, col, curve, hem) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (u, y, z) => [c * u + s * z, -y, -s * u + c * z];
    const rows = [[0, w0, 0], [len * 0.5, (w0 + w1) / 2, curve * 0.5], [len - 0.05, w1 * 0.99, curve], [len, w1, curve * 1.05]];
    for (let i = 0; i < 3; i++) {
      const a = rows[i], d = rows[i + 1], cc = i === 2 ? (hem || col) : col;
      b.quad(P(-a[1] / 2, a[0], a[2]), P(a[1] / 2, a[0], a[2]), P(d[1] / 2, d[0], d[2]), P(-d[1] / 2, d[0], d[2]), cc, { two: true, m: MAT.cloth, g: i === 2 && hem && hem.g ? hem.g : 0 });
    }
  }

  // --------------------------------------------------------------------------- parametric humanoid
  function humanoid(o) {
    const wm = o.wm || 1, cw = o.cw || 1, hs = o.hs || 1, D = o.D;
    const P = {};
    P.pelvis = b => {
      b.box(0, 0, 0, 0.3 * cw, 0.2, 0.2 * (o.dep || 1), o.trouser, { m: MAT.cloth });
      for (const s of [-1, 1]) b.ball(s * 0.11 * cw, 0, 0, 0.095 * wm, 0.11, 0.11, o.trouser, { seg: 6 });
      b.box(0, 0.095, 0, 0.33 * cw, 0.045, 0.215 * (o.dep || 1), o.belt || [0.05, 0.04, 0.04], { m: MAT.leather });
      b.box(0, 0.095, 0.11 * (o.dep || 1), 0.065, 0.05, 0.02, o.buckle || GOLD, { m: MAT.brass });
    };
    P.torso = b => {
      // Tailored V-tapered coat torso (cinched waist -> broad tailored chest/shoulders)
      b.tube([0, 0.04, 0], [0, 0.34, 0], 0.132 * wm, 0.158 * wm, o.vest, { sides: 12, su: 1.12 * cw, sv: 0.78, m: MAT.cloth });
      b.tube([0, 0.32, 0], [0, 0.61, 0], 0.158 * wm, 0.195 * wm, o.coat, { sides: 12, su: 1.24 * cw, sv: 0.76, m: MAT.cloth });
      // Smooth sculpted shoulder yoke & draped upper-back capelet (replaces blocky box + protruding balls)
      b.tube([0, 0.56, -0.01], [0, 0.635, -0.01], 0.205 * wm, 0.145 * wm, V.mul(o.coat, 0.92), { sides: 12, su: 1.28 * cw, sv: 0.72, m: MAT.cloth });
      for (const s of [-1, 1]) {
        b.ball(s * 0.195 * wm * cw, 0.575, 0, 0.082 * wm, 0.068 * wm, 0.088 * wm, o.coat, { seg: 8, m: MAT.cloth });
      }
      // High upturned 1949 noir coat collar wrapping around the nape
      b.tube([0, 0.59, -0.01], [0, 0.71, -0.025], 0.105 * wm, 0.122 * wm, V.mul(o.coat, 0.78), { sides: 10, su: 1.08, sv: 0.92, m: MAT.cloth });
      b.tube([0, 0.58, 0.01], [0, 0.65, 0.01], 0.082 * wm, 0.068 * wm, o.collar || o.coat, { sides: 8, m: MAT.cloth });
      // Tailored waist cinch strap across the back
      b.tube([0, 0.11, 0], [0, 0.16, 0], 0.142 * wm, 0.144 * wm, o.belt || [0.05, 0.04, 0.04], { sides: 12, su: 1.14 * cw, sv: 0.80, m: MAT.leather });
      if (o.torsoDeco) o.torsoDeco(b);
    };
    P.head = b => {
      b.tube([0, -0.08, 0], [0, 0.06, 0], 0.054 * wm, 0.048 * wm, o.skin, { sides: 8, m: MAT.skin });
      b.ball(0, 0.145, 0, 0.105 * hs, 0.122 * hs, 0.112 * hs, o.skin, { seg: 10, m: MAT.skin });
      // Sculpted dark hair / shadow cap covering the back of the head so it never reads as a bare sphere from behind
      b.ball(0, 0.16, -0.028 * hs, 0.106 * hs, 0.118 * hs, 0.104 * hs, o.hair || [0.05, 0.045, 0.055], { seg: 10, m: MAT.cloth });
      b.box(0, 0.14, 0.108 * hs, 0.025, 0.045, 0.03, o.skin, { m: MAT.skin });
      for (const s of [-1, 1]) b.ball(s * 0.1 * hs, 0.15, 0, 0.02, 0.035, 0.02, o.skin, { seg: 4, m: MAT.skin });
      if (o.headDeco) o.headDeco(b);
    };
    const arm = (side, isRight) => ({
      up: b => {
        b.tube([0, 0, 0], [0, -0.3, 0], 0.062 * wm, 0.052 * wm, o.coat, { sides: 8, m: MAT.cloth });
        b.ball(0, -0.3, 0, 0.054 * wm, 0.054 * wm, 0.054 * wm, o.coat, { seg: 6, m: MAT.cloth });
        b.ball(0, 0, 0, 0.072 * wm, 0.07 * wm, 0.072 * wm, o.coat, { seg: 6, m: MAT.cloth });
        if (o.armDeco) o.armDeco(b, isRight);
      },
      low: b => {
        if (!isRight && o.leftFore) { o.leftFore(b); return; }
        b.tube([0, 0, 0], [0, -0.26, 0], 0.05 * wm, 0.04 * wm, o.coat, { sides: 8, m: MAT.cloth });
        b.tube([0, -0.2, 0], [0, -0.275, 0], 0.047 * wm, 0.047 * wm, o.cuff || o.coat, { sides: 8, m: MAT.cloth });
        b.ball(0, -0.31, 0, 0.042 * wm, 0.055 * wm, 0.046 * wm, o.glove || o.skin, { seg: 6, m: MAT.skin });
        b.box(0, -0.345, 0.028, 0.05 * wm, 0.05, 0.07 * wm, o.glove || o.skin, { m: MAT.skin });
        if (isRight) V.Weapons.build(b, o.weapon);
        else if (o.leftItem) V.Weapons.build(b, o.leftItem);
      },
    });
    const R = arm(-1, true), L = arm(1, false);
    P.armUR = R.up; P.armLR = R.low; P.armUL = L.up; P.armLL = L.low;
    P.thigh = b => {
      b.tube([0, 0, 0], [0, -D.thigh, 0], 0.092 * wm, 0.07 * wm, o.trouser, { sides: 8, m: MAT.cloth });
      b.ball(0, -D.thigh, 0, 0.07 * wm, 0.07 * wm, 0.07 * wm, o.trouser, { seg: 6, m: MAT.cloth });
    };
    P.shin = b => {
      b.tube([0, 0, 0], [0, -D.shin, 0], 0.066 * wm, 0.05 * wm, o.trouser, { sides: 8, m: MAT.cloth });
      if (o.bootFn) o.bootFn(b);
      else {
        b.box(0, -D.shin - 0.03, 0.07, 0.095 * wm, 0.075, 0.24, o.boot, { m: MAT.leather });
        b.ball(0, -D.shin - 0.03, 0.17, 0.05 * wm, 0.04, 0.06, o.boot, { seg: 5, m: MAT.leather });
        b.box(0, -D.shin - 0.06, -0.03, 0.09 * wm, 0.04, 0.09, o.boot, { m: MAT.leather });
      }
    };
    return P;
  }

  function makeModel(r, o) {
    const P = humanoid(o);
    const mk = fn => { const b = new V.MeshBatch(); fn(b); return b.finish(r)[0]; };
    const m = { D: o.D, spineBias: o.spineBias || 0, headBias: o.headBias || 0, parts: {}, coat: [], extras: [] };
    ['pelvis', 'torso', 'head', 'armUR', 'armLR', 'armUL', 'armLL', 'thigh', 'shin'].forEach(k => { m.parts[k] = mk(P[k]); });
    m.coat = (o.coat_panels || []).map(p => ({ mesh: mk(p.build), hinge: p.hinge, wx: p.wx, wz: p.wz, rz0: p.rz0 || 0 }));
    m.extras = (o.extras || []).map(e => ({ mesh: mk(e.build), parent: e.parent, off: e.off, kind: e.kind }));
    // far LOD: one merged static body
    const D = o.D;
    m.far = mk(b => {
      b.setFrame(0, D.hipY, 0, 0); P.pelvis(b); P.torso(b);
      b.setFrame(0, D.hipY + D.neckY, 0, 0); P.head(b);
      for (const s of [-1, 1]) {
        b.setFrame(s * D.hipX, D.hipY, 0, 0); P.thigh(b);
        b.setFrame(s * D.hipX, D.hipY - D.thigh, 0, 0); P.shin(b);
        b.setFrame(s * D.shoulderX, D.hipY + D.shoulderY, 0.12, 0); b.tube([0, 0, 0], [0, -0.3, 0.05], 0.06 * (o.wm || 1), 0.05 * (o.wm || 1), o.coat, { sides: 6 }); b.tube([0, -0.3, 0.05], [0, -0.55, 0.12], 0.05 * (o.wm || 1), 0.04 * (o.wm || 1), o.coat, { sides: 6 });
      }
      b.setFrame(0, D.hipY, 0, 0);
      (o.coat_panels || []).forEach(p => { b.setFrame(p.hinge[0], D.hipY + p.hinge[1], p.hinge[2], 0); p.build(b); });
      b.clearFrame();
    });
    return m;
  }

  // --------------------------------------------------------------------------- hero definitions
  function heroOptions(id, hd) {
    const coat = V.mul(hd.coatColor, 1.45), acc = hd.accentColor;
    if (id === 'sister_sulfur') {
      const gown = [0.34, 0.35, 0.39], glove = [0.74, 0.7, 0.6];
      return {
        D: { hipY: 1.07, hipX: 0.105, thigh: 0.5, shin: 0.5, shoulderY: 0.6, shoulderX: 0.19, upper: 0.3, fore: 0.28, neckY: 0.67, scale: 1.04 },
        wm: 0.86, cw: 0.86, coat: gown, vest: [0.2, 0.21, 0.25], trouser: [0.12, 0.12, 0.15], skin: [0.8, 0.76, 0.72], boot: [0.05, 0.04, 0.06],
        glove, cuff: [0.82, 0.8, 0.74], weapon: 'revolver_hypo', belt: [0.1, 0.09, 0.1], collar: [0.85, 0.83, 0.78],
        torsoDeco(b) {
          b.box(0.02, 0.47, 0.12, 0.075, 0.075, 0.016, [0.4, 1.5, 1.3], { g: 0.95 });                // torn monogram
          b.box(-0.02, 0.4, 0.118, 0.05, 0.05, 0.016, [0.4, 1.5, 1.3], { g: 0.95, rot: [0, 0, 0.7] });
          b.tube([-0.17, 0.56, 0.09], [0.14, 0.14, 0.1], 0.02, 0.02, [0.2, 0.1, 0.07], { sides: 5, m: MAT.leather });     // bandolier
          for (let k = 0; k < 5; k++) { const t = 0.15 + k * 0.17; b.tube([-0.17 + 0.31 * t, 0.56 - 0.42 * t, 0.1], [-0.17 + 0.31 * t, 0.5 - 0.42 * t, 0.1], 0.022, 0.022, [0.2, 1.5, 0.9], { sides: 5, g: 0.95 }); }
          // Back-view signature: brass alchemical harness + 3 glowing emerald serum vials on her back!
          b.box(0, 0.42, -0.145, 0.24, 0.04, 0.045, [0.16, 0.12, 0.1], { m: MAT.leather });
          b.box(0, 0.24, -0.14, 0.22, 0.04, 0.045, [0.16, 0.12, 0.1], { m: MAT.leather });
          for (const vx of [-0.075, 0, 0.075]) {
            b.tube([vx, 0.22, -0.165], [vx, 0.45, -0.165], 0.028, 0.028, [0.25, 1.55, 1.15], { sides: 8, g: 0.95 });
            b.tube([vx, 0.45, -0.165], [vx, 0.485, -0.165], 0.032, 0.026, GOLD, { sides: 8, m: MAT.brass });
            b.tube([vx, 0.20, -0.165], [vx, 0.23, -0.165], 0.032, 0.032, GOLD, { sides: 8, m: MAT.brass });
          }
          b.tube([0, 0.60, -0.02], [0, 0.64, -0.02], 0.18, 0.14, [0.85, 0.83, 0.78], { sides: 10, su: 1.25, sv: 0.85, m: MAT.cloth });
        },
        headDeco(b) {
          b.ball(0.042, 0.16, 0.02, 0.066, 0.118, 0.1, [0.9, 0.88, 0.82], { seg: 8, m: MAT.stone });          // porcelain half-mask
          b.ball(-0.045, 0.155, 0.028, 0.06, 0.1, 0.085, [0.62, 0.18, 0.16], { seg: 6 });                     // exposed muscle
          for (let k = 0; k < 4; k++) b.box(-0.045, 0.1 + k * 0.025, 0.105, 0.05, 0.012, 0.01, [0.9, 0.86, 0.78]);
          b.box(0.045, 0.17, 0.108, 0.03, 0.02, 0.012, [0.5, 1.7, 1.5], { g: 0.95 });
          b.box(-0.04, 0.17, 0.108, 0.03, 0.02, 0.012, [0.5, 1.7, 1.5], { g: 0.95 });
          b.ball(0, 0.18, -0.105, 0.072, 0.068, 0.068, [0.07, 0.05, 0.06], { seg: 6, m: MAT.cloth });          // hair bun
          b.box(0, 0.265, -0.02, 0.21, 0.065, 0.18, [0.86, 0.84, 0.78], { rot: [-0.15, 0, 0.06], m: MAT.cloth });  // torn nurse cap
          // Flowing white-ash nurse veil draped cleanly down the back of her head
          panel(b, 0, 0.19, 0.28, 0.34, [0.76, 0.75, 0.72], -0.14, [0.3, 1.15, 0.95]);
          b.box(0.005, 0.295, 0.065, 0.04, 0.04, 0.012, [1.4, 0.2, 0.18], { g: 0.5 });
        },
        bootFn(b) {
          b.box(0, -0.52, 0.06, 0.08, 0.07, 0.22, [0.05, 0.04, 0.06], { m: MAT.leather });
          b.box(0, -0.565, -0.03, 0.05, 0.08, 0.05, [0.05, 0.04, 0.06], { m: MAT.leather });
          b.ball(0, -0.52, 0.16, 0.04, 0.035, 0.05, [0.05, 0.04, 0.06], { seg: 5 });
        },
        coat_panels: [
          { hinge: [0, 0.06, 0.1], wx: 0.35, wz: 0, build: b => panel(b, 0, 0.26, 0.5, 1.0, gown, 0.1, [0.15, 0.15, 0.18]) },
          { hinge: [0, 0.06, -0.1], wx: 1.0, wz: 0, build: b => panel(b, 0, 0.28, 0.54, 1.02, gown, -0.1, [0.15, 0.15, 0.18]) },
          { hinge: [0.15, 0.06, 0], wx: 0.7, wz: 1, rz0: 0.1, build: b => panel(b, PI / 2, 0.22, 0.46, 0.98, V.mul(gown, 0.92), 0.08, [0.15, 0.15, 0.18]) },
          { hinge: [-0.15, 0.06, 0], wx: 0.7, wz: -1, rz0: -0.1, build: b => panel(b, -PI / 2, 0.22, 0.46, 0.98, V.mul(gown, 0.92), 0.08, [0.15, 0.15, 0.18]) },
        ],
        extras: [{
          parent: 'torso', off: [0, 0.6, -0.12], kind: 'cape',
          build: b => { panel(b, 0, 0.34, 0.62, 0.9, [0.2, 0.21, 0.24], -0.04, [0.2, 1.1, 0.9]); b.box(0, -0.02, 0.0, 0.4, 0.05, 0.08, [0.2, 0.21, 0.24], { m: MAT.cloth }); },
        }],
      };
    }
    if (id === 'cobb_the_drowning') {
      const sweater = [0.1, 0.2, 0.27], rust = [0.34, 0.24, 0.17];
      const chain = (b) => { for (let k = 0; k < 8; k++) b.box(0, -k * 0.075, 0, k % 2 ? 0.014 : 0.05, 0.075, k % 2 ? 0.05 : 0.014, [0.36, 0.28, 0.22], { m: MAT.rust }); b.tube([0, -0.6, 0], [0, -0.78, 0], 0.07, 0.0, [0.42, 0.42, 0.48], { sides: 5, m: MAT.metal }); };
      return {
        D: { hipY: 1.07, hipX: 0.15, thigh: 0.5, shin: 0.5, shoulderY: 0.64, shoulderX: 0.3, upper: 0.32, fore: 0.3, neckY: 0.7, scale: 1.14 },
        wm: 1.3, cw: 1.32, dep: 1.25, hs: 0.86, coat: sweater, vest: [0.09, 0.16, 0.2], trouser: [0.1, 0.12, 0.15], skin: [0.2, 0.42, 0.46], boot: [0.18, 0.13, 0.1],
        glove: [0.2, 0.42, 0.46], cuff: rust, weapon: 'revolver_harpoon', belt: [0.2, 0.14, 0.1], buckle: [0.5, 0.45, 0.4], collar: sweater, spineBias: 0.05,
        torsoDeco(b) {
          b.ball(0, 0.3, 0.17, 0.11, 0.13, 0.04, [0.3, 1.3, 1.3], { g: 0.9, seg: 6 });                     // tidal window in the belly
          for (let k = 0; k < 5; k++) b.ball(Math.sin(k * 2.4) * 0.05, 0.3 + Math.cos(k * 1.9) * 0.06, 0.2, 0.016, 0.016, 0.01, [1.7, 1.4, 0.5], { g: 0.9, seg: 4 });
          for (const s of [-1, 1]) {                                                                           // crab-shell pauldrons
            b.ball(s * 0.3, 0.66, 0, 0.19, 0.09, 0.18, [0.62, 0.34, 0.24], { seg: 8, m: MAT.stone, rot: [0, 0, s * -0.3] });
            for (let k = 0; k < 4; k++) b.box(s * (0.2 + k * 0.05), 0.72 - k * 0.012, 0.0, 0.03, 0.04, 0.3 - k * 0.04, [0.78, 0.5, 0.36], { m: MAT.stone, rot: [0, 0, s * -0.3] });
            b.ball(s * 0.3, 0.78, 0.06, 0.03, 0.03, 0.03, [0.88, 0.86, 0.78], { seg: 4 });
          }
          for (const dz of [0.19, -0.19]) { for (let k = 0; k < 9; k++) { const t = k / 8; b.box(-0.22 + 0.44 * t, 0.58 - 0.45 * t * (dz > 0 ? 1 : 1), dz, 0.05, 0.05, 0.03, [0.36, 0.28, 0.22], { rot: [0, 0, k % 2 ? 0.6 : -0.6], m: MAT.rust }); } }
          // Back-view signature: deep-sea brass diving cylinder + glowing cyan pressure gauge + copper hoses!
          b.tube([0, 0.18, -0.23], [0, 0.56, -0.23], 0.095, 0.095, [0.52, 0.36, 0.18], { sides: 10, m: MAT.brass });
          b.ball(0, 0.56, -0.23, 0.095, 0.07, 0.095, [0.58, 0.40, 0.20], { seg: 8, m: MAT.brass });
          b.ball(0, 0.18, -0.23, 0.095, 0.06, 0.095, [0.42, 0.28, 0.14], { seg: 8, m: MAT.brass });
          b.ball(0, 0.40, -0.32, 0.055, 0.055, 0.022, [0.25, 1.55, 1.75], { seg: 8, g: 0.95 }); // glowing abyssal gauge
          b.ring(0, 0.40, -0.325, 0.06, 0.012, [0.68, 0.5, 0.24], 'z', { segs: 10, sides: 4, m: MAT.brass });
          for (const s of [-1, 1]) {
            b.tube([s * 0.06, 0.58, -0.22], [s * 0.14, 0.65, -0.05], 0.022, 0.022, [0.22, 0.24, 0.22], { sides: 6, m: MAT.metal });
          }
        },
        headDeco(b) {
          b.ball(0, 0.15, 0.03, 0.098, 0.112, 0.09, [0.84, 0.78, 0.66], { seg: 8, m: MAT.stone });           // shell mask
          for (let k = -2; k <= 2; k++) b.box(k * 0.034, 0.17, 0.108, 0.012, 0.15, 0.014, [0.64, 0.58, 0.46], { m: MAT.stone });
          b.box(-0.04, 0.17, 0.115, 0.04, 0.014, 0.01, [0.3, 1.8, 1.7], { g: 0.95 });
          b.box(0.04, 0.17, 0.115, 0.04, 0.014, 0.01, [0.3, 1.8, 1.7], { g: 0.95 });
          for (let k = 0; k < 5; k++) b.tube([(k - 2) * 0.04, 0.24, -0.02], [(k - 2) * 0.055, 0.14, -0.14], 0.012, 0.006, [0.08, 0.25, 0.14], { sides: 4 });   // seaweed hair
          for (let k = 0; k < 3; k++) b.tube([0.05 + k * 0.03, 0.22 + k * 0.01, 0.05], [0.05 + k * 0.03, 0.26 + k * 0.01, 0.06], 0.014, 0.0, [0.8, 0.78, 0.7], { sides: 4 });
        },
        armDeco(b) { b.tube([0, -0.1, 0], [0, -0.16, 0], 0.08, 0.08, rust, { sides: 8, m: MAT.rust }); },
        bootFn(b) {
          b.box(0, -0.53, 0.08, 0.13, 0.09, 0.3, [0.18, 0.13, 0.1], { m: MAT.leather });
          b.ball(0, -0.53, 0.2, 0.075, 0.05, 0.075, [0.18, 0.13, 0.1], { seg: 5 });
          b.box(0, -0.57, -0.04, 0.12, 0.05, 0.11, [0.1, 0.07, 0.06]);
          b.ring(0, -0.42, 0, 0.1, 0.014, [0.4, 0.34, 0.28], 'y', { segs: 8, sides: 4, m: MAT.rust });
        },
        coat_panels: [
          { hinge: [0, 0.06, -0.14], wx: 1.0, wz: 0, build: b => panel(b, 0, 0.5, 0.62, 0.42, sweater, -0.05, [0.5, 0.3, 0.2]) },
          { hinge: [0, 0.06, 0.15], wx: 0.3, wz: 0, build: b => panel(b, 0, 0.5, 0.58, 0.3, sweater, 0.04, [0.5, 0.3, 0.2]) },
        ],
        extras: [
          { parent: 'hips', off: [0.26, 0.04, 0.08], kind: 'dangle', build: chain },
          { parent: 'hips', off: [-0.26, 0.04, -0.06], kind: 'dangle', build: chain },
          { parent: 'torso', off: [0, 0.62, -0.17], kind: 'cape', build: b => panel(b, 0, 0.5, 0.68, 0.6, [0.07, 0.2, 0.17], -0.03, [0.2, 0.9, 0.7]) },
        ],
      };
    }
    // Maestro Noir (default)
    const sage = [0.17, 0.21, 0.18];
    return {
      D: { hipY: 1.07, hipX: 0.115, thigh: 0.5, shin: 0.5, shoulderY: 0.6, shoulderX: 0.215, upper: 0.3, fore: 0.29, neckY: 0.66, scale: 1.04 },
      wm: 0.95, cw: 0.95, coat: sage, vest: [0.45, 0.1, 0.12], trouser: [0.12, 0.13, 0.17], skin: [0.3, 0.19, 0.13], boot: [0.04, 0.04, 0.05],
      cuff: [0.88, 0.85, 0.78], weapon: 'revolver_brass', collar: [0.9, 0.88, 0.8],
      torsoDeco(b) {
        b.box(0, 0.5, 0.11, 0.1, 0.16, 0.015, [0.88, 0.85, 0.78], { m: MAT.cloth });                 // shirt
        for (const s of [-1, 1]) b.box(s * 0.07, 0.46, 0.115, 0.045, 0.27, 0.016, V.mul(sage, 1.5), { rot: [0, 0, -s * 0.2], m: MAT.cloth });   // lapels
        b.box(-0.04, 0.57, 0.12, 0.055, 0.04, 0.02, [1.7, 1.0, 0.3], { g: 0.8 });                      // glowing bow-tie
        b.box(0.04, 0.57, 0.12, 0.055, 0.04, 0.02, [1.7, 1.0, 0.3], { g: 0.8 });
        b.box(0, 0.57, 0.125, 0.025, 0.03, 0.02, [1.4, 0.8, 0.2], { g: 0.8 });
        b.box(0.1, 0.46, 0.118, 0.04, 0.04, 0.014, [0.4, 1.5, 1.35], { g: 0.7 });                      // teal pocket square
        for (let k = 0; k < 3; k++) b.ball(0, 0.25 + k * 0.08, 0.13, 0.014, 0.014, 0.01, GOLD, { seg: 4, m: MAT.brass });   // buttons
        // Back-view signature: brass-trimmed rain shoulder mantle, waist clasp & glowing golden tuning-fork emblem!
        b.box(0, 0.135, -0.14, 0.11, 0.055, 0.025, GOLD, { m: MAT.brass });
        b.tube([0, 0.26, -0.145], [0, 0.38, -0.145], 0.012, 0.012, [1.45, 1.05, 0.35], { sides: 6, g: 0.8 });
        for (const s of [-1, 1]) {
          b.tube([s * 0.045, 0.38, -0.145], [s * 0.045, 0.50, -0.145], 0.011, 0.011, [1.45, 1.05, 0.35], { sides: 6, g: 0.8 });
          b.box(s * 0.21, 0.625, 0, 0.09, 0.022, 0.07, GOLD, { rot: [0, 0, -s * 0.18], m: MAT.brass }); // brass epaulettes
        }
        b.tube([-0.045, 0.38, -0.145], [0.045, 0.38, -0.145], 0.012, 0.012, [1.45, 1.05, 0.35], { sides: 6, g: 0.8 });
      },
      headDeco(b) {
        b.box(0, 0.075, 0.106, 0.075, 0.014, 0.01, [0.92, 0.9, 0.84]);                                // the grin that hurts
        b.box(-0.04, 0.17, 0.1, 0.03, 0.016, 0.012, [1.7, 1.5, 1.2], { g: 0.9 });
        b.box(0.04, 0.17, 0.1, 0.03, 0.016, 0.012, [1.7, 1.5, 1.2], { g: 0.9 });
        // Pulled-low dramatic 1949 noir fedora (sits snugly over brow & back of head)
        b.tube([0, 0.205, 0.005], [0, 0.222, 0.005], 0.31, 0.30, [0.08, 0.085, 0.10], { sides: 18, su: 1.0, sv: 1.1, m: MAT.cloth });
        b.tube([0, 0.215, 0], [0, 0.375, -0.005], 0.138, 0.112, [0.09, 0.095, 0.115], { sides: 14, m: MAT.cloth });
        b.box(0, 0.37, -0.005, 0.21, 0.028, 0.045, [0.06, 0.065, 0.08], { m: MAT.cloth });            // fedora crown pinch
        b.tube([0, 0.228, 0], [0, 0.268, 0], 0.143, 0.141, [1.25, 0.88, 0.32], { sides: 14, g: 0.45, m: MAT.brass }); // glowing gold band
      },
      leftFore(b) {                                                                                       // trombone arm grafted into the sleeve
        b.tube([0, 0, 0], [0, -0.12, 0], 0.05 * 0.95, 0.046, sage, { sides: 8, m: MAT.cloth });
        const BRz = [0.92, 0.7, 0.28];
        b.tube([0, -0.1, 0.0], [0, -0.52, 0.0], 0.034, 0.034, BRz, { sides: 8, m: MAT.brass });
        b.tube([0, -0.12, 0.075], [0, -0.5, 0.075], 0.03, 0.03, BRz, { sides: 8, m: MAT.brass });
        b.tube([0, -0.5, 0.0], [0, -0.5, 0.075], 0.032, 0.032, BRz, { sides: 8, m: MAT.brass });
        b.tube([0, -0.42, 0.037], [0, -0.7, 0.037], 0.045, 0.19, BRz, { sides: 14, m: MAT.brass });          // bell
        b.tube([0, -0.7, 0.037], [0, -0.712, 0.037], 0.2, 0.2, [1.0, 0.82, 0.4], { sides: 14, m: MAT.brass });
        b.ball(0, -0.695, 0.037, 0.165, 0.012, 0.165, [0.3, 1.5, 1.35], { seg: 10, g: 0.95 });              // resonating glow
        b.tube([0, -0.1, -0.01], [0, -0.14, -0.01], 0.05, 0.05, GOLD, { sides: 8, m: MAT.brass });
      },
      bootFn(b) {
        b.tube([0, -0.34, 0], [0, -0.48, 0], 0.058, 0.062, [0.66, 0.66, 0.62], { sides: 8, m: MAT.cloth });      // white spats
        b.box(0, -0.52, 0.07, 0.092, 0.075, 0.24, [0.04, 0.04, 0.05], { m: MAT.leather });
        b.ball(0, -0.52, 0.17, 0.047, 0.037, 0.055, [0.04, 0.04, 0.05], { seg: 5, m: MAT.leather });
        b.box(0, -0.565, -0.03, 0.085, 0.04, 0.09, [0.03, 0.03, 0.04]);
      },
      coat_panels: [
        { hinge: [0, 0.08, -0.11], wx: 1.0, wz: 0, build: b => panel(b, 0, 0.42, 0.64, 0.84, sage, -0.08, [0.95, 0.68, 0.24]) },
        { hinge: [0.165, 0.08, 0.01], wx: 0.75, wz: 1, rz0: 0.06, build: b => panel(b, PI / 2, 0.30, 0.44, 0.78, V.mul(sage, 1.06), 0.06, [0.95, 0.68, 0.24]) },
        { hinge: [-0.165, 0.08, 0.01], wx: 0.75, wz: -1, rz0: -0.06, build: b => panel(b, -PI / 2, 0.30, 0.44, 0.78, V.mul(sage, 1.06), 0.06, [0.95, 0.68, 0.24]) },
      ],
      extras: [
        { parent: 'head', off: [0.1, 0.33, -0.05], kind: 'feather', build: b => { b.tube([0, 0, 0], [0.04, 0.2, -0.05], 0.014, 0.004, [0.8, 1.4, 1.3], { sides: 4, g: 0.35 }); b.ball(0.03, 0.12, -0.03, 0.022, 0.1, 0.012, [0.85, 1.3, 1.25], { seg: 5, g: 0.4, rot: [0.3, 0, 0.2] }); } },
        { parent: 'torso', off: [0, 0.61, -0.13], kind: 'cape', build: b => panel(b, 0, 0.38, 0.56, 0.34, V.mul(sage, 0.85), -0.05, [0.95, 0.68, 0.24]) },
      ],
    };
  }

  function creepOptions(kind) {
    if (kind === 'ally') {
      const steel = [0.18, 0.3, 0.33], brass = [0.62, 0.46, 0.2], velvet = [0.5, 0.1, 0.16];
      return {
        D: { hipY: 0.84, hipX: 0.1, thigh: 0.38, shin: 0.38, shoulderY: 0.5, shoulderX: 0.2, upper: 0.24, fore: 0.22, neckY: 0.52, scale: 1.0 },
        wm: 1.1, cw: 1.1, coat: steel, vest: [0.14, 0.22, 0.24], trouser: [0.14, 0.2, 0.22], skin: brass, boot: [0.09, 0.1, 0.12], cuff: brass, glove: brass, weapon: 'carbine_ally',
        collar: brass, belt: [0.3, 0.22, 0.1],
        torsoDeco(b) {
          b.box(0, 0.42, 0.115, 0.26, 0.22, 0.04, brass, { m: MAT.brass });
          b.ball(0, 0.42, 0.14, 0.055, 0.055, 0.03, [0.3, 1.5, 1.3], { g: 0.95, seg: 6 });
          b.ring(0, 0.42, 0.135, 0.075, 0.012, brass, 'z', { segs: 10, sides: 4, m: MAT.brass });
          b.box(0, 0.22, -0.16, 0.26, 0.34, 0.12, [0.16, 0.2, 0.22], { m: MAT.metal });                    // backpack
          b.ball(0, 0.4, -0.24, 0.1, 0.12, 0.1, [1.7, 1.15, 0.4], { g: 0.95, seg: 7 });                 // eternal lamp
          b.tube([-0.1, 0.3, -0.24], [-0.1, 0.52, -0.1], 0.018, 0.018, brass, { sides: 4, m: MAT.brass });
          b.tube([0.1, 0.3, -0.24], [0.1, 0.52, -0.1], 0.018, 0.018, brass, { sides: 4, m: MAT.brass });
          b.box(0, 0.12, -0.23, 0.1, 0.02, 0.03, brass, { m: MAT.brass });                                // winding key
          b.box(0, 0.12, -0.23, 0.03, 0.02, 0.1, brass, { m: MAT.brass });
          for (const s of [-1, 1]) b.ball(s * 0.25, 0.54, 0, 0.12, 0.07, 0.12, brass, { seg: 7, m: MAT.brass });   // pauldrons
        },
        headDeco(b) {
          b.ball(0, 0.17, 0, 0.145, 0.13, 0.145, brass, { seg: 10, m: MAT.brass });                          // dome helmet
          b.box(0, 0.15, 0.125, 0.17, 0.035, 0.03, [0.3, 1.6, 1.4], { g: 0.95 });                         // visor slit
          b.box(0, 0.3, 0.0, 0.03, 0.08, 0.2, brass, { m: MAT.brass });                                    // crest
          b.ball(0, 0.32, 0.0, 0.035, 0.035, 0.035, [1.7, 1.15, 0.4], { g: 0.95, seg: 4 });
          for (const s of [-1, 1]) b.box(s * 0.14, 0.12, 0, 0.03, 0.1, 0.1, brass, { m: MAT.brass });
        },
        coat_panels: [
          { hinge: [0, 0.05, 0.1], wx: 0.5, wz: 0, build: b => panel(b, 0, 0.2, 0.28, 0.42, velvet, 0.05, brass) },
          { hinge: [0, 0.05, -0.1], wx: 1.0, wz: 0, build: b => panel(b, 0, 0.22, 0.3, 0.38, velvet, -0.04, brass) },
        ],
      };
    }
    const black = [0.07, 0.06, 0.09], pale = [0.64, 0.62, 0.6], red = [1.7, 0.18, 0.14];
    const sniper = kind === 'sniper';
    return {
      D: { hipY: 1.02, hipX: 0.1, thigh: 0.48, shin: 0.47, shoulderY: 0.62, shoulderX: 0.2, upper: 0.3, fore: 0.28, neckY: 0.66, scale: 1.08 },
      wm: 0.82, cw: 0.82, coat: sniper ? [0.12, 0.05, 0.07] : black, vest: [0.22, 0.04, 0.06], trouser: [0.05, 0.05, 0.07], skin: pale, boot: [0.04, 0.04, 0.05],
      cuff: [0.8, 0.76, 0.66], glove: pale, weapon: sniper ? 'rifle_sniper' : 'pistol_clerk', leftItem: 'ledger', collar: [0.85, 0.82, 0.74],
      spineBias: 0.2, headBias: 0.2,
      torsoDeco(b) {
        for (const s of [-1, 1]) b.tube([s * 0.2, 0.6, 0], [s * 0.3, 0.74, -0.02], 0.05, 0.004, black, { sides: 5 });  // spiked shoulders
        for (let k = 0; k < 5; k++) b.box(-0.13 + k * 0.065, 0.28 + (k % 2) * 0.03, 0.12, 0.05, 0.08, 0.012, [0.9, 0.86, 0.74], { rot: [0, 0, 0.2 * (k - 2)], m: MAT.cloth });  // receipts in the vest
        b.box(0.08, 0.2, 0.12, 0.05, 0.05, 0.02, GOLD, { m: MAT.brass });
        b.box(0, 0.5, 0.12, 0.016, 0.3, 0.012, [1.6, 0.15, 0.12], { g: 0.6 });
      },
      headDeco(b) {
        b.ball(-0.04, 0.17, 0.095, 0.026, 0.036, 0.02, red, { g: 0.95, seg: 5 });
        b.ball(0.04, 0.17, 0.095, 0.026, 0.036, 0.02, sniper ? [0.6, 0.15, 0.15] : red, { g: 0.95, seg: 5 });
        if (sniper) { b.tube([0.04, 0.17, 0.1], [0.04, 0.17, 0.13], 0.045, 0.045, GOLD, { sides: 8, m: MAT.brass }); b.ball(0.04, 0.17, 0.135, 0.038, 0.038, 0.012, red, { g: 0.95, seg: 6 }); }
        b.box(0, 0.075, 0.1, 0.07, 0.012, 0.01, [0.03, 0.02, 0.03]);
        for (let k = -2; k <= 2; k++) b.box(k * 0.014, 0.075, 0.102, 0.004, 0.03, 0.006, [0.03, 0.02, 0.03]);
        b.tube([0, 0.26, 0], [0, 0.27, 0], 0.22, 0.22, black, { sides: 12, m: MAT.cloth });             // top hat
        b.tube([0, 0.265, 0], [0, 0.62, 0], 0.115, 0.125, black, { sides: 10, m: MAT.cloth });
        b.tube([0, 0.3, 0], [0, 0.35, 0], 0.118, 0.118, red, { sides: 10, g: 0.45 });
        for (let k = 0; k < 3; k++) b.box(-0.06 + k * 0.06, 0.64, 0.02, 0.05, 0.09, 0.01, [0.92, 0.88, 0.76], { rot: [0, 0, 0.3 * (k - 1)], m: MAT.cloth });
      },
      bootFn(b) {
        b.box(0, -D_SHIN - 0.03, 0.09, 0.07, 0.07, 0.3, [0.04, 0.04, 0.05], { m: MAT.leather });
        b.ball(0, -D_SHIN - 0.03, 0.24, 0.035, 0.03, 0.06, [0.04, 0.04, 0.05], { seg: 5 });
      },
      coat_panels: [
        { hinge: [0, 0.06, -0.09], wx: 1.0, wz: 0, build: b => panel(b, 0, 0.26, 0.48, 1.0, sniper ? [0.12, 0.05, 0.07] : black, -0.08, [0.7, 0.1, 0.1]) },
        { hinge: [0.13, 0.06, 0.0], wx: 0.8, wz: 1, rz0: 0.05, build: b => panel(b, PI / 2, 0.2, 0.34, 0.92, black, 0.05, [0.7, 0.1, 0.1]) },
        { hinge: [-0.13, 0.06, 0.0], wx: 0.8, wz: -1, rz0: -0.05, build: b => panel(b, -PI / 2, 0.2, 0.34, 0.92, black, 0.05, [0.7, 0.1, 0.1]) },
      ],
      extras: [{
        parent: 'torso', off: [0, 0.58, -0.1], kind: 'cape',
        build: b => { for (let k = -1; k <= 1; k++) b.quad([k * 0.1 - 0.05, 0, 0], [k * 0.1 + 0.05, 0, 0], [k * 0.1 + 0.07, -0.7 - Math.abs(k) * 0.1, -0.08], [k * 0.1 - 0.07, -0.7 - Math.abs(k) * 0.1, -0.08], k === 0 ? [1.5, 0.2, 0.16] : [0.92, 0.88, 0.76], { two: true, m: MAT.cloth, g: k === 0 ? 0.4 : 0 }); },
      }],
    };
  }
  const D_SHIN = 0.47;

  // --------------------------------------------------------------------------- Characters manager
  V.Characters = class Characters {
    constructor(r) {
      this.r = r; this.models = {}; this.heroState = null; this.creepMap = new Map(); this.ghosts = [];
      this.skinned = window.CursedAppleSkinnedRenderer ? new window.CursedAppleSkinnedRenderer(r) : null;
    }
    reset() {
      this.heroState = null;
      this.creepMap.clear();
      this.ghosts.length = 0;
      this._gt = 0;
    }

    heroModel(id, hd) {
      if (!this.models[id]) this.models[id] = makeModel(this.r, heroOptions(id, hd));
      return this.models[id];
    }
    creepModel(kind) {
      if (!this.models[kind]) this.models[kind] = makeModel(this.r, creepOptions(kind));
      return this.models[kind];
    }

    drawModel(r, model, rig, x, y, z, yaw, tint, fall, far) {
      const D = model.D, j = rig.j, P = model.parts, s = D.scale;
      POS[0] = x; POS[1] = y; POS[2] = z;
      const sc = [s, s, s];
      CursedApple3D.mat4TRS(ROOT, POS, -fall * 1.45, yaw, 0, sc);
      if (far) {
        child(HIPS, ROOT, 0, 0.02 * Math.abs(Math.sin(rig.phase)) * rig.sp, 0, 0, 0, 0);
        r.drawBatchMesh(model.far, HIPS, tint);
        return;
      }
      child(HIPS, ROOT, j.shift, D.hipY + j.hipsY, 0, j.lean, j.hipYaw, j.roll);
      r.drawBatchMesh(P.pelvis, HIPS, tint);
      child(TORSO, HIPS, 0, 0, 0, j.spine + model.spineBias, j.twist, 0);
      r.drawBatchMesh(P.torso, TORSO, tint);
      child(HEADM, TORSO, 0, D.neckY, 0, j.headP + model.headBias, j.headY, 0);
      r.drawBatchMesh(P.head, HEADM, tint);
      // arms
      child(MA, TORSO, -D.shoulderX, D.shoulderY, 0, -j.R.fwd, 0, -j.R.out);
      r.drawBatchMesh(P.armUR, MA, tint);
      child(MB, MA, 0, -D.upper, 0, -j.R.elb, 0, 0);
      r.drawBatchMesh(P.armLR, MB, tint);
      child(MA, TORSO, D.shoulderX, D.shoulderY, 0, -j.L.fwd, 0, j.L.out);
      r.drawBatchMesh(P.armUL, MA, tint);
      child(MB, MA, 0, -D.upper, 0, -j.L.elb, 0, 0);
      r.drawBatchMesh(P.armLL, MB, tint);
      // legs
      for (const side of [1, -1]) {
        const leg = side > 0 ? j.legL : j.legR;
        child(MA, HIPS, side * D.hipX, 0, 0, -leg.hip, 0, leg.splay);
        r.drawBatchMesh(P.thigh, MA, tint);
        child(MB, MA, 0, -D.thigh, 0, leg.knee, 0, 0);
        r.drawBatchMesh(P.shin, MB, tint);
      }
      // coat / skirt panels with secondary motion
      for (const p of model.coat) {
        child(MA, HIPS, p.hinge[0], p.hinge[1], p.hinge[2], j.coatLag * p.wx + (p.wx > 0 ? j.coatWave : 0), 0, p.wz * j.coatSplay + p.rz0);
        r.drawBatchMesh(p.mesh, MA, tint);
      }
      for (const e of model.extras) {
        const par = e.parent === 'head' ? HEADM : e.parent === 'torso' ? TORSO : HIPS;
        if (e.kind === 'feather') child(MC, par, e.off[0], e.off[1], e.off[2], j.feather, 0, j.dangleZ * 0.4);
        else if (e.kind === 'dangle') child(MC, par, e.off[0], e.off[1], e.off[2], -j.dangle, 0, j.dangleZ);
        else if (e.kind === 'cape') child(MC, par, e.off[0], e.off[1], e.off[2], j.cape, 0, 0);
        else child(MC, par, e.off[0], e.off[1], e.off[2], 0, 0, 0);
        r.drawBatchMesh(e.mesh, MC, tint);
      }
    }

    // ---------------------------------------------------------------- player hero
    drawHero(r, game, x, y, z, yaw) {
      const hd = game.getHeroData ? game.getHeroData() : null;
      if (!hd) return false;
      if(hd.id==='ren' && window.Ren){
        window.Ren.draw(r,game,x,y,z,yaw);
        return true; // Never flash the procedural fallback puppet while ren.glb is loading!
      }
      // Use GPU-skinned glTF 2.0 (.glb) hero model when loaded (skip during MoonShadows pass where r.vpMat is absent)
      if (r.vpMat && this.skinned && this.skinned.drawHero(r, game, hd.id, x, y, z, yaw)) return true;
      const p = game.player, model = this.heroModel(hd.id, hd);
      let st = this.heroState;
      if (!st || st.id !== hd.id || game.time < st.lastT - 0.5) {
        st = this.heroState = { id: hd.id, rig: new V.Rig(), lastYaw: yaw, lastX: x, lastY: y, lastZ: z, lastT: game.time, lastHp: p.hp, lastQ: p.qCd, lastE: p.eCd, lastR: p.rCd, lastMelee: 0 };
      }
      const rig = st.rig, dt = game.time - st.lastT;
      if (dt > 0.0001) {
        let vx = 0, vz = 0, vy = 0;
        if (dt < 0.2) { vx = (x - st.lastX) / dt; vz = (z - st.lastZ) / dt; vy = (y - st.lastY) / dt; }
        const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
        const drop = st.lastHp - p.hp;
        if (drop > 2.5) rig.trigger('hurt', V.clamp(drop / 40, 0.25, 1));
        if (game.guardian && game.guardian.laserTarget && game.guardian.laserTarget.isPlayer) rig.trigger('hurt', 0.18);
        if (p.qCd > st.lastQ + 0.5 || p.eCd > st.lastE + 0.5 || p.rCd > st.lastR + 0.5) rig.trigger('cast', 1);
        const cf = game.combatFeel;
        if (cf && cf.meleeSwing > 0 && st.lastMelee <= 0) rig.trigger('melee', 1);
        st.lastMelee = cf ? cf.meleeSwing : 0;
        const delta = yaw - st.lastYaw;
        st.lastYaw = yaw;
        rig.update(dt, {
          hero: true,
          turn: dt < 0.2 ? Math.atan2(Math.sin(delta), Math.cos(delta)) / dt : 0,
          speed: Math.hypot(vx, vz), vf: vx * fx + vz * fz, vs: vx * rx + vz * rz, vy,
          airborne: y > 0.001 && !p.onZipline, slide: p.slideTimer > 0, zip: p.onZipline, dash: p.dashTimer > 0,
          reloading: p.reloadTimer > 0, aimPitch: p.pitch, shoot: p.recoil,
        });
        st.lastX = x; st.lastY = y; st.lastZ = z; st.lastT = game.time; st.lastHp = p.hp; st.lastQ = p.qCd; st.lastE = p.eCd; st.lastR = p.rCd;
      } else if (dt < -0.0001) st.lastT = game.time;

      const h = rig.hurt, tint = h > 0.02 ? [1 + h * 1.5, 1 - h * 0.6, 1 - h * 0.6, 1] : null;
      r.drawShadow(x, z, p.onZipline ? 0.65 : 0.95 * (model.D.scale), p.onZipline ? 0.28 : 0.56);
      this.drawModel(r, model, rig, x, y, z, yaw, tint, 0, false);
      if (p.recoil > 0.55) {          // muzzle flash
        const m = game.getMuzzlePos(), L = 0.5 + p.recoil * 0.5, fx = Math.sin(yaw), fz = Math.cos(yaw), pitch = p.pitch;
        const col = [hd.accentColor[0] * 1.8, hd.accentColor[1] * 1.8, hd.accentColor[2] * 1.8, 0.9];
        r.gl.depthMask(false);
        r.drawTRS('cone', [m[0] + fx * L * 0.5, m[1] + pitch * L * 0.5, m[2] + fz * L * 0.5], yaw, [0.2, L, 0.2], col, 4, PI / 2 - pitch);
        r.drawTRS('sphere', m, 0, [0.28, 0.28, 0.28], col, 4);
        r.gl.depthMask(true);
      }
      return true;
    }

    // ---------------------------------------------------------------- creeps
    drawCreeps(r, game, creeps) {
      const cam = r.camPos, seen = new Set();
      // Phase 8.2: elite creeps render via their own static merged meshes + procedural pose.
      const EM = window.CAVisuals?.EliteModels, EA = game.eliteAnim;
      for (const c of creeps) {
        if (c.hp <= 0) continue;
        seen.add(c.id);
        if (c.elite && EM && EA) {
          const pose = EA.pose(c, 0.016);
          const gy = (game.road && game.road.height) ? game.road.height(c.x, c.z) + (game.road.bed?.(c.x,c.z) || 0) : (c.y || 0);
          const mesh = EM.build(r, c.elite);
          const M = this._eliteM || (this._eliteM = new Float32Array(16));
          const scale = c.elite === 'siege' ? 1.5 : c.elite === 'bastion' ? 1.28 : 1.12;
          const tintCol = c.team === 1 ? [0.55, 1.0, 0.92, 1] : [1.0, 0.62, 0.55, 1];
          const deadSink = c.hp <= 0 ? 0.5 : 0;
          CursedApple3D.mat4TRS(M,
            [c.x, gy + pose.bob - deadSink, c.z],
            pose.lean, (c.team === 1 ? 0 : Math.PI) + pose.sway, 0, [scale, scale, scale]);
          r.drawShadow(c.x, c.z, 0.9 * scale, 0.5);
          r.drawBatchMesh(mesh, M, tintCol, 9);
          // class props: rotary barrels spin, shield brace tilt
          if (c.elite === 'reaper' && pose.spin !== undefined) {
            const R = this._eliteSpin || (this._eliteSpin = new Float32Array(16));
            CursedApple3D.mat4TRS(R, [c.x + 0.66 * scale, gy + pose.bob + 1.5 * scale, c.z + 0.62 * scale], 0, c.team === 1 ? 0 : Math.PI, pose.spin, [scale, scale, scale]);
            r.drawTRS('torus', [c.x + 0.66*scale, gy + pose.bob + 1.5*scale, c.z + 0.62*scale], 0, [0.12, 0.12, 0.12], pose.guard > 0 ? [1, 0.4, 0.2, 0.6] : [0.8, 0.8, 0.85, 0.5], 4);
          }
          if (c.elite === 'bastion') {
            const sh = c.eState || {};
            const shieldCol = sh.broken ? [0.25, 0.27, 0.3, 0.35] : [0.45, 0.8, 0.95, 0.4 + pose.guard * 0.3];
            r.drawTRS('box', [c.x - 0.66*scale, gy + pose.bob + 1.05*scale, c.z + 0.42*scale], 0, c.team === 1 ? 0 : Math.PI, 0, [0.36*scale, 1.05*scale, 0.08], shieldCol, 0);
          }
          // healing link beam for surgeon
          if (c.elite === 'surgeon' && c.eState?.linkTarget && c.eState.linkTarget.hp > 0) {
            const t = c.eState.linkTarget;
            r.drawBeam([c.x, gy + 1.6, c.z], [t.x, (t.y||0) + 1.3, t.z], 0.05, [0.4, 1.0, 0.8, 0.5], 4);
          }
          continue;
        }
        const ally = c.team === 1, kind = ally ? 'ally' : (c.sharpshooter ? 'sniper' : 'enemy');
        let st = this.creepMap.get(c.id);
        if (!st) { st = { rig: new V.Rig(), lastX: c.x, lastZ: c.z, lastT: game.time, lastHp: c.hp, lastShoot: c.shootCd, kind, c }; this.creepMap.set(c.id, st); }
        st.c = c;
        // skinned-creep procedural animator
        if (this.skinned && this.skinned.hasCreep && this.skinned.hasCreep(kind)) {
          if (!this._creepAnim) this._creepAnim = {};
          if (!this._creepAnim[c.id]) this._creepAnim[c.id] = new V.CreepAnimator(this.skinned.creeps[kind].asset);
          st.animato = this._creepAnim[c.id];
        }
        const dt = game.time - st.lastT;
        if (dt > 0.0001) {
          const vz = dt < 0.2 ? (c.z - st.lastZ) / dt : 0, vx = dt < 0.2 ? (c.x - st.lastX) / dt : 0;
          if (c.hp < st.lastHp - 0.5) st.rig.trigger('hurt', V.clamp((st.lastHp - c.hp) / 120, 0.3, 1));
          const shootEdge = (c.shootCd > st.lastShoot + 0.3) ? 1 : 0;
          if (shootEdge) st.rig.trigger('shoot', 1);
          const spd = Math.hypot(vx, vz);
          st.rig.update(dt, { speed: spd, vf: vz * (ally ? 1 : -1), vs: vx, vy: 0, shoot: 0, aimPitch: 0.03 });
          // Cache per-tick motion & shoot pulse so the main render pass after MoonShadows still gets real dt/speed/shoot!
          st.animDt = Math.min(0.05, dt);
          st.animSpeed = spd;
          if (shootEdge) st.animShootPending = 1;
          st.lastX = c.x; st.lastZ = c.z; st.lastT = game.time; st.lastHp = c.hp; st.lastShoot = c.shootCd;
        } else if (dt < -0.0001) {
          st.lastT = game.time;
          st.animStepT = -1;
        }
        const dist = Math.hypot(c.x - cam[0], c.z - cam[2]);
        if (dist > 140) continue;
        const yaw = ally ? 0 : PI;
        // Preferred: GPU-skinned creep GLB with procedural animation (marshal/warden/sentinel).
        if (r.vpMat && st.animato && this.skinned) {
          const needStep = st.animStepT !== game.time;
          const stepDt = needStep ? (st.animDt || 0.016) : 0;
          const shootPulse = needStep ? (st.animShootPending || 0) : 0;
          if (needStep) {
            st.animStepT = game.time;
            st.animShootPending = 0;
          }
          const hurtAmt = Math.min(1, Math.max(st.rig.hurt || 0, c.hurtPower || 0));
          const hurtSide = c.hurtSide != null ? c.hurtSide : ((c.x - cam[0]) > 0 ? 1 : -1);
          const creepDesc = {
            linearScene: game.postProcess?.capturing,
            kind,
            ref: c,
            dt: stepDt,
            step: needStep,
            hurt: hurtAmt,
            animato: st.animato,
            animInp: {
              speed: st.animSpeed || 0,
              shoot: shootPulse,
              hurt: hurtAmt,
              hurtDir: hurtSide,
              fall: c.fall || 0,
              dead: c.hp <= 0,
            },
          };
          const gy = (game.road && game.road.height) ? game.road.height(c.x, c.z) + (game.road.bed?.(c.x,c.z) || 0) : (c.y || 0);
          r.drawShadow(c.x, c.z, 0.72, 0.46);
          if (this.skinned.drawSkinnedCreep(r, creepDesc, c.x, gy + 0.24*Math.abs(c.fall||0), c.z, yaw, null)) {
            if (c.burnTimer > 0) {
              const fl = 0.48 + Math.sin(game.time * 22 + c.id) * 0.1;
              r.gl.depthMask(false); r.drawTRS('sphere', [c.x, c.y + 1.3, c.z], 0, [fl, fl*1.6, fl], [1.8,0.6,0.15,0.6], 4); r.gl.depthMask(true);
            }
            continue;
          }
        }
        const model = this.creepModel(kind), h = st.rig.hurt;
        const tint = h > 0.02 ? [1 + h * 1.5, 1 - h * 0.6, 1 - h * 0.6, 1] : null;
        r.drawShadow(c.x, c.z, 0.72, 0.46);
        // Pivot around the body centre so a prone unit stays inside its hit volume.
        const fall = c.fall || 0;
        const feetZ = c.z + c.team*.85*Math.sin(fall*1.45);
        this.drawModel(r, model, st.rig, c.x, c.y+.24*Math.abs(fall), feetZ, yaw, tint, fall, dist > 52);
        if (c.burnTimer > 0) {
          const fl = 0.48 + Math.sin(game.time * 22 + c.id) * 0.1;
          r.gl.depthMask(false);
          r.drawTRS('sphere', [c.x, c.y + 1.3, c.z], 0, [fl, fl * 1.6, fl], [1.8, 0.6, 0.15, 0.6], 4);
          r.gl.depthMask(true);
        }
      }
      // creeps that disappeared this frame collapse & tumble backward along their knockback velocity
      for (const [id, st] of this.creepMap) {
        if (!seen.has(id)) {
          const cc = st.c || {};
          this.ghosts.push({ st, t: 0, vx: cc.kbVx || 0, vz: cc.kbVz || 0 });
          this.creepMap.delete(id);
          if (this._creepAnim) delete this._creepAnim[id];
        }
      }
      const dtG = Math.min(0.05, Math.max(0, game.time - (this._gt || game.time))); this._gt = game.time;
      this.ghosts = this.ghosts.filter(g => (g.t += dtG) < 0.85);
      for (const g of this.ghosts) {
        const c = g.st.c, ally = g.st.kind === 'ally', model = this.creepModel(g.st.kind);
        // Carry knockback slide across the wet street as the creep topples
        if (dtG > 0 && (g.vx || g.vz)) {
          const drag = Math.exp(-5.5 * dtG);
          c.x = Math.max(-10.5, Math.min(10.5, c.x + g.vx * dtG));
          c.z = Math.max(-72, Math.min(72, c.z + g.vz * dtG));
          g.vx *= drag; g.vz *= drag;
        }
        const f = V.clamp(g.t / 0.45, 0, 1), k = 1 - g.t / 0.85;
        if (g.st.animato && this.skinned?.drawSkinnedCreep(r, {
          kind: g.st.kind, animato: g.st.animato, dt: dtG,
          animInp: { dead:true, speed:0 }, linearScene: game.postProcess?.capturing,
        }, c.x, c.y - .16*f - 2.1*(1-k)**6, c.z, ally ? 0 : PI, null)) continue;
        this.drawModel(r, model, g.st.rig, c.x, c.y - f * 0.25, c.z, ally ? 0 : PI, [0.6 + 0.8 * k, 0.5 * k + 0.2, 0.5 * k + 0.2, 1], f * (ally ? 1 : 1), false);
      }
      return true;
    }
  };
})();
