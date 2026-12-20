// visuals/combat-poses.js — hero combat action layer: fire recoil, reload, melee chain, heavy
// melee, tactical cover & peek, and death/respawn collapse. Additive skeletal offsets on top of
// locomotion/aim/abilities. Priority (high→low): death > R > heavy/Q/E > reload > light melee >
// recoil > cover peek > locomotion. Cosmetic only; never changes gameplay logic or timing.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const PI = Math.PI, D2R = PI / 180;
  const step = (x, t, rate, dt) => x + (t - x) * (1 - Math.exp(-rate * dt));

  // Joints we may touch. All names verified against the hero GLBs.
  const JOINTS = ['Root','Spine','Chest','Neck','Head','Clavicle_L','Clavicle_R','ArmL','ArmR','Forearm_L','Forearm_R','Hand_L','Hand_R'];

  class Spring3 {
    constructor(k, c) { this.k=k; this.c=c; this.x=[0,0,0]; this.v=[0,0,0]; }
    step(target, dt) {
      const n = Math.max(1, Math.ceil(dt/0.008)), h = dt/n;
      for (let i=0;i<n;i++) for (let a=0;a<3;a++) { const acc = -this.k*(this.x[a]-target[a]) - this.c*this.v[a]; this.v[a]+=acc*h; this.x[a]+=this.v[a]*h; }
      return this.x;
    }
    reset(){ this.x=[0,0,0]; this.v=[0,0,0]; }
  }

  class CombatPoseController {
    constructor(heroId) {
      this.heroId = heroId;
      this.recoil = new Spring3(220, 26);       // fast kick, quick recover
      this.meleeW = new Spring3(160, 22);
      this.reloadBlend = 0; this.coverBlend = 0; this.peekBlend = 0; this.deathBlend = 0;
      this._prevRecoil = 0; this.combo = 0; this.comboTimer = 0;
      this.heavy = 0; this.heavyActive = false;
      this.offsets = Object.create(null);
      for (const j of JOINTS) this.offsets[j] = [0,0,0];
      this.armIKScale = 1;
      this.suppressAbility = false;
      this.priorityTier = 0;
    }
    reset() { this.recoil.reset(); this.meleeW.reset(); this.reloadBlend=this.coverBlend=this.peekBlend=this.deathBlend=0; this._prevRecoil=0; this._prevSwing=0; this.combo=0; this.heavy=0; this.heavyActive=false; }
    triggerHeavy() { this.heavyActive = true; this.heavy = 1; }

    // inp: { recoil, reloadTimer, reloadDuration, meleeSwing, meleeMaxCd, coverBlend, peekBlend,
    //        peekSide, dead, speed, aimYaw }
    update(dt, inp) {
      dt = clamp(dt || 0, 0, 0.05);
      if (dt <= 0) return null;
      const o = this.offsets;
      for (const j of JOINTS) { const a = o[j]; a[0]=a[1]=a[2]=0; }
      this.armIKScale = 1; // reset each frame; suppressions below lower it
      const hero = this.heroId;
      const weight = hero === 'cobb_the_drowning' ? 1.25 : hero === 'sister_sulfur' ? 0.72 : 1.0;

      // ---- fire recoil: detect rising edge of recoil impulse, spring kicks back & recovers.
      const rec = inp.recoil || 0;
      if (rec > this._prevRecoil + 0.2) {
        // scale kick to rapid fire without accumulation (impulse, not additive set)
        this.recoil.v[0] += 1.65 * weight;   // pitch up (negative x rotation handled below)
        this.recoil.v[2] += (Math.random()-0.5) * 0.25 * weight;
      }
      this._prevRecoil = rec;
      const rk = this.recoil.step([0,0,0], dt);
      const recoilW = clamp((inp.recoil||0) > 0 ? 0.85 : 0.7, 0, 1);
      o.Hand_R[0] -= rk[0]*0.5; o.Forearm_R[0] -= rk[0]*0.7; o.ArmR[0] -= rk[0]*0.9;
      o.Clavicle_R[0] -= rk[0]*0.4; o.Chest[0] -= rk[0]*0.35; o.Chest[2] += rk[2]*0.5; o.Head[0] += rk[0]*0.2;

      // ---- reload: multi-stage, synced to reloadTimer. Releases armIK in mid-sequence.
      const rt = inp.reloadTimer || 0;
      this.reloadBlend = step(this.reloadBlend, rt > 0 ? 1 : 0, 12, dt);
      if (rt > 0) {
        const dur = inp.reloadDuration || 1.25;
        const prog = clamp(1 - rt / dur, 0, 1); // 0 start -> 1 end
        // stage weights: tilt(.0-.25) grab(.25-.55) insert(.55-.85) rack(.85-1)
        const tilt = Math.sin(clamp(prog/0.25,0,1)*PI*0.5)*Math.sin(clamp((1-prog)/.15,0,1)*PI*.5);
        // Reach to belt, place cartridge, then return to the weapon.
        const reach = Math.sin(clamp((prog-.18)/.45,0,1)*PI)**2*this.reloadBlend;
        const inward = this.heroId==='sister_sulfur' ? .19 : .31;
        o.Clavicle_L[1] += inward*reach;
        o.ArmL[2] -= .26*reach;
        o.Forearm_L[1] += .35*reach;
        o.Hand_R[2] += inward*tilt*this.reloadBlend;
        o.Chest[1] -= .12*reach;
        const insert = prog>0.55 && prog<0.85 ? Math.sin((prog-0.55)/0.3*PI) : 0;
        const rack = prog>0.85 ? Math.sin((prog-0.85)/0.15*PI) : 0;
        const rb = this.reloadBlend;
        o.Chest[0] += (0.10*tilt + 0.05*insert) * rb;
        o.Hand_R[0] += (0.9*tilt) * rb; o.Forearm_R[0] += (1.1*tilt) * rb;
        o.ArmR[0] += (0.35*tilt) * rb;
        o.Hand_L[0] += (0.7*insert + 0.4*rack) * rb; o.Forearm_L[0] += (0.9*insert) * rb;
        o.ArmL[0] += (0.25*insert) * rb; o.Head[0] += 0.12*tilt*rb;
        this.armIKScale = Math.min(this.armIKScale, 1 - 0.9*rb);
      }

      // ---- melee chain: combatFeel.meleeSwing counts down from 0.26. Derive strike phase.
      const swing = inp.meleeSwing || 0;
      const inSwing = swing > 0;
      if (inSwing && !(this._prevSwing > 0)) {
        this.combo = inp.comboStep || (this.combo % 3) + 1;
        this.comboTimer = 1.1;
      }
      this._prevSwing = swing;
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer <= 0) this.combo = 0;
      if (inSwing) {
        const sp = clamp(1 - swing / .26, 0, 1);
        // Fast contact, then a longer deceleration and a small counter-turn.
        const peak = this.combo === 3 ? .44 : .33;
        const u = sp < peak ? sp/peak : (1-sp)/(1-peak);
        const strike = u*u*(3-2*u);
        // per-combo variation: step1 diagonal R->L, step2 L->R, step3 overhead
        const dirSign = this.combo === 2 ? 1 : this.combo === 3 ? 0 : -1;
        const w = strike;
        const follow = Math.sin(PI*sp)*Math.sin(2*PI*sp);
        o.Chest[0] += this.combo===3 ? .29*w : .08*w;
        o.Spine[1] += dirSign*.22*follow;
        o.Clavicle_R[1] += dirSign*.21*w;
        o.Hand_R[0] -= .24*follow;
        o.Chest[1] += dirSign * 0.35 * w; o.Spine[1] += dirSign * 0.18 * w;
        o.ArmR[0] -= 0.9 * w; o.Forearm_R[0] += 0.5 * w; o.ArmR[2] += (dirSign||-1) * 0.4 * w;
        if (this.combo === 3) { o.ArmR[0] -= 1.2*w; o.ArmL[0] -= 0.9*w; o.Forearm_L[0]+=0.6*w; }
        o.Head[1] += dirSign * 0.12 * w;
        this.armIKScale = 0;
      }

      // ---- heavy melee (also used as Cobb's Q lunge follow-through): windup→strike→recover.
      if (this.heavy > 0) {
        this.heavy = Math.max(0, this.heavy - dt / 0.6);
        const hp = 1 - this.heavy; // 0..1
        const windup = hp < 0.35 ? Math.sin(hp/0.35*PI*0.5) : 0;
        const strike = hp >= 0.35 && hp < 0.65 ? Math.sin((hp-0.35)/0.3*PI) : 0;
        const rec2 = hp >= 0.65 ? Math.sin((hp-0.65)/0.35*PI) : 0;
        const W = weight;
        o.Chest[1] += (-0.5*windup + 0.9*strike - 0.3*rec2) * W;
        o.Spine[1] += (-0.25*windup + 0.45*strike) * W;
        o.ArmR[0] += (-0.6*windup - 1.1*strike) * W;
        o.ArmR[2] += (-0.8*windup + 0.8*strike) * W;
        o.Forearm_R[0] += (0.4*windup + 0.9*strike) * W;
        o.ArmL[0] += (-0.3*windup - 0.6*strike) * W;
        o.Chest[0] += (0.12*windup + 0.2*strike) * W;
        o.Head[0] += (0.1*windup + 0.15*strike) * W;
        this.armIKScale = 0;
        if (this.heavy <= 0) this.heavyActive = false;
      }

      // ---- cover & peek: crouch/brace behind wall, lean around edge.
      this.coverBlend = step(this.coverBlend, (inp.coverBlend||0), 10, dt);
      this.peekBlend = step(this.peekBlend, (inp.peekBlend||0), 10, dt);
      if (this.coverBlend > 0.01) {
        const cb = this.coverBlend * (1 - this.peekBlend);
        o.Spine[0] += 0.18 * cb; o.Chest[0] += 0.22 * cb; o.Head[0] -= 0.12*cb;
        o.ArmR[0] += 0.3*cb; o.Forearm_R[0] += 0.4*cb; // brace weapon up
        o.ArmL[0] += 0.2*cb;
      }
      if (this.peekBlend > 0.01) {
        const side = (inp.peekSide || 1) * this.peekBlend;
        o.Chest[1] += 0.4 * side; o.Spine[1] += 0.2 * side; o.Head[1] += 0.25*side;
        o.Chest[2] += -0.2 * side; o.Root[2] += -0.08 * side;
        o.ArmR[0] += -0.2 * this.peekBlend; // extend weapon around corner
      }

      // ---- death collapse: fold forward, knees buckle visually via spine/chest; reset on respawn.
      this.deathBlend = step(this.deathBlend, inp.dead ? 1 : 0, inp.dead ? 6 : 14, dt);
      if (this.deathBlend > 0.01) {
        const d = this.deathBlend;
        o.Spine[0] += 0.9*d; o.Chest[0] += 0.7*d; o.Head[0] += 0.5*d;
        o.ArmR[0] += 0.6*d; o.ArmL[0] += 0.5*d; o.Forearm_R[0] += 0.4*d; o.Forearm_L[0]+=0.4*d;
        this.armIKScale = 0;
      }

      // priority tier (for arbitration/debug)
      this.priorityTier = this.deathBlend>0.01?7 : (inp.abilityR?6 : (this.heavy>0||inSwing&&this.combo===3?5 : (rt>0?4 : (inSwing?3 : ((inp.recoil||0)>0.01?2 : (this.peekBlend>0.01?1:0))))));
      this.suppressAbility = this.deathBlend > 0.5;
      return { offsets: o, armIKScale: this.armIKScale };
    }
  }

  V.CombatPoseController = CombatPoseController;
})();
