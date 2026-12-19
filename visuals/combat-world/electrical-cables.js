// visuals/combat-world/electrical-cables.js — MILESTONE F
// Decorative electrical cables strung across the avenue between poles. Visually DISTINCT from the
// lime gameplay zipline (dark rubber/copper tones, not lime; never modifies the zipline). Damage
// snaps a section: a short arc, a hanging cable with damped pendulum swing, decaying sparks, and a
// persistent broken state. Motion is a constrained damped-pendulum (no rope simulation).
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});

  class ElectricalCables {
    constructor(o) {
      this.o = o;
      this.cables = [];
    }
    _mgr() { return this.o.game && this.o.game.destruction; }

    build(game) {
      this.cables.length = 0;
      const cfg = CW.config.CABLES;
      const ds = this.o.damageState;
      for (let i = 0; i < cfg.length; i++) {
        const c = cfg[i];
        const span = 12.9;
        const obj = {
          _cwId: 'cable_' + i, _cwModule: this, type: 'cable',
          x: 0, y: c.y, z: c.z, x0: -span, x1: span, radius: span, span,
          hp: 18, maxHp: 18, state: 'intact',
          sway: 0, swayV: 0, // damped pendulum angle/velocity for broken end
          breakFrac: 0.42, sparkTimer: 0, arcTimer: 0, activity: 1,
        };
        this.cables.push(obj);
        ds.register(obj);
      }
      return this.cables.length;
    }

    damage(obj, amount, point, dir, source, eventId) {
      if (!obj || obj.state === 'snapped') return false;
      const now = this.o.time;
      if (!this.o.damageState.allow(obj, eventId, now)) return false;
      if (!this.o.damageState.isSpawnSafe(obj.x, obj.z)) return false;
      obj.hp -= (amount || 8);
      if (obj.hp > 0) { this.o.playSound('impact', [obj.x, obj.y, obj.z]); return false; }
      obj.state = 'snapped'; obj.hp = 0; obj._cwDestroyed = true; this.o.damageState.markDestroyed(obj);
      obj.sparkTimer = 3.0; obj.arcTimer = 0; obj.activity = 1;
      // kick the pendulum
      obj.swayV = (Math.random() - 0.5) * 2.2;
      const mgr = this._mgr();
      if (mgr && mgr.vfx) { mgr.vfx.spawnElectric(obj.x, obj.y, obj.z, 12); mgr.vfx.spawnSparks(obj.x, obj.y, obj.z, [0, -1, 0], 10, [1.0, 0.8, 0.4]); }
      if (mgr && mgr.debris) mgr.debris.spawnBurst('metal', obj.x, obj.y, obj.z, [0, -0.4, 0], 5, { color: [0.15, 0.12, 0.1], scale: 0.1, speed: 2.6 });
      this.o.playSound('glass', [obj.x, obj.y, obj.z]);
      return true;
    }

    raycast(ray, maxT) {
      let best = null, bestT = maxT;
      for (let i = 0; i < this.cables.length; i++) {
        const c = this.cables[i];
        if (c.state === 'snapped') continue;
        // segment from (x0,y,z) to (x1,y,z): distance from ray to this horizontal segment
        const t = this._raySegT(ray, [c.x0, c.y, c.z], [c.x1, c.y, c.z]);
        if (t !== null && t > 0.3 && t < bestT) { bestT = t; best = { kind: 'cable', obj: c, t, point: [ray.ox + ray.dx * t, ray.oy + ray.dy * t, ray.oz + ray.dz * t], normal: [0, 1, 0] }; }
      }
      return best;
    }

    _raySegT(ray, a, b) {
      // approximate: sample the segment and test proximity of the ray to sampled points
      const steps = 10;
      let bestT = null, bestD = 0.6 * 0.6;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const px = a[0] + (b[0] - a[0]) * u, py = a[1] + (b[1] - a[1]) * u, pz = a[2] + (b[2] - a[2]) * u;
        const ox = ray.ox - px, oy = ray.oy - py, oz = ray.oz - pz;
        const bd = ox * ray.dx + oy * ray.dy + oz * ray.dz;
        const cx = ox - bd * ray.dx, cy = oy - bd * ray.dy, cz = oz - bd * ray.dz;
        const d2 = cx * cx + cy * cy + cz * cz;
        if (d2 < bestD && bd > 0.3) { bestD = d2; bestT = bd; }
      }
      return bestT;
    }

    onExplosion(x, y, z, radius, eventId) {
      const near = this.o.damageState.queryNear(x, z, radius);
      for (let i = 0; i < near.length; i++) {
        const c = near[i];
        if (c.type !== 'cable' || c.state === 'snapped') continue;
        if (Math.hypot(c.x - x, c.z - z) > radius + 3) continue;
        this.damage(c, 999, [c.x, c.y, c.z], [(c.x - x), 0.4, (c.z - z)], 'ability', eventId);
      }
    }

    update(dt) {
      const mgr = this._mgr();
      for (let i = 0; i < this.cables.length; i++) {
        const c = this.cables[i];
        if (c.state === 'intact') {
          // gentle idle sway
          c.sway = Math.sin(this.o.time * 1.1 + i) * 0.03;
          continue;
        }
        // snapped: damped pendulum
        const k = 6.0, damp = 0.9;
        c.swayV += (-k * c.sway - damp * c.swayV) * dt;
        c.sway += c.swayV * dt;
        // decaying activity + sparks
        c.activity = Math.max(0, c.activity - dt * 0.28);
        c.sparkTimer -= dt;
        if (c.sparkTimer > 0) {
          c.arcTimer -= dt;
          if (c.arcTimer <= 0 && mgr && mgr.vfx) {
            c.arcTimer = 0.2 + Math.random() * 0.5;
            if (Math.random() < c.activity) mgr.vfx.spawnElectric(c.x + Math.sin(c.sway) * 6, c.y - 3, c.z, 2);
          }
        }
      }
    }

    render(r) {
      const cfg = CW.config.PRESETS[this.o.quality].cables;
      const camZ = r.camPos ? r.camPos[2] : 0;
      const COPPER = [0.16, 0.11, 0.07];
      for (let i = 0; i < this.cables.length; i++) {
        const c = this.cables[i];
        if (Math.abs(c.z - camZ) > cfg.drawRadius) continue;
        if (c.state === 'intact') {
          const N = 6;
          for (let k = 0; k < N; k++) {
            const u0 = k / N, u1 = (k + 1) / N;
            const sag = (u) => c.y - Math.sin(u * Math.PI) * 0.5 + Math.sin(this.o.time * 1.1 + i + u * 3) * 0.05;
            const p0 = [c.x0 + c.span * u0, sag(u0), c.z];
            const p1 = [c.x0 + c.span * u1, sag(u1), c.z];
            r.drawBeam(p0, p1, 0.035, [COPPER[0], COPPER[1], COPPER[2], 1], 0);
          }
        } else {
          // left anchored portion sags; right portion hangs from break point with pendulum swing
          const bx = c.x0 + c.span * c.breakFrac;
          const N = 5;
          for (let k = 0; k < N; k++) {
            const u0 = k / N * c.breakFrac, u1 = (k + 1) / N * c.breakFrac;
            const sag = (u) => c.y - Math.sin((u / c.breakFrac) * Math.PI * 0.5) * 0.5;
            r.drawBeam([c.x0 + c.span * u0, sag(u0), c.z], [c.x0 + c.span * u1, sag(u1), c.z], 0.035, [COPPER[0], COPPER[1], COPPER[2], 1], 0);
          }
          // dangling length from break point
          const hangLen = c.span * (1 - c.breakFrac) * 0.7;
          const ang = c.sway;
          const dx = Math.cos(ang), dy = -Math.abs(Math.sin(Math.PI / 2 + ang * 0)) - 1;
          const endX = bx + Math.sin(ang) * hangLen;
          const endY = c.y - 0.5 - hangLen;
          r.drawBeam([bx, c.y - 0.5, c.z], [endX, endY, c.z], 0.03, [COPPER[0], COPPER[1], COPPER[2], 1], 0);
          // sparking tip near break
          if (this.o.time % 1 < 0.15) r.drawTRS('sphere', [bx, c.y - 0.6, c.z], 0, [0.12, 0.12, 0.12], [1.0, 0.8, 0.4, 0.8], 4);
        }
      }
    }

    reset() {
      for (const c of this.cables) { c.hp = c.maxHp; c.state = 'intact'; c.sway = 0; c.swayV = 0; c.sparkTimer = 0; c.activity = 1; c._cwDestroyed = false; }
    }
  }

  CW.ElectricalCables = ElectricalCables;
})();
