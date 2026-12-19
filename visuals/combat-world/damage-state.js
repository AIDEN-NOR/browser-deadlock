// visuals/combat-world/damage-state.js — Persistent damage ledger + spatial index + gates
// Serves the whole Combat World:
//  - Event-id deduplication (one explosion damages a given object once) — bounded map, pruned.
//  - Per-object cooldowns (prevents re-processing the same object every frame).
//  - Spawn-safety test (no environmental damage inside protected spawns).
//  - Static spatial index (grid) for distance queries & LOD over Combat World objects.
//  - Persistent destroyed-state flags so the battlefield never self-repairs.
// No unbounded growth: dedup map is pruned by age; object cooldowns are bounded by object count.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});

  class DamageState {
    constructor(game) {
      this.game = game || null;
      this.cellSize = 8;
      this.cells = new Map();          // key -> [objects]
      this.objects = [];               // registered static objects (pipes/signs/vehicles/cables/windows)
      this._eventSeen = new Map();     // eventId -> lastTime (dedup)
      this._cooldown = new Map();      // object -> lastAppliedTime
      this._safe = null;
    }

    // ---- spatial index over static Combat World objects ----
    register(obj) {
      if (!obj || obj._cwRegistered) return obj;
      obj._cwRegistered = true;
      this.objects.push(obj);
      return obj;
    }
    rebuildIndex() {
      this.cells.clear();
      const cs = this.cellSize;
      for (let i = 0; i < this.objects.length; i++) {
        const o = this.objects[i];
        const r = (o.radius || 1) + cs;       // pad so neighbors are found
        const minX = Math.floor((o.x - r) / cs), maxX = Math.floor((o.x + r) / cs);
        const minZ = Math.floor((o.z - r) / cs), maxZ = Math.floor((o.z + r) / cs);
        for (let cx = minX; cx <= maxX; cx++) {
          for (let cz = minZ; cz <= maxZ; cz++) {
            const k = (cx + 512) * 1024 + (cz + 512);
            let b = this.cells.get(k);
            if (!b) { b = []; this.cells.set(k, b); }
            b.push(o);
          }
        }
      }
    }

    // Return objects within radius of (x,z). Optional predicate filter fn(obj)->bool.
    queryNear(x, z, radius, filter, out) {
      const res = out || [];
      res.length = 0;
      const cs = this.cellSize, r = radius + (filter && filter.pad || 4);
      const minX = Math.floor((x - r) / cs), maxX = Math.floor((x + r) / cs);
      const minZ = Math.floor((z - r) / cs), maxZ = Math.floor((z + r) / cs);
      const seen = this._seen || (this._seen = new Set());
      seen.clear();
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const k = (cx + 512) * 1024 + (cz + 512);
          const bucket = this.cells.get(k);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const o = bucket[i];
            if (seen.has(o)) continue; seen.add(o);
            const dx = o.x - x, dz = o.z - z;
            const eff = radius + (o.radius || 1);
            if (dx * dx + dz * dz <= eff * eff) {
              if (!filter || filter.fn(o)) res.push(o);
            }
          }
        }
      }
      return res;
    }

    // ---- spawn safety ----
    isSpawnSafe(x, z) {
      const s = (this._safe || (this._safe = null));
      const cfg = CW.config.SPAWN_SAFE;
      if (!cfg) return true;
      const r = cfg.radius;
      if (Math.hypot(x - 0, z - cfg.allyZ) < r) return false;
      if (Math.hypot(x - 0, z - cfg.enemyZ) < r) return false;
      return true;
    }

    // ---- gates: dedup event + per-object cooldown ----
    // Returns true if this (object,eventId) may be damaged now; records it.
    allow(object, eventId, now) {
      const cfg = CW.config.INTERACTION;
      // dedup: a single event id applies to a given object only once within the window
      if (eventId !== undefined && eventId !== null) {
        const key = (object && (object._cwId || object.id || object)) + '|' + eventId;
        const last = this._eventSeen.get(key);
        if (last !== undefined && (now - last) < (cfg.damageDedupWindow || 0.12)) return false;
        this._eventSeen.set(key, now);
      }
      // per-object cooldown
      const okey = object && (object._cwId || object.id || object);
      const lastO = this._cooldown.get(okey);
      if (lastO !== undefined && (now - lastO) < (cfg.objectCooldown || 0.25)) return false;
      this._cooldown.set(okey, now);
      return true;
    }

    // Bound the dedup map: drop entries older than 3s (called periodically).
    prune(now) {
      if (this._eventSeen.size < 240) return;
      const cutoff = now - 3.0;
      for (const [k, t] of this._eventSeen) { if (t < cutoff) this._eventSeen.delete(k); }
    }

    // Persistent destroyed-state record (for stats/reset verification).
    markDestroyed(obj) { if (obj) obj._cwDestroyed = true; }
    isDestroyed(obj) { return !!(obj && obj._cwDestroyed); }

    reset() {
      this.cells.clear();
      this.objects.length = 0;
      this._eventSeen.clear();
      this._cooldown.clear();
    }

    getStats() {
      let destroyed = 0;
      for (let i = 0; i < this.objects.length; i++) if (this.objects[i]._cwDestroyed) destroyed++;
      return {
        objects: this.objects.length,
        destroyed,
        eventSeen: this._eventSeen.size,
        cooldowns: this._cooldown.size,
      };
    }
  }

  CW.DamageState = DamageState;
})();
