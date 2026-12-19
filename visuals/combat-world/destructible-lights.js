// visuals/combat-world/destructible-lights.js — MILESTONE A (extension)
// The existing DestructibleProps already makes corridor lamps (z∈[-48,58]) destructible and turns
// their light off. Phase 10 EXTENDS coverage to the remaining street lamps and adds persistent
// damaged-housing rendering. Reuses the shared debris / vfx / decals managers; destruction simply
// flips sl.broken so game.js light injection and wet-reflections stop sampling it. No duplicate engine.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});

  class DestructibleLights {
    constructor(orchestrator) {
      this.o = orchestrator;
      this.lights = [];
    }

    _mgr() { return this.o.game && this.o.game.destruction; }

    build(game) {
      this.lights.length = 0;
      if (!game || !Array.isArray(game.streetLamps)) return 0;
      const ds = this.o.damageState;
      for (let i = 0; i < game.streetLamps.length; i++) {
        const sl = game.streetLamps[i];
        // Only EXTEND beyond the corridor the existing prop registry already handles.
        if (sl.z >= -48 && sl.z <= 58) continue;
        const obj = {
          _cwId: 'light_' + i, type: 'light',
          x: sl.x, y: 5.05, z: sl.z, radius: 0.6,
          hp: 24, maxHp: 24, state: 'intact', lampRef: sl,
          flickerTimer: 0, sparkTimer: 0,
        };
        sl._cwLight = obj;
        this.lights.push(obj);
        ds.register(obj);
      }
      return this.lights.length;
    }

    _effect(mgr, kind, obj, dir) {
      if (!mgr) return;
      if (mgr.debris) {
        mgr.debris.spawnBurst('glass', obj.x, obj.y, obj.z, dir || [0, -0.3, 0], kind === 'destroy' ? 10 : 5,
          { color: [0.95, 0.90, 0.72], scale: 0.15, speed: 3.4 });
        if (kind === 'destroy') mgr.debris.spawnBurst('metal', obj.x, obj.y - 0.2, obj.z, [0, 0.2, 0], 4,
          { color: [0.22, 0.24, 0.28], scale: 0.17, speed: 2.4 });
      }
      if (mgr.vfx) {
        mgr.vfx.spawnElectric(obj.x, obj.y, obj.z, kind === 'destroy' ? 14 : 7);
        if (kind === 'destroy') mgr.vfx.spawnSparks(obj.x, obj.y, obj.z, [0, 1, 0], 10, [1.0, 0.82, 0.38]);
        if (kind === 'destroy') mgr.vfx.spawnSmoke(obj.x, obj.y, obj.z, 4, { size0: 0.2, size1: 0.7, maxAge: 1.1 });
      }
      this.o.playSound(kind === 'destroy' ? 'glass' : 'impact', [obj.x, obj.y, obj.z]);
    }

    damage(obj, amount, point, dir, source, eventId) {
      if (!obj || obj.state === 'destroyed') return false;
      const now = this.o.time;
      if (!this.o.damageState.allow(obj, eventId, now)) return false;
      if (!this.o.damageState.isSpawnSafe(obj.x, obj.z)) return false;
      const mgr = this._mgr();
      obj.hp -= amount || 12;
      if (obj.state === 'intact' && obj.hp > 0) {
        obj.state = 'flickering'; obj.flickerTimer = 0.8;
        if (obj.lampRef) obj.lampRef.flickerTimer = 0.8;
        this._effect(mgr, 'hit', obj, dir);
        return false;
      }
      // Destroy
      obj.state = 'destroyed'; obj.hp = 0; obj.sparkTimer = 4.0;
      this.o.damageState.markDestroyed(obj);
      if (obj.lampRef) { obj.lampRef.broken = true; obj.lampRef.flickerTimer = 0; obj.lampRef.sparkTimer = 4.2; }
      this._effect(mgr, 'destroy', obj, dir);
      return true;
    }

    raycast(ray, maxT) {
      let best = null, bestT = maxT;
      for (let i = 0; i < this.lights.length; i++) {
        const o = this.lights[i];
        if (o.state === 'destroyed') continue;
        // simple sphere test around lamp head (cheap; lamps are small)
        const ox = ray.ox - o.x, oy = ray.oy - o.y, oz = ray.oz - o.z;
        const b = ox * ray.dx + oy * ray.dy + oz * ray.dz;
        const c = ox * ox + oy * oy + oz * oz - 0.6 * 0.6;
        const disc = b * b - c;
        if (disc < 0) continue;
        const t = -b - Math.sqrt(disc);
        if (t > 0.2 && t < bestT) {
          bestT = t;
          best = { kind: 'light', obj: o, t, point: [ray.ox + ray.dx * t, ray.oy + ray.dy * t, ray.oz + ray.dz * t], normal: [0, 1, 0] };
        }
      }
      return best;
    }

    onExplosion(x, y, z, radius, eventId) {
      const near = this.o.damageState.queryNear(x, z, radius);
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        if (o.type !== 'light' || o.state === 'destroyed') continue;
        const d = Math.hypot(o.x - x, o.z - z);
        if (d > radius + o.radius) continue;
        this.damage(o, 999, [o.x, o.y, o.z], [(o.x - x), 0.4, (o.z - z)], 'ability', eventId);
      }
    }

    update(dt) {
      const mgr = this._mgr();
      for (let i = 0; i < this.lights.length; i++) {
        const o = this.lights[i];
        if (o.state === 'flickering') {
          o.flickerTimer -= dt;
          if (o.lampRef) o.lampRef.flickerTimer = Math.max(0, o.flickerTimer);
          if (o.flickerTimer <= 0) this.damage(o, 999, [o.x, o.y, o.z], [0, -0.3, 0], 'self', 'auto' + i);
        } else if (o.state === 'destroyed' && o.sparkTimer > 0) {
          o.sparkTimer -= dt;
          if (mgr && mgr.vfx && Math.random() < dt * 1.8) mgr.vfx.spawnElectric(o.x, o.y - 0.1, o.z, 2);
        }
      }
    }

    render(r) {
      const cfg = CW.config.PRESETS[this.o.quality].lights;
      const camZ = r.camPos ? r.camPos[2] : 0;
      for (let i = 0; i < this.lights.length; i++) {
        const o = this.lights[i];
        if (o.state === 'intact') continue;                 // intact lamps drawn by existing street-details
        if (Math.abs(o.z - camZ) > cfg.drawRadius) continue;
        // Damaged/broken metal housing near the lamp head; no bulb glow.
        const bent = o.state === 'destroyed' ? 0.42 : 0.16;
        r.drawTRS('box', [o.x, o.y - 0.05, o.z], 0, [0.34, 0.30, 0.34], [0.11, 0.12, 0.15], 0, bent, bent * 0.5);
        r.drawTRS('box', [o.x, o.y + 0.32, o.z], 0, [0.42, 0.10, 0.42], [0.09, 0.10, 0.12], 0, bent, 0);
        if (o.state === 'flickering') {
          const f = 0.3 + 0.5 * Math.abs(Math.sin(this.o.time * 40));
          r.drawTRS('sphere', [o.x, o.y, o.z], 0, [0.4, 0.5, 0.4], [1.1 * f, 0.8 * f, 0.35 * f], 4);
        }
      }
    }

    reset() {
      for (let i = 0; i < this.lights.length; i++) {
        const o = this.lights[i];
        o.state = 'intact'; o.hp = o.maxHp; o.flickerTimer = 0; o.sparkTimer = 0; o._cwDestroyed = false;
        if (o.lampRef) { o.lampRef.broken = false; o.lampRef.flickerTimer = 0; o.lampRef.sparkTimer = 0; o.lampRef.sparkFlash = 0; }
      }
    }
  }

  CW.DestructibleLights = DestructibleLights;
})();
