// visuals/abilities.js — skeletal ability animation system.
// Keyframed per-ability pose sequences, blended with quaternion slerp, layered additively on
// top of locomotion/aim. Purely cosmetic: it never alters damage, cooldowns, targeting or timing.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;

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
    // for producing final Euler offsets consumed by animator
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
  // Helpers to author poses in degrees for readability.
  const P = o => { const m={}; for(const k in o) m[k]=[o[k][0]*D2R,o[k][1]*D2R,o[k][2]*D2R]; return m; };

  // =====================================================================================
  // ABILITY DEFINITIONS. Each: { duration, priority, interruptible, tracks:[{t,pose,root}] }
  // t is normalized 0..1 across the visual duration. root may shift hipsY and add root yaw.
  // =====================================================================================
  const ABILITIES = {
    // ---------------- MAESTRO NOIR ----------------
    maestro_noir: {
      Q: { name:'Аккорд Разрыва', duration:0.45, priority:6, interruptible:true, armIKScale:0.25, tracks:[
        { t:0.00, pose:P({ Chest:[0,18,0], Spine:[0,8,0], ArmR:[10,0,0], Forearm_R:[20,0,0], Clavicle_R:[6,0,0] }) },
        { t:0.22, pose:P({ Chest:[-6,26,-4], Spine:[-4,12,0], ArmR:[-35,-10,10], Forearm_R:[55,0,0], Clavicle_R:[-10,0,0], Head:[0,10,0] }) },
        { t:0.40, pose:P({ Chest:[4,-18,6], Spine:[3,-8,0], ArmR:[-70,20,-18], Forearm_R:[15,0,0], Clavicle_R:[-16,0,0], Head:[0,-8,0] }) },
        { t:0.62, pose:P({ Chest:[2,-6,2], Spine:[1,-3,0], ArmR:[-55,10,-8], Forearm_R:[35,0,0], Clavicle_R:[-8,0,0] }) },
        { t:1.00, pose:P({}) },
      ]},
      E: { name:'Тень Запонки', duration:0.55, priority:6, interruptible:true, armIKScale:0.2, tracks:[
        { t:0.00, pose:P({ ArmR:[-25,0,0], Forearm_R:[75,0,0], Chest:[0,10,0] }) },
        { t:0.30, pose:P({ ArmR:[-18,0,-6], Forearm_R:[95,0,0], Chest:[0,16,-3], Head:[0,8,0] }) },   // wrist to chest, activation
        { t:0.55, pose:P({ ArmR:[-80,15,8], Forearm_R:[10,0,0], Chest:[-4,-12,4], Clavicle_R:[-14,0,0], Head:[0,-6,0] }) }, // extend to target
        { t:0.75, pose:P({ ArmR:[-70,10,4], Forearm_R:[25,0,0], Chest:[2,-4,1] }) },
        { t:1.00, pose:P({}) },
      ]},
      R: { name:'Триумфальный Марш', duration:1.15, priority:9, interruptible:false, armIKScale:0.0, tracks:[
        { t:0.00, pose:P({}) },
        { t:0.18, pose:P({ Chest:[-8,0,0], Spine:[-6,0,0], ArmR:[-30,0,20], ArmL:[-30,0,-20], Forearm_R:[30,0,0], Forearm_L:[30,0,0], Head:[6,0,0] }) },
        { t:0.45, pose:P({ Chest:[-16,0,0], Spine:[-10,0,0], ArmR:[-120,0,35], ArmL:[-120,0,-35], Forearm_R:[15,0,0], Forearm_L:[15,0,0], Clavicle_R:[-20,0,0], Clavicle_L:[-20,0,0], Head:[-10,0,0] }) },
        { t:0.62, pose:P({ Chest:[-4,0,0], Spine:[-2,0,0], ArmR:[-95,0,20], ArmL:[-95,0,-20], Forearm_R:[40,0,0], Forearm_L:[40,0,0], Head:[-4,0,0] }) }, // downbeat sweep
        { t:0.82, pose:P({ Chest:[-18,0,0], Spine:[-12,0,0], ArmR:[-130,0,40], ArmL:[-130,0,-40], Forearm_R:[10,0,0], Forearm_L:[10,0,0], Head:[-12,0,0] }) },
        { t:1.00, pose:P({}) },
      ]},
    },

    // ---------------- SISTER SULFUR ----------------
    sister_sulfur: {
      Q: { name:'Пепельный Паллиатив', duration:0.55, priority:6, interruptible:true, armIKScale:0.2, tracks:[
        { t:0.00, pose:P({}) },
        { t:0.25, pose:P({ Chest:[6,14,-4], Spine:[3,6,0], ArmR:[20,-8,0], Forearm_R:[70,0,0], Head:[4,6,0] }) },      // reach to pouch
        { t:0.45, pose:P({ Chest:[-6,-18,6], Spine:[-3,-8,0], ArmR:[-95,10,12], Forearm_R:[20,0,0], Clavicle_R:[-16,0,0], Head:[-2,-6,0] }) }, // throw
        { t:0.68, pose:P({ Chest:[2,-6,2], ArmR:[-70,5,6], Forearm_R:[35,0,0] }) },                                     // follow-through
        { t:1.00, pose:P({}) },
      ]},
      E: { name:'Ревизия', duration:0.65, priority:7, interruptible:true, armIKScale:0.2, tracks:[
        { t:0.00, pose:P({}) },
        { t:0.30, pose:P({ Chest:[8,16,0], Spine:[4,7,0], ArmR:[-85,8,10], Forearm_R:[15,0,0], Hand_R:[0,0,-15], Clavicle_R:[-14,0,0] }) }, // grasp forward
        { t:0.55, pose:P({ Chest:[10,-6,0], Spine:[5,-3,0], ArmR:[-30,0,12], Forearm_R:[90,0,0], Hand_R:[0,0,10], Head:[4,-4,0] }) },        // pull back
        { t:0.78, pose:P({ Chest:[6,-2,0], ArmR:[-45,0,6], Forearm_R:[50,0,0] }) },
        { t:1.00, pose:P({}) },
      ]},
      R: { name:'Анестезия', duration:1.10, priority:9, interruptible:false, armIKScale:0.0, tracks:[
        { t:0.00, pose:P({}) },
        { t:0.22, pose:P({ Chest:[10,0,0], Spine:[6,0,0], ArmR:[-40,0,-22], ArmL:[-40,0,22], Forearm_R:[80,0,0], Forearm_L:[80,0,0], ThighL:[10,0,0], ThighR:[-0,0,0], ShinL:[18,0,0], ShinR:[18,0,0], Head:[8,0,0] }) }, // lower CoG, hands inward
        { t:0.55, pose:P({ Chest:[-14,0,0], Spine:[-8,0,0], ArmR:[-70,0,55], ArmL:[-70,0,-55], Forearm_R:[15,0,0], Forearm_L:[15,0,0], Clavicle_R:[-18,0,0], Clavicle_L:[-18,0,0], Head:[-8,0,0] }) }, // expand out
        { t:0.80, pose:P({ Chest:[-6,0,0], ArmR:[-55,0,35], ArmL:[-55,0,-35], Forearm_R:[30,0,0], Forearm_L:[30,0,0], ShinL:[8,0,0], ShinR:[8,0,0] }) },
        { t:1.00, pose:P({}) },
      ]},
    },

    // ---------------- COBB THE DROWNING ----------------
    cobb_the_drowning: {
      Q: { name:'Прилив Долга', duration:0.60, priority:7, interruptible:true, armIKScale:0.15, tracks:[
        { t:0.00, pose:P({}) },
        { t:0.18, pose:P({ Chest:[14,24,-6], Spine:[8,12,0], ArmR:[22,-14,0], Forearm_R:[80,0,0], ThighL:[24,0,0], ThighR:[-10,0,0], ShinL:[30,0,0], ShinR:[12,0,0], Head:[6,10,0] }) }, // deep brace + wind up for lunge
        { t:0.40, pose:P({ Chest:[-6,-28,10], Spine:[-2,-12,0], ArmR:[-78,22,14], Forearm_R:[10,0,0], Clavicle_R:[-20,0,0], ThighL:[-16,0,0], ThighR:[20,0,0], ShinL:[8,0,0], ShinR:[34,0,0], Head:[-2,-12,0] }) }, // LUNGE + wide horizontal cleave
        { t:0.62, pose:P({ Chest:[6,-10,3], ArmR:[-50,12,4], Forearm_R:[40,0,0], ThighL:[6,0,0], ShinL:[10,0,0], Head:[2,-4,0] }) }, // follow-through settle
        { t:1.00, pose:P({}) },
      ]},
      E: { name:'Соляная Броня', duration:0.75, priority:7, interruptible:true, armIKScale:0.25, tracks:[
        { t:0.00, pose:P({}) },
        { t:0.22, pose:P({ Chest:[10,0,0], Spine:[6,0,0], ArmR:[-70,10,-20], ArmL:[-70,-10,20], Forearm_R:[80,0,0], Forearm_L:[80,0,0], Head:[6,0,0] }) }, // reach OUT to grab chains
        { t:0.45, pose:P({ Chest:[14,0,0], Spine:[8,0,0], ArmR:[-30,6,-8], ArmL:[-30,-6,8], Forearm_R:[110,0,0], Forearm_L:[110,0,0], Head:[10,0,0] }) }, // YANK fists back to chest (pull foes in)
        { t:0.68, pose:P({ Chest:[-6,0,0], ArmR:[-55,0,40], ArmL:[-55,0,-40], Forearm_R:[45,0,0], Forearm_L:[45,0,0], Clavicle_R:[-12,0,0], Clavicle_L:[-12,0,0] }) }, // salt ward flares outward
        { t:1.00, pose:P({}) },
      ]},
      R: { name:'Похороны на Пирсе', duration:1.30, priority:9, interruptible:false, armIKScale:0.0, tracks:[
        { t:0.00, pose:P({}) },
        { t:0.20, pose:P({ Chest:[-10,0,0], Spine:[-6,0,0], ArmR:[-90,0,30], ArmL:[-90,0,-30], Forearm_R:[20,0,0], Forearm_L:[20,0,0], ThighL:[-8,0,0], ThighR:[8,0,0] }) }, // wide stance, raise arms
        { t:0.42, pose:P({ Chest:[-20,0,0], ArmR:[-140,0,40], ArmL:[-140,0,-40], Forearm_R:[10,0,0], Forearm_L:[10,0,0], Clavicle_R:[-22,0,0], Clavicle_L:[-22,0,0], Head:[-10,0,0] }) }, // arms high, weight back
        { t:0.60, pose:P({ Chest:[22,0,0], Spine:[14,0,0], ArmR:[-30,0,8], ArmL:[-30,0,-8], Forearm_R:[30,0,0], Forearm_L:[30,0,0], ThighL:[22,0,0], ThighR:[22,0,0], ShinL:[40,0,0], ShinR:[40,0,0], Head:[16,0,0] }) }, // ground impact, compress
        { t:0.80, pose:P({ Chest:[16,0,0], Spine:[10,0,0], ArmR:[-20,0,6], Forearm_R:[45,0,0], ArmL:[-20,0,-6], Forearm_L:[45,0,0], ThighL:[16,0,0], ThighR:[16,0,0], ShinL:[30,0,0], ShinR:[30,0,0], Head:[10,0,0] }) }, // heavy recovery
        { t:1.00, pose:P({}) },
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
      this.active = null;        // { key, def, elapsed, blend }
      this.blendOut = 0;         // outgoing weight after interrupt
      this.prevPose = Object.create(null);
      this.q = new Float32Array(4); this.qa = new Float32Array(4); this.qb = new Float32Array(4);
      this._euler = new Float32Array(3);
      this.out = Object.create(null);
    }
    has(key) { return !!this.defs[key]; }
    // Trigger an ability pose. priorWeaponState etc handled by caller. Returns false if unknown.
    trigger(key) {
      const def = this.defs[key]; if (!def) return false;
      // Priority guard: don't override a higher/equal non-interruptible active ability.
      if (this.active && this.active.def.priority > def.priority) return false;
      if (this.active && !this.active.def.interruptible && this.active.key === key) return false;
      this.active = { key, def, elapsed: 0 };
      return true;
    }
    cancel() { if (this.active) { this.active = null; } }
    // dt seconds; returns { offsets, weight, armIKScale } or null when idle.
    update(dt) {
      dt = clamp(dt || 0, 0, 0.05);
      if (!this.active) return null;
      const a = this.active, def = a.def;
      a.elapsed += dt;
      const u = clamp(a.elapsed / def.duration, 0, 1);
      // ease in/out envelope for blend weight (attacks/recoveries blend)
      const w = u < 0.15 ? (u/0.15) : u > 0.8 ? (1-(u-0.8)/0.2) : 1;
      const tr = def.tracks;
      // find bracketing keyframes
      let i = 0; while (i < tr.length-1 && tr[i+1].t < u) i++;
      const k0 = tr[i], k1 = tr[Math.min(i+1, tr.length-1)];
      const span = Math.max(1e-4, k1.t - k0.t);
      const f = clamp((u - k0.t)/span, 0, 1);
      // union of joints
      const out = this.out; for (const k in out) delete out[k];
      const joints = new Set([...Object.keys(k0.pose), ...Object.keys(k1.pose)]);
      for (const j of joints) {
        const p0 = k0.pose[j] || [0,0,0], p1 = k1.pose[j] || [0,0,0];
        eulerToQuat(this.qa, p0[0],p0[1],p0[2]);
        eulerToQuat(this.qb, p1[0],p1[1],p1[2]);
        slerp(this.q, this.qa, this.qb, f);
        const e = quatToEuler(this.q, this._euler);
        out[j] = [e[0]*w, e[1]*w, e[2]*w];
      }
      if (u >= 1) this.active = null;
      return { offsets: out, weight: 1, armIKScale: def.armIKScale, key: a.key, u };
    }
  }

  V.AbilityController = AbilityController;
  V.ABILITY_DEFS = ABILITIES;
})();
