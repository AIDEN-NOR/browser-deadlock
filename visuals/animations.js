// visuals/animations.js — procedural skeletal animation: smooth blending between idle / run /
// strafe / jump / slide / zipline / dash / shoot / reload / cast / melee / hurt / death, plus
// spring-driven secondary motion (coat tails, capes, feathers, hanging chains).
// Pure maths: produces joint angles (radians, "forward" positive) consumed by characters.js.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const PI = Math.PI;

  class Spring {
    constructor(k = 70, c = 6) { this.x = 0; this.v = 0; this.k = k; this.c = c; }
    step(target, dt) {
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) { const a = -this.k * (this.x - target) - this.c * this.v; this.v += a * h; this.x += this.v * h; }
      return this.x;
    }
  }
  V.Spring = Spring;

  class Rig {
    constructor() {
      this.t = Math.random() * 10; this.phase = Math.random() * PI * 2;
      this.sp = 0; this.vf = 0; this.vs = 0; this.vy = 0;
      this.w = { air: 0, slide: 0, zip: 0, dash: 0, reload: 0, dead: 0 };
      this.pulse = { cast: 0, melee: 0, shoot: 0, hurt: 0 };
      this.springs = { back: new Spring(80, 5.5), side: new Spring(90, 6), feather: new Spring(60, 4), dangle: new Spring(45, 2.2), dangleZ: new Spring(40, 2.2), cape: new Spring(55, 4) };
      this.j = {
        shift: 0, hipYaw: 0, hipsY: 0, lean: 0, roll: 0, spine: 0, twist: 0, headP: 0, headY: 0,
        R: { fwd: 0, out: 0, elb: 0 }, L: { fwd: 0, out: 0, elb: 0 },
        legL: { hip: 0, knee: 0, splay: 0 }, legR: { hip: 0, knee: 0, splay: 0 },
        coatLag: 0, coatSplay: 0, coatWave: 0, feather: 0, dangle: 0, dangleZ: 0, cape: 0, breath: 0,
      };
      this.hurt = 0;
      this.motion = null;
    }
    trigger(name, v) { this.pulse[name] = Math.max(this.pulse[name], v === undefined ? 1 : v); }

    // inp: { speed, vf, vs, vy, airborne, slide, zip, dash, reloading, dead, aimPitch, shoot }
    update(dt, inp) {
      dt = clamp(dt, 0, 0.05);
      if (dt <= 0) return this.j;
      const k = rate => 1 - Math.exp(-rate * dt), w = this.w, P = this.pulse, j = this.j;
      this.t += dt;
      const spN = clamp((inp.speed || 0) / 9.5, 0, 1.35);
      this.sp += (spN - this.sp) * k(9);
      this.vf += ((inp.vf || 0) - this.vf) * k(8);
      this.vs += ((inp.vs || 0) - this.vs) * k(8);
      this.vy += ((inp.vy || 0) - this.vy) * k(10);
      const tw = (key, target, rate) => { w[key] += (target - w[key]) * k(rate); };
      tw('air', inp.airborne ? 1 : 0, 12); tw('slide', inp.slide ? 1 : 0, 14); tw('zip', inp.zip ? 1 : 0, 10);
      tw('dash', inp.dash ? 1 : 0, 14); tw('reload', inp.reloading ? 1 : 0, 9); tw('dead', inp.dead ? 1 : 0, 6);
      P.cast = Math.max(0, P.cast - dt * 2.2); P.melee = Math.max(0, P.melee - dt * 2.6);
      P.shoot = Math.max(0, P.shoot - dt * 7); P.hurt = Math.max(0, P.hurt - dt * 3.2);
      if (inp.shoot) P.shoot = Math.max(P.shoot, inp.shoot);
      this.hurt = P.hurt;

      const amp = Math.min(this.sp, 1.2), ground = (1 - w.air) * (1 - w.slide) * (1 - w.zip), A = amp * ground;
      const dir = this.vf < -0.3 ? -1 : 1;
      this.phase += dt * (1.25 + 1.9 * amp) * PI * 2 * dir * (amp > 0.04 ? 1 : 0);
      const ph = this.phase, s = Math.sin(ph), c = Math.cos(ph), t = this.t;

      // ---- legs
      let hipL = s * 0.8 * A, hipR = -s * 0.8 * A;
      let kneeL = A * (0.18 + 0.95 * Math.max(0, Math.cos(ph - 0.15))), kneeR = A * (0.18 + 0.95 * Math.max(0, Math.cos(ph + PI - 0.15)));
      let hipsY = A * 0.045 * Math.cos(2 * ph) - (1 - amp) * ground * 0.012 * (0.5 + 0.5 * Math.sin(t * 1.8));
      const tuck = clamp(0.5 + this.vy * 0.04, 0.2, 1);
      hipL = lerp(hipL, 0.85 * tuck, w.air); kneeL = lerp(kneeL, 1.25 * tuck, w.air);
      hipR = lerp(hipR, -0.25, w.air); kneeR = lerp(kneeR, 1.0 * tuck, w.air); hipsY -= 0.05 * w.air;
      hipL = lerp(hipL, 1.28, w.slide); kneeL = lerp(kneeL, 0.12, w.slide);
      hipR = lerp(hipR, -0.15, w.slide); kneeR = lerp(kneeR, 1.95, w.slide); hipsY -= 0.5 * w.slide;
      hipL = lerp(hipL, 0.18 + 0.1 * Math.sin(t * 3), w.zip); kneeL = lerp(kneeL, 0.35, w.zip);
      hipR = lerp(hipR, -0.08 - 0.08 * Math.sin(t * 3 + 1), w.zip); kneeR = lerp(kneeR, 0.55, w.zip);

      // ---- torso / head
      let lean = 0.07 * A + 0.32 * w.dash - 0.55 * w.slide - 0.3 * P.hurt + 0.05 * w.reload;
      let spine = -0.3 * lean + 0.012 * Math.sin(t * 1.8) - 0.18 * P.hurt;
      let twist = -s * 0.15 * A;
      const roll = clamp(-this.vs * 0.012, -0.2, 0.2) + s * 0.03 * A;
      let headP = -(inp.aimPitch || 0) * 0.6 - 0.4 * P.hurt + 0.25 * w.reload;
      const mw = Math.sin((1 - P.melee) * PI) * (P.melee > 0 ? 1 : 0), q = 1 - P.melee;
      twist += mw * (-0.55 + q * 1.1);
      const headY = -twist * 0.6 + 0.05 * Math.sin(t * 0.7);

      // ---- arms
      const aim = inp.aimPitch || 0;
      let Rf = 1.38 + aim * 0.85 + P.shoot * 0.3, Re = 0.06 + P.shoot * 0.25, Ro = 0;
      Rf = lerp(Rf, 0.75, w.reload); Re = lerp(Re, 1.15, w.reload);
      const swing = lerp(-0.9, 1.9, clamp(q * 2, 0, 1));
      Rf = lerp(Rf, swing, mw); Re = lerp(Re, 0.25, mw);
      let Lf = -s * 0.7 * A + 0.12, Le = 0.28 + 0.4 * A * (0.5 + 0.5 * c), Lo = 0.08 + 0.05 * A;
      Lf += w.air * 0.3; Lo += w.air * 0.7; Ro -= w.air * 0.1;
      Lf = lerp(Lf, -0.6, w.slide); Lo = lerp(Lo, 0.6, w.slide);
      Lf = lerp(Lf, 2.95, w.zip); Lo = lerp(Lo, 0.12, w.zip); Le = lerp(Le, 0.15, w.zip);
      Lf = lerp(Lf, 0.95, w.reload); Le = lerp(Le, 1.2, w.reload); Lo = lerp(Lo, -0.3, w.reload);
      const cw = Math.sin((1 - P.cast) * PI) * (P.cast > 0 ? 1 : 0);
      Lf = lerp(Lf, 1.75, cw); Rf = lerp(Rf, 1.75, cw * 0.6); Lo = lerp(Lo, 0.22, cw); Le = lerp(Le, 0.1, cw);
      Lo += P.hurt * 0.6; Ro -= P.hurt * 0.6; Lf -= P.hurt * 0.4; Rf -= P.hurt * 0.35;

      // ---- secondary motion
      const S = this.springs, vfN = clamp(this.vf / 9, -0.6, 1.2);
      const coatLag = S.back.step(0.12 + 0.62 * vfN + 0.3 * w.slide - 0.25 * clamp(this.vy * 0.05, -1, 1) * w.air, dt);
      const coatSplay = S.side.step(0.14 + 0.28 * A + 0.5 * w.air + 0.3 * w.zip, dt);
      const feather = S.feather.step(-vfN * 0.5 - P.hurt * 0.4, dt);
      const dangle = S.dangle.step(-vfN * 0.7 + 0.12 * Math.sin(t * 2), dt);
      const dangleZ = S.dangleZ.step(clamp(this.vs * 0.06, -0.6, 0.6), dt);
      const cape = S.cape.step(0.18 + 0.7 * vfN + 0.5 * w.air, dt);

      j.hipsY = hipsY; j.lean = lean; j.roll = roll; j.spine = spine; j.twist = twist; j.headP = headP; j.headY = headY;
      j.R.fwd = Rf; j.R.out = Ro; j.R.elb = Re; j.L.fwd = Lf; j.L.out = Lo; j.L.elb = Le;
      j.legL.hip = hipL; j.legL.knee = kneeL; j.legL.splay = 0.03 + 0.05 * w.air;
      j.legR.hip = hipR; j.legR.knee = kneeR; j.legR.splay = -0.03 - 0.05 * w.air;
      j.coatLag = coatLag; j.coatSplay = coatSplay; j.coatWave = Math.sin(t * 3.4 + 1.7) * 0.05 * (0.35 + amp);
      j.feather = feather; j.dangle = dangle; j.dangleZ = dangleZ; j.cape = cape; j.breath = Math.sin(t * 1.8) * 0.5 + 0.5;
      if (inp.hero) this.balance(dt, inp, A, ground, s, c);
      return j;
    }

    // Visual inertia only. The camera, aim ray and collision body stay authoritative.
    balance(dt, inp, stride, ground, s, c) {
      const m = this.motion ||= {
        turn: new Spring(170, 23), pitch: new Spring(145, 20),
        landing: new Spring(210, 21), sway: new Spring(130, 19),
        falling: false, impact: 0
      };
      const j = this.j;
      const weight = ground * (1 - this.w.dash);
      const yawLag = m.turn.step(clamp(-(inp.turn || 0) * 0.065, -0.34, 0.34), dt);
      const forward = clamp(((inp.vf || 0) - this.vf) * 0.026, -0.17, 0.17);
      const pitch = m.pitch.step(forward * weight, dt);
      const lateral = clamp(this.vs / 9.5, -1, 1);
      const sway = m.sway.step((0.055 * lateral - 0.09 * yawLag) * weight, dt);

      // Store downward speed until contact, then release one damped impulse.
      if (inp.airborne && !inp.zip) {
        m.falling = true;
        m.impact = Math.max(m.impact, -(inp.vy || 0));
      } else {
        if (m.falling && !inp.zip) m.landing.v = clamp(m.impact * 0.64, 0, 5.4);
        m.falling = false;
        m.impact = 0;
      }
      const compression = clamp(m.landing.step(0, dt), 0, 0.18);
      const bend = 2 * Math.acos(1 - compression * 0.8);
      j.hipsY -= compression * 0.8;
      j.shift = 0.032 * c * stride - sway;
      j.hipYaw = yawLag + 0.10 * s * stride;
      j.twist -= 0.68 * j.hipYaw;
      j.headY -= 0.32 * j.hipYaw;
      j.roll += 0.24 * yawLag * stride;
      j.spine += pitch + compression * 0.75;
      j.headP -= 0.7 * pitch + compression * 0.45;
      j.R.fwd += pitch + 0.025 * c * stride;
      j.L.fwd -= pitch * 0.65;
      j.L.elb += 0.5 * compression;
      j.coatWave += 0.32 * yawLag;
      j.cape += 0.6 * compression;

      // Move the feet sideways during strafing instead of running straight ahead.
      const sideStep = lateral * s * weight * 0.42;
      const scale = 1 - 0.67 * Math.abs(lateral) * weight;
      j.legL.splay -= sideStep;
      j.legR.splay += sideStep;
      j.legL.hip = j.legL.hip * scale + bend * 0.5;
      j.legR.hip = j.legR.hip * scale + bend * 0.5;
      j.legL.knee += bend;
      j.legR.knee += bend;
    }
  }
  V.Rig = Rig;
})();
