// visuals/elites/elite-animation.js — per-class procedural animation for elite creeps.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x,a,b) => x<a?a:x>b?b:x;
  class EliteAnimator {
    constructor() { this.states = new Map(); }
    reset() { this.states.clear(); }
    pose(creep, dt) {
      let st = this.states.get(creep.id);
      if (!st) { st = { bob:0, sway:0, lean:0, spin:0, guard:0, hurt:0, phase: Math.random()*6.28, lastX:creep.x, lastZ:creep.z, vx:0, vz:0, moving:0 }; this.states.set(creep.id, st); }
      dt = clamp(dt||0, 0, 0.05);
      if (dt > 0) {
        st.vx = (creep.x - st.lastX) / dt; st.vz = (creep.z - st.lastZ) / dt;
        st.lastX = creep.x; st.lastZ = creep.z;
        const spd = Math.hypot(st.vx, st.vz);
        st.moving = clamp(spd / 3.5, 0, 1);
        st.phase += dt * (2.0 + 4.5 * st.moving);
        const bobT = Math.sin(st.phase) * 0.03 * st.moving;
        const swayT = Math.sin(st.phase * 0.5) * 0.015 * st.moving;
        st.bob += (bobT - st.bob) * Math.min(1, dt * 7);
        st.sway += (swayT - st.sway) * Math.min(1, dt * 6);
        st.lean += (clamp(st.vz * 0.02, -0.06, 0.06) * (creep.team === 1 ? 1 : -1) - st.lean) * Math.min(1, dt * 4);
        const es = creep.eState;
        if (creep.elite === 'reaper' && es) st.spin = es.barrelAngle || 0;
        if (creep.elite === 'bastion' && es) st.guard += ((es.guarding > 0 ? 1 : 0) - st.guard) * Math.min(1, dt * 9);
        st.hurt = Math.max(0, st.hurt - dt * 3);
      }
      return st;
    }
    flinch(creep, amount) {
      const st = this.states.get(creep.id);
      if (st) st.hurt = Math.min(1, st.hurt + clamp(amount / 60, 0.15, 1));
    }
    drop(creep) { this.states.delete(creep.id); }
  }
  V.EliteAnimator = EliteAnimator;
})();
