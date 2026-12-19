// visuals/body-mechanics.js — procedural pelvis / spine / shoulder biomechanics layer.
// Drives the newly-weighted Spine_01 / Spine_02 / Clavicle_L / Clavicle_R helpers (Phase 7.2
// skinning fix) so pelvis, spine articulation, shoulder motion and weight transfer are finally
// VISIBLE on the rendered geometry. Purely cosmetic: additive offsets consumed by the animator.
//
// Layer order (see skinned-hero.js): base clip -> locomotion -> body-mechanics -> aiming ->
// combat/ability additive -> arm/foot IK -> skin palette. This module never overwrites locomotion;
// it only adds distributed motion on the helper bones + root translation.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const step = (x, t, rate, dt) => x + (t - x) * (1 - Math.exp(-rate * dt));
  const PI = Math.PI;

  // Per-hero anatomy personality (cosmetic scaling only).
  const PHYS = {
    // bob: vertical pelvis amplitude (Cobb: massive but NOT bouncy); lat: weight-shift width;
    // recover: spring settle speed (Cobb slower recovery = heavier body).
    maestro_noir:      { hip: 0.80, spineGain: 1.00, shoulder: 0.90, stab: 1.00, inertia: 1.00, breathe: 1.00, bob: 0.85, lat: 0.90, recover: 1.00 },
    sister_sulfur:     { hip: 1.00, spineGain: 1.05, shoulder: 0.80, stab: 1.10, inertia: 0.80, breathe: 0.85, bob: 0.95, lat: 0.95, recover: 1.15 },
    cobb_the_drowning: { hip: 1.35, spineGain: 0.80, shoulder: 1.30, stab: 0.75, inertia: 1.55, breathe: 0.70, bob: 0.55, lat: 1.30, recover: 0.70 },
  };

  // Joints written by this layer. All names verified against the GLBs (Phase 7.1 audit).
  const RJ = ['Spine_01','Spine_02','Chest','Clavicle_L','Clavicle_R','Neck','Head','Spine'];
  const TJ = ['Root'];

  class BodyMechanics {
    constructor(heroId) {
      this.phys = PHYS[heroId] || PHYS.maestro_noir;
      this.t = Math.random() * 10;
      this.breathPhase = Math.random() * 6.28;
      // smoothed states (springs via exponential step)
      this.hipDrop = 0;      // vertical pelvis compression (landing/gait)
      this.hipSide = 0;      // lateral weight transfer
      this.hipFwd = 0;       // forward pelvis displacement under accel
      this.s1 = 0; this.s2 = 0;               // spine segment rotations (x)
      this.scapL = 0; this.scapR = 0;         // clavicle elevation
      this.counter = 0;                        // spine counter-rotation vs pelvis
      this.rot = Object.create(null);
      this.trn = Object.create(null);
      for (const n of RJ) this.rot[n] = [0,0,0];
      for (const n of TJ) this.trn[n] = [0,0,0];
    }

    reset() {
      this.hipDrop = this.hipSide = this.hipFwd = 0;
      this.s1 = this.s2 = this.scapL = this.scapR = this.counter = 0;
    }

    // inp: { speed, A (stride amp 0..1.25), phase, vf, vs, accelF, accelS, turn, turnVel,
    //        grounded, landK, landLevel, jumpK, dashK, slideK, aimWeight, breatheAmp, recoil }
    update(dt, inp) {
      dt = clamp(dt || 0, 0, 0.05);
      if (dt <= 0) return { rot: this.rot, trn: this.trn };
      const P = this.phys;
      const A = clamp(inp.A || 0, 0, 1.25);
      const ph = inp.phase || 0;
      const grounded = inp.grounded !== false;
      this.t += dt;

      const left = Math.sin(ph), right = Math.sin(ph + PI);
      const stanceL = Math.max(0, Math.cos(ph)), stanceR = Math.max(0, Math.cos(ph + PI));
      const accel = clamp((inp.accelF || 0) / 16, -1, 1);
      const latA = clamp((inp.accelS || 0) / 16, -1, 1);
      const aimW = clamp(inp.aimWeight || 0, 0, 1);

      // ============ PELVIS ============
      // Vertical: 2-bounce per stride (double support). Compress on landing.
      const gaitBob = grounded ? Math.abs(Math.sin(ph)) * 0.5 + Math.max(0, Math.cos(ph * 2)) * 0.5 : 0;
      const landAmt = (inp.landK || 0) * (inp.landLevel === 'heavy' ? 1 : inp.landLevel === 'medium' ? 0.6 : 0.3);
      // Milestone B: center-of-mass sinks slightly under acceleration (weight transfer into the drive).
      const accelSink = Math.abs(clamp((inp.accelF || 0) / 22, -0.6, 0.6)) * 0.026 * P.hip * (0.5 + 0.5 * P.inertia);
      const hipDropTarget = gaitBob * A * 0.022 * P.hip * P.bob + landAmt * 0.085 + (inp.slideK || 0) * 0.05 + (inp.jumpK || 0) * 0.02 + accelSink;
      this.hipDrop = step(this.hipDrop, hipDropTarget, 12 * P.stab * P.recover, dt);
      // Shift toward the supporting leg, anticipating the smoothing delay.
      const dir = inp.vf < -.25 ? -1 : 1;
      const support = Math.cos(ph+.48*dir)*dir;
      const momentum = inp.momentum;
      const side = momentum ? momentum.x : -latA*.4;
      const carry = momentum ? momentum.z : accel*.4;
      const shift = .038*support*A*P.hip*P.lat*(1-.45*aimW);
      const latTarget = grounded ? clamp(shift+.031*side,-.068,.068) : 0;
      this.hipSide = step(this.hipSide, latTarget, 16*P.stab, dt);
      const fwdTarget = grounded ? clamp(carry*.046*P.hip,-.06,.06) : 0;
      this.hipFwd = step(this.hipFwd, fwdTarget, 13 * P.stab, dt);
      const T = this.trn.Root;
      T[0] = this.hipSide;          // lateral weight shift (X = right axis)
      T[1] = -this.hipDrop * 0.55 - .026*(momentum?.brace || 0);  // vertical bob (down positive compression)
      T[2] = this.hipFwd;           // forward/back displacement

      // ============ SPINE (distributed, counter-rotating) ============
      // Segment targets: lower spine reacts to pelvis, upper spine counters + carries lean.
      const lean = inp.lean || 0;
      const s1Target = clamp(lean * 0.45 + accel * 0.10 + landAmt * 0.35, -0.35, 0.35) * P.spineGain;
      const s2Target = clamp(lean * 0.30 - accel * 0.06 - landAmt * 0.22, -0.30, 0.30) * P.spineGain;
      this.s1 = step(this.s1, s1Target, 10 * P.recover, dt);
      this.s2 = step(this.s2, s2Target, 10 * P.recover, dt);
      // Counter-rotation: pelvis yaw (gait) vs chest yaw (opposite). Spread across segments.
      const pelvisYaw = inp.pelvisYaw || 0;
      this.counter = step(this.counter, clamp(-pelvisYaw * 0.55 * (1 - 0.4*aimW), -0.30, 0.30), 9, dt);
      const breathe = Math.sin(this.t * 1.25) * 0.011 * (P.breathe) * (grounded ? 1 - A : 1);
      const brChest = Math.sin(this.t * 1.25 + 0.8) * 0.008 * P.breathe * (grounded ? 1 - A : 0.4);

      const R = this.rot;
      // Spine_01 (lower): pelvis-following bend + counter yaw share.
      R.Spine_01[0] = this.s1;
      R.Spine_01[1] = this.counter * 0.45 + pelvisYaw * 0.18;
      R.Spine_01[2] = -this.hipSide * 2.2 * P.spineGain;
      // Spine_02 (mid): extends the ladder; slight counter-lateral.
      R.Spine_02[0] = this.s2;
      R.Spine_02[1] = this.counter * 0.35;
      R.Spine_02[2] = -this.hipSide * 1.1 * P.spineGain;
      // Chest carries the remaining lean/breathe (it was already weighted pre-7.2).
      R.Chest[0] = brChest + landAmt * 0.10;
      R.Chest[1] = this.counter * 0.20;
      // ============ SHOULDERS (scapular elevation/depression + alternating gait) ============
      // Walking: shoulder opposing the swinging leg rises slightly (clavicle elevation).
      const scapGaitL = (right * 0.045 * A) * P.shoulder;   // left clavicle follows right leg
      const scapGaitR = (left * 0.045 * A) * P.shoulder;
      // Milestone D: shoulder inertia for heavy armour (Cobb). The clavicles lag the body's
      // acceleration and turn, so the mass visibly settles a moment after the torso does.
      const shoulderLag = (P.inertia - 1) * 0.5;
      const scapInertiaL = clamp((inp.accelS || 0) / 20, -0.6, 0.6) * 0.035 * shoulderLag
                         - clamp((inp.turn || 0), -0.4, 0.4) * 0.05 * shoulderLag;
      const scapInertiaR = -scapInertiaL * 0.6;
      // Landing: both shoulders compress downward; jump: elevate.
      const jk = inp.jumpK || 0, lk2 = inp.landK || 0;
      const elevBase = jk * 0.10 - lk2 * 0.12;
      this.scapL = step(this.scapL, scapGaitL + elevBase + breathe * 0.5 + scapInertiaL, 11 * P.recover, dt);
      this.scapR = step(this.scapR, scapGaitR + elevBase + breathe * 0.5 + scapInertiaR, 11 * P.recover, dt);
      // x = shrug (elevation) about the clavicle's lateral axis; y = wrap forward.
      R.Clavicle_L[0] = this.scapL; R.Clavicle_L[2] = this.scapL * 0.4;
      R.Clavicle_R[0] = this.scapR; R.Clavicle_R[2] = -this.scapR * 0.4;
      // ============ NECK / HEAD stabilization ============
      R.Neck[0] = -(this.s1 * 0.35 + this.s2 * 0.30);      // neck counters spine bend
      R.Neck[1] = -this.counter * 0.30;
      R.Head[0] = breathe * 0.6;
      R.Head[1] = -this.counter * 0.15;

      // Scalar summary ONLY when CAVisuals.__animDebug is set (no per-frame allocations otherwise).
      if (V.__animDebug) {
        this.summary = {
          hipDrop: this.hipDrop, hipSide: this.hipSide, hipFwd: this.hipFwd,
          s1: this.s1, s2: this.s2, scapL: this.scapL, scapR: this.scapR, counter: this.counter,
        };
        return { rot: this.rot, trn: this.trn, summary: this.summary };
      }
      this.summary = undefined;
      return this;
    }
  }

  V.BodyMechanics = BodyMechanics;
  V.BODY_MECH_PHYS = PHYS;
})();
