// visuals/locomotion.js — velocity-driven, cosmetic locomotion for GPU-skinned heroes.
// Consumes measured local-frame velocity and produces per-joint Euler offsets (x=swing about X,
// y=turn about Y, z=lean about Z) that the GLB animator layers over the active clip pose.
// No gameplay physics, collision or hitboxes are touched; output is visual only.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const step = (x, t, rate, dt) => x + (t - x) * (1 - Math.exp(-rate * dt));
  const PI = Math.PI;

  // Per-hero personality. All values are cosmetic scaling only.
  const STYLE = {
    // splay: outward thigh angle (rad) so legs never cross; footroll: heel->toe amplitude;
    // stanceYaw: hip turn-out for a grounded base stance.
    maestro_noir:      { stride: 1.16, cadence: 0.94, lean: 0.85, arm: 0.90, inertia: 1.00, settle: 6.5, breathe: 1.00, splay: 0.055, footroll: 0.30, stanceYaw: 0.05, weight: 1.00 },
    sister_sulfur:     { stride: 0.92, cadence: 1.15, lean: 1.05, arm: 0.52, inertia: 0.80, settle: 8.0, breathe: 0.85, splay: 0.075, footroll: 0.34, stanceYaw: 0.03, weight: 0.82 },
    cobb_the_drowning: { stride: 0.80, cadence: 0.78, lean: 1.20, arm: 0.62, inertia: 1.55, settle: 4.4, breathe: 0.70, splay: 0.135, footroll: 0.40, stanceYaw: 0.10, weight: 1.45 },
  };

  // Two velocity filters isolate a change of direction without a one-frame impulse.
  class Momentum {
    constructor() { this.reset(); }
    reset() { this.fastX=this.fastZ=this.slowX=this.slowZ=this.x=this.z=this.brace=0; }
    update(dt,x,z,inertia,grounded) {
      if (!grounded) { this.reset(); return; }
      this.fastX=step(this.fastX,x,30,dt);
      this.fastZ=step(this.fastZ,z,30,dt);
      this.slowX=step(this.slowX,x,8/inertia,dt);
      this.slowZ=step(this.slowZ,z,8/inertia,dt);
      this.x=clamp(this.slowX-this.fastX,-1,1);
      this.z=clamp(this.slowZ-this.fastZ,-1,1);
      this.brace=clamp(Math.hypot(this.x,this.z),0,1);
    }
  }
  V.GaitMomentum = Momentum;

  class LocomotionController {
    constructor(heroId) {
      this.style = STYLE[heroId] || STYLE.maestro_noir;
      this.phase = 0;
      this.momentum = new Momentum();
      this.bank = this.bankVelocity = this.groundBlend = 0;
      this.t = 0;
      this.forward = 1; this.side = 0;
      this.speed = 0; this.vf = 0; this.vs = 0; this.prevVf = 0; this.prevVs = 0;
      this.accelF = 0; this.accelS = 0;
      this.lean = 0; this.lateral = 0; this.turn = 0; this.brake = 0; this.turnVel = 0;
      this.prevYaw = null;
      // Jump / landing / dash / slide procedural state (visual only).
      this.jumpK = 0; this.landK = 0; this.landLevel = 'light'; this.dashDirK = [0,0];
      this.dashK = 0; this.slideK = 0; this.airTime = 0;
      // Dynamic transition state (C2): start push-off, stop brace, reversal plant.
      this.startK = 0; this.stopK = 0; this.reversalK = 0; this.prevSpeedRaw = 0;
      this.moveDirSign = 1;
      this.turnStep = 0; this.turnStepPhase = 0;
      // Milestone B: body inertia (momentum in velocity space) — overshoots on direction change.
      this.momF = 0; this.momS = 0; this.comDrop = 0;
      this._extra = Object.create(null);
      for (const n of ['Root','Spine','Chest','Head','ArmL','ArmR','Forearm_L','Forearm_R','ThighL','ThighR','ShinL','ShinR','Foot_L','Foot_R']) this._extra[n] = [0,0,0];
      this.offsets = Object.create(null);
      for (const n of ['Root','Spine','Chest','Neck','Head','ArmL','ArmR','Forearm_L','Forearm_R','Hand_L','Hand_R','ThighL','ThighR','ShinL','ShinR','Foot_L','Foot_R','Toe_L','Toe_R','Coat_1','Coat_2','Coat_3','Coat_4']) this.offsets[n] = [0,0,0];
    }

    update(dt, inp) {
      dt = clamp(dt || 0, 0, 0.05);
      if (dt <= 0) return this.offsets;
      const s = this.style;
      const vf = inp.vf || 0, vs = inp.vs || 0;
      const cap = Math.max(1, inp.maxSpeed || 9.5);
      const rawSpeed = Math.hypot(vf, vs);
      const spTarget = clamp(rawSpeed / cap, 0, 1.35);
      const spRate = spTarget > this.speed ? 6.0 : 8.5;
      this.speed = step(this.speed, spTarget, spRate / s.inertia, dt);
      this.vf = step(this.vf, vf, 12, dt);
      this.vs = step(this.vs, vs, 12, dt);
      this.accelF = step(this.accelF, clamp((vf - this.prevVf) / dt, -35, 35), 9, dt);
      this.accelS = step(this.accelS, clamp((vs - this.prevVs) / dt, -35, 35), 9, dt);
      const alignment = (vf*this.prevVf + vs*this.prevVs) / Math.max(.001,rawSpeed*this.prevSpeedRaw);
      this.prevVf = vf; this.prevVs = vs;

      // ---- Milestone B: body inertia. A body in motion carries momentum; a fast direction change
      // makes the mass overshoot its feet before the new stance catches it. momF/momS are smoothed
      // in velocity space and decay quickly so steady-state speed is unaffected (only transitions).
      this.momF = step(this.momF, vf, 3.2 / s.inertia, dt);
      this.momS = step(this.momS, vs, 4.0 / s.inertia, dt);
      const momLagF = clamp((vf - this.momF) / cap, -0.5, 0.5);   // >0 when accelerating fwd, <0 when braking
      const momLagS = clamp((vs - this.momS) / cap, -0.5, 0.5);
      // Center-of-mass drop under acceleration: heavier bodies sink more into the drive.
      const comTarget = clamp(Math.abs(this.accelF) / 22, 0, 0.6) * 0.03 * (0.5 + 0.5 * s.inertia);
      this.comDrop = step(this.comDrop, comTarget, 8 / s.inertia, dt);

      // ---- dynamic transition detection: start (0->move), stop (move->0), reversal (dir flip).
      const rawSpd = rawSpeed;
      const dirSign = vf < -0.2 ? -1 : 1;
      if (this.prevSpeedRaw < 0.6 && rawSpd > 1.2) this.startK = 1;           // starting to move
      if (this.prevSpeedRaw > 1.2 && rawSpd < 0.5) this.stopK = 1;            // stopping
      if (this.prevSpeedRaw > 1.2 && alignment < -.35 && rawSpd > 1.0) this.reversalK = 1;
      if (rawSpd > 1.2) this.moveDirSign = dirSign;
      this.prevSpeedRaw = rawSpd;
      this.startK = Math.max(0, this.startK - dt / 0.32);
      this.stopK = Math.max(0, this.stopK - dt / 0.40);
      this.reversalK = Math.max(0, this.reversalK - dt / 0.36);

      const yaw = inp.yaw || 0;
      let yawRate = 0;
      if (this.prevYaw !== null && dt > 0) { let d = yaw - this.prevYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yawRate = d / dt; }
      this.prevYaw = yaw;
      this.turnVel = step(this.turnVel, clamp(yawRate, -6, 6), 10, dt);

      // ---- procedural vertical-state scalars from real gameplay flags/velocity.
      const air = !!inp.airborne && !inp.zip && !inp.ladder;
      if (air) this.airTime += dt; else this.airTime = 0;
      this.jumpK = step(this.jumpK, air ? 1 : 0, 12, dt);
      if (inp.landTrigger) { this.landK = 1; this.landLevel = inp.landLevel || 'light'; }
      const landRec = this.landLevel === 'heavy' ? 3.0 : this.landLevel === 'medium' ? 4.6 : 8.0;
      this.landK = step(this.landK, 0, landRec, dt);
      this.dashK = step(this.dashK, inp.dash ? 1 : 0, 14, dt);
      this.slideK = step(this.slideK, inp.slide ? 1 : 0, 14, dt);
      if (inp.dashDir) { this.dashDirK[0] = inp.dashDir[0]; this.dashDirK[1] = inp.dashDir[1]; }

      const grounded = !inp.airborne && !inp.slide && !inp.zip && !inp.dash && !inp.ladder;
      const moving = this.speed > 0.03 && grounded;
      // Phase advances with real distance travelled, so feet do not slide.
      const travel = Math.max(0, inp.distance || rawSpeed * dt);
      // One revolution covers two steps. Keep cadence bounded at sprint speed.
      const strideLen = Math.max(1.7*s.stride + 2.4*spTarget, rawSpeed/(2.35*s.cadence));
      if (rawSpeed > .05) {
        this.forward = step(this.forward, Math.abs(vf)/rawSpeed, 14, dt);
        this.side = step(this.side, vs/rawSpeed, 14, dt);
      }
      if (moving) this.phase += (travel / Math.max(0.3, strideLen)) * 2 * PI * (vf < -0.25 ? -1 : 1);
      const ph = this.phase;
      const maestro = s === STYLE.maestro_noir;
      this.groundBlend = step(this.groundBlend, grounded ? 1 : 0, 18, dt);
      const A = maestro ? (this.speed < .001 ? 0 : Math.min(1.08,this.speed)*this.groundBlend) : moving ? clamp(this.speed, 0, 1.25) : 0;
      const left = Math.sin(ph), right = Math.sin(ph + PI);
      const back = this.vf < -0.25 ? clamp(-this.vf / cap, 0, 1) : 0;
      const lat = clamp(this.vs / cap, -1, 1);

      // Spring-damper response for lean / lateral / braking / turn.
      const accel = clamp(this.accelF / 16, -1, 1);
      const leanTarget = clamp(0.11 * accel * s.lean + 0.10 * A * s.lean - 0.05 * back, -0.20, 0.22);
      this.lean = step(this.lean, leanTarget, s.settle, dt);
      this.lateral = step(this.lateral, clamp(0.09 * lat * s.lean + 0.02 * clamp(this.accelS / 16, -1, 1), -0.16, 0.16), s.settle, dt);
      const brakeTarget = Math.max(0, -this.accelF / 14) * clamp(this.speed * 1.3, 0, 1);
      this.brake = step(this.brake, brakeTarget, 7.0, dt);
      this.turn = step(this.turn, clamp(-this.turnVel * 0.05, -0.28, 0.28), 8, dt);
      const idle = grounded ? 1 - clamp(this.speed * 3.2, 0, 1) : 0;
      const breathe = Math.sin(this.t * 1.25) * 0.014 * s.breathe * idle;
      const sway = Math.sin(ph * 2 - 0.6) * 0.02 * A * s.inertia;
      this.t += dt;

      const O = this.offsets;
      const set = (n, x, y, z) => { const o = O[n]; if (o) { o[0] = x; o[1] = y; o[2] = z; } };

      // ---- legs: heel-strike -> mid-stance -> toe-off -> swing, with anatomical stance splay.
      // Rising sine brings the leg forward. Fold during recovery and
      // extend before contact, so the planted foot travels backwards.
      const sweep = Math.cos(ph);
      const stanceL = Math.max(0, -sweep), stanceR = Math.max(0, sweep);
      const liftL = Math.max(0, sweep - .28*left);
      const liftR = Math.max(0, -sweep - .28*right);
      const flex = .48 + .64 * Math.min(1,A);
      const kneeL = (.13 + flex*liftL + .16*stanceL)*A + .14*back;
      const kneeR = (.13 + flex*liftR + .16*stanceR)*A + .14*back;
      const hipL = (.59*left + .46*stanceR + .16)*A - .16*back;
      const hipR = (.59*right + .46*stanceL + .16)*A - .16*back;
      const sideStep = 0.32 * A * this.side * left;
      // Outward stance splay: scales from a small grounded base at idle to full gait width while
      // moving (prevents legs crossing from front/rear views without dancing idle).
      const splayL = s.splay * (0.25 + 0.75 * A), splayR = s.splay * (0.25 + 0.75 * A);
      set('ThighL', -hipL*this.forward, 0, -sideStep - splayL);
      set('ThighR', -hipR*this.forward, 0, sideStep + splayR);
      set('ShinL', kneeL, 0, 0); set('ShinR', kneeR, 0, 0);
      const dir = vf < -.25 ? -1 : 1;
      const support = sweep*dir;
      const momentum = this.momentum;
      momentum.update(dt,-vs/cap,vf/cap,s.inertia,grounded);
      const drive = grounded ? Math.min(A,1)*this.forward : 0;
      // +Z is forward. Positive X rotation lowers the toe. Keep the sole
      // flat through mid-stance, then lift the heel while the toe flexes.
      const rear = Math.max(0,-left);
      const front = Math.max(0,left);
      const toeL = rear**4 * clamp(1-support*2,0,1);
      const toeR = front**4 * clamp(1+support*2,0,1);
      const roll = s.footroll*drive*(s===STYLE.cobb_the_drowning ? .68 : 1);
      this.footRollL = roll*(toeL-.56*front**4);
      this.footRollR = roll*(toeR-.56*rear**4);
      this.heelL = .16*Math.max(0,this.footRollL);
      this.heelR = .16*Math.max(0,this.footRollR);
      set('Foot_L',this.footRollL,0,0);
      set('Foot_R',this.footRollR,0,0);
      set('Toe_L',-.86*roll*toeL,0,0);
      set('Toe_R',-.86*roll*toeR,0,0);

      // ---- Milestone A: turn-in-place stepping. When the hero pivots while nearly stationary,
      // alternate small foot lifts so the feet re-plant instead of glue-pivoting. The step alternates
      // at a rate driven by turn speed; amplitude fades out once the hero is moving (walk handles it).
      const turnRateAbs = Math.abs(this.turnVel);
      const lowSpeed = clamp(1 - this.speed * 2.2, 0, 1);
      const wantTurnStep = grounded ? clamp((turnRateAbs - 0.6) / 3.0, 0, 1) * lowSpeed : 0;
      this.turnStep = step(this.turnStep, wantTurnStep, 10, dt);
      this.turnStepPhase += dt * (3.5 + turnRateAbs * 2.2);
      let pivotYaw = 0;
      if (grounded && this.turnStep > 0.02) {
        const dir = this.turnVel < 0 ? -1 : 1;
        const s1 = Math.sin(this.turnStepPhase), s2 = Math.sin(this.turnStepPhase + PI);
        const lift = this.turnStep * 0.34;
        O.ThighL[0] += (-0.55 * Math.max(0, s1)) * lift * this.turnStep;
        O.ThighR[0] += (-0.55 * Math.max(0, s2)) * lift * this.turnStep;
        O.ShinL[0] += (1.1 * Math.max(0, s1)) * lift * this.turnStep;
        O.ShinR[0] += (1.1 * Math.max(0, s2)) * lift * this.turnStep;
        pivotYaw = this.turnStep * 0.12 * dir * (s1 - s2) * 0.5;
      }

      // ---- pelvis / spine: counter-rotation, weight transfer, forward lean, braking settle.
      const pelvisRoll = 0.028 * Math.sin(ph) * A - this.lateral * 0.5;
      const pelvisYaw = 0.09 * left * A + this.turn * 0.6;
      // Milestone B: momentum-driven body lean. When the feet change support faster than the mass
      // (accel/brake/lateral), the torso tips with the residual momentum, then recovers smoothly.
      const momPitch = -momLagF * 0.14 * s.inertia;   // accel -> lean back into the push; brake -> pitch fwd
      const momRoll = momLagS * 0.10 * s.inertia;
      set('Root', 0, pelvisYaw + pivotYaw, pelvisRoll + momRoll * 0.4);
      set('Spine', this.lean + this.brake * 0.06 + breathe + momPitch, -pelvisYaw * 0.35, this.lateral + momRoll * 0.5);
      set('Chest', this.lean * 0.4 + breathe * 0.8 + momPitch * 0.6, -pelvisYaw * 0.55 - this.turn * 0.35, this.lateral * 0.25 + momRoll * 0.3);
      set('Neck', -this.lean * 0.3, this.turn * 0.5, 0);
      // Head stabilization: counter the torso so the gaze stays level.
      set('Head', -this.lean * 0.5, this.turn * 0.4 - pelvisYaw * 0.3, sway * 0.4);
      if (this.style !== STYLE.maestro_noir) {
        set('Coat_1', 0, 0, -this.lean * 0.22);
        set('Coat_2', 0, 0, -this.lean * 0.45 - sway);
        set('Coat_3', 0, 0, -this.lean * 0.68 - sway * 1.2);
        set('Coat_4', 0, 0, -this.lean * 0.92 - sway * 1.5);
      }

      // ---- arms: counter-swing (left leg forward -> right arm forward), softened by aim.
      const aimW = clamp(inp.aimWeight || 0, 0, 1);
      const arm = s.arm * A * (1 - 0.75 * aimW);
      set('ArmL',  left * 0.34 * arm, 0, this.lateral * 0.4);
      set('ArmR',  right * 0.34 * arm, 0, -this.lateral * 0.4);
      set('Forearm_L', (0.18 + 0.20 * Math.max(0, right)) * A * s.arm * (1 - 0.6 * aimW) + 0.10 * back, 0, 0);
      set('Forearm_R', (0.18 + 0.20 * Math.max(0, left))  * A * s.arm * (1 - 0.6 * aimW) + 0.10 * back, 0, 0);
      set('Hand_L', breathe * 0.6, 0, 0); set('Hand_R', breathe * 0.6, 0, 0);

      // ---- jump pose: takeoff compression -> airborne tuck, driven by jumpK & airTime phase.
      const jk = this.jumpK, vy = inp.vy || 0;
      if (jk > 0.001) {
        const rising = clamp(vy / 7, -1, 1);             // +1 takeoff/rising, -1 descending
        const tuck = clamp(0.5 + 0.5 * Math.sin(this.airTime * 3.2), 0, 1) * (1 - Math.abs(rising));
        const addo = (n, x) => { O[n][0] += x; };
        // Milestone C: takeoff push-off — at the very start of a rising jump the support legs EXTEND
        // (push the ground away) before folding into the airborne tuck. Reads as a real launch.
        const pushExt = clamp(1 - this.airTime / 0.20, 0, 1) * clamp(rising, 0, 1);
        addo('ThighL', pushExt * 0.26); addo('ThighR', pushExt * 0.26);
        O.ShinL[0] -= pushExt * 0.34; O.ShinR[0] -= pushExt * 0.34;
        addo('ThighL', -jk * (0.55 + 0.5 * tuck)); addo('ThighR', -jk * (0.45 + 0.55 * tuck));
        O.ShinL[0] += jk * (0.35 + 0.8 * tuck); O.ShinR[0] += jk * (0.30 + 0.8 * tuck);
        O.Foot_L[0] += jk * (-0.12 - 0.1 * tuck); O.Foot_R[0] += jk * (0.12);
        O.Spine[0] += jk * (-0.10 + 0.06 * Math.max(0, rising));      // slight forward at takeoff
        O.ArmL[0] += jk * (-0.45 - 0.4 * tuck); O.ArmR[0] += jk * (-0.45 - 0.4 * tuck);
        O.Forearm_L[0] += jk * 0.5; O.Forearm_R[0] += jk * 0.5;
        O.Head[0] += jk * (0.12 + 0.08 * tuck);          // stabilize head
      }
      // ---- landing absorption: knee/hip compression + forward torso, decays with landK.
      const lk = this.landK;
      if (lk > 0.001) {
        // Milestone C: weight-dependent landing. Heavier heroes (Cobb) absorb harder — deeper squat,
        // wider drop, and a controlled asymmetric stagger (one leg leads) so it reads as mass, not a
        // symmetric robot crouch. Agile heroes (Sulfur) stay springy.
        const wgt = s.weight || 1.0;
        const baseAmt = this.landLevel === 'heavy' ? 1.0 : this.landLevel === 'medium' ? 0.6 : 0.3;
        const amt = baseAmt * wgt;
        const stag = (this.landLevel !== 'light') ? clamp((wgt - 0.9) * 0.5, 0, 0.5) : 0; // heavy bias
        O.ThighL[0] -= lk * amt * (0.60 + stag * 0.30); O.ThighR[0] -= lk * amt * (0.60 - stag * 0.30);
        O.ShinL[0] += lk * amt * (1.2 + stag * 0.5); O.ShinR[0] += lk * amt * (1.2 - stag * 0.4);
        O.Spine[0] += lk * amt * 0.22; O.Chest[0] += lk * amt * 0.12;
        O.ArmL[0] += lk * amt * 0.25; O.Root[1] += lk * amt * (wgt - 1) * 0.18; // heavy landing twists slightly
        O.Root[0] += lk * amt * stag * 0.10;   // asymmetric forward dip
        this.landDrop = lk * amt * 0.11;
      } else this.landDrop = 0;
      // ---- dash: directional body inclination + supporting-leg extension.
      const dk = this.dashK;
      if (dk > 0.001) {
        const fwd = this.dashDirK[0], side = this.dashDirK[1];
        O.Root[2] += dk * (-side * 0.10);
        O.Spine[0] += dk * 0.20 * fwd; O.Chest[2] += dk * (-side * 0.08);
        O.ThighL[0] += dk * 0.30 * (0.5 + 0.5 * fwd); O.ThighR[0] += dk * 0.30 * (0.5 + 0.5 * fwd);
        O.Head[0] += dk * (-0.10 * fwd);
        O.ArmL[0] += dk * (-0.3 * fwd); O.ArmR[0] += dk * (0.3 * fwd);
      }
      // ---- slide: low posture, one leg forward, one bent, stable aim.
      const sk2 = this.slideK;
      if (sk2 > 0.001) {
        O.ThighL[0] -= sk2 * 1.1; O.ShinL[0] += sk2 * 0.15;     // leading leg extended
        O.ThighR[0] -= sk2 * 0.85; O.ShinR[0] += sk2 * 1.7;     // support knee bent
        O.Spine[0] += sk2 * (-0.35); O.Chest[0] += sk2 * (-0.15);
        O.Head[0] += sk2 * 0.28;                                // keep gaze forward
      }
      // ---- transition shaping: start push-off (forward lean + plant), stop brace, reversal step.
      const sk = this.startK, stk = this.stopK, rk = this.reversalK;
      if (sk > 0.001) {
        const push = Math.sin(sk * Math.PI) * sk;
        O.Spine[0] += sk * 0.10; O.Chest[0] += sk * 0.05;         // lean into the stride
        O.ThighL[0] -= sk * 0.10; O.ThighR[0] += sk * 0.06;       // push off support leg
        O.ArmL[0] += sk * 0.12; O.ArmR[0] += sk * 0.12;           // arm counter
      }
      if (stk > 0.001) {
        // brace leading leg, torso settles back slightly (momentum)
        O.ThighL[0] += stk * 0.14; O.ShinL[0] += stk * 0.16;
        O.Spine[0] -= stk * 0.07; O.Chest[0] -= stk * 0.04;
        O.ArmL[0] -= stk * 0.10; O.ArmR[0] -= stk * 0.10;
      }
      if (rk > 0.001) {
        // plant, rotate hips + counter-rotate shoulders for the turn-around
        const rs = this.moveDirSign;
        O.Root[1] += rk * 0.14 * rs; O.Chest[1] -= rk * 0.10 * rs;
        O.ThighL[0] += rk * 0.10; O.ThighR[0] -= rk * 0.10;
      }
      this.bounce = moving ? 0.012 * (0.5 + 0.5 * Math.cos(ph * 2)) * A - this.brake * 0.006 : -this.brake * 0.004;
      this.stride = A; this.cadence = 0.9 + 0.5 * this.speed;
      this.stanceL = grounded && (!moving || support < .08);
      this.stanceR = grounded && (!moving || -support < .08);
      this.stancePhaseL = this.stanceL && moving ? (1-left*dir)*.5 : 0;
      this.stancePhaseR = this.stanceR && moving ? (1+left*dir)*.5 : 0;
      O.Spine[2] -= .055*momentum.x;
      O.Chest[0] += .042*momentum.z;
      O.Head[2] += .058*momentum.x;
      O.ShinL[0] += .12*momentum.brace*stanceL;
      O.ShinR[0] += .12*momentum.brace*stanceR;
      if (maestro) {
        // Critically damped roll response to lateral acceleration and turning.
        const target = clamp(.003*this.accelS + .021*this.turnVel*A, -.11, .11);
        const delta = this.bank-target, decay = Math.exp(-14*dt);
        const rate = this.bankVelocity + 14*delta;
        this.bank = target + (delta+rate*dt)*decay;
        this.bankVelocity = (this.bankVelocity-14*rate*dt)*decay;
        const run = clamp((this.speed-.32)/.64,0,1);
        const drive = A*run;

        // Walk has double support, running has a short flight interval.
        const contact = .12-.47*run;
        this.stanceL = grounded && (!moving || support < contact);
        this.stanceR = grounded && (!moving || -support < contact);
        this.stancePhaseL = this.stanceL ? (1-left*dir)*.5 : 0;
        this.stancePhaseR = this.stanceR ? (1+left*dir)*.5 : 0;
        const load = Math.cos(2*ph)*A;
        this.bounce = -.014*load - .012*A - .035*this.brake*this.groundBlend;
        // Counter the base pelvis roll without cancelling dash or landing.
        O.Root[2] += .009*support*A - .021*left*A;
        O.Root[1] += .015*left*A*this.forward;
        O.Spine[2] += this.bank*.62 - .009*support*A;
        O.Chest[2] += this.bank*.38;
        O.Chest[1] -= .035*left*A*(1-.65*aimW);
        O.Head[2] -= .76*this.bank;
        O.Spine[0] += .065*drive*this.forward - .14*this.brake;
        O.Head[0] -= .05*drive;
        // Fold the trailing leg, then open the knee ahead of heel contact.
        const recover = support * drive;
        O.ThighL[0] -= (.16*left*drive + .12*Math.max(0,recover))*this.forward;
        O.ThighR[0] -= (-.16*left*drive + .12*Math.max(0,-recover))*this.forward;
        O.ShinL[0] += .22*Math.max(0,recover);
        O.ShinR[0] += .22*Math.max(0,-recover);
        if (dir < 0) {
          const swap = flex*A*(liftR-liftL);
          O.ShinL[0] += swap; O.ShinR[0] -= swap;
          O.ThighL[0] += .46*A*sweep*this.forward;
          O.ThighR[0] -= .46*A*sweep*this.forward;
        }
        // Split jump and keep the weapon arm steady during aimed movement.
        const split = .24*jk*clamp(vy/6,-1,1);
        O.ThighL[0] -= split; O.ThighR[0] += split;
        O.ShinL[0] += .18*jk;
        // Milestone D: Maestro's free left arm swings naturally like a pendulum (lags the body,
        // eases at the extremes) instead of a rigid sine. The elbow trails the upper arm.
        const swing = drive*(1-.65*aimW);
        const armLag = Math.sin(ph-.34);                       // phase-lagged swing
        const armEase = Math.sign(armLag)*Math.pow(Math.abs(armLag),0.72); // eased extremes
        O.ArmL[0] -= .155*armEase*swing;
        O.ArmL[2] -= .08*drive - .035*armEase*swing;
        O.Forearm_L[0] -= (.55 + .13*armEase)*swing;
        O.Hand_L[0] += .05*Math.sin(ph-.85)*swing;
        O.ArmR[0] -= right*.22*arm;
        O.Forearm_R[0] -= .22*drive*(1-aimW);
      }
      if (grounded) this.bounce -= .4*this.comDrop;
      if (pivotYaw && !moving) {
        if (Math.sin(this.turnStepPhase)>0) this.stanceL=false;
        else this.stanceR=false;
      }
      if (!moving || !this.stanceL) this.stancePhaseL=.5;
      if (!moving || !this.stanceR) this.stancePhaseR=.5;
      return O;
    }
  }

  V.LocomotionController = LocomotionController;
  V.LOCOMOTION_STYLE = STYLE;
})();
