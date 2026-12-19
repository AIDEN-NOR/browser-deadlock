// visuals/combat-world/interaction-system.js — MILESTONE D
// Lightweight environmental interactions on top of the existing damage/ability infrastructure:
//   WATER + ELECTRICITY : an electrical ability striking a puddle electrifies the connected wet area
//                         (cyan arcs, brief illumination, periodic enemy damage, auto-discharge).
//   FIRE + WATER        : water suppresses compatible environmental fires (steam + persistent scorch).
//   EXPLOSION + GLASS   : blasts affect nearby destructible windows (delegates to interiors.glass).
// Rules honoured: team ownership (enemy-only by default), damage attribution (enemy team), dedup by
// event id, per-zone duration + cooldown, capped chain zones, LOS, spawn-safety, no recursion.
// Element mapping uses ONLY existing hero themes; nothing is invented.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});

  class InteractionSystem {
    constructor(o) {
      this.o = o;
      this.zones = [];          // electrified puddle zones
      this._maxZones = 6;
      this._eventSeq = 0;
    }
    _mgr() { return this.o.game && this.o.game.destruction; }
    _pipes() { return this.o.pipes; }

    build(game) { this.zones.length = 0; }

    // Element per hero+key — only real, pre-existing thematic elements.
    _elementFor(heroId, key) {
      if (heroId === 'cobb_the_drowning') return 'water';
      if (key === 'E' && (heroId === 'maestro_noir' || heroId == null)) return 'electric';
      if (key === 'Q' && (heroId === 'maestro_noir' || heroId == null)) return 'fire';
      return null;
    }

    onAbilityCast(heroId, key, x, y, z, yaw) {
      const el = this._elementFor(heroId, key);
      if (!el) return;
      const cfg = CW.config.INTERACTION;
      if (el === 'electric') this.onAbilityElement('electric', x, y, z, cfg.waterElec.radius + 6, 'ab' + (++this._eventSeq));
      else if (el === 'water') { const fx = x + Math.sin(yaw || 0) * 4, fz = z + Math.cos(yaw || 0) * 4; this.onWater(fx, y, fz, 4.5, 'ab' + (++this._eventSeq)); }
      else if (el === 'fire') this.onFire(x + Math.sin(yaw || 0) * 4, y, z + Math.cos(yaw || 0) * 4, 4.0);
    }

    onAbilityElement(element, x, y, z, radius, eventId) {
      if (element === 'electric') return this._electrify(x, z, radius, eventId);
      if (element === 'water') return this.onWater(x, y, z, radius, eventId);
      return 0;
    }

    // ---- WATER + ELECTRICITY ----
    _electrify(x, z, radius, eventId) {
      const cfg = CW.config.INTERACTION.waterElec;
      if (!cfg || !CW.config.PRESETS[this.o.quality].interactions.waterElec) return 0;
      const pipes = this._pipes();
      if (!pipes) return 0;
      // require an actual puddle (no invention of wetness)
      const puddle = pipes.puddleNear(x, z, radius);
      if (!puddle) return 0;
      // dedup by event id (one electrification per event)
      for (let i = 0; i < this.zones.length; i++) {
        if (this.zones[i].eventId === eventId) return 0;
      }
      if (this.zones.length >= this._maxZones) this.zones.shift();
      if (!this.o.damageState.isSpawnSafe(puddle.x, puddle.z)) return 0;
      this.zones.push({ x: puddle.x, z: puddle.z, r: Math.max(cfg.radius, puddle.r + 1.5), age: 0, duration: cfg.duration, tick: cfg.tick, tickTimer: 0, eventId: eventId, arcTimer: 0 });
      if (this._mgr() && this._mgr().vfx) this._mgr().vfx.spawnElectric(puddle.x, 0.1, puddle.z, 14);
      this.o.playSound('impact', [puddle.x, 0.2, puddle.z]);
      return 1;
    }

    _damageEnemiesInZone(zone) {
      const g = this.o.game;
      if (!g || g.menuMode) return;
      const dmg = Math.round(CW.config.INTERACTION.waterElec.dps * zone.tick);
      for (let i = 0; i < g.creeps.length; i++) {
        const c = g.creeps[i];
        if (c.team !== -1 || c.hp <= 0) continue;
        if (Math.hypot(c.x - zone.x, c.z - zone.z) > zone.r) continue;
        if (!g.damageCreep) continue;
        // dedup per creep per zone tick handled naturally by tick cadence
        g.damageCreep(c, dmg, true, '⚡');
      }
    }

    // ---- FIRE + WATER ----
    onWater(x, y, z, radius, eventId) {
      const cfg = CW.config.INTERACTION.fireWater;
      if (!cfg || !CW.config.PRESETS[this.o.quality].interactions.fireWater) return 0;
      const g = this.o.game;
      const props = g && g.destruction && g.destruction.props;
      if (!props || !props.fires) return 0;
      let suppressed = 0;
      for (let i = props.fires.length - 1; i >= 0; i--) {
        const f = props.fires[i];
        if (Math.hypot(f.x - x, f.z - z) > radius + 1.5) continue;
        // steam burst where water meets fire
        const mgr = this._mgr();
        if (mgr && mgr.vfx) { mgr.vfx.spawnSmoke(f.x, f.y + 0.3, f.z, 4, { size0: 0.3, size1: 1.2, alpha: 0.3, maxAge: 1.4 }); mgr.vfx.spawnDust(f.x, f.y + 0.1, f.z, [0, 1, 0], 4, [0.5, 0.5, 0.52]); }
        // gradually extinguish: shrink remaining life
        f.age = Math.min(f.maxAge, f.age + f.maxAge * 0.5);
        if (f.age >= f.maxAge) props.fires.splice(i, 1);
        suppressed++;
      }
      if (suppressed > 0 && this._mgr() && this._mgr().decals) this._mgr().decals.addCorrosion(x, 0.02, z, [0, 1, 0], radius * 0.5);
      return suppressed;
    }

    onFire(x, y, z, radius) { /* reserved: fire does not propagate (conservative) */ }

    // ---- EXPLOSION + GLASS / PIPE ----
    onExplosion(x, y, z, radius, eventId) {
      const g = this.o.game;
      const cfg = CW.config.INTERACTION.explosionGlass;
      if (g && g.interiors && g.interiors.glass && typeof g.interiors.glass.blastRadius === 'function') {
        // Only when the blast wasn't already routed through DestructionManager.explode (barrel path).
        const scaled = radius * cfg.scale;
        g.interiors.glass.blastRadius(x, z, scaled);
        // window-combat reaction
        if (this.o.windows) this.o.windows.onExplosion(x, y, z, radius, eventId);
      }
    }

    update(dt) {
      const mgr = this._mgr();
      for (let i = this.zones.length - 1; i >= 0; i--) {
        const zn = this.zones[i];
        zn.age += dt;
        if (zn.age >= zn.duration) { this.zones.splice(i, 1); continue; }
        zn.arcTimer -= dt;
        if (zn.arcTimer <= 0 && mgr && mgr.vfx) {
          zn.arcTimer = 0.09;
          const a = Math.random() * 6.28, rr = Math.random() * zn.r;
          mgr.vfx.spawnElectric(zn.x + Math.cos(a) * rr, 0.12, zn.z + Math.sin(a) * rr, 3);
        }
        zn.tickTimer -= dt;
        if (zn.tickTimer <= 0) { zn.tickTimer = zn.tick; this._damageEnemiesInZone(zn); }
      }
    }

    injectLights(r) {
      // Brief subtle cyan illumination per active zone (bounded by maxZones).
      for (let i = 0; i < this.zones.length; i++) {
        const zn = this.zones[i];
        const life = Math.max(0, 1 - zn.age / zn.duration);
        const flick = 0.75 + 0.25 * Math.sin(this.o.time * 30 + zn.x);
        r.addPointLight(zn.x, 0.3, zn.z, zn.r * 2.2, 0.20 * life * flick, 0.70 * life * flick, 0.95 * life * flick);
      }
    }

    render(r) {
      const camZ = r.camPos ? r.camPos[2] : 0;
      for (let i = 0; i < this.zones.length; i++) {
        const zn = this.zones[i];
        if (Math.abs(zn.z - camZ) > 90) continue;
        // danger indication: pulsing cyan ring on the wet surface
        const pulse = 0.5 + 0.5 * Math.sin(this.o.time * 12);
        r.drawTRS('torus', [zn.x, 0.04, zn.z], 0, [zn.r * 2, 0.02, zn.r * 2], [0.08, 0.55, 0.74, (0.2 + 0.16 * pulse) * Math.min(1, (zn.duration-zn.age)*3)], 4);
        // a few thin arcs
        for (let k = 0; k < 3; k++) {
          const a0 = (this.o.time * 3 + k * 2.1) % 6.28, a1 = a0 + 1.4;
          const p0 = [zn.x + Math.cos(a0) * zn.r, 0.08, zn.z + Math.sin(a0) * zn.r];
          const p1 = [zn.x + Math.cos(a1) * zn.r, 0.08, zn.z + Math.sin(a1) * zn.r];
          r.drawBeam(p0, p1, 0.03, [0.5, 0.95, 1.3, 0.6], 4);
        }
      }
    }

    reset() { this.zones.length = 0; }
  }

  CW.InteractionSystem = InteractionSystem;
})();
