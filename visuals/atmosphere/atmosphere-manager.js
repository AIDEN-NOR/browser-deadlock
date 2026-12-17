// visuals/atmosphere/atmosphere-manager.js — Unified Atmosphere & VFX Controller for Cursed Apple
// Public API:
//   const atmosphere = new AtmosphereManager(game);
//   atmosphere.setQuality("high");        // "low" | "medium" | "high" | "ultra"
//   atmosphere.setWeather("rain");        // "clear" | "light_rain" | "rain" | "heavy_rain" | "storm" | "fog" | "wind"
//   atmosphere.setIntensity(0.75);        // 0..1.5
//   atmosphere.setWind(0.4, 0.2);         // wind vector (wx, wz)
//   atmosphere.setDistrict("jazz_abyss"); // auto-synced from game.selectedDistrictId too
//   atmosphere.update(dt);
//   atmosphere.render(renderer);
//   atmosphere.dispose();
(function () {
  'use strict';

  const DISTRICT_PROFILES = {
    brass_bridge: {
      defaultWeather: 'rain',
      defaultWind: [0.32, 0.18],
      lampTint: [1.0, 0.76, 0.34],
      moonTint: [0.78, 0.74, 0.68],
      fogTint: [0.22, 0.18, 0.16],
      rainTint: [0.88, 0.80, 0.68],
      mysticTint: [1.35, 0.92, 0.36],
      fogMult: 0.95,
      steamMult: 1.45,
      smokeMult: 0.45,
      volumetricMult: 1.25,
      moonMult: 0.85,
      neonMult: 1.0,
      ashMult: 0.12,
      mysticMult: 0.45,
      sparkMult: 0.65,
      debrisMult: 0.8,
    },
    jazz_abyss: {
      defaultWeather: 'fog',
      defaultWind: [0.18, 0.12],
      lampTint: [0.88, 0.48, 1.0],
      moonTint: [0.72, 0.52, 0.98],
      fogTint: [0.22, 0.12, 0.28],
      rainTint: [0.78, 0.65, 1.0],
      mysticTint: [1.25, 0.48, 1.75],
      fogMult: 1.35,
      steamMult: 0.85,
      smokeMult: 0.2,
      volumetricMult: 1.35,
      moonMult: 0.75,
      neonMult: 1.65,
      ashMult: 0.05,
      mysticMult: 1.65,
      sparkMult: 0.45,
      debrisMult: 0.65,
    },
    ash_heartland: {
      defaultWeather: 'wind',
      defaultWind: [0.55, 0.24],
      lampTint: [1.0, 0.58, 0.26],
      moonTint: [0.82, 0.66, 0.54],
      fogTint: [0.20, 0.16, 0.15],
      rainTint: [0.72, 0.68, 0.66],
      mysticTint: [1.65, 0.62, 0.22],
      fogMult: 0.9,
      steamMult: 0.9,
      smokeMult: 1.75,
      volumetricMult: 1.1,
      moonMult: 0.55,
      neonMult: 0.85,
      ashMult: 1.85,
      mysticMult: 0.55,
      sparkMult: 1.55,
      debrisMult: 1.15,
    },
    fools_gate: {
      defaultWeather: 'fog',
      defaultWind: [0.72, -0.35],
      lampTint: [0.52, 0.92, 0.88],
      moonTint: [0.58, 0.82, 0.95],
      fogTint: [0.12, 0.20, 0.24],
      rainTint: [0.64, 0.86, 0.95],
      mysticTint: [0.42, 1.45, 1.35],
      fogMult: 1.45,
      steamMult: 0.75,
      smokeMult: 0.15,
      volumetricMult: 1.25,
      moonMult: 0.9,
      neonMult: 1.05,
      ashMult: 0.05,
      mysticMult: 0.85,
      sparkMult: 0.7,
      debrisMult: 1.45,
    },
    glass_sidewalk: {
      defaultWeather: 'light_rain',
      defaultWind: [0.25, 0.22],
      lampTint: [0.58, 0.82, 1.0],
      moonTint: [0.66, 0.84, 1.0],
      fogTint: [0.14, 0.18, 0.28],
      rainTint: [0.72, 0.88, 1.0],
      mysticTint: [0.55, 1.15, 1.75],
      fogMult: 0.85,
      steamMult: 0.55,
      smokeMult: 0.1,
      volumetricMult: 1.2,
      moonMult: 1.35,
      neonMult: 1.25,
      ashMult: 0.0,
      mysticMult: 0.75,
      sparkMult: 0.5,
      debrisMult: 0.75,
    },
  };

  class AtmosphereManager {
    constructor(game, options = {}) {
      this.game = game;
      this.renderer = game.renderer;
      this.enabled = options.enabled !== undefined ? options.enabled : true;
      this.handlesLampCones = true; // Signal to avoid duplicating game.js static lamp cones

      this.quality = options.quality || 'high';
      this.intensity = options.intensity !== undefined ? options.intensity : 0.85;
      this.districtId = game.selectedDistrictId || 'brass_bridge';
      this.profile = DISTRICT_PROFILES[this.districtId] || DISTRICT_PROFILES.brass_bridge;
      this._userOverrodeWeather = false;
      this._userOverrodeWind = false;

      // Subsystems
      this.wind = new AtmosphereWind(this.profile.defaultWind[0], this.profile.defaultWind[1]);
      this.particles = new AtmosphereParticleSystem(this.renderer, this.quality);
      this.weather = new AtmosphereWeather(options.weather || this.profile.defaultWeather);
      this.rain = new AtmosphereRain(this.particles, this.wind);
      this.fog = new AtmosphereFog(this.particles, this.wind);
      this.lightning = new AtmosphereLightning(game);
      this.volumetric = new AtmosphereVolumetric(this.renderer);

      // Deduplicate combat_feel.js rain & embers while AtmosphereManager is active
      this._prevCombatRain = null;
      this._prevCombatEmbers = null;
      if (game.combatFeel) {
        this._prevCombatRain = game.combatFeel.rainEnabled;
        this._prevCombatEmbers = game.combatFeel.embersEnabled;
        game.combatFeel.rainEnabled = false;
        game.combatFeel.embersEnabled = false;
      }

      // Ambient emitter accumulators
      this._dustAcc = 0;
      this._debrisAcc = 0;
      this._sparkAcc = 0;
      this._mysticAcc = 0;
      this._ashAcc = 0;

      // Scratch camera forward vector & reusable particle options (zero GC)
      this._camFwd = new Float32Array(3);
      this._dustOpts = {
        aspect: 1.0, gravity: 0.02, drag: 0.4, windFactor: 0.25, maxDist: 44,
        blend: AtmosphereParticleSystem.BLEND_ADDITIVE,
        shape: AtmosphereParticleSystem.SHAPE_ORB,
        orient: AtmosphereParticleSystem.ORIENT_BILLBOARD,
        fadeIn: 0.3,
      };
      this._paperOpts = {
        aspect: 1.4, gravity: -0.35, drag: 0.45, windFactor: 1.05, maxDist: 70,
        blend: AtmosphereParticleSystem.BLEND_ALPHA,
        shape: AtmosphereParticleSystem.SHAPE_CARD,
        orient: AtmosphereParticleSystem.ORIENT_TUMBLE,
        fadeIn: 0.15,
      };
      this._leafOpts = {
        aspect: 1.25, gravity: -0.55, drag: 0.65, windFactor: 1.15, maxDist: 62,
        blend: AtmosphereParticleSystem.BLEND_ALPHA,
        shape: AtmosphereParticleSystem.SHAPE_CARD,
        orient: AtmosphereParticleSystem.ORIENT_TUMBLE,
        fadeIn: 0.15,
      };
      this._sparkOpts = {
        aspect: 0.22, gravity: -13.5, drag: 0.8, windFactor: 0.2, maxDist: 58,
        blend: AtmosphereParticleSystem.BLEND_ADDITIVE,
        shape: AtmosphereParticleSystem.SHAPE_CARD,
        orient: AtmosphereParticleSystem.ORIENT_STREAK,
        fadeIn: 0.04,
      };
      this._mysticOpts = {
        aspect: 1.0, gravity: 0.15, drag: 0.35, windFactor: 0.35, maxDist: 75,
        blend: AtmosphereParticleSystem.BLEND_ADDITIVE,
        shape: AtmosphereParticleSystem.SHAPE_ORB,
        orient: AtmosphereParticleSystem.ORIENT_BILLBOARD,
        fadeIn: 0.25,
      };
      this._ashOpts = {
        aspect: 1.15, gravity: -0.22, drag: 0.55, windFactor: 0.95, maxDist: 66,
        blend: AtmosphereParticleSystem.BLEND_ALPHA,
        shape: AtmosphereParticleSystem.SHAPE_SOFT,
        orient: AtmosphereParticleSystem.ORIENT_TUMBLE,
        fadeIn: 0.2,
      };

      // Performance telemetry
      this._fpsFrames = 0;
      this._fpsAccum = 0;
      this._fps = 60;
      this.lastDrawCalls = 0;
    }

    setQuality(quality) {
      const key = String(quality || 'high').toLowerCase();
      if (!AtmosphereParticleSystem.QUALITY_BUDGETS[key]) return;
      this.quality = key;
      this.particles.setQuality(key);
    }

    setMode(mode) {
      if (mode === this.mode) return;
      this.mode = mode;
      this.weather.autoCycle = mode === 'cycle';
      this._userOverrodeWeather = mode !== 'district' && !this.weather.autoCycle;
      this.weather.setWeather(this._userOverrodeWeather ? mode : this.profile.defaultWeather, 2.5);
    }

    setWeather(weatherName, transitionSec = 3.5) {
      if (this.weather.setWeather(weatherName, transitionSec)) {
        this._userOverrodeWeather = true;
      }
    }

    setIntensity(value) {
      this.intensity = Math.max(0, Math.min(1.5, Number.isFinite(value) ? value : 1.0));
    }

    setWind(wx, wz) {
      this._userOverrodeWind = true;
      this.wind.setWind(wx, wz);
    }

    setDistrict(districtId, resetWeather = true) {
      const id = DISTRICT_PROFILES[districtId] ? districtId : 'brass_bridge';
      if (id === this.districtId && !resetWeather) return;
      if (id !== this.districtId) this.particles.clear();
      this.districtId = id;
      this.profile = DISTRICT_PROFILES[id];
      this.fog.reset();
      if (resetWeather && !this._userOverrodeWeather) {
        this.weather.setWeather(this.profile.defaultWeather, 2.5);
      }
      if (!this._userOverrodeWind) {
        this.wind.setWind(this.profile.defaultWind[0], this.profile.defaultWind[1]);
      }
    }

    update(dt) {
      if (!this.enabled) return;
      dt = Math.min(dt, 0.05);
      if (dt <= 0) return;

      // Rolling FPS telemetry
      this._fpsFrames++;
      this._fpsAccum += dt;
      if (this._fpsAccum >= 0.5) {
        this._fps = Math.round(this._fpsFrames / this._fpsAccum);
        this._fpsFrames = 0;
        this._fpsAccum = 0;
      }

      // Auto-sync district when player switches district on start screen
      if (this.game.selectedDistrictId && this.game.selectedDistrictId !== this.districtId) {
        this._userOverrodeWeather = false;
        this._userOverrodeWind = false;
        this.setDistrict(this.game.selectedDistrictId, true);
      }

      const ws = this.weather.update(dt);
      this.wind.setGustScale(ws.gustScale);
      this.wind.update(dt, ws.windMult * (0.5 + 0.5 * this.intensity));

      const r = this.renderer;
      const camPos = r.camPos || [0, 4, -68];
      const camTgt = r.camTarget || [0, 3, -50];
      let fx = camTgt[0] - camPos[0];
      let fy = camTgt[1] - camPos[1];
      let fz = camTgt[2] - camPos[2];
      const fl = Math.hypot(fx, fy, fz) || 1;
      this._camFwd[0] = fx / fl;
      this._camFwd[1] = fy / fl;
      this._camFwd[2] = fz / fl;

      // Update precipitation, fog/steam/clouds, lightning
      this.rain.update(dt, camPos, this._camFwd, ws, this.intensity, this.profile.rainTint);
      const hasVisualsSteam = Boolean(this.game.visuals && this.game.visuals.ready);
      this.fog.update(dt, camPos, this._camFwd, ws, this.intensity, this.profile, hasVisualsSteam);
      this.lightning.update(dt, camPos, this._camFwd, ws, this.intensity);

      // Update ambient storytelling emitters (dust, newspapers, leaves, wire sparks, mystic wisps, ash)
      this._updateAmbientEmitters(dt, camPos, this._camFwd, ws);

      // Integrate pooled particle physics
      this.particles.update(dt, this.wind);

      // Expose smooth asphalt wetness to renderer (used if engine3d-wetness.patch is applied)
      r.wetness = this.rain.wetness;
    }

    _updateAmbientEmitters(dt, camPos, camFwd, ws) {
      const P = this.particles;
      const budget = P.getBudgetRatio();
      const prof = this.profile;
      const inten = this.intensity;
      const cx = camPos[0] + camFwd[0] * 14.0;
      const cz = camPos[2] + camFwd[2] * 14.0;

      // 1. Dust motes dancing inside nearby streetlamp light cones
      const lamps = this.game.streetLamps || [];
      this._dustAcc += 16.0 * budget * inten * dt;
      let dustN = Math.min(4, Math.floor(this._dustAcc));
      this._dustAcc -= dustN;
      for (let i = 0; i < dustN && lamps.length > 0; i++) {
        const sl = lamps[Math.floor(Math.random() * lamps.length)];
        if (Math.abs(sl.z - camPos[2]) > 38) continue;
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * 2.0;
        const lt = prof.lampTint;
        P.spawn(
          sl.x + Math.cos(ang) * rad,
          0.9 + Math.random() * 3.8,
          sl.z + Math.sin(ang) * rad,
          (Math.random() - 0.5) * 0.2,
          0.08 + Math.random() * 0.16,
          (Math.random() - 0.5) * 0.2,
          2.6 + Math.random() * 1.8,
          0.055, 0.095,
          lt[0] * 1.3, lt[1] * 1.2, lt[2] * 1.0,
          0.36,
          this._dustOpts
        );
      }

      // 2. Flying newspapers & fallen leaves carried by wind gusts
      const debrisRate = ws.debrisRate * prof.debrisMult * inten * budget;
      if (debrisRate > 0.05) {
        this._debrisAcc += debrisRate * 5.2 * dt;
        let dn = Math.min(3, Math.floor(this._debrisAcc));
        this._debrisAcc -= dn;
        for (let i = 0; i < dn; i++) {
          const isPaper = Math.random() < 0.35;
          const px = cx + (Math.random() - 0.5) * 24.0;
          const pz = cz + (Math.random() - 0.5) * 34.0;
          if (isPaper) {
            this._paperOpts.rot = Math.random() * Math.PI * 2;
            this._paperOpts.rotSpd = (Math.random() - 0.5) * 4.5;
            P.spawn(
              px, 0.4 + Math.random() * 3.6, pz,
              this.wind.x * 0.65, 0.45 + Math.random() * 0.7, this.wind.z * 0.65,
              4.2 + Math.random() * 2.5,
              0.38, 0.38,
              0.78, 0.72, 0.58, 0.82,
              this._paperOpts
            );
          } else {
            this._leafOpts.rot = Math.random() * Math.PI * 2;
            this._leafOpts.rotSpd = (Math.random() - 0.5) * 6.0;
            const tone = Math.random();
            const lr = tone < 0.5 ? 0.42 : 0.58;
            const lg = tone < 0.5 ? 0.24 : 0.34;
            const lb = 0.11;
            P.spawn(
              px, 0.8 + Math.random() * 5.5, pz,
              this.wind.x * 0.7, 0.2 + Math.random() * 0.6, this.wind.z * 0.7,
              3.5 + Math.random() * 2.2,
              0.16, 0.15,
              lr, lg, lb, 0.86,
              this._leafOpts
            );
          }
        }
      }

      // 3. Electrical wire sparks from overhead utility poles (x = +-12.9, y = 9.6)
      const sparkRate = ws.sparkRate * prof.sparkMult * inten * budget;
      if (sparkRate > 0.05) {
        this._sparkAcc += sparkRate * 1.4 * dt;
        if (this._sparkAcc >= 1.0) {
          this._sparkAcc -= 1.0;
          const side = Math.random() < 0.5 ? -1 : 1;
          // Snap to nearest pole z (-67 + k * 18)
          const poleZ = Math.round((cz + 67) / 18) * 18 - 67;
          if (Math.abs(poleZ - camPos[2]) < 52) {
            const count = 4 + Math.floor(Math.random() * 6 * Math.min(1, budget));
            for (let s = 0; s < count; s++) {
              P.spawn(
                side * 12.6, 9.6, poleZ,
                -side * (1.2 + Math.random() * 2.8) + this.wind.x * 0.15,
                1.2 + Math.random() * 2.4,
                (Math.random() - 0.5) * 3.0,
                0.45 + Math.random() * 0.35,
                0.38, 0.18,
                1.4, 1.85, 2.5, 0.95, // HDR cyan-white spark triggers Bloom
                this._sparkOpts
              );
            }
          }
        }
      }

      // 4. Glowing mystical particles (signature Cursed Apple occult ambience)
      const mysticRate = prof.mysticMult * inten * budget;
      if (mysticRate > 0.05) {
        this._mysticAcc += mysticRate * 9.5 * dt;
        let mn = Math.min(4, Math.floor(this._mysticAcc));
        this._mysticAcc -= mn;
        const mt = prof.mysticTint;
        for (let i = 0; i < mn; i++) {
          P.spawn(
            cx + (Math.random() - 0.5) * 24.0,
            0.35 + Math.random() * 4.5,
            cz + (Math.random() - 0.5) * 36.0,
            (Math.random() - 0.5) * 0.5,
            0.35 + Math.random() * 0.55,
            (Math.random() - 0.5) * 0.5,
            3.0 + Math.random() * 2.4,
            0.12, 0.24,
            mt[0], mt[1], mt[2], 0.58,
            this._mysticOpts
          );
        }
      }

      // 5. Floating ash flakes (prominent in ash_heartland)
      const ashRate = prof.ashMult * inten * budget;
      if (ashRate > 0.05) {
        this._ashAcc += ashRate * 14.0 * dt;
        let an = Math.min(6, Math.floor(this._ashAcc));
        this._ashAcc -= an;
        for (let i = 0; i < an; i++) {
          this._ashOpts.rot = Math.random() * Math.PI * 2;
          this._ashOpts.rotSpd = (Math.random() - 0.5) * 2.8;
          const isEmber = Math.random() < 0.22;
          if (isEmber) {
            P.spawn(
              cx + (Math.random() - 0.5) * 26.0,
              0.8 + Math.random() * 8.0,
              cz + (Math.random() - 0.5) * 34.0,
              this.wind.x * 0.45, 0.35 + Math.random() * 0.4, this.wind.z * 0.45,
              2.6 + Math.random() * 1.6,
              0.10, 0.16,
              2.1, 0.72, 0.22, 0.85,
              this._mysticOpts
            );
          } else {
            P.spawn(
              cx + (Math.random() - 0.5) * 26.0,
              1.5 + Math.random() * 9.0,
              cz + (Math.random() - 0.5) * 34.0,
              this.wind.x * 0.5, -0.35 - Math.random() * 0.3, this.wind.z * 0.5,
              3.5 + Math.random() * 2.0,
              0.14, 0.11,
              0.38, 0.35, 0.34, 0.55,
              this._ashOpts
            );
          }
        }
      }
    }

    // Call before beginFrame if you want lightning to add a dynamic point light to the scene
    injectLights(renderer) {
      if (!this.enabled) return;
      this.lightning.injectLight(renderer);
    }

    render(renderer) {
      if (!this.enabled) return;
      const r = renderer || this.renderer;
      const linearScene = Boolean(this.game.postProcess && this.game.postProcess.capturing);
      const ws = this.weather.state;
      const fogDensity = 0.0068 + ws.fogDensity * 0.0065 * this.intensity;

      // 1. Batched volumetric light cones, moonbeams & neon rain halos (1 Draw Call)
      this.volumetric.render(r, this.game, ws, this.intensity, this.profile, this.quality, linearScene);

      // 2. Storm sky lightning bolts (0 Draw Calls unless strike active)
      const boltCalls = this.lightning.render(r);

      // 3. Universal batched particle system (max 2 Draw Calls: alpha + additive HDR)
      this.particles.render(r, linearScene, fogDensity);

      this.lastDrawCalls = this.volumetric.lastDrawCalls + this.particles.lastDrawCalls + boltCalls;
    }

    getStats() {
      return {
        quality: this.quality,
        weather: this.weather.targetName,
        district: this.districtId,
        intensity: Number(this.intensity.toFixed(2)),
        wetness: Number(this.rain.wetness.toFixed(2)),
        activeParticles: this.particles.activeCount,
        maxParticles: this.particles.maxParticles,
        renderedAlpha: this.particles.lastRenderedAlpha,
        renderedAdd: this.particles.lastRenderedAdd,
        drawCalls: this.lastDrawCalls,
        fps: this._fps,
      };
    }

    dispose() {
      this.enabled = false;
      this.particles.dispose();
      this.volumetric.dispose();
      // Restore combatFeel weather flags if we suppressed them
      if (this.game && this.game.combatFeel) {
        if (this._prevCombatRain !== null) this.game.combatFeel.rainEnabled = this._prevCombatRain;
        if (this._prevCombatEmbers !== null) this.game.combatFeel.embersEnabled = this._prevCombatEmbers;
      }
    }
  }

  AtmosphereManager.DISTRICT_PROFILES = DISTRICT_PROFILES;
  window.AtmosphereManager = AtmosphereManager;
})();
