// visuals/combat-world/combat-world.js — Phase 10 orchestrator
// Single integration point for the persistent, reactive combat environment. Owns the damage
// ledger/spatial index and every destructible subsystem. Brass-Bridge gated. Modules are optional
// (instantiated only if present) so milestones can land incrementally and share one manager.
// REUSES existing DestructionManager debris/vfx/decals; adds no duplicate engine, particles or lights.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});

  class CombatWorld {
    constructor(game) {
      this.game = game || null;
      this.enabled = true;
      this.time = 0;
      this.quality = 'high';
      this.setQuality((game && game.atmosphere && game.atmosphere.quality) ||
                     (game && game.postProcess && game.postProcess.preset) || 'high');
      this.districtId = (game && game.selectedDistrictId) || 'brass_bridge';
      this.active = this.districtId === 'brass_bridge';
      this.lastDrawCalls = 0;

      this.damageState = CW.DamageState ? new CW.DamageState(game) : null;

      // Instantiate every available subsystem (they early-out via `active` in update/render).
      this.lights = CW.DestructibleLights ? new CW.DestructibleLights(this) : null;
      this.signs = CW.DestructibleSigns ? new CW.DestructibleSigns(this) : null;
      this.pipes = CW.IndustrialPipes ? new CW.IndustrialPipes(this) : null;
      this.cables = CW.ElectricalCables ? new CW.ElectricalCables(this) : null;
      this.vehicles = CW.Vehicles ? new CW.Vehicles(this) : null;
      this.windows = CW.WindowCombat ? new CW.WindowCombat(this) : null;
      this.persistent = CW.PersistentDamage ? new CW.PersistentDamage(this) : null;
      this.interactions = CW.InteractionSystem ? new CW.InteractionSystem(this) : null;
      this.audio = CW.EnvironmentalAudio ? new CW.EnvironmentalAudio(this) : null;

      this._rayScratch = null;
      this._nearScratch = [];
      if (this.active) this.build(game);
      if (this.damageState) this.damageState.rebuildIndex();
    }

    setQuality(q) {
      const key = String(q || 'high').toLowerCase();
      if (key === 'ultra') { this.quality = 'high'; return; }
      if (!Object.hasOwn(CW.config.PRESETS,key)) return;
      this.quality = key;
    }

    build(game) {
      game = game || this.game;
      if (this.lights) this.lights.build(game);
      if (this.signs) this.signs.build(game);
      if (this.pipes) this.pipes.build(game);
      if (this.cables) this.cables.build(game);
      if (this.vehicles) this.vehicles.build(game);
      if (this.windows) this.windows.build(game);
      if (this.interactions) this.interactions.build(game);
      if (this.audio) this.audio.build(game);
      if (this.damageState) this.damageState.rebuildIndex();
      this._built = true;
    }

    setDistrict(id) {
      this.districtId = id || 'brass_bridge';
      const nowActive = this.districtId === 'brass_bridge';
      if (nowActive === this.active) return;
      this.active = nowActive;
      if (this.active) this.build(); else this._resetModules();
    }

    // ---- damage event routing ----
    // Single raycast across all destructible subsystems; returns nearest hit for the bullet system.
    raycast(ray, maxT) {
      if (!this.active) return null;
      let best = null, bestT = maxT;
      const probe = (mod) => {
        if (!mod || typeof mod.raycast !== 'function') return;
        const h = mod.raycast(ray, bestT);
        if (h && h.t < bestT) { bestT = h.t; best = h; }
      };
      probe(this.lights); probe(this.signs); probe(this.pipes); probe(this.vehicles); probe(this.cables);
      return best;
    }

    // Apply a bullet/melee hit returned by raycast() to the owning subsystem.
    applyHit(hit, damage, dir, source) {
      if (!hit || !hit.obj) return false;
      const mod = hit.obj._cwModule;
      if (this.persistent && hit.point) this.persistent.addBulletHole(hit.point[0], hit.point[1], hit.point[2]);
      if (mod && typeof mod.damage === 'function') {
        return mod.damage(hit.obj, damage, hit.point, dir, source, hit.eventId);
      }
      // Fallback: dispatch by type
      const map = { light: this.lights, sign: this.signs, pipe: this.pipes, vehicle: this.vehicles, cable: this.cables };
      const m = map[hit.kind];
      if (m && typeof m.damage === 'function') return m.damage(hit.obj, damage, hit.point, dir, source, hit.eventId);
      return false;
    }

    // Called once per explosion by DestructionManager.explode(). eventId dedups per object.
    onExplosion(x, y, z, radius, force, eventId) {
      if (!this.active) return;
      if (this.persistent) this.persistent.addScorchMark(x, z, radius * 0.4);
      if (this.lights) this.lights.onExplosion(x, y, z, radius, eventId);
      if (this.signs) this.signs.onExplosion(x, y, z, radius, eventId);
      if (this.pipes) this.pipes.onExplosion(x, y, z, radius, force, eventId);
      if (this.vehicles) this.vehicles.onExplosion(x, y, z, radius, force, eventId);
      if (this.cables) this.cables.onExplosion(x, y, z, radius, eventId);
      if (this.windows) this.windows.onExplosion(x, y, z, radius, eventId);
      if (this.interactions) this.interactions.onExplosion(x, y, z, radius, eventId);
    }

    // Ability elemental notifications (only where a real element exists).
    onAbilityElement(element, x, y, z, radius, eventId) {
      if (!this.active) return;
      if (this.interactions) this.interactions.onAbilityElement(element, x, y, z, radius, eventId);
    }

    // Ability cast observer (element derived from existing hero themes inside InteractionSystem).
    onAbilityCast(heroId, key, x, y, z, yaw) {
      if (!this.active) return;
      if (this.interactions) this.interactions.onAbilityCast(heroId, key, x, y, z, yaw);
    }

    // Firearm discharge near occupied windows (Milestone E reaction).
    onGunfire(x, y, z) {
      if (!this.active) return;
      if (this.windows) this.windows.onGunfire(x, y, z);
    }

    // ---- frame loop ----
    update(dt) {
      if (!this.enabled || !this.active) return;
      dt = Math.min(dt, 0.05);
      if (dt <= 0) return;
      this.time += dt;
      const g = this.game;
      const q = (g.atmosphere && g.atmosphere.quality) || (g.postProcess && g.postProcess.preset);
      if (q && q !== this.quality) this.setQuality(q);

      if (this.lights) this.lights.update(dt);
      if (this.signs) this.signs.update(dt);
      if (this.pipes) this.pipes.update(dt);
      if (this.cables) this.cables.update(dt);
      if (this.vehicles) this.vehicles.update(dt);
      if (this.windows) this.windows.update(dt);
      if (this.interactions) this.interactions.update(dt);
      if (this.audio) this.audio.update(dt);
      if (this.damageState) this.damageState.prune(this.time);
    }

    injectLights(r) {
      if (!this.enabled || !this.active) return;
      if (this.vehicles) this.vehicles.injectLights(r);
      if (this.interactions) this.interactions.injectLights(r);
    }

    render(r) {
      if (!this.enabled || !this.active) return 0;
      let n = 0;
      const seq = [this.persistent, this.lights, this.signs, this.pipes, this.cables, this.vehicles, this.windows, this.interactions];
      for (let i = 0; i < seq.length; i++) { const m = seq[i]; if (m && m.render) { m.render(r); n++; } }
      this.lastDrawCalls = n;
      return n;
    }

    // Player collision against intact vehicles (thin add-on; wrecks don't block).
    resolvePlayerCollision(player) {
      if (!this.active) return;
      if (this.vehicles && this.vehicles.resolvePlayerCollision) this.vehicles.resolvePlayerCollision(player);
    }

    // ---- helpers shared by subsystems ----
    playSound(kind, pos) {
      const audio = this.game && this.game.audio;
      if (!audio) return;
      if (this.audio) { this.audio.tryOneShot(kind, pos); return; }
      if (typeof audio.playPropBreak === 'function') audio.playPropBreak(kind, pos);
    }

    getStats() {
      return {
        active: this.active,
        quality: this.quality,
        damage: this.damageState ? this.damageState.getStats() : null,
        lights: this.lights ? this.lights.lights.length : 0,
        signs: this.signs ? this.signs.signs.length : 0,
        pipes: this.pipes ? this.pipes.pipes.length : 0,
        cables: this.cables ? this.cables.cables.length : 0,
        vehicles: this.vehicles ? this.vehicles.vehicles.length : 0,
        persistent: this.persistent ? this.persistent.getStats() : null,
      };
    }

    _resetModules() {
      const seq = [this.persistent, this.lights, this.signs, this.pipes, this.cables, this.vehicles, this.windows, this.interactions];
      for (const m of seq) if (m && m.reset) m.reset();
      if (this.damageState) this.damageState.reset();
      this._built = false;
    }

    // Full match reset: restore every destructible to intact (battlefield heals only on NEW match).
    reset() {
      this._resetModules();
      if (this.active) this.build(this.game);
    }

    dispose() {
      this.vehicles?.releaseMeshes?.();
      this._resetModules();
    }
  }

  CW.CombatWorld = CombatWorld;
  CW.version = '1.0.0';
})();
