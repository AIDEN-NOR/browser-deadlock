// visuals/creep-anim.js — lightweight allocation-free procedural skeletal animation for the
// skinned creep GLBs (marshal.glb / sentinel.glb). Drives the existing 9-bone skeleton:
// walk/march (velocity-scaled), attack windup+strike, directional hit-flinch, knockdown/trip
// (c.fall from game.js), get-up recovery and death collapse. Cosmetic only.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x,a,b) => (x<a?a:x>b?b:x);
  const step = (x,t,r,dt) => x + (t-x)*(1-Math.exp(-r*dt));
  const PI = Math.PI;

  // The creeps share the hero 9-joint base names; verify (Root/Spine/Head/ArmL/ArmR/ThighL/ThighR/ShinL/ShinR).
  const JOINTS = ['Root','Spine','Head','ArmL','ArmR','ThighL','ThighR','ShinL','ShinR'];

  class CreepAnimator {
    constructor(asset) {
      this.asset = asset;
      this.I = Object.create(null);
      asset.nodes.forEach((n,i)=>{ if(n.name) this.I[n.name]=i; });
      this.phase = Math.random()*PI*2;
      this.idlePhase = Math.random()*PI*2;
      this.speed = 0; this.attack = 0; this.flinch = 0; this.death = 0; this.getup = 0;
      this._lastShoot = 0;
      this.offsets = Object.create(null);
      for (const j of JOINTS) this.offsets[j] = [0,0,0];
    }
    // inp: { speed, shoot (rising edge), shootCd, hurt (0..1), fall (signed -1..1), dead, dt }
    update(dt, inp) {
      dt = clamp(dt||0, 0, 0.05); if (dt<=0) return null;
      const o = this.offsets; for (const j of JOINTS) { const a=o[j]; a[0]=a[1]=a[2]=0; }
      const fall = clamp(inp.fall||0, -1, 1);
      const knockdown = Math.abs(fall);
      this.death = step(this.death, inp.dead?1:0, inp.dead?5:12, dt);
      const standing = clamp(1 - Math.max(knockdown, this.death), 0, 1);

      const v = clamp((inp.speed||0)/6, 0, 1.4);
      this.speed = step(this.speed, v * standing, 8, dt);
      if (this.speed > 0.03) this.phase += dt * (2.6 + 2.8*this.speed);
      this.idlePhase += dt * 2.1;

      // walk/march cycle (opposite arm/leg swing), damped out when knocked down or dead
      const ph = this.phase, s = Math.sin(ph), A = clamp(this.speed, 0, 1.2) * standing;
      o.ThighL[0] = -s*0.52*A; o.ThighR[0] = s*0.52*A;
      o.ShinL[0] = (0.14 + 0.52*Math.max(0, Math.cos(ph)))*A;
      o.ShinR[0] = (0.14 + 0.52*Math.max(0, Math.cos(ph+PI)))*A;
      o.ArmL[0] = s*0.38*A; o.ArmR[0] = -s*0.38*A;
      o.Spine[0] = 0.08*A; o.Spine[1] = -s*0.10*A;
      o.Root[2] = s*0.04*A;
      o.Head[1] = s*0.06*A;

      // subtle idle breathing / readiness sway when standing still
      const idleW = clamp(1 - A * 2.5, 0, 1) * standing;
      if (idleW > 0.01) {
        const br = Math.sin(this.idlePhase);
        o.Spine[0] += 0.035 * br * idleW;
        o.Head[1] += 0.05 * Math.sin(this.idlePhase * 0.65) * idleW;
        o.ArmL[2] += (0.06 + 0.025 * br) * idleW;
        o.ArmR[2] -= (0.06 + 0.025 * br) * idleW;
      }

      // attack aim & recoil driven by shoot pulse (raises weapon arm along line of fire)
      if (inp.shoot && !this._lastShoot) this.attack = 1;
      this._lastShoot = inp.shoot ? 1 : 0;
      this.attack = Math.max(0, this.attack - dt / 0.42);
      if (this.attack > 0 && standing > 0.2) {
        const ap = 1 - this.attack; // 0..1
        const kick = ap < 0.28 ? Math.sin((ap / 0.28) * PI) : 0;
        const hold = ap < 0.75 ? 1 : clamp((1 - ap) / 0.25, 0, 1);
        o.ArmR[0] = (-1.18 * hold - 0.24 * kick) * standing;
        o.ArmL[0] = (-0.75 * hold - 0.10 * kick) * standing;
        o.Spine[0] -= 0.08 * kick * standing;
        o.Spine[1] += (0.14 * hold - 0.12 * kick) * standing;
        o.Head[0] += 0.06 * kick * standing;
      }

      // expressive directional hit-flinch & stagger recoil (pelvis rock, torso twist, head whiplash, arms fling)
      this.flinch = step(this.flinch, inp.hurt||0, (inp.hurt||0) > this.flinch ? 28 : 9, dt);
      if (this.flinch > 0.01) {
        const f = this.flinch;
        const hd = clamp(inp.hurtDir || 0, -1, 1);
        o.Root[0] -= 0.22 * f;
        o.Root[2] += hd * 0.14 * f;
        o.Spine[0] += 0.68 * f;
        o.Spine[1] += hd * 0.48 * f;
        o.Head[0] += 0.52 * f;
        o.Head[1] -= hd * 0.35 * f;
        o.ArmR[0] += 0.48 * f; o.ArmR[2] -= 0.42 * f;
        o.ArmL[0] += 0.55 * f; o.ArmL[2] += 0.42 * f;
        o.ThighL[0] += 0.24 * f; o.ShinL[0] += 0.28 * f;
      }

      // knockdown / trip: c.fall is signed -1..1. Pose to lying angle + legs drawn up.
      if (knockdown > 0.02) {
        const k = knockdown;
        o.Root[0] += -fall * 1.25;
        o.Spine[0] += 0.35*k; o.Head[0] += 0.25*k;
        o.ThighL[0] += 0.85*k; o.ThighR[0] += 0.65*k;
        o.ShinL[0] += 0.55*k; o.ShinR[0] += 0.45*k;
        o.ArmL[0] += 0.55*k; o.ArmR[0] += 0.45*k;
      }

      // death collapse
      if (this.death > 0.01) {
        const d = this.death;
        o.Root[0] += -1.1*d; o.Spine[0] += 0.6*d; o.Head[0] += 0.5*d;
        o.ArmL[0] += 0.7*d; o.ArmR[0] += 0.7*d; o.ThighL[0] += 0.4*d; o.ThighR[0] += 0.4*d;
      }
      return o;
    }
  }
  V.CreepAnimator = CreepAnimator;
})();
