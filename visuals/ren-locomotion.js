// visuals/ren-locomotion.js — Phase 11 Milestone D: disciplined samurai locomotion for Ren.
// Ren renders as rigid lamellar plates (visuals/ren.js) outside the skinned pipeline, so it gets its
// own lightweight procedural gait state: distance-driven phase (no foot slide), smoothed turn
// direction (kills the hard reverse snap), heel-to-toe foot roll, lower centre of gravity, landing
// absorption, and turn-in-place stepping. Pure math; no gameplay or rig changes. Armour articulation
// in ren.js is untouched — this only supplies scalars it layers on.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const step = (x, t, rate, dt) => x + (t - x) * (1 - Math.exp(-rate * dt));
  const PI = Math.PI;

  class RenLocomotion {
    constructor() {
      this.phase = 0;
      this.dirSmooth = 1;
      this.speed = 0;
      this.wasAir = false;
      this.peakFall = 0;
      this.landK = 0; this.landDrop = 0; this.landBend = 0; this.landLevel = 'light';
      this.crouch = 0;           // lower centre of gravity (samurai stance)
      this.prevSpeed = 0;
      this.turnStep = 0; this.turnPhase = 0;
      this.prevYaw = null; this.turnVel = 0;
      this.footRollL = 0; this.footRollR = 0;
      this.turnLiftL = 0; this.turnLiftR = 0;
      this.dir = 1;
      this._out = { phase: 0, dir: 1, run: 0, crouch: 0, landDrop: 0, landBend: 0, landK: 0, footRollL: 0, footRollR: 0, turnLiftL: 0, turnLiftR: 0, landLevel: 'light' };
    }

    // inp: { speed, run, zip, slide, air, vy, yaw, dirSign }
    update(dt, inp) {
      dt = clamp(dt || 0, 0, 0.08);
      const out = this._out;
      if (dt <= 0) return out;
      const run = clamp(inp.run || 0, 0, 1);
      const speed = Math.max(0, inp.speed || 0);
      const grounded = !inp.zip && !inp.slide && (inp.air || 0) < 0.05;

      // smoothed reverse direction (no instant +1/-1 snap that teleports the gait)
      const dirT = (inp.dirSign || 1) < 0 ? -1 : 1;
      this.dirSmooth = step(this.dirSmooth, dirT, 9, dt);
      this.dir = this.dirSmooth >= 0 ? 1 : -1;

      // distance-driven phase so feet do not slide; cadence scales with speed
      const cadence = 2.5 - .85 * run;
      if (grounded) { this.phase += Math.min(17, speed * cadence) * dt * this.dirSmooth; if (this.phase > 1e4 || this.phase < -1e4) this.phase %= (2*PI); }

      // ankle/gait foot roll across the stride (heel -> toe), bounded
      const roll = Math.sin(this.phase + 0.5) * 0.16 * run;
      this.footRollL = roll; this.footRollR = -roll;

      // landing detection from real vertical velocity
      const air = (inp.air || 0) > 0.03;
      if (air) this.peakFall = Math.min(this.peakFall, inp.vy || 0);
      else if (this.wasAir && grounded) {
        const inten = clamp((-(this.peakFall || 0) - 2) / 16, 0, 1);
        this.landLevel = inten < 0.22 ? 'light' : inten < 0.6 ? 'medium' : 'heavy';
        this.landK = 1; this.peakFall = 0;
      }
      this.wasAir = air;
      const rec = this.landLevel === 'heavy' ? 3.0 : this.landLevel === 'medium' ? 4.6 : 8.0;
      this.landK = step(this.landK, 0, rec, dt);
      const amt = this.landLevel === 'heavy' ? 1.0 : this.landLevel === 'medium' ? 0.6 : 0.3;
      this.landDrop = this.landK * amt * 0.12;      // downward body drop
      this.landBend = this.landK * amt * 0.55;      // extra knee bend on absorption

      // lower centre of gravity: constant samurai settle + deeper while moving
      const crouchT = grounded ? (0.018 + 0.028 * run) : 0.0;
      this.crouch = step(this.crouch, crouchT, 8, dt);

      // turn-in-place: quick yaw at low speed lifts feet alternately
      let yawRate = 0;
      const yaw = inp.yaw || 0;
      if (this.prevYaw !== null) { let d = yaw - this.prevYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yawRate = d / dt; }
      this.prevYaw = yaw;
      this.turnVel = step(this.turnVel, clamp(yawRate, -6, 6), 10, dt);
      const lowSpeed = clamp(1 - speed * 0.4, 0, 1);
      const wantTurn = grounded ? clamp((Math.abs(this.turnVel) - 0.7) / 3.0, 0, 1) * lowSpeed : 0;
      this.turnStep = step(this.turnStep, wantTurn, 10, dt);
      this.turnPhase += dt * (3.2 + Math.abs(this.turnVel) * 2.0);
      const ts = this.turnStep * 0.5;
      this.turnLiftL = Math.max(0, Math.sin(this.turnPhase)) * ts;
      this.turnLiftR = Math.max(0, Math.sin(this.turnPhase + PI)) * ts;

      out.phase = this.phase; out.dir = this.dirSmooth; out.run = run;
      out.crouch = this.crouch; out.landDrop = this.landDrop; out.landBend = this.landBend;
      out.landK = this.landK; out.landLevel = this.landLevel;
      out.footRollL = this.footRollL; out.footRollR = this.footRollR;
      out.turnLiftL = this.turnLiftL; out.turnLiftR = this.turnLiftR;
      return out;
    }
  }

  V.RenLocomotion = RenLocomotion;
})();
