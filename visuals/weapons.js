// visuals/weapons.js — detailed hand-held weapons, built into the forearm mesh in limb-local space.
// The hand is at (0,-0.31,0); the barrel points along -Y (forward once the arm is aimed),
// local +Z is "up" when aimed, local -Z is the grip direction.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const MAT = V.MAT;
  const GM = [0.14, 0.14, 0.17], BR = [0.82, 0.6, 0.22], RUST = [0.3, 0.2, 0.14];

  const W = {
    // Maestro Noir — engraved brass revolver with a glowing amber barrel flame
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
    // Sister Sulfur — hypodermic revolver: glass barrel full of glowing green serum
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
    // Cobb the Drowning — rusted harpoon-pistol wrapped in a chain
    revolver_harpoon(b) {
      b.box(0, -0.4, 0.03, 0.07, 0.17, 0.09, RUST, { m: MAT.rust });
      b.tube([0, -0.44, 0.07], [0, -0.82, 0.07], 0.052, 0.044, RUST, { sides: 8, m: MAT.rust });
      b.tube([0, -0.82, 0.07], [0, -1.02, 0.07], 0.05, 0.0, [0.55, 0.55, 0.6], { sides: 6, m: MAT.metal });
      for (const s of [-1, 1]) b.box(s * 0.05, -0.86, 0.07, 0.012, 0.09, 0.05, [0.5, 0.5, 0.55], { rot: [0, 0, s * 0.5], m: MAT.metal });
      b.tube([0, -0.4, 0.03], [0, -0.53, 0.03], 0.075, 0.075, [0.25, 0.22, 0.2], { sides: 8, m: MAT.metal });
      for (let k = 0; k < 4; k++) b.ring(0, -0.5 - k * 0.075, 0.07, 0.062, 0.011, [0.35, 0.28, 0.22], 'y', { segs: 8, sides: 4, m: MAT.rust });
      b.box(0, -0.35, -0.05, 0.05, 0.08, 0.13, [0.2, 0.14, 0.1], { rot: [0.35, 0, 0], m: MAT.leather });
      for (const s of [-1, 1]) b.box(s * 0.06, -0.64, 0.07, 0.004, 0.22, 0.014, [0.3, 1.3, 1.4], { g: 0.9 });
      b.ball(0.04, -0.6, 0.11, 0.025, 0.02, 0.025, [0.5, 0.6, 0.5], { seg: 4 });
    },
    // Allied automaton — brass carbine with a teal sight-lantern
    carbine_ally(b) {
      b.box(0, -0.4, 0.03, 0.06, 0.28, 0.08, [0.55, 0.4, 0.16], { m: MAT.brass });
      b.tube([0, -0.5, 0.06], [0, -0.98, 0.06], 0.026, 0.022, GM, { sides: 8, m: MAT.metal });
      b.box(0, -0.3, -0.03, 0.05, 0.22, 0.09, [0.2, 0.12, 0.07], { rot: [0.2, 0, 0], m: MAT.wood });
      b.ball(0, -0.5, 0.12, 0.03, 0.04, 0.03, [0.3, 1.4, 1.25], { seg: 5, g: 0.95 });
      b.ring(0, -0.78, 0.06, 0.03, 0.008, BR, 'y', { segs: 8, sides: 4, m: MAT.brass });
    },
    // Enemy receipt-collector — stamping pistol with a red slit
    pistol_clerk(b) {
      b.box(0, -0.4, 0.02, 0.045, 0.16, 0.07, [0.06, 0.05, 0.07], { m: MAT.metal });
      b.tube([0, -0.46, 0.05], [0, -0.82, 0.05], 0.022, 0.018, [0.07, 0.06, 0.08], { sides: 6, m: MAT.metal });
      b.box(0, -0.62, 0.075, 0.01, 0.3, 0.01, [1.8, 0.2, 0.15], { g: 0.95 });
      b.tube([0, -0.4, 0.09], [0, -0.45, 0.09], 0.04, 0.04, [0.9, 0.86, 0.74], { sides: 8, m: MAT.cloth });
      b.box(0, -0.35, -0.04, 0.036, 0.07, 0.11, [0.12, 0.05, 0.05], { rot: [0.3, 0, 0], m: MAT.leather });
    },
    rifle_sniper(b) {
      b.box(0, -0.42, 0.02, 0.05, 0.3, 0.07, [0.06, 0.05, 0.07], { m: MAT.metal });
      b.tube([0, -0.55, 0.05], [0, -1.35, 0.05], 0.02, 0.016, [0.08, 0.07, 0.09], { sides: 6, m: MAT.metal });
      b.tube([0, -0.5, 0.11], [0, -0.82, 0.11], 0.03, 0.03, [0.1, 0.09, 0.11], { sides: 8, m: MAT.metal });
      b.ball(0, -0.83, 0.11, 0.032, 0.015, 0.032, [1.9, 0.2, 0.15], { seg: 6, g: 0.95 });
      b.ball(0, -0.49, 0.11, 0.032, 0.015, 0.032, [1.4, 0.2, 0.15], { seg: 6, g: 0.9 });
      b.box(0, -0.3, -0.03, 0.045, 0.24, 0.09, [0.1, 0.05, 0.05], { rot: [0.2, 0, 0], m: MAT.wood });
    },
    // Left-hand ledger of the enemy clerk (red glowing pages)
    ledger(b) {
      b.box(0, -0.36, 0.0, 0.22, 0.05, 0.3, [0.3, 0.06, 0.06], { m: MAT.leather });
      b.box(0, -0.36, 0.0, 0.19, 0.046, 0.27, [1.6, 0.4, 0.28], { g: 0.7 });
      b.box(0.1, -0.36, 0.0, 0.015, 0.055, 0.3, [0.5, 0.35, 0.12], { m: MAT.brass });
    },
  };
  V.Weapons = { build(b, kind) { if (W[kind]) W[kind](b); } };
})();
