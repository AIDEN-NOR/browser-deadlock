// visuals/foot-ik.js — analytical two-bone leg IK, ground sampling, foot locking,
// jump/landing/dash/slide pose shaping. Pure math; no gameplay physics is modified.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const PI = Math.PI;

  // ---- vector helpers (operate on plain [x,y,z] arrays; callers pass scratch buffers) ----
  function vset(o, x, y, z) { o[0]=x; o[1]=y; o[2]=z; return o; }
  function vcopy(o, a) { o[0]=a[0]; o[1]=a[1]; o[2]=a[2]; return o; }
  function vadd(o, a, b) { o[0]=a[0]+b[0]; o[1]=a[1]+b[1]; o[2]=a[2]+b[2]; return o; }
  function vsub(o, a, b) { o[0]=a[0]-b[0]; o[1]=a[1]-b[1]; o[2]=a[2]-b[2]; return o; }
  function vscale(o, a, s) { o[0]=a[0]*s; o[1]=a[1]*s; o[2]=a[2]*s; return o; }
  function vdot(a, b) { return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
  function vlen(a) { return Math.hypot(a[0],a[1],a[2]); }
  function vdist(a, b) { return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]); }
  function vnorm(o, a) { const l=Math.hypot(a[0],a[1],a[2])||1; o[0]=a[0]/l;o[1]=a[1]/l;o[2]=a[2]/l; return o; }

  // ---- two-bone IK --------------------------------------------------------
  // Solves hip(upperLen) -> knee(lowerLen) -> target, with knee bending toward `pole`.
  // Writes the upper/lower world-space directions into outUp/outLo and the effective
  // (possibly clamped) reach. Never stretches bones: |target-hip| is clamped to reach.
  function solveTwoBone(hip, target, upperLen, lowerLen, pole, outUp, outLo) {
    const toT = vsub([0,0,0], target, hip);
    let dist = vlen(toT);
    const dir = vnorm([0,0,0], toT);
    const maxReach = (upperLen + lowerLen) * 0.999;
    const minReach = Math.abs(upperLen - lowerLen) + 0.001;
    const clamped = clamp(dist, minReach, maxReach);
    // Law of cosines: angle at hip between (target-hip) and upper bone.
    const cosH = clamp((upperLen*upperLen + clamped*clamped - lowerLen*lowerLen) / (2*upperLen*clamped), -1, 1);
    const angH = Math.acos(cosH);
    // Pole plane: project pole dir perpendicular to target dir.
    const poleDir = vnorm([0,0,0], vsub([0,0,0], pole, hip));
    let bend = vsub([0,0,0], poleDir, vscale([0,0,0], dir, vdot(poleDir, dir)));
    if (vlen(bend) < 1e-5) { // degenerate pole: pick stable world hint (forward)
      bend = vsub([0,0,0], [0,0,1], vscale([0,0,0], dir, dir[2]));
    }
    vnorm(bend, bend);
    // Upper direction = dir rotated by angH toward bend.
    const up = vadd([0,0,0], vscale([0,0,0], dir, Math.cos(angH)), vscale([0,0,0], bend, Math.sin(angH)));
    vnorm(outUp, up);
    const knee = vadd([0,0,0], hip, vscale([0,0,0], outUp, upperLen));
    const lo = vsub(outLo, target, knee);
    if (vlen(lo) < 1e-5) vcopy(outLo, dir); else vnorm(outLo, lo);
    return { reach: clamped, want: dist, over: dist > maxReach, under: dist < minReach };
  }

  // ---- quaternion helpers ----
  function quatFromTo(out, fromDir, toDir) {
    // Shortest-arc rotation taking unit `fromDir` to unit `toDir`.
    const d = vdot(fromDir, toDir);
    if (d >= 0.999999) { out[0]=0;out[1]=0;out[2]=0;out[3]=1; return out; }
    if (d <= -0.999999) { // 180°: pick orthogonal axis
      let ax = [1,0,0];
      if (Math.abs(fromDir[0]) > 0.9) ax = [0,1,0];
      const c = [fromDir[1]*ax[2]-fromDir[2]*ax[1], fromDir[2]*ax[0]-fromDir[0]*ax[2], fromDir[0]*ax[1]-fromDir[1]*ax[0]];
      const l = Math.hypot(c[0],c[1],c[2])||1;
      out[0]=c[0]/l; out[1]=c[1]/l; out[2]=c[2]/l; out[3]=0; return out;
    }
    const cx = fromDir[1]*toDir[2]-fromDir[2]*toDir[1];
    const cy = fromDir[2]*toDir[0]-fromDir[0]*toDir[2];
    const cz = fromDir[0]*toDir[1]-fromDir[1]*toDir[0];
    out[0]=cx; out[1]=cy; out[2]=cz; out[3]=1+d;
    const l = Math.hypot(out[0],out[1],out[2],out[3])||1;
    out[0]/=l;out[1]/=l;out[2]/=l;out[3]/=l; return out;
  }
  function quatMul(out, a, b) {
    const ax=a[0],ay=a[1],az=a[2],aw=a[3],bx=b[0],by=b[1],bz=b[2],bw=b[3];
    out[0]=aw*bx+ax*bw+ay*bz-az*by;
    out[1]=aw*by-ax*bz+ay*bw+az*bx;
    out[2]=aw*bz+ax*by-ay*bx+az*bw;
    out[3]=aw*bw-ax*bx-ay*by-az*bz;
    const l=Math.hypot(out[0],out[1],out[2],out[3])||1; out[0]/=l;out[1]/=l;out[2]/=l;out[3]/=l; return out;
  }

  // ---- foot lock / ground contact ----------------------------------------
  // Tracks one foot's planted world anchor and blend weight. Position is in world space.
  class FootLock {
    constructor() {
      this.anchor = [0,0,0];
      this.hasAnchor = false;
      this.weight = 0;        // 0 = follow animation, 1 = fully planted
      this.contact = 0;       // ground contact confidence
      this.footY = 0;
    }
    // planted: stance phase & grounded & reachable; worldFoot: current animated foot pos.
    update(dt, planted, worldFoot, groundY, reachable, releaseRate) {
      const want = planted && reachable ? 1 : 0;
      const rate = want ? 16 : (releaseRate || 10);
      this.weight += (want - this.weight) * (1 - Math.exp(-rate * dt));
      this.weight = clamp(this.weight, 0, 1);
      if (planted && (!this.hasAnchor || Math.hypot(worldFoot[0]-this.anchor[0],worldFoot[2]-this.anchor[2]) > .55)) { vcopy(this.anchor, worldFoot); this.hasAnchor = true; }
      if (!planted) { this.hasAnchor = false; }
      if (this.hasAnchor && this.weight > 0.02) vscale(this.anchor, this.anchor, 1); // keep immutable
      this.contact = clamp(1 - Math.abs(worldFoot[1] - groundY) * 6, 0, 1);
      this.footY = groundY;
      return this.weight;
    }
    blendTo(out, worldFoot) {
      // Target = lerp(animated foot, anchor) by weight, with Y pinned to ground.
      out[0] = worldFoot[0]*(1-this.weight) + this.anchor[0]*this.weight;
      out[1] = worldFoot[1]*(1-this.weight) + this.anchor[1]*this.weight;
      out[2] = worldFoot[2]*(1-this.weight) + this.anchor[2]*this.weight;
      return out;
    }
  }

  // ---- landing intensity --------------------------------------------------
  function landingIntensity(downVel) {
    // downVel is negative when falling. Returns 0..1 from a ~2 m/s tap to a ~18 m/s slam.
    const v = Math.max(0, -downVel);
    return clamp((v - 2.0) / 16.0, 0, 1);
  }
  function landingLevel(intensity) {
    if (intensity < 0.22) return 'light';
    if (intensity < 0.6) return 'medium';
    return 'heavy';
  }

  // ---- ground sampler -----------------------------------------------------
  // Samples the *existing* surface queries through an injected callback so we never
  // touch collision internals. sample(x,z,curY) -> {y, normal:[x,y,z], valid:boolean}
  class GroundSampler {
    constructor(query) { this.query = query; this._tmp = { y:0, normal:[0,1,0], valid:false }; }
    sample(x, z, hintY) {
      if (!this.query) return { y: 0, normal: [0,1,0], valid: false };
      const r = this.query(x, z, hintY);
      if (!r || !r.valid) return { y: 0, normal: [0,1,0], valid: false };
      return r;
    }
  }

  // Invert an affine 4x4 (column-major). Returns out. Robust for rotation+uniform scale+translation.
  function invertAffine(out, m) {
    const a00=m[0],a01=m[4],a02=m[8], a10=m[1],a11=m[5],a12=m[9], a20=m[2],a21=m[6],a22=m[10];
    const det = a00*(a11*a22-a12*a21) - a01*(a10*a22-a12*a20) + a02*(a10*a21-a11*a20);
    const id = det ? 1/det : 0;
    const i00=(a11*a22-a12*a21)*id, i01=(a02*a21-a01*a22)*id, i02=(a01*a12-a02*a11)*id;
    const i10=(a12*a20-a10*a22)*id, i11=(a00*a22-a02*a20)*id, i12=(a02*a10-a00*a12)*id;
    const i20=(a10*a21-a11*a20)*id, i21=(a01*a20-a00*a21)*id, i22=(a00*a11-a01*a10)*id;
    out[0]=i00; out[1]=i10; out[2]=i20; out[3]=0;
    out[4]=i01; out[5]=i11; out[6]=i21; out[7]=0;
    out[8]=i02; out[9]=i12; out[10]=i22; out[11]=0;
    const tx=m[12],ty=m[13],tz=m[14];
    out[12]=-(i00*tx+i01*ty+i02*tz);
    out[13]=-(i10*tx+i11*ty+i12*tz);
    out[14]=-(i20*tx+i21*ty+i22*tz);
    out[15]=1; return out;
  }
  function transformPoint(out, m, p) {
    out[0]=m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12];
    out[1]=m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13];
    out[2]=m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14];
    return out;
  }

  V.FootIK = {
    solveTwoBone, quatFromTo, quatMul,
    FootLock, GroundSampler, landingIntensity, landingLevel,
    vset, vcopy, vadd, vsub, vscale, vdot, vlen, vdist, vnorm, invertAffine, transformPoint,
  };
})();

