// visuals/upper-body.js — independent upper-body aiming, head tracking, directional hit
// reactions, secondary clothing motion and procedural weapon inertia. Pure cosmetic math;
// it never changes gameplay aim, recoil, damage, fire rate or projectile direction.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const step = (x, t, rate, dt) => x + (t - x) * (1 - Math.exp(-rate * dt));
  const PI = Math.PI, RAD = PI / 180;

  // Character personality: how the aim is distributed and how reactive each feels.
  const PROFILE = {
    maestro_noir:      { aimRate: 14, headLead: 1.25, shoulderLimit: 62, headLimit: 40, hit: 1.0, weapon: 1.0, cloth: 1.0, recover: 15 },
    sister_sulfur:     { aimRate: 16, headLead: 1.15, shoulderLimit: 52, headLimit: 38, hit: 0.8, weapon: 0.55, cloth: 0.7, recover: 18 },
    cobb_the_drowning: { aimRate: 9,  headLead: 0.85, shoulderLimit: 44, headLimit: 32, hit: 1.35, weapon: 1.4, cloth: 0.55, recover: 8 },
  };

  class UpperBodyController {
    constructor(heroId) {
      this.profile = PROFILE[heroId] || PROFILE.maestro_noir;
      this.aimYaw = 0; this.aimPitch = 0;     // smoothed relative aim (radians)
      this.headYaw = 0; this.headPitch = 0;
      this.breath = Math.random() * 6.28;
      // weapon inertia spring state (relative yaw/pitch and velocity)
      this.wYaw = 0; this.wYawV = 0; this.wPitch = 0; this.wPitchV = 0;
      // hit reaction accumulators per axis (yaw, pitch, roll) with decay timers
      this.hitYaw = 0; this.hitPitch = 0; this.hitRoll = 0; this.hitYawV = 0; this.hitPitchV = 0; this.hitRollV = 0;
      this.cloth = { c1: 0, c1v: 0, c2: 0, c2v: 0, c3: 0, c3v: 0, c4: 0, c4v: 0 };
      this.offsets = Object.create(null);
      for (const n of ['Spine','Spine_02','Chest','Neck','Head','Clavicle_L','Clavicle_R','ArmL','ArmR','Forearm_L','Forearm_R','Hand_L','Hand_R','Coat_1','Coat_2','Coat_3','Coat_4']) this.offsets[n] = [0,0,0];
    }

    reset() { this.aimYaw=this.aimPitch=this.headYaw=this.headPitch=0; this.wYaw=this.wPitch=0; this.wYawV=this.wPitchV=0; this.hitYaw=this.hitPitch=this.hitRoll=0; this.hitYawV=this.hitPitchV=this.hitRollV=0; if(this.cloth){for(const k of ['c1','c2','c3','c4']){this.cloth[k]=0;this.cloth[k+'v']=0;}} }

    // Trigger a directional hit reaction. dir: {yaw offset relative to body} or 'front'/'back'/'left'/'right'.
    // intensity: 0..1 from actual damage; height: optional 0..1 (0=legs,1=head) for localized reaction.
    triggerHit(intensity, dirYawRel, height) {
      const p = this.profile; const k = clamp(intensity, 0, 1) * p.hit;
      // push impulse away from the hit direction
      const yawImpulse = clamp(Math.sin(dirYawRel), -1, 1) * k * 0.9;
      const pitchImpulse = (height !== undefined ? (0.5 - height) : 0.15) * k * 0.6; // hit high -> head back
      this.hitYawV += yawImpulse * 10;
      this.hitPitchV += pitchImpulse * 8;
      this.hitRollV += yawImpulse * 4;
    }

    // inp: { relYaw (aim - body yaw), pitch, speed, vf, vs, accelF, airborne, land, wind, time }
    update(dt, inp) {
      dt = clamp(dt || 0, 0, 0.05);
      if (dt <= 0) return this.offsets;
      const p = this.profile;
      const relYaw = clamp(inp.relYaw || 0, -PI, PI);
      const pitch = clamp(inp.pitch || 0, -1.2, 1.2);
      const lim = p.shoulderLimit * RAD;

      // ---- aim distribution (independently from legs). Total rotates torso toward aim.
      const targetYaw = clamp(relYaw, -lim, lim);
      this.aimYaw = step(this.aimYaw, targetYaw, p.aimRate, dt);
      this.aimPitch = step(this.aimPitch, clamp(pitch, -0.9, 0.9), p.aimRate * 0.9, dt);
      const Ay = this.aimYaw, Ap = this.aimPitch;
      // horizontal distribution (fractions of the *applied* aim that torso will absorb)
      const o = this.offsets;
      const set = (n,x,y,z)=>{const a=o[n]; if(a){a[0]=x;a[1]=y;a[2]=z;}};
      // Spine + Chest carry most; the pelvis stays largely leg-driven (locomotion owns Root).
      set('Spine', -Ap*0.12, Ay*0.20, 0);
      set('Spine_02', -Ap*0.10, Ay*0.18, 0);
      set('Chest', -Ap*0.20, Ay*0.34, 0);
      // clavicles add a little shoulder rotation toward aim
      set('Clavicle_R', -Ap*0.05, Ay*0.05, 0);
      set('Clavicle_L', -Ap*0.03, Ay*0.03, 0);

      // ---- head tracking: leads the torso slightly and counter-stabilizes during turns.
      const headLeadTargetY = clamp(relYaw * p.headLead - this.aimYaw*0.35, -p.headLimit*RAD, p.headLimit*RAD);
      const headLeadTargetP = clamp(pitch * 1.15 - this.aimPitch*0.4, -0.6, 0.6);
      this.headYaw = step(this.headYaw, headLeadTargetY, p.aimRate*1.15, dt);
      this.headPitch = step(this.headPitch, headLeadTargetP, p.aimRate*1.1, dt);
      this.breath += dt * 1.3;
      const idleHead = Math.sin(this.breath*0.7) * 0.012 + Math.sin(this.breath*1.9+1)*0.006;
      set('Neck', -this.headPitch*0.4, this.headYaw*0.4, 0);
      set('Head', -this.headPitch*0.6 + 0.02*Math.sin(this.breath*1.1), this.headYaw*0.6 + idleHead, 0);

      // ---- hit reaction spring integration (critically damped) then decay.
      const kd = p.recover, cd = 2*Math.sqrt(kd);
      this.hitYawV += (-kd*this.hitYaw - cd*this.hitYawV) * dt; this.hitYaw += this.hitYawV*dt;
      this.hitPitchV += (-kd*this.hitPitch - cd*this.hitPitchV) * dt; this.hitPitch += this.hitPitchV*dt;
      this.hitRollV += (-kd*this.hitRoll - cd*this.hitRollV) * dt; this.hitRoll += this.hitRollV*dt;
      this.hitYaw = clamp(this.hitYaw, -0.6, 0.6); this.hitPitch = clamp(this.hitPitch, -0.6, 0.6); this.hitRoll = clamp(this.hitRoll, -0.5, 0.5);
      // apply hit to torso/chest/head additively
      o.Spine[0] += this.hitPitch*0.4; o.Spine[1] += this.hitYaw*0.3; o.Spine[2] += this.hitRoll*0.4;
      o.Chest[0] += this.hitPitch*0.5; o.Chest[1] += this.hitYaw*0.4; o.Chest[2] += this.hitRoll*0.5;
      o.Head[0] += this.hitPitch*0.3; o.Head[1] += this.hitYaw*0.25;

      // ---- weapon inertia: springs lag relative yaw/pitch; subtle sway from motion.
      const swayT = Math.sin(this.breath*1.7)*0.006 + (inp.vs||0)*0.0009;
      const wYawT = clamp(-this.wYaw*0 - (inp.yawRate||0)*0.02, -0.06, 0.06) + swayT;
      const wPitchT = clamp((inp.accelF||0)*0.004 + (inp.land||0)*0.05, -0.06, 0.06);
      const wk = p.weapon*90, wc = 2*Math.sqrt(wk);
      this.wYawV += (wk*(wYawT-this.wYaw) - wc*this.wYawV)*dt; this.wYaw += this.wYawV*dt;
      this.wPitchV += (wk*(wPitchT-this.wPitch) - wc*this.wPitchV)*dt; this.wPitch += this.wPitchV*dt;
      // weapon handled by arm/hand subtle additive (kept tiny to preserve aim)
      o.Hand_R[0] += this.wPitch*0.5; o.Hand_R[1] += this.wYaw*0.5;
      o.Hand_L[0] += this.wPitch*0.3; o.Hand_L[1] += this.wYaw*0.3;

      // ---- secondary clothing: damped angular springs per coat segment with travel lag.
      if (p.cloth > 0.01) {
        const ck = 55*p.cloth, cc = 2*Math.sqrt(ck)*1.05;
        const drive = clamp((inp.vf||0)/9.5, -1.4, 1.4);
        const wind = (inp.wind||0)*0.15;
        const segs = [['c1',0.30],['c2',0.55],['c3',0.8],['c4',1.0]];
        for (const [key, gain] of segs) {
          const target = (-drive*gain - wind*gain + (inp.land||0)*gain*0.6 + Math.sin(this.breath*1.4)*0.01) * (PI/6);
          this.cloth[key+'v'] += (ck*(target-this.cloth[key]) - cc*this.cloth[key+'v'])*dt;
          this.cloth[key] = clamp(this.cloth[key] + this.cloth[key+'v']*dt, -0.9, 0.9);
        }
        o.Coat_1[0] += this.cloth.c1; o.Coat_2[0] += this.cloth.c2; o.Coat_3[0] += this.cloth.c3; o.Coat_4[0] += this.cloth.c4;
      }
      return o;
    }
  }

  V.UpperBodyController = UpperBodyController;
  V.UPPER_BODY_PROFILE = PROFILE;
})();
