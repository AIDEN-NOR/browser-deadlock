// visuals/combat-world/destructible-signs.js — MILESTONE B
// Localized damage to the EXISTING neon signs (game.neonSigns). Preserves typography, Russian text,
// placement and Art Deco styling — never creates or duplicates text; it only drives the illumination
// of the original sign geometry (brightness multiplier consumed by environment.js drawSign and by
// wet-reflections.js). Effects reuse the shared DestructionVFX / DebrisPhysics managers.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});

  class DestructibleSigns {
    constructor(o) {
      this.o = o;
      this.signs = [];
      this._byZ = new Map();     // z -> sign object (fast brightness lookup)
      this._bright = new Map();  // z -> 0..1 current brightness
    }
    _mgr() { return this.o.game && this.o.game.destruction; }

    build(game) {
      this.signs.length = 0; this._byZ.clear(); this._bright.clear();
      const neon = (game && game.neonSigns) ? game.neonSigns : [];
      const ds = this.o.damageState;
      for (let i = 0; i < neon.length; i++) {
        const ns = neon[i];
        const obj = {
          _cwId: 'sign_' + i, _cwModule: this, type: 'sign',
          index: i, x: ns.x, y: ns.y, z: ns.z, radius: 1.6, hx: 2.0, hy: 0.7, hz: 0.45,
          hp: 100, maxHp: 100, state: 'intact', brightness: 1, flicker: 0, col: ns.col || [1, 0.6, 0.2],
        };
        this.signs.push(obj);
        this._byZ.set(Math.round(ns.z * 10), obj);
        this._bright.set(Math.round(ns.z * 10), 1);
        ds.register(obj);
      }
      return this.signs.length;
    }

    // Consumed by environment.js / wet-reflections.js. Returns 1 for non-Combat sign z's.
    brightnessAt(z) {
      const b = this._bright.get(Math.round(z * 10));
      return b === undefined ? 1 : b;
    }

    _stage(hpRatio) {
      if (hpRatio <= 0) return 'failed';
      if (hpRatio <= 0.2) return 'partial';
      if (hpRatio <= 0.45) return 'flickering';
      if (hpRatio <= 0.7) return 'disturbed';
      return 'intact';
    }

    _effect(kind, obj, dir) {
      const mgr = this._mgr(); if (!mgr) return;
      if (mgr.vfx) {
        mgr.vfx.spawnElectric(obj.x, obj.y, obj.z, kind === 'fail' ? 16 : 8);
        mgr.vfx.spawnSparks(obj.x, obj.y, obj.z, dir || [0, -0.5, 0.3], kind === 'fail' ? 14 : 6, [1.0, 0.72, 0.30]);
        if (kind === 'fail' || kind === 'partial') mgr.vfx.spawnSmoke(obj.x, obj.y + 0.2, obj.z, kind === 'fail' ? 6 : 3, { size0: 0.25, size1: 1.1, alpha: 0.32, maxAge: 1.6 });
      }
      if (mgr.debris && (kind === 'fail' || kind === 'partial')) {
        mgr.debris.spawnBurst('glass', obj.x, obj.y - 0.2, obj.z, dir || [0, -0.4, 0], 6, { color: [0.9, 0.8, 0.5], scale: 0.12, speed: 3.0 });
      }
      this.o.playSound(kind === 'fail' ? 'glass' : 'impact', [obj.x, obj.y, obj.z]);
    }

    damage(obj, amount, point, dir, source, eventId) {
      if (!obj || obj.state === 'failed') return false;
      const now = this.o.time;
      if (!this.o.damageState.allow(obj, eventId, now)) return false;
      if (!this.o.damageState.isSpawnSafe(obj.x, obj.z)) return false;
      const prev = obj.state;
      obj.hp -= (amount || 10);
      const ratio = Math.max(0, obj.hp) / obj.maxHp;
      const stage = this._stage(ratio);
      obj.state = stage;
      if (stage === 'failed') {
        obj.brightness = 0; obj._cwDestroyed = true; this.o.damageState.markDestroyed(obj);
        this._effect('fail', obj, dir); this._bright.set(Math.round(obj.z * 10), 0);
        return true;
      }
      obj.brightness = (stage === 'disturbed') ? 0.8 : (stage === 'flickering') ? 0.55 : 0.4;
      if (stage !== prev) this._effect(stage === 'partial' ? 'partial' : 'hit', obj, dir);
      else this._effect('hit', obj, dir);
      this._bright.set(Math.round(obj.z * 10), obj.brightness);
      return false;
    }

    raycast(ray, maxT) {
      let best = null, bestT = maxT;
      for (let i = 0; i < this.signs.length; i++) {
        const s = this.signs[i];
        if (s.state === 'failed') continue;
        // AABB slab test (board facing ±Z)
        const minX = s.x - s.hx, maxX = s.x + s.hx, minY = s.y - s.hy, maxY = s.y + s.hy, minZ = s.z - s.hz, maxZ = s.z + s.hz;
        let tmin = 0.2, tmax = bestT;
        let ok = true;
        // helper inline
        const slab = (o, d, mn, mx) => {
          if (Math.abs(d) < 1e-6) { if (o < mn || o > mx) return null; return [tmin, tmax]; }
          let t1 = (mn - o) / d, t2 = (mx - o) / d; if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          return [t1, t2];
        };
        let sx = slab(ray.ox, ray.dx, minX, maxX); if (!sx) continue; tmin = Math.max(tmin, sx[0]); tmax = Math.min(tmax, sx[1]);
        let sy = slab(ray.oy, ray.dy, minY, maxY); if (!sy) continue; tmin = Math.max(tmin, sy[0]); tmax = Math.min(tmax, sy[1]);
        let sz = slab(ray.oz, ray.dz, minZ, maxZ); if (!sz) continue; tmin = Math.max(tmin, sz[0]); tmax = Math.min(tmax, sz[1]);
        if (tmin > tmax) continue;
        if (tmin > 0.2 && tmin < bestT) {
          bestT = tmin;
          best = { kind: 'sign', obj: s, t: tmin, point: [ray.ox + ray.dx * tmin, ray.oy + ray.dy * tmin, ray.oz + ray.dz * tmin], normal: [0, 0, ray.dz > 0 ? -1 : 1] };
        }
      }
      return best;
    }

    onExplosion(x, y, z, radius, eventId) {
      const near = this.o.damageState.queryNear(x, z, radius);
      for (let i = 0; i < near.length; i++) {
        const s = near[i];
        if (s.type !== 'sign' || s.state === 'failed') continue;
        if (Math.hypot(s.x - x, s.z - z) > radius + s.radius) continue;
        this.damage(s, 60, [s.x, s.y, s.z], [s.x - x, 0.3, s.z - z], 'ability', eventId);
      }
    }

    update(dt) {
      const t = this.o.time;
      for (let i = 0; i < this.signs.length; i++) {
        const s = this.signs[i];
        if (s.state === 'intact' || s.state === 'failed') { this._bright.set(Math.round(s.z * 10), s.brightness); continue; }
        // flicker oscillation
        let b = s.brightness;
        if (s.state === 'disturbed') b = s.brightness * (0.9 + 0.1 * Math.sin(t * 6 + s.z));
        else if (s.state === 'flickering') b = Math.sin(t * 23 + s.z) > 0 ? s.brightness : 0.12;
        else if (s.state === 'partial') b = (Math.sin(t * 31 + s.z) > 0.2) ? 0.4 : 0.05;
        this._bright.set(Math.round(s.z * 10), Math.max(0, Math.min(1, b)));
        // occasional small arcs on damaged signs
        if (this._mgr() && this._mgr().vfx && Math.random() < dt * 0.8) this._mgr().vfx.spawnElectric(s.x, s.y, s.z, 2);
      }
    }

    render(r) { /* original sign geometry is drawn by environment.js (brightness injected there) */ }

    reset() {
      for (const s of this.signs) { s.hp = s.maxHp; s.state = 'intact'; s.brightness = 1; s._cwDestroyed = false; this._bright.set(Math.round(s.z * 10), 1); }
    }
  }

  CW.DestructibleSigns = DestructibleSigns;
})();
