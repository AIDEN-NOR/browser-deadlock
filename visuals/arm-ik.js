// visuals/arm-ik.js — analytical two-bone arm IK (Clavicle->Arm->Forearm->Hand) reusing the
// Phase 3.2 two-bone solver. Produces hand targets derived from aim + support-grip; elbow poles
// keep elbows out/down; weights allow smooth blending. Cosmetic only.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  class ArmIK {
    constructor(asset, heroId) {
      this.heroId = heroId;
      this.asset = asset;
      this.I = Object.create(null);
      asset.nodes.forEach((n, i) => { if (n.name) this.I[n.name] = i; });
      this.wL = 0; this.wR = 0;   // current IK weights
      this.tgtL = [0,0,0]; this.tgtR = [0,0,0];
      this.poleL = [0,0,0]; this.poleR = [0,0,0];
      this.enabled = true;
    }
    // Solve both arms to targets in model space. hands: { right:[x,y,z]|null, left:[x,y,z]|null }.
    // targetWeight: desired blend (0 disables). twoHanded: support hand follows grip.
    solve(animator, dt, hands, targetWeight, opts) {
      const FIK = V.FootIK; if (!FIK) return;
      const o = opts || {};
      const w = clamp(targetWeight, 0, 1);
      this.wR += (w - this.wR) * (1 - Math.exp(-12 * (dt || 0.016)));
      this.wL += (w - this.wL) * (1 - Math.exp(-12 * (dt || 0.016)));
      if (this.wR < 0.01 && this.wL < 0.01) return;
      const legs = [];
      if (hands.right && this.wR > 0.01) {
        legs.push({ thigh: 'ArmR', shin: 'Forearm_R', foot: 'Hand_R', target: hands.right, pole: o.poleR || this._defaultPole('R'), weight: this.wR, chain: 'R' });
      }
      if (hands.left && this.wL > 0.01) {
        legs.push({ thigh: 'ArmL', shin: 'Forearm_L', foot: 'Hand_L', target: hands.left, pole: o.poleL || this._defaultPole('L'), weight: this.wL, chain: 'L' });
      }
      if (legs.length) animator.applyArmIK(legs);
    }
    _defaultPole(side) {
      // Elbows point slightly outward (+/-X) and downward/back so they never invert.
      return side === 'R' ? [0.6, -0.4, -0.5] : [-0.6, -0.4, -0.5];
    }
  }
  V.ArmIK = ArmIK;
})();