// Runtime orchestration for the playable hero: samples ground under each foot, maintains foot
// locks, computes IK targets and jump/landing/dash/slide pose scalars. World-space foot
// positions are provided by the caller (renderer) via a probe callback returning [x,y,z].
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const FIK = V.FootIK;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const step = (x, t, rate, dt) => x + (t - x) * (1 - Math.exp(-rate * dt));

  class FootIKSolver {
    constructor(heroId, sampler) {
      this.heroId = heroId;
      this.sampler = sampler || null;
      this.lockL = new FIK.FootLock();
      this.lockR = new FIK.FootLock();
      this.enabled = true;
      this.debug = null;
      // pose state
      this.jumpBlend = 0; this.landBlend = 0; this.landIntensity = 0; this.landLevel = 'light';
      this.wasAirborne = false; this.peakFall = 0;
      this.pelvisDrop = 0; this.pelvisTarget = 0;
      this._footL = [0,0,0]; this._footR = [0,0,0]; this._tgtL = [0,0,0]; this._tgtR = [0,0,0];
      this._poleL = [0,-0.3,1]; this._poleR = [0,-0.3,1];
      this.slideK = 0; this.dashK = 0;
    }
    resetContacts() {
      this.lockL.weight = this.lockR.weight = this.pelvisDrop = 0;
      this.lockL.hasAnchor = this.lockR.hasAnchor = this.wasAirborne = false;
      this.peakFall = 0;
    }

    // inp: { footL:[x,y,z], footR:[x,y,z] world, hips:[x,y,z] world, groundY, airborne, vy,
    //        dash, slide, zip, ladder, speed, modelUp:[0,1,0] }
    update(dt, inp) {
      dt = clamp(dt || 0, 0, 0.05);
      if (dt <= 0) return null;
      this.dashK = step(this.dashK, inp.dash ? 1 : 0, 14, dt);
      this.slideK = step(this.slideK, inp.slide ? 1 : 0, 12, dt);

      const disabled = inp.zip || inp.ladder || inp.slide || inp.dash;
      const grounded = !inp.airborne && !inp.zip && !inp.ladder;

      // ---- jump / landing state from real vertical velocity + contact transitions.
      const air = !!inp.airborne && !inp.zip;
      if (air) {
        this.peakFall = Math.min(this.peakFall, inp.vy || 0); // most negative during fall
      } else if (this.wasAirborne && grounded) {
        const intensity = FIK.landingIntensity(this.peakFall || 0);
        this.landIntensity = intensity;
        this.landLevel = FIK.landingLevel(this.landIntensity);
        this.landBlend = 1; // trigger absorption, decays below
        this.peakFall = 0;
      }
      this.wasAirborne = air;
      this.jumpBlend = step(this.jumpBlend, air ? 1 : 0, 12, dt);
      // Landing blend decays over the recovery window (light/medium/heavy durations).
      const rec = this.landLevel === 'heavy' ? 3.0 : this.landLevel === 'medium' ? 4.6 : 8.0;
      this.landBlend = step(this.landBlend, 0, rec, dt);

      // ---- ground sampling + foot targets (world space). Only when grounded and enabled.
      const out = { ikLegs: null, pelvisDrop: 0, jumpBlend: this.jumpBlend, landBlend: this.landBlend, landIntensity: this.landIntensity, landLevel: this.landLevel, slideK: this.slideK, dashK: this.dashK };
      if (!this.enabled || disabled || !grounded || !this.sampler) {
        this.lockL.weight = step(this.lockL.weight, 0, 12, dt); this.lockL.hasAnchor = false;
        this.lockR.weight = step(this.lockR.weight, 0, 12, dt); this.lockR.hasAnchor = false;
        this.debug = null;
        return out;
      }
      FIK.vcopy(this._footL, inp.footL); FIK.vcopy(this._footR, inp.footR);
      const gL = this.sampler.sample(this._footL[0], this._footL[2], inp.groundY);
      const gR = this.sampler.sample(this._footR[0], this._footR[2], inp.groundY);
      // reachability: hip-to-target distance vs leg length heuristic
      const hipY = inp.hips ? inp.hips[1] : 0.9;
      const legLen = inp.legLen || 0.86;
      const reachL = (hipY - gL.y) < legLen * 1.18 && (hipY - gL.y) > 0.05;
      const reachR = (hipY - gR.y) < legLen * 1.18 && (hipY - gR.y) > 0.05;
      // Stance is determined from real animation: a foot near the ground is planted; a lifted
      // swing foot follows the animation. This avoids locking both feet and prevents slide.
      const nearL = (this._footL[1] - gL.y) < 0.10; // planted if near OR below ground (curbs)
      const nearR = (this._footR[1] - gR.y) < 0.10;
      const inStanceL = inp.stanceL !== undefined ? inp.stanceL : nearL;
      const inStanceR = inp.stanceR !== undefined ? inp.stanceR : nearR;
      this.lockL.update(dt, inStanceL && gL.valid && reachL, this._footL, gL.y, reachL && gL.valid, inp.releaseRate || 10);
      this.lockR.update(dt, inStanceR && gR.valid && reachR, this._footR, gR.y, reachR && gR.valid, inp.releaseRate || 10);
      // target Y is the ground; horizontal lerped toward anchor during stance to reduce sliding
      const tL = this._tgtL, tR = this._tgtR;
      tL[0] = this._footL[0]*(1-this.lockL.weight) + (this.lockL.hasAnchor?this.lockL.anchor[0]:this._footL[0])*this.lockL.weight;
      tL[1] = this._footL[1]*(1-this.lockL.weight) + gL.y*this.lockL.weight;
      tL[2] = this._footL[2]*(1-this.lockL.weight) + (this.lockL.hasAnchor?this.lockL.anchor[2]:this._footL[2])*this.lockL.weight;
      tR[0] = this._footR[0]*(1-this.lockR.weight) + (this.lockR.hasAnchor?this.lockR.anchor[0]:this._footR[0])*this.lockR.weight;
      tR[1] = this._footR[1]*(1-this.lockR.weight) + gR.y*this.lockR.weight;
      tR[2] = this._footR[2]*(1-this.lockR.weight) + (this.lockR.hasAnchor?this.lockR.anchor[2]:this._footR[2])*this.lockR.weight;

      // ---- pelvis compensation: if one foot is higher, lower pelvis toward the lower foot
      // so both legs remain within reach (visual only).
      const dyL = (hipY - gL.y), dyR = (hipY - gR.y);
      const maxDy = legLen * 0.97;
      let drop = 0;
      if ((reachL || reachR)) {
        // lower pelvis so the farther foot is reachable; raise if both are very bent (avoid squat sink)
        const needed = Math.max(reachL ? dyL : 0, reachR ? dyR : 0) - maxDy;
        drop = Math.max(0, needed) * 0.55;
      }
      this.pelvisTarget = Math.min(drop, 0.18);
      this.pelvisDrop = step(this.pelvisDrop, this.pelvisTarget, 9, dt);

      out.pelvisDrop = this.pelvisDrop;
      // Stable knee poles: point forward and slightly outward so knees always bend forward and
      // never invert or cross, regardless of foot target height.
      const px = (inp.kneeSpread || 0.18);
      const pL = this._poleL, pR = this._poleR;
      pL[0] = -(inp.footL ? inp.footL[0] - (inp.hips?inp.hips[0]:0) : 0) * 0.0 - px; // outward (-X) for left
      pL[1] = -0.35; pL[2] = 1.0;
      pR[0] = px; pR[1] = -0.35; pR[2] = 1.0;
      // ---- Milestone A: stance foot leveling. While a foot is planted, gently flatten the sole
      // onto the ground. Bias by gait phase: small toe-up just after heel strike, small toe-down
      // toward toe-off, so the plant rolls instead of snapping flat. Scaled by plant weight so
      // swing feet fall back to the animation pose untouched.
      const phaseL = inp.stancePhaseL !== undefined ? inp.stancePhaseL : 0.5;
      const phaseR = inp.stancePhaseR !== undefined ? inp.stancePhaseR : 0.5;
      const levelBias = (phase) => clamp((0.5 - phase) * 0.34, -0.17, 0.19); // +heel(up) early, -toe(down) late
      const levelL = levelBias(phaseL);
      const levelR = levelBias(phaseR);
      out.ikLegs = [
        { thigh:'ThighL', shin:'ShinL', foot:'Foot_L', target: tL, pole: pL, weight: Math.max(this.lockL.weight, 0.0), roll: inp.footRollL || 0, level: levelL },
        { thigh:'ThighR', shin:'ShinR', foot:'Foot_R', target: tR, pole: pR, weight: Math.max(this.lockR.weight, 0.0), roll: inp.footRollR || 0, level: levelR },
      ];
      if (this.debug || inp.debug) this.debug = { footL:this._footL, footR:this._footR, tgtL:tL, tgtR:tR, gL, gR, wL:this.lockL.weight, wR:this.lockR.weight, pelvis:this.pelvisDrop, state: inp.airborne?'air':(inp.slide?'slide':(inp.dash?'dash':'ground')), land:this.landIntensity };
      return out;
    }
  }

  V.FootIKSolver = FootIKSolver;
})();
