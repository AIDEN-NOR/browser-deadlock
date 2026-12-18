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
      this.speed = 0; this.attack = 0; this.flinch = 0; this.death = 0; this.getup = 0;
      this._lastShoot = 0;
      this.offsets = Object.create(null);
      for (const j of JOINTS) this.offsets[j] = [0,0,0];
    }
    // inp: { speed, shoot (rising edge), shootCd, hurt (0..1), fall (signed -1..1), dead, dt }
    update(dt, inp) {
      dt = clamp(dt||0, 0, 0.05); if (dt<=0) return null;
      const o = this.offsets; for (const j of JOINTS) { const a=o[j]; a[0]=a[1]=a[2]=0; }
      const v = clamp((inp.speed||0)/6, 0, 1.4);
      this.speed = step(this.speed, v, 8, dt);
      if (this.speed > 0.03) this.phase += dt * (2.2 + 2.4*this.speed);

      // walk/march cycle (opposite arm/leg swing)
      const ph = this.phase, s = Math.sin(ph), c = Math.cos(ph), A = clamp(this.speed,0,1.2);
      o.ThighL[0] = -s*0.5*A; o.ThighR[0] = s*0.5*A;
      o.ShinL[0] = (0.12 + 0.5*Math.max(0,Math.cos(ph)))*A; o.ShinR[0] = (0.12 + 0.5*Math.max(0,Math.cos(ph+PI)))*A;
      o.ArmL[0] = s*0.35*A; o.ArmR[0] = -s*0.35*A;
      o.Spine[0] = 0.08*A; o.Spine[1] = -s*0.08*A;
      o.Head[1] = s*0.05*A;

      // attack windup & strike driven by shoot pulse
      if (inp.shoot && inp.shoot !== this._lastShoot) this.attack = 1;
      this._lastShoot = inp.shoot;
      this.attack = Math.max(0, this.attack - dt / 0.32);
      if (this.attack > 0) {
        const ap = 1 - this.attack; // 0..1
        const wind = ap<0.4 ? Math.sin(ap/0.4*PI*0.5) : 0;
        const strike = ap>=0.4 && ap<0.7 ? Math.sin((ap-0.4)/0.3*PI) : 0;
        o.ArmR[0] -= (0.5*wind + 1.0*strike);
        o.ArmL[0] -= (0.3*wind + 0.6*strike);
        o.Spine[1] += (0.2*wind - 0.3*strike); // creeps have no Chest joint; Spine carries torso twist
        o.Head[0] += 0.1*wind;
      }

      // directional hit-flinch (brief)
      this.flinch = step(this.flinch, inp.hurt||0, 16, dt);
      if (this.flinch > 0.01) {
        const f = this.flinch;
        o.Spine[0] += 0.65*f; o.Head[0] += 0.4*f;
        o.ArmR[0] += 0.4*f; o.ArmL[0] += 0.4*f;
        o.Spine[1] += (inp.hurtDir||0)*0.3*f;
      }

      // knockdown / trip: c.fall is signed -1..1. Pose to lying angle + legs up, then get up.
      const fall = clamp(inp.fall||0, -1, 1);
      const knockdown = Math.abs(fall);
      if (knockdown > 0.02) {
        const k = knockdown;
        // Root pitches the whole body toward the ground; knees draw up while prone.
        o.Root[0] += -fall * 1.25;
        o.Spine[0] += 0.35*k; o.Head[0] += 0.25*k;
        o.ThighL[0] += 0.9*k; o.ThighR[0] += 0.7*k;
        o.ShinL[0] += 0.6*k; o.ShinR[0] += 0.5*k;
        o.ArmL[0] += 0.6*k; o.ArmR[0] += 0.5*k;
      }

      // death collapse
      this.death = step(this.death, inp.dead?1:0, inp.dead?5:12, dt);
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
