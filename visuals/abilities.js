// visuals/abilities.js — skeletal ability animation system.
// Keyframed per-ability pose sequences with per-segment easing (anticipation -> snap -> hold -> follow-through),
// quaternion slerp, center-of-gravity rootY shifts, secondary coat inertia, and VFX/camera cues.
// Purely cosmetic: it never alters damage, cooldowns, targeting or timing.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;

  // Non-linear segment easing curves for snappy, weighted animation timing.
  const EASE = {
    linear: t => t,
    in: t => t * t,
    out: t => 1 - (1 - t) * (1 - t),
    snap: t => { const u = 1 - t; return 1 - u * u * u * u; },
    back: t => { const s = 1.35, u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; },
    inOut: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) * 0.5),
  };

  // Hero accent colors for hand charge glow, swing trails, and dynamic ability lights.
  const HERO_COLORS = {
    maestro_noir: [1.0, 0.72, 0.24],
    sister_sulfur: [0.32, 0.98, 0.72],
    cobb_the_drowning: [0.28, 0.92, 1.0],
  };

  // ---- quaternion helpers (Euler x,y,z order -> quat, slerp, into array) -----------------
  function eulerToQuat(out, x, y, z) {
    const cx = Math.cos(x/2), sx = Math.sin(x/2);
    const cy = Math.cos(y/2), sy = Math.sin(y/2);
    const cz = Math.cos(z/2), sz = Math.sin(z/2);
    out[0] = sx*cy*cz - cx*sy*sz;
    out[1] = cx*sy*cz + sx*cy*sz;
    out[2] = cx*cy*sz - sx*sy*cz;
    out[3] = cx*cy*cz + sx*sy*sz;
    return out;
  }
  function slerp(out, a, b, t) {
    let bx=b[0],by=b[1],bz=b[2],bw=b[3];
    let dot = a[0]*bx+a[1]*by+a[2]*bz+a[3]*bw;
    if (dot < 0) { bx=-bx;by=-by;bz=-bz;bw=-bw; dot=-dot; }
    let s0, s1;
    if (1-dot > 0.0005) { const om=Math.acos(Math.min(1,dot)), so=Math.sin(om); s0=Math.sin((1-t)*om)/so; s1=Math.sin(t*om)/so; }
    else { s0=1-t; s1=t; }
    out[0]=s0*a[0]+s1*bx; out[1]=s0*a[1]+s1*by; out[2]=s0*a[2]+s1*bz; out[3]=s0*a[3]+s1*bw;
    const l=Math.hypot(out[0],out[1],out[2],out[3])||1; out[0]/=l;out[1]/=l;out[2]/=l;out[3]/=l;
    return out;
  }
  function quatToEuler(q, out) {
    const x=q[0],y=q[1],z=q[2],w=q[3];
    const sinr=2*(w*x+y*z), cosr=1-2*(x*x+y*y);
    out[0]=Math.atan2(sinr,cosr);
    const sinp=2*(w*y-z*x);
    out[1]=Math.abs(sinp)>=1?Math.sign(sinp)*Math.PI/2:Math.asin(sinp);
    const siny=2*(w*z+x*y), cosy=1-2*(y*y+z*z);
    out[2]=Math.atan2(siny,cosy);
    return out;
  }

  const D2R = Math.PI/180;
  const P = o => { const m={}; for(const k in o) m[k]=[o[k][0]*D2R,o[k][1]*D2R,o[k][2]*D2R]; return m; };

  // =====================================================================================
  // ABILITY DEFINITIONS.
  // tracks: [{ t, ease, rootY, pose }] — ease applies to the segment entering this keyframe.
  // trailWin: [tStart, tEnd], impactAt: normalized peak cue time, dualHand: glow both hands.
  // =====================================================================================
  const ABILITIES = {
    // ---------------- MAESTRO NOIR ----------------
    maestro_noir: {
      Q: { name:'Аккорд Разрыва', duration:0.45, priority:6, interruptible:true, armIKScale:0.25,
           trailWin:[0.18,0.62], impactAt:0.38, dualHand:false, camBoost:0.25, tracks:[
        { t:0.00, rootY:0.00, ease:'linear', pose:P({ Chest:[0,18,0], Spine:[0,8,0], ArmR:[10,0,0], Forearm_R:[20,0,0], Clavicle_R:[6,0,0] }) },
        { t:0.22, rootY:-0.05, ease:'in',    pose:P({ Chest:[-8,28,-5], Spine:[-4,14,0], ArmR:[-38,-12,12], ArmL:[14,0,-10], Forearm_R:[62,0,0], Clavicle_R:[-12,0,0], Head:[0,12,0], Coat_1:[10,8,0], Coat_2:[12,8,0] }) },
        { t:0.40, rootY:0.04, ease:'snap',   pose:P({ Chest:[6,-22,8], Spine:[4,-10,0], ArmR:[-76,24,-20], ArmL:[22,0,-16], Forearm_R:[14,0,0], Clavicle_R:[-18,0,0], Head:[0,-10,0], Coat_1:[-18,-14,0], Coat_2:[-20,-12,0], Coat_3:[16,0,0] }) },
        { t:0.62, rootY:0.01, ease:'out',    pose:P({ Chest:[2,-8,2], Spine:[1,-4,0], ArmR:[-58,10,-8], Forearm_R:[35,0,0], Clavicle_R:[-8,0,0], Coat_1:[-8,-6,0] }) },
        { t:1.00, rootY:0.00, ease:'inOut',  pose:P({}) },
      ]},
      E: { name:'Тень Запонки', duration:0.55, priority:6, interruptible:true, armIKScale:0.2,
           trailWin:[0.28,0.72], impactAt:0.52, dualHand:false, camBoost:0.22, tracks:[
        { t:0.00, rootY:0.00, ease:'linear', pose:P({ ArmR:[-25,0,0], Forearm_R:[75,0,0], Chest:[0,10,0] }) },
        { t:0.30, rootY:-0.04, ease:'in',    pose:P({ ArmR:[-18,0,-8], Forearm_R:[100,0,0], ArmL:[12,0,-8], Chest:[2,18,-4], Head:[2,10,0], Coat_1:[8,6,0] }) },
        { t:0.55, rootY:0.03, ease:'snap',   pose:P({ ArmR:[-84,16,10], Forearm_R:[10,0,0], ArmL:[18,0,-14], Chest:[-5,-14,5], Clavicle_R:[-16,0,0], Head:[0,-8,0], Coat_1:[-16,-10,0], Coat_2:[-16,-10,0] }) },
        { t:0.75, rootY:0.01, ease:'out',    pose:P({ ArmR:[-70,10,4], Forearm_R:[25,0,0], Chest:[2,-4,1], Coat_1:[-6,-4,0] }) },
        { t:1.00, rootY:0.00, ease:'inOut',  pose:P({}) },
      ]},
      R: { name:'Триумфальный Марш', duration:1.15, priority:9, interruptible:false, armIKScale:0.0,
           trailWin:[0.16,0.88], impactAt:0.45, dualHand:true, camBoost:0.75, tracks:[
        { t:0.00, rootY:0.00, ease:'linear', pose:P({}) },
        { t:0.18, rootY:-0.08, ease:'in',    pose:P({ Chest:[-8,0,0], Spine:[-6,0,0], ArmR:[-34,0,22], ArmL:[-34,0,-22], Forearm_R:[34,0,0], Forearm_L:[34,0,0], Head:[6,0,0], Coat_1:[12,0,0], Coat_2:[12,0,0] }) },
        { t:0.45, rootY:0.10, ease:'snap',   pose:P({ Chest:[-18,0,0], Spine:[-12,0,0], ArmR:[-126,0,38], ArmL:[-126,0,-38], Forearm_R:[14,0,0], Forearm_L:[14,0,0], Clavicle_R:[-22,0,0], Clavicle_L:[-22,0,0], Head:[-12,0,0], Coat_1:[-24,0,8], Coat_2:[-24,0,-8], Coat_3:[22,0,0], Coat_4:[22,0,0] }) },
        { t:0.62, rootY:-0.05, ease:'snap',  pose:P({ Chest:[-2,0,0], Spine:[-2,0,0], ArmR:[-95,0,20], ArmL:[-95,0,-20], Forearm_R:[42,0,0], Forearm_L:[42,0,0], Head:[-4,0,0], Coat_1:[-14,0,4], Coat_2:[-14,0,-4] }) },
        { t:0.82, rootY:0.12, ease:'out',    pose:P({ Chest:[-20,0,0], Spine:[-14,0,0], ArmR:[-134,0,42], ArmL:[-134,0,-42], Forearm_R:[10,0,0], Forearm_L:[10,0,0], Head:[-14,0,0], Coat_1:[-26,0,10], Coat_2:[-26,0,-10], Coat_3:[24,0,0], Coat_4:[24,0,0] }) },
        { t:1.00, rootY:0.00, ease:'inOut',  pose:P({}) },
      ]},
    },

    // ---------------- SISTER SULFUR ----------------
    sister_sulfur: {
      Q: { name:'Пепельный Паллиатив', duration:0.55, priority:6, interruptible:true, armIKScale:0.2,
           trailWin:[0.24,0.68], impactAt:0.44, dualHand:false, camBoost:0.25, tracks:[
        { t:0.00, rootY:0.00, ease:'linear', pose:P({}) },
        { t:0.25, rootY:-0.07, ease:'in',    pose:P({ Chest:[8,16,-5], Spine:[4,8,0], ArmR:[24,-10,0], ArmL:[-18,0,12], Forearm_R:[76,0,0], Head:[4,8,0], Coat_1:[10,8,0], Coat_2:[10,8,0] }) },
        { t:0.45, rootY:0.04, ease:'snap',   pose:P({ Chest:[-8,-22,7], Spine:[-4,-10,0], ArmR:[-100,12,14], ArmL:[18,0,-12], Forearm_R:[18,0,0], Clavicle_R:[-18,0,0], Head:[-2,-8,0], Coat_1:[-18,-12,0], Coat_2:[-18,-12,0], Coat_3:[16,0,0] }) },
        { t:0.68, rootY:0.01, ease:'out',    pose:P({ Chest:[2,-6,2], ArmR:[-72,5,6], Forearm_R:[35,0,0], Coat_1:[-8,-4,0] }) },
        { t:1.00, rootY:0.00, ease:'inOut',  pose:P({}) },
      ]},
      E: { name:'Ревизия', duration:0.65, priority:7, interruptible:true, armIKScale:0.2,
           trailWin:[0.26,0.75], impactAt:0.52, dualHand:false, camBoost:0.28, tracks:[
        { t:0.00, rootY:0.00, ease:'linear', pose:P({}) },
        { t:0.30, rootY:-0.08, ease:'snap',  pose:P({ Chest:[10,18,0], Spine:[5,8,0], ArmR:[-90,10,12], ArmL:[14,0,-10], Forearm_R:[14,0,0], Hand_R:[0,0,-18], Clavicle_R:[-16,0,0], Coat_1:[14,6,0], Coat_2:[14,6,0] }) },
        { t:0.55, rootY:0.03, ease:'snap',   pose:P({ Chest:[12,-8,0], Spine:[6,-4,0], ArmR:[-30,0,14], ArmL:[-14,0,10], Forearm_R:[96,0,0], Hand_R:[0,0,12], Head:[4,-6,0], Coat_1:[-18,-8,0], Coat_2:[-18,-8,0] }) },
        { t:0.78, rootY:0.01, ease:'out',    pose:P({ Chest:[6,-2,0], ArmR:[-45,0,6], Forearm_R:[50,0,0] }) },
        { t:1.00, rootY:0.00, ease:'inOut',  pose:P({}) },
      ]},
      R: { name:'Анестезия', duration:1.10, priority:9, interruptible:false, armIKScale:0.0,
           trailWin:[0.20,0.82], impactAt:0.54, dualHand:true, camBoost:0.80, tracks:[
        { t:0.00, rootY:0.00, ease:'linear', pose:P({}) },
        { t:0.22, rootY:-0.16, ease:'in',    pose:P({ Chest:[12,0,0], Spine:[8,0,0], ArmR:[-42,0,-26], ArmL:[-42,0,26], Forearm_R:[86,0,0], Forearm_L:[86,0,0], ThighL:[12,0,0], ThighR:[0,0,0], ShinL:[20,0,0], ShinR:[20,0,0], Head:[10,0,0], Coat_1:[14,0,0], Coat_2:[14,0,0] }) },
        { t:0.55, rootY:0.08, ease:'snap',   pose:P({ Chest:[-16,0,0], Spine:[-10,0,0], ArmR:[-74,0,58], ArmL:[-74,0,-58], Forearm_R:[14,0,0], Forearm_L:[14,0,0], Clavicle_R:[-20,0,0], Clavicle_L:[-20,0,0], Head:[-10,0,0], Coat_1:[-28,0,12], Coat_2:[-28,0,-12], Coat_3:[26,0,0], Coat_4:[26,0,0] }) },
        { t:0.80, rootY:0.02, ease:'out',    pose:P({ Chest:[-6,0,0], ArmR:[-55,0,35], ArmL:[-55,0,-35], Forearm_R:[30,0,0], Forearm_L:[30,0,0], ShinL:[8,0,0], ShinR:[8,0,0], Coat_1:[-12,0,4], Coat_2:[-12,0,-4] }) },
        { t:1.00, rootY:0.00, ease:'inOut',  pose:P({}) },
      ]},
    },

    // ---------------- COBB THE DROWNING ----------------
    cobb_the_drowning: {
      Q: { name:'Прилив Долга', duration:0.60, priority:7, interruptible:true, armIKScale:0.15,
           trailWin:[0.18,0.66], impactAt:0.39, dualHand:false, camBoost:0.40, tracks:[
        { t:0.00, rootY:0.00, ease:'linear', pose:P({}) },
        { t:0.18, rootY:-0.14, ease:'in',    pose:P({ Chest:[16,26,-7], Spine:[10,14,0], ArmR:[26,-16,0], ArmL:[-24,0,18], Forearm_R:[84,0,0], ThighL:[24,0,0], ThighR:[-10,0,0], ShinL:[30,0,0], ShinR:[12,0,0], Head:[6,12,0], Coat_1:[16,10,0], Coat_2:[16,10,0] }) },
        { t:0.40, rootY:0.06, ease:'snap',   pose:P({ Chest:[-8,-32,12], Spine:[-4,-14,0], ArmR:[-84,24,16], ArmL:[24,0,-22], Forearm_R:[10,0,0], Clavicle_R:[-22,0,0], ThighL:[-16,0,0], ThighR:[20,0,0], ShinL:[8,0,0], ShinR:[34,0,0], Head:[-4,-14,0], Coat_1:[-24,-18,0], Coat_2:[-24,-14,0], Coat_3:[20,0,0] }) },
        { t:0.62, rootY:-0.04, ease:'out',   pose:P({ Chest:[6,-10,3], ArmR:[-52,12,4], Forearm_R:[40,0,0], ThighL:[6,0,0], ShinL:[10,0,0], Head:[2,-4,0], Coat_1:[-10,-6,0] }) },
        { t:1.00, rootY:0.00, ease:'inOut',  pose:P({}) },
      ]},
      E: { name:'Соляная Броня', duration:0.75, priority:7, interruptible:true, armIKScale:0.25,
           trailWin:[0.20,0.72], impactAt:0.45, dualHand:true, camBoost:0.35, tracks:[
        { t:0.00, rootY:0.00, ease:'linear', pose:P({}) },
        { t:0.22, rootY:-0.08, ease:'in',    pose:P({ Chest:[12,0,0], Spine:[8,0,0], ArmR:[-74,12,-22], ArmL:[-74,-12,22], Forearm_R:[82,0,0], Forearm_L:[82,0,0], Head:[6,0,0], Coat_1:[12,0,0], Coat_2:[12,0,0] }) },
        { t:0.45, rootY:-0.12, ease:'snap',  pose:P({ Chest:[16,0,0], Spine:[10,0,0], ArmR:[-32,8,-10], ArmL:[-32,-8,10], Forearm_R:[114,0,0], Forearm_L:[114,0,0], Head:[10,0,0], Coat_1:[-18,0,6], Coat_2:[-18,0,-6] }) },
        { t:0.68, rootY:0.05, ease:'snap',   pose:P({ Chest:[-8,0,0], ArmR:[-58,0,44], ArmL:[-58,0,-44], Forearm_R:[45,0,0], Forearm_L:[45,0,0], Clavicle_R:[-14,0,0], Clavicle_L:[-14,0,0], Coat_1:[-24,0,10], Coat_2:[-24,0,-10], Coat_3:[22,0,0] }) },
        { t:1.00, rootY:0.00, ease:'inOut',  pose:P({}) },
      ]},
      R: { name:'Похороны на Пирсе', duration:1.30, priority:9, interruptible:false, armIKScale:0.0,
           trailWin:[0.22,0.78], impactAt:0.59, dualHand:true, camBoost:0.95, tracks:[
        { t:0.00, rootY:0.00, ease:'linear', pose:P({}) },
        { t:0.20, rootY:-0.12, ease:'in',    pose:P({ Chest:[-10,0,0], Spine:[-6,0,0], ArmR:[-94,0,32], ArmL:[-94,0,-32], Forearm_R:[20,0,0], Forearm_L:[20,0,0], ThighL:[-8,0,0], ThighR:[8,0,0], Coat_1:[14,0,0], Coat_2:[14,0,0] }) },
        { t:0.42, rootY:0.36, ease:'out',    pose:P({ Chest:[-22,0,0], ArmR:[-146,0,42], ArmL:[-146,0,-42], Forearm_R:[10,0,0], Forearm_L:[10,0,0], Clavicle_R:[-24,0,0], Clavicle_L:[-24,0,0], Head:[-12,0,0], Coat_1:[26,0,8], Coat_2:[26,0,-8], Coat_3:[20,0,0] }) },
        { t:0.60, rootY:-0.24, ease:'snap',  pose:P({ Chest:[26,0,0], Spine:[16,0,0], ArmR:[-30,0,8], ArmL:[-30,0,-8], Forearm_R:[30,0,0], Forearm_L:[30,0,0], ThighL:[22,0,0], ThighR:[22,0,0], ShinL:[42,0,0], ShinR:[42,0,0], Head:[18,0,0], Coat_1:[-32,0,14], Coat_2:[-32,0,-14], Coat_3:[30,0,0], Coat_4:[30,0,0] }) },
        { t:0.80, rootY:-0.14, ease:'out',   pose:P({ Chest:[16,0,0], Spine:[10,0,0], ArmR:[-20,0,6], Forearm_R:[45,0,0], ArmL:[-20,0,-6], Forearm_L:[45,0,0], ThighL:[16,0,0], ThighR:[16,0,0], ShinL:[30,0,0], ShinR:[30,0,0], Head:[10,0,0], Coat_1:[-14,0,6], Coat_2:[-14,0,-6] }) },
        { t:1.00, rootY:0.00, ease:'inOut',  pose:P({}) },
      ]},
    },
  };

  // =====================================================================================
  // Runtime controller
  // =====================================================================================
  class AbilityController {
    constructor(heroId) {
      this.heroId = heroId;
      this.defs = ABILITIES[heroId] || {};
      this.color = HERO_COLORS[heroId] || [1.0, 0.72, 0.24];
      this.active = null;        // { key, def, elapsed, impactFired }
      this.blendOut = 0;
      this.prevPose = Object.create(null);
      this.q = new Float32Array(4); this.qa = new Float32Array(4); this.qb = new Float32Array(4);
      this._euler = new Float32Array(3);
      this.out = Object.create(null);
    }
    has(key) { return !!this.defs[key]; }
    trigger(key) {
      const def = this.defs[key]; if (!def) return false;
      if (this.active && this.active.def.priority > def.priority) return false;
      if (this.active && !this.active.def.interruptible && this.active.key === key) return false;
      this.active = { key, def, elapsed: 0, impactFired: false };
      return true;
    }
    cancel() { if (this.active) { this.active = null; } }
    // dt seconds; returns { offsets, weight, armIKScale, key, u, rootY, color, trail, dualHand, impact, glow, camBoost } or null.
    update(dt) {
      dt = clamp(dt || 0, 0, 0.05);
      if (!this.active) return null;
      const a = this.active, def = a.def;
      a.elapsed += dt;
      const u = clamp(a.elapsed / def.duration, 0, 1);
      // Ease in/out envelope for blend weight
      const w = u < 0.12 ? (u / 0.12) : u > 0.82 ? (1 - (u - 0.82) / 0.18) : 1;
      const tr = def.tracks;
      let i = 0; while (i < tr.length - 1 && tr[i + 1].t < u) i++;
      const k0 = tr[i], k1 = tr[Math.min(i + 1, tr.length - 1)];
      const span = Math.max(1e-4, k1.t - k0.t);
      const rawF = clamp((u - k0.t) / span, 0, 1);
      const easeFn = EASE[k1.ease] || EASE.linear;
      const f = clamp(easeFn(rawF), 0, 1);

      const out = this.out; for (const k in out) delete out[k];
      const joints = new Set([...Object.keys(k0.pose), ...Object.keys(k1.pose)]);
      for (const j of joints) {
        if (this.heroId === 'maestro_noir' && j.startsWith('Coat_')) continue;
        const p0 = k0.pose[j] || [0,0,0], p1 = k1.pose[j] || [0,0,0];
        eulerToQuat(this.qa, p0[0],p0[1],p0[2]);
        eulerToQuat(this.qb, p1[0],p1[1],p1[2]);
        slerp(this.q, this.qa, this.qb, f);
        const e = quatToEuler(this.q, this._euler);
        out[j] = [e[0]*w, e[1]*w, e[2]*w];
      }
      const rootY = lerp(k0.rootY || 0, k1.rootY || 0, f) * w;
      const tw = def.trailWin || [0.2, 0.7];
      const trail = u >= tw[0] && u <= tw[1];
      let impact = false;
      if (!a.impactFired && def.impactAt !== undefined && u >= def.impactAt) {
        a.impactFired = true;
        impact = true;
      }
      // Smooth glow envelope peaking around impactAt
      const glow = clamp(w * (trail ? 1.0 : 0.55), 0, 1);
      // Smooth camera boost (expands on windup, punches on impact, settles cleanly)
      const camBoost = (def.camBoost || 0) * Math.sin(u * Math.PI);

      if (u >= 1) this.active = null;
      return {
        offsets: out, weight: 1, armIKScale: def.armIKScale, key: a.key, u,
        rootY, color: this.color, trail, dualHand: !!def.dualHand, impact, glow, camBoost,
      };
    }
  }

  V.AbilityController = AbilityController;
  V.ABILITY_DEFS = ABILITIES;
  V.ABILITY_EASE = EASE;
})();
