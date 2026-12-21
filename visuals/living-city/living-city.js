// visuals/living-city/living-city.js — MILESTONE F: Living City orchestrator (Phase 9)
// Single integration point for the Phase 9 environmental system. Owns the shared wind field and
// all subsystem modules (steam, street motion, window life, lightning, ambient audio).
// - Brass Bridge only: setDistrict() gates the system; other districts are untouched.
// - Quality follows the game's atmosphere/postProcess preset (low/medium/high).
// - Zero per-frame allocations on the hot path; all pools are pre-allocated.
// - Accessibility: lightning flashes can be disabled at runtime; the preference persists in
//   localStorage ('CALivingCityPrefs') and also suppresses the legacy storm flashes.
// - Defensive: every subsystem is optional; missing modules are skipped safely.
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});
  const PREF_KEY = 'CALivingCityPrefs';

  class LivingCity {
    constructor(game) {
      this.game = game || null;
      this.enabled = true;
      this.quality = (game && game.atmosphere && game.atmosphere.quality) ||
                     (game && game.postProcess && game.postProcess.preset) || 'high';
      this._time = 0;
      this.lastDrawCalls = 0;
      this.districtId = (game && game.selectedDistrictId) || 'brass_bridge';
      this.active = this.districtId === 'brass_bridge';

      this.wind = LC.LivingCityWind ? new LC.LivingCityWind({}) : null;
      this.steam = LC.LivingCitySteam ? new LC.LivingCitySteam() : null;
      this.street = LC.LivingCityStreet ? new LC.LivingCityStreet() : null;
      this.windows = LC.LivingCityWindows ? new LC.LivingCityWindows() : null;
      this.lightning = LC.LivingCityLightning ? new LC.LivingCityLightning() : null;
      this.audio = LC.LivingCityAudio ? new LC.LivingCityAudio() : null;
      this.noirArch = LC.NoirArchitecture ? new LC.NoirArchitecture() : null;
      this.civilians = LC.LivingCivilians ? new LC.LivingCivilians() : null;
      this.interactivity = LC.NoirInteractivity ? new LC.NoirInteractivity() : null;
      this.noirAudio = LC.NoirAudio ? new LC.NoirAudio() : null;

      this._loadPrefs();
      if (this.active && this.enabled) this._build();
      if (this.audio && game && game.audio) this.audio.bind(game.audio);
      if (this.noirAudio && game && game.audio) this.noirAudio.bind(game.audio);
    }

    // ---- preferences / accessibility ----
    _loadPrefs() {
      try {
        const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
        if (p && p.lightningFlashes === false && this.lightning) this.lightning.setFlashesEnabled(false);
        if (p && p.enabled === false) this.enabled = false;
      } catch (_) {}
    }
    _savePrefs() {
      try {
        const prev = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
        if (this.lightning) prev.lightningFlashes = this.lightning.flashesEnabled;
        prev.enabled = this.enabled;
        localStorage.setItem(PREF_KEY, JSON.stringify(prev));
      } catch (_) {}
    }
    // Public accessibility API: disable/enable lightning flashes (persists).
    setLightningFlashes(b) { if (this.lightning) this.lightning.setFlashesEnabled(b); this._savePrefs(); }
    setLightningEnabled(b) { if (this.lightning) this.lightning.setEnabled(b); this._savePrefs(); }
    setEnabled(b) {
      this.enabled = !!b;
      if (!this.enabled) this._disposeAll();
      else if (this.active && !this._built) this._build();
      this._savePrefs();
    }

    // ---- quality ----
    setQuality(q) {
      const key = String(q || 'high').toLowerCase();
      if (!LC.config.PRESETS[key]) return;
      this.quality = key;
      if (this.steam) this.steam.setQuality(key);
      if (this.street) this.street.setQuality(key);
      if (this.windows) this.windows.setQuality(key);
      if (this.lightning) this.lightning.setQuality(key);
      if (this.audio) this.audio.setQuality(key);
      if (this.noirArch) this.noirArch.setQuality(key);
      if (this.civilians) this.civilians.setQuality(key);
      if (this.noirAudio) this.noirAudio.setQuality(key);
    }

    // ---- district gating ----
    setDistrict(id) {
      this.districtId = id || 'brass_bridge';
      const nowActive = this.districtId === 'brass_bridge';
      if (nowActive === this.active) return;
      this.active = nowActive;
      if (this.active && this.enabled) this._build();
      else this._disposeAll();
    }

    _build() {
      const g = this.game;
      if (this.steam) this.steam.build(g, this.quality);
      if (this.street) this.street.build(g, this.quality);
      if (this.windows) this.windows.build(g, this.quality);
      if (this.lightning) { this.lightning.setQuality(this.quality); this.lightning.timer = 12 + Math.random() * 18; }
      if (this.audio) { this.audio.setQuality(this.quality); this.audio.build(g); }
      if (this.noirArch) this.noirArch.build(g, this.quality);
      if (this.civilians) this.civilians.build(g, this.quality);
      if (this.interactivity) this.interactivity.build(g);
      if (this.noirAudio) this.noirAudio.setQuality(this.quality);
      this._built = true;
    }
    _disposeAll() {
      if (this.audio) this.audio.dispose();
      if (this.noirAudio) this.noirAudio.dispose();
      if (this.noirArch) this.noirArch.dispose();
      if (this.civilians) this.civilians.dispose();
      if (this.interactivity) this.interactivity.dispose();
      if (this.street) this.street.dispose();
      if (this.windows) this.windows.dispose();
      if (this.steam) this.steam.dispose();
      if (this.lightning) this.lightning.dispose();
      this._built = false;
    }

    // ---- frame update (call from game update & menu cosmetic tick) ----
    update(dt) {
      if (!this.enabled || !this.active) return;
      dt = Math.min(dt, 0.05);
      if (dt <= 0) return;
      this._time += dt;
      const g = this.game || {};

      // Quality sync with the game's own pipeline.
      const q = (g.atmosphere && g.atmosphere.quality) || (g.postProcess && g.postProcess.preset);
      if (q && q !== this.quality) this.setQuality(q);

      // Bind the engine wind (it may be constructed after us).
      const atmWind = g.atmosphere && g.atmosphere.wind;
      if (this.wind) { if (atmWind && this.wind._bound !== atmWind) this.wind.bind(atmWind); this.wind.update(dt); }

      // Lazily bind audio once the AudioContext exists (created on first user gesture).
      if (this.audio && !this.audio._ctx && g.audio && g.audio.ctx) this.audio.bind(g.audio);
      if (this.noirAudio && !this.noirAudio.ctx && g.audio && g.audio.ctx) this.noirAudio.bind(g.audio);
      const cam = (g.renderer && g.renderer.camPos) ? g.renderer.camPos : null;
      const ws = g.atmosphere && g.atmosphere.weather && g.atmosphere.weather.state;
      const stormFreq = ws ? (ws.lightningFreq || 0) : 0;

      if (this.steam) this.steam.update(dt, cam, this.wind, g.atmosphere);
      if (this.street) this.street.update(dt, this.wind);
      if (this.windows) this.windows.update(dt);
      if (this.lightning) this.lightning.update(dt, cam, stormFreq, g.audio, g.atmosphere);
      if (this.audio) this.audio.update(dt, cam);
      if (this.noirArch) this.noirArch.update(dt, this.wind);
      if (this.civilians) this.civilians.update(dt, g);
      if (this.interactivity) this.interactivity.update(dt, g);
      if (this.noirAudio) this.noirAudio.update(dt, cam);
    }

    handleInteract() {
      if (!this.enabled || !this.active || !this.interactivity) return false;
      return this.interactivity.interact(this.game, this.noirAudio);
    }

    drawHUD(ctx, ox, oy, scale) {
      if (!this.enabled || !this.active || !this.interactivity) return;
      this.interactivity.drawHUD(ctx, ox, oy, scale, this.game);
    }

    // ---- dynamic lights (call where other systems inject lights) ----
    injectLights(r) {
      if (!this.enabled || !this.active) return;
      if (this.lightning) this.lightning.injectLights(r);
      const preset = LC.config.PRESETS[this.quality] || LC.config.PRESETS.high;
      if (this.windows) this.windows.injectLights(r, preset.light.pool);
    }

    // ---- world-space rendering (call after visuals.drawDynamic) ----
    render(r) {
      if (!this.enabled || !this.active) return 0;
      const cam = (this.game && this.game.renderer && this.game.renderer.camPos) ? this.game.renderer.camPos : null;
      if (this.street) this.street.render(r, this._time);
      if (this.windows) this.windows.render(r, this._time);
      let dc = this.lightning ? this.lightning.render(r) : 0;
      if (this.noirArch) dc += this.noirArch.render(r, cam);
      if (this.civilians) dc += this.civilians.render(r, cam);
      if (this.interactivity) dc += this.interactivity.render(r, cam);
      this.lastDrawCalls = dc;
      return this.lastDrawCalls;
    }

    dispose() {
      this._disposeAll();
    }
  }

  LC.LivingCity = LivingCity;
  LC.version = '1.0.0';
})();
