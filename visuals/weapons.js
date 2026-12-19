// visuals/weapons.js — hand-held weapon/prop geometry.
// Two authoring frames are supported:
//  (a) legacy limb-local (barrel along -Y) used by the procedural fallback (characters.js).
//  (b) canonical socket frame used by the GPU-skinned heroes (weapon-core.js): grip at origin,
//      barrel pointing along +Z, 'up' along +Y. This lets the mount align the barrel to the aim
//      vector exactly, independent of the animated hand's residual orientation.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const MAT = V.MAT;
  const GM = [0.14, 0.14, 0.17], BR = [0.82, 0.6, 0.22], RUST = [0.3, 0.2, 0.14];

  const W = {
    revolver_brass(b) {
      b.box(0, -0.4, 0.02, 0.05, 0.15, 0.075, GM, { m: MAT.metal });
      b.tube([0, -0.46, 0.055], [0, -0.86, 0.055], 0.024, 0.021, GM, { sides: 8, m: MAT.metal });
      b.box(0, -0.66, 0.083, 0.014, 0.4, 0.012, BR, { m: MAT.brass });
      b.tube([0, -0.84, 0.055], [0, -0.875, 0.055], 0.031, 0.031, BR, { sides: 8, m: MAT.brass });
      b.tube([0, -0.43, 0.025], [0, -0.53, 0.025], 0.052, 0.052, [0.3, 0.28, 0.3], { sides: 8, m: MAT.metal });
      for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; b.ball(Math.cos(a) * 0.034, -0.532, 0.025 + Math.sin(a) * 0.034, 0.012, 0.006, 0.012, [0.02, 0.02, 0.03], { seg: 4 }); }
      b.box(0, -0.355, 0.078, 0.014, 0.04, 0.05, GM, { rot: [-0.5, 0, 0], m: MAT.metal });
      b.box(0, -0.35, -0.045, 0.042, 0.075, 0.125, [0.22, 0.12, 0.07], { rot: [0.35, 0, 0], m: MAT.leather });
      b.box(0, -0.325, -0.1, 0.05, 0.03, 0.03, BR, { m: MAT.brass });
      b.box(0, -0.42, -0.03, 0.012, 0.075, 0.012, GM);
      for (const s of [-1, 1]) b.box(s * 0.027, -0.66, 0.055, 0.003, 0.3, 0.01, [1.7, 1.0, 0.3], { g: 0.85 });
      b.ball(0, -0.89, 0.055, 0.03, 0.045, 0.03, [1.8, 0.8, 0.2], { seg: 5, g: 0.95 });
    },
    revolver_hypo(b) {
      b.box(0, -0.4, 0.02, 0.045, 0.13, 0.07, [0.7, 0.68, 0.6], { m: MAT.metal });
      b.tube([0, -0.44, 0.055], [0, -0.78, 0.055], 0.03, 0.03, [0.45, 0.9, 0.85], { sides: 8, g: 0.35, m: MAT.glass });
      b.tube([0, -0.5, 0.055], [0, -0.74, 0.055], 0.02, 0.02, [0.2, 1.5, 0.85], { sides: 6, g: 0.95 });
      b.tube([0, -0.78, 0.055], [0, -1.0, 0.055], 0.009, 0.003, [0.9, 0.9, 0.95], { sides: 4, m: MAT.metal });
      b.tube([0, -0.36, 0.055], [0, -0.44, 0.055], 0.011, 0.011, [0.8, 0.8, 0.85], { sides: 4, m: MAT.metal });
      b.box(0, -0.35, 0.055, 0.075, 0.014, 0.075, [0.85, 0.84, 0.8], { m: MAT.metal });
      b.box(0, -0.445, 0.055, 0.09, 0.016, 0.03, [0.85, 0.84, 0.8], { m: MAT.metal });
      b.tube([0, -0.46, 0.0], [0, -0.58, 0.0], 0.04, 0.04, BR, { sides: 8, m: MAT.brass });
      b.box(0, -0.35, -0.045, 0.038, 0.07, 0.115, [0.88, 0.85, 0.74], { rot: [0.3, 0, 0], m: MAT.leather });
      b.ball(0, -0.57, 0.055, 0.02, 0.02, 0.02, [1.6, 1.5, 0.5], { seg: 4, g: 0.6 });
    },
    revolver_harpoon(b) {
      b.box(0, -0.4, 0.03, 0.07, 0.17, 0.09, RUST, { m: MAT.rust });
      b.tube([0, -0.44, 0.07], [0, -0.82, 0.07], 0.052, 0.044, RUST, { sides: 8, m: MAT.rust });
      b.tube([0, -0.82, 0.07], [0, -1.02, 0.07], 0.05, 0.0, [0.55, 0.55, 0.6], { sides: 6, m: MAT.metal });
      b.tube([0, -0.4, 0.03], [0, -0.53, 0.03], 0.075, 0.075, [0.25, 0.22, 0.2], { sides: 8, m: MAT.metal });
      b.box(0, -0.35, -0.05, 0.05, 0.08, 0.13, [0.2, 0.14, 0.1], { rot: [0.35, 0, 0], m: MAT.leather });
    },
    carbine_ally(b) {
      b.box(0, -0.4, 0.03, 0.06, 0.28, 0.08, [0.55, 0.4, 0.16], { m: MAT.brass });
      b.tube([0, -0.5, 0.06], [0, -0.98, 0.06], 0.026, 0.022, GM, { sides: 8, m: MAT.metal });
      b.box(0, -0.3, -0.03, 0.05, 0.22, 0.09, [0.2, 0.12, 0.07], { rot: [0.2, 0, 0], m: MAT.wood });
      b.ball(0, -0.5, 0.12, 0.03, 0.04, 0.03, [0.3, 1.4, 1.25], { seg: 5, g: 0.95 });
    },
    pistol_clerk(b) {
      b.box(0, -0.4, 0.02, 0.045, 0.16, 0.07, [0.06, 0.05, 0.07], { m: MAT.metal });
      b.tube([0, -0.46, 0.05], [0, -0.82, 0.05], 0.022, 0.018, [0.07, 0.06, 0.08], { sides: 6, m: MAT.metal });
      b.box(0, -0.62, 0.075, 0.01, 0.3, 0.01, [1.8, 0.2, 0.15], { g: 0.95 });
    },
    rifle_sniper(b) {
      b.box(0, -0.42, 0.02, 0.05, 0.3, 0.07, [0.06, 0.05, 0.07], { m: MAT.metal });
      b.tube([0, -0.55, 0.05], [0, -1.35, 0.05], 0.02, 0.016, [0.08, 0.07, 0.09], { sides: 6, m: MAT.metal });
      b.tube([0, -0.5, 0.11], [0, -0.82, 0.11], 0.03, 0.03, [0.1, 0.09, 0.11], { sides: 8, m: MAT.metal });
      b.box(0, -0.3, -0.03, 0.045, 0.24, 0.09, [0.1, 0.05, 0.05], { rot: [0.2, 0, 0], m: MAT.wood });
    },
    ledger(b) {
      b.box(0, -0.36, 0.0, 0.22, 0.05, 0.3, [0.3, 0.06, 0.06], { m: MAT.leather });
      b.box(0, -0.36, 0.0, 0.19, 0.046, 0.27, [1.6, 0.4, 0.28], { g: 0.7 });
    },
  };

  // ---- Canonical (socket-frame) weapon builders: grip at origin, barrel along +Z, up +Y. ----
  const C = {
    // Maestro — engraved brass revolver, glowing amber muzzle
    revolver_brass(b) {
      b.box(0, -0.02, 0.02, 0.055, 0.09, 0.16, GM, { m: MAT.metal });            // frame
      b.tube([0, 0.0, 0.08], [0, 0.0, 0.40], 0.026, 0.022, GM, { sides: 8, m: MAT.metal }); // barrel +Z
      b.box(0, 0.02, 0.24, 0.012, 0.05, 0.30, BR, { m: MAT.brass });             // brass rib
      b.tube([0, 0.0, 0.055], [0, 0.0, 0.12], 0.055, 0.055, [0.3, 0.28, 0.3], { sides: 8, m: MAT.metal }); // cylinder
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; b.ball(Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.085, 0.012, 0.012, 0.007, [0.02,0.02,0.03], { seg: 4 }); }
      b.box(0, -0.11, -0.02, 0.045, 0.11, 0.06, [0.22, 0.12, 0.07], { rot: [0.5,0,0], m: MAT.leather }); // grip (down/back)
      b.box(0, 0.02, 0.06, 0.012, 0.06, 0.01, BR, { m: MAT.brass });             // hammer
      b.ball(0, 0.0, 0.40, 0.028, 0.028, 0.03, [1.8, 0.8, 0.2], { seg: 5, g: 0.95 }); // muzzle glow
    },
    // Sister Sulfur — hypodermic rifle: long glass serum barrel + foregrip (two-handed)
    revolver_hypo(b) {
      b.box(0, 0.0, 0.05, 0.05, 0.08, 0.18, [0.7, 0.68, 0.6], { m: MAT.metal }); // receiver
      b.tube([0, 0.0, 0.14], [0, 0.0, 0.62], 0.030, 0.026, [0.45, 0.9, 0.85], { sides: 10, g: 0.35, m: MAT.glass }); // glass barrel +Z
      b.tube([0, 0.0, 0.16], [0, 0.0, 0.58], 0.016, 0.016, [0.2, 1.5, 0.85], { sides: 6, g: 0.95 }); // serum core
      b.tube([0, 0.0, 0.62], [0, 0.0, 0.78], 0.010, 0.004, [0.9,0.9,0.95], { sides: 4, m: MAT.metal }); // needle
      b.box(0, -0.02, 0.26, 0.08, 0.03, 0.14, [0.85,0.84,0.8], { m: MAT.metal }); // foregrip rail (support point)
      b.tube([0, -0.04, 0.26], [0, -0.08, 0.26], 0.026, 0.026, [0.88,0.85,0.74], { sides: 8, m: MAT.leather }); // vertical foregrip
      b.box(0, -0.10, -0.03, 0.04, 0.11, 0.06, [0.88,0.85,0.74], { rot: [0.5,0,0], m: MAT.leather }); // pistol grip
      b.tube([0, 0.02, 0.10], [0, 0.02, 0.22], 0.035, 0.03, BR, { sides: 8, m: MAT.brass }); // brass band
      b.ball(0, 0.0, 0.78, 0.018, 0.018, 0.02, [0.6,1.6,0.7], { seg: 4, g: 0.7 }); // needle tip glow
    },
    // Cobb — heavy rusted sea-anchor / hooked harpoon-axe for close-quarters melee combat
    revolver_harpoon(b) {
      b.tube([0, -0.02, -0.28], [0, 0.0, 0.72], 0.036, 0.032, RUST, { sides: 8, m: MAT.rust }); // heavy iron haft
      b.box(0, -0.02, -0.28, 0.09, 0.09, 0.09, [0.22, 0.20, 0.20], { m: MAT.metal }); // pommel counterweight
      b.box(0, 0.0, 0.62, 0.045, 0.34, 0.14, [0.42, 0.44, 0.48], { m: MAT.metal }); // anchor cross-blade
      b.box(0, 0.18, 0.56, 0.035, 0.16, 0.12, [0.58, 0.62, 0.68], { rot: [0.45, 0, 0], m: MAT.metal }); // upper fluke hook
      b.box(0, -0.18, 0.56, 0.035, 0.16, 0.12, [0.58, 0.62, 0.68], { rot: [-0.45, 0, 0], m: MAT.metal }); // lower fluke hook
      b.tube([0, 0.0, 0.68], [0, 0.0, 0.92], 0.042, 0.004, [0.62, 0.66, 0.72], { sides: 6, m: MAT.metal }); // harpoon spike tip
      for (let k=0;k<4;k++) b.ring(0, 0.0, 0.14 + k*0.11, 0.055, 0.013, [0.35,0.28,0.22], 'z', { segs: 8, sides: 4, m: MAT.rust }); // rusted chain wraps
      b.ball(0, 0.0, 0.62, 0.042, 0.042, 0.042, [0.28, 1.35, 1.4], { seg: 5, g: 0.95 }); // abyssal rune core
    },
    // Allied marshal creep — brass carbine with glowing teal sight-lantern (barrel along +Z)
    carbine_ally(b) {
      b.box(0, 0.0, 0.08, 0.06, 0.08, 0.28, [0.55, 0.4, 0.16], { m: MAT.brass });
      b.tube([0, 0.02, 0.20], [0, 0.02, 0.74], 0.026, 0.022, GM, { sides: 8, m: MAT.metal });
      b.box(0, -0.04, -0.06, 0.05, 0.09, 0.22, [0.2, 0.12, 0.07], { rot: [0.18, 0, 0], m: MAT.wood });
      b.ball(0, 0.08, 0.20, 0.03, 0.03, 0.04, [0.3, 1.4, 1.25], { seg: 5, g: 0.95 });
      b.ring(0, 0.02, 0.50, 0.03, 0.008, BR, 'z', { segs: 8, sides: 4, m: MAT.brass });
    },
    carbine_warden(b) {
      b.box(0,0,.06,.085,.102,.34,[.23,.12,.1],{m:MAT.wood});
      b.tube([0,.02,.17],[0,.02,.68],.043,.028,GM,{sides:10,m:MAT.metal});
      for (const z of [.24,.32,.4]) b.ring(0,.02,z,.045,.009,BR,'z',{segs:10,sides:4,m:MAT.brass});
      b.ball(0,.081,.19,.023,.023,.036,[1.6,.15,.06],{seg:6,g:.9});
    },
    // Enemy sentinel sniper creep — long noir rifle with glowing crimson scope (barrel along +Z)
    rifle_sniper(b) {
      b.box(0, 0.0, 0.08, 0.05, 0.07, 0.30, [0.06, 0.05, 0.07], { m: MAT.metal });
      b.tube([0, 0.02, 0.22], [0, 0.02, 1.04], 0.022, 0.017, [0.08, 0.07, 0.09], { sides: 6, m: MAT.metal });
      b.tube([0, 0.08, 0.16], [0, 0.08, 0.48], 0.028, 0.028, [0.1, 0.09, 0.11], { sides: 8, m: MAT.metal });
      b.ball(0, 0.08, 0.49, 0.028, 0.028, 0.015, [1.9, 0.2, 0.15], { seg: 6, g: 0.95 });
      b.box(0, -0.04, -0.08, 0.045, 0.09, 0.24, [0.1, 0.05, 0.05], { rot: [0.18, 0, 0], m: MAT.wood });
    },
  };

  // Socket-frame metadata for the skinned mount: muzzle tip (+Z), support-grip point (left hand).
  const CANON = {
    revolver_brass: { muzzle: [0, 0, 0.42], foregrip: [-0.02, -0.06, 0.05], reach: 0.62 },
    revolver_hypo:  { muzzle: [0, 0, 0.80], foregrip: [0, -0.06, 0.26], reach: 0.95 },
    revolver_harpoon:{ muzzle: [0, 0, 0.92], foregrip: [0, -0.06, 0.18], reach: 1.05 },
    carbine_warden: { muzzle: [0, .02, .7], foregrip: [0, -.04, .32], reach: .79 },
    carbine_ally:   { muzzle: [0, 0.02, 0.76], foregrip: [0, -0.04, 0.34], reach: 0.85 },
    rifle_sniper:   { muzzle: [0, 0.02, 1.06], foregrip: [0, -0.04, 0.42], reach: 1.15 },
  };

  V.Weapons = {
    build(b, kind) { if (W[kind]) W[kind](b); },
    buildCanonical(b, kind) { if (C[kind]) C[kind](b); else if (W[kind]) W[kind](b); },
    CANON,
    hasCanonical(kind) { return !!C[kind]; },
  };
})();
