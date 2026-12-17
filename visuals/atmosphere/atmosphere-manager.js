// visuals/atmosphere/atmosphere-manager.js — Atmosphere Engine 2.0 Orchestrator for Cursed Apple
// Integrates:
// - True Ray-Marched Volumetric Fog (6 / 12 / 24 steps, 1/4 or 1/2 res, Moon Shadow Map, HG phase, Beer-Lambert)
// - Depth-Occluded Screen-Space God Rays (16 / 32 taps, Moon + Boss Mystic Core / Storm Flash)
// - Local Fog Volumes (spherical & box, up to 16 active volumes)
// - Temporal Reprojection with prevVP history validation & 4-neighbor clamping
// - Soft Particles (depth-fade & dynamic point-light smoke illumination)
// - Weather System 2.0 + 5 distinct district atmospheric profiles
// - Automatic fallback to lightweight imitation on Low quality or when WEBGL_depth_texture is unavailable
(function () {
  'use strict';

  const QUALITY_CONFIG = {
    low:    { raySteps: 0,  fogResScale: 0.0,  godRays: 'off',    softParticles: false, maxFogVolumes: 2,  temporal: false },
    medium: { raySteps: 6,  fogResScale: 0.25, godRays: 'simple', softParticles: true,  maxFogVolumes: 4,  temporal: false },
    high:   { raySteps: 12, fogResScale: 0.5,  godRays: 'full',   softParticles: true,  maxFogVolumes: 8,  temporal: false },
    ultra:  { raySteps: 24, fogResScale: 0.5,  godRays: 'full',   softParticles: true,  maxFogVolumes: 16, temporal: true  },
  };

  const DISTRICT_PROFILES = {
    brass_bridge: {
      defaultWeather: 'rain',
      defaultWind: [0.32, 0.18],
      lampTint: [1.0, 0.76, 0.34],
      moonTint: [0.85, 0.76, 0.62],
      fogTint: [0.24, 0.19, 0.14],
      volFogAlbedo: [0.68, 0.54, 0.38],
      ambientFogCol: [0.10, 0.085, 0.075],
      rainTint: [0.88, 0.80, 0.68],
      mysticTint: [1.35, 0.92, 0.36],
      baseFogDensity: 0.095,
      heightBase: 0.6,
      heightFalloff: 0.14,
      anisotropy: 0.58,
      fogMult: 0.95,
      steamMult: 1.55,
      smokeMult: 0.55,
      volumetricMult: 1.25,
      moonMult: 0.9,
      neonMult: 1.0,
      ashMult: 0.12,
      mysticMult: 0.45,
      sparkMult: 0.65,
      debrisMult: 0.8,
      volumes: [
        { shape: 'box', position: [0, 1.8, 0], size: [22, 4.2, 12], density: 0.24, color: [0.72, 0.58, 0.36], noiseScale: 0.18, windInfluence: 0.6 },
        { shape: 'sphere', position: [-6, 1.4, -30], radius: 11, density: 0.20, color: [0.68, 0.54, 0.34], noiseScale: 0.16, windInfluence: 0.5 },
        { shape: 'sphere', position: [5, 1.5, 30], radius: 12, density: 0.22, color: [0.74, 0.56, 0.34], noiseScale: 0.15, windInfluence: 0.6 },
      ],
    },
    jazz_abyss: {
      defaultWeather: 'fog',
      defaultWind: [0.18, 0.12],
      lampTint: [0.88, 0.48, 1.0],
      moonTint: [0.58, 0.68, 1.0],
      fogTint: [0.22, 0.12, 0.28],
      volFogAlbedo: [0.54, 0.32, 0.72],
      ambientFogCol: [0.08, 0.075, 0.15], // Cool blue-violet tint in shadows
      rainTint: [0.78, 0.65, 1.0],
      mysticTint: [1.25, 0.48, 1.75],
      baseFogDensity: 0.125,
      heightBase: 0.8,
      heightFalloff: 0.12,
      anisotropy: 0.62,
      fogMult: 1.35,
      steamMult: 0.85,
      smokeMult: 0.2,
      volumetricMult: 1.35,
      moonMult: 0.8,
      neonMult: 1.7,
      ashMult: 0.05,
      mysticMult: 1.75,
      sparkMult: 0.45,
      debrisMult: 0.65,
      volumes: [
        { shape: 'sphere', position: [-7, 2.2, -24], radius: 14, density: 0.28, color: [0.62, 0.28, 0.88], noiseScale: 0.14, windInfluence: 0.4 },
        { shape: 'sphere', position: [7, 2.0, 18], radius: 15, density: 0.26, color: [0.32, 0.52, 0.92], noiseScale: 0.15, windInfluence: 0.4 },
        { shape: 'box', position: [0, 1.6, 54], size: [24, 5.0, 18], density: 0.24, color: [0.58, 0.26, 0.84], noiseScale: 0.13, windInfluence: 0.5 },
      ],
    },
    ash_heartland: {
      defaultWeather: 'wind',
      defaultWind: [0.55, 0.24],
      lampTint: [1.0, 0.56, 0.24],
      moonTint: [0.82, 0.64, 0.48],
      fogTint: [0.22, 0.15, 0.13],
      volFogAlbedo: [0.64, 0.42, 0.30],
      ambientFogCol: [0.13, 0.075, 0.05], // Warm orange furnace glow in low haze
      rainTint: [0.72, 0.68, 0.66],
      mysticTint: [1.75, 0.62, 0.20],
      baseFogDensity: 0.115,
      heightBase: 1.0,
      heightFalloff: 0.11,
      anisotropy: 0.52,
      fogMult: 0.95,
      steamMult: 0.95,
      smokeMult: 1.85,
      volumetricMult: 1.15,
      moonMult: 0.55,
      neonMult: 0.85,
      ashMult: 1.95,
      mysticMult: 0.6,
      sparkMult: 1.6,
      debrisMult: 1.15,
      volumes: [
        { shape: 'sphere', position: [-8, 2.4, -14], radius: 13, density: 0.30, color: [0.95, 0.42, 0.16], noiseScale: 0.18, windInfluence: 0.7 },
        { shape: 'box', position: [0, 2.5, 40], size: [24, 6.0, 22], density: 0.25, color: [0.46, 0.34, 0.28], noiseScale: 0.16, windInfluence: 0.8 },
        { shape: 'sphere', position: [8, 2.2, 68], radius: 14, density: 0.32, color: [1.0, 0.45, 0.18], noiseScale: 0.19, windInfluence: 0.7 },
      ],
    },
    fools_gate: {
      defaultWeather: 'fog',
      defaultWind: [0.72, -0.35],
      lampTint: [0.52, 0.92, 0.88],
      moonTint: [0.55, 0.82, 1.0],
      fogTint: [0.12, 0.21, 0.26],
      volFogAlbedo: [0.44, 0.64, 0.74],
      ambientFogCol: [0.065, 0.11, 0.145],
      rainTint: [0.64, 0.86, 0.95],
      mysticTint: [0.42, 1.45, 1.35],
      baseFogDensity: 0.135,
      heightBase: 1.2,
      heightFalloff: 0.10,
      anisotropy: 0.64,
      fogMult: 1.5,
      steamMult: 0.8,
      smokeMult: 0.15,
      volumetricMult: 1.25,
      moonMult: 0.95,
      neonMult: 1.05,
      ashMult: 0.05,
      mysticMult: 0.85,
      sparkMult: 0.7,
      debrisMult: 1.55,
      volumes: [
        { shape: 'box', position: [0, 2.0, -40], size: [26, 5.5, 32], density: 0.28, color: [0.38, 0.60, 0.72], noiseScale: 0.13, windInfluence: 0.9 },
        { shape: 'box', position: [0, 2.2, 22], size: [26, 6.0, 36], density: 0.30, color: [0.36, 0.58, 0.70], noiseScale: 0.12, windInfluence: 0.9 },
      ],
    },
    glass_sidewalk: {
      defaultWeather: 'light_rain',
      defaultWind: [0.25, 0.22],
      lampTint: [0.62, 0.84, 1.0],
      moonTint: [0.74, 0.86, 1.0],
      fogTint: [0.16, 0.20, 0.28],
      volFogAlbedo: [0.64, 0.74, 0.86],
      ambientFogCol: [0.085, 0.105, 0.15],
      rainTint: [0.76, 0.90, 1.0],
      mysticTint: [0.62, 1.18, 1.75],
      baseFogDensity: 0.085,
      heightBase: 0.5,
      heightFalloff: 0.15,
      anisotropy: 0.66,
      fogMult: 0.85,
      steamMult: 0.55,
      smokeMult: 0.1,
      volumetricMult: 1.2,
      moonMult: 1.4,
      neonMult: 1.3,
      ashMult: 0.0,
      mysticMult: 0.75,
      sparkMult: 0.5,
      debrisMult: 0.75,
      volumes: [
        { shape: 'sphere', position: [0, 3.0, -10], radius: 18, density: 0.16, color: [0.68, 0.78, 0.92], noiseScale: 0.14, windInfluence: 0.5 },
        { shape: 'sphere', position: [0, 3.5, 46], radius: 20, density: 0.18, color: [0.64, 0.76, 0.94], noiseScale: 0.14, windInfluence: 0.5 },
      ],
    },
  };

  // Normalized directional moonlight vector matching engine3d.js MoonShadows
  const MOON_DIR = new Float32Array([-0.42 / 0.996, 0.82 / 0.996, -0.38 / 0.996]);
  const MOON_WORLD_POS = [-28, 52, 145];

  class AtmosphereManager {
    constructor(game, options = {}) {
      this.game = game;
      this.renderer = game && game.renderer;
      this.enabled = options.enabled !== undefined ? options.enabled : true;
      this.handlesLampCones = true;

      this.quality = options.quality || 'high';
      this.qCfg = QUALITY_CONFIG[this.quality] || QUALITY_CONFIG.high;
      this.temporalOverride = null; // null = follow preset, true/false = explicit toggle
      this.intensity = options.intensity !== undefined ? options.intensity : 0.85;
      this.districtId = (game && game.selectedDistrictId) || 'brass_bridge';
      this.profile = DISTRICT_PROFILES[this.districtId] || DISTRICT_PROFILES.brass_bridge;
      this._userOverrodeWeather = false;
      this._userOverrodeWind = false;

      // Guard for headless unit-test mocks where renderer.gl does not exist
      this.hasGL = Boolean(this.renderer && this.renderer.gl);

      // Core CPU subsystems
      this.wind = new AtmosphereWind(this.profile.defaultWind[0], this.profile.defaultWind[1]);
      this.weather = new AtmosphereWeather(options.weather || this.profile.defaultWeather);
      this.fogVolumes = window.AtmosphereFogVolumes ? new AtmosphereFogVolumes() : null;
      this.lightning = new AtmosphereLightning(game);

      // GPU subsystems (only initialized when a real WebGL context exists)
      this.particles = this.hasGL ? new AtmosphereParticleSystem(this.renderer, this.quality) : null;
      this.rain = this.particles ? new AtmosphereRain(this.particles, this.wind) : null;
      this.fog = this.particles ? new AtmosphereFog(this.particles, this.wind) : null;
      this.volumetric = this.hasGL ? new AtmosphereVolumetric(this.renderer) : null;
      this.volumetricFog = (this.hasGL && window.AtmosphereVolumetricFog) ? new AtmosphereVolumetricFog(this.renderer) : null;
      this.godRays = (this.hasGL && window.AtmosphereGodRays) ? new AtmosphereGodRays(this.renderer) : null;
      this.temporalFilter = (this.hasGL && window.AtmosphereTemporalFilter) ? new AtmosphereTemporalFilter(this.renderer) : null;

      this._seedDistrictFogVolumes();

      // Deduplicate combat_feel.js rain & embers while AtmosphereManager is active
      this._prevCombatRain = null;
      this._prevCombatEmbers = null;
      if (game && game.combatFeel) {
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
      this._fogOpts = {
        steps: 12,
        resScale: 0.5,
        time: 0,
        windX: 0,
        windZ: 0,
        baseDensity: 0.1,
        heightBase: 0.8,
        heightFalloff: 0.13,
        noiseScale: 0.11,
        noiseStrength: 0.72,
        maxRayDist: 96.0,
        anisotropy: 0.58,
        scatterMult: 1.0,
        fogAlbedo: new Float32Array(3),
        moonDir: MOON_DIR,
        moonColor: new Float32Array(3),
        ambientFogCol: new Float32Array(3),
        fogVolumes: this.fogVolumes,
      };
      this._rayOpts = {
        mode: 'full',
        moonWorldPos: MOON_WORLD_POS,
        moonWeight: 0.35,
        moonRayColor: new Float32Array(3),
        mysticWorldPos: null,
        mysticWeight: 0,
        mysticRayColor: new Float32Array([1.0, 0.45, 0.28]),
        density: 0.86,
        decay: 0.955,
      };

      const PS = window.AtmosphereParticleSystem;
      if (PS) {
        this._dustOpts = { aspect: 1.0, gravity: 0.02, drag: 0.4, windFactor: 0.25, maxDist: 44, blend: PS.BLEND_ADDITIVE, shape: PS.SHAPE_ORB, orient: PS.ORIENT_BILLBOARD, fadeIn: 0.3 };
        this._paperOpts = { aspect: 1.4, gravity: -0.35, drag: 0.45, windFactor: 1.05, maxDist: 70, blend: PS.BLEND_ALPHA, shape: PS.SHAPE_CARD, orient: PS.ORIENT_TUMBLE, fadeIn: 0.15 };
        this._leafOpts = { aspect: 1.25, gravity: -0.55, drag: 0.65, windFactor: 1.15, maxDist: 62, blend: PS.BLEND_ALPHA, shape: PS.SHAPE_CARD, orient: PS.ORIENT_TUMBLE, fadeIn: 0.15 };
        this._sparkOpts = { aspect: 0.22, gravity: -13.5, drag: 0.8, windFactor: 0.2, maxDist: 58, blend: PS.BLEND_ADDITIVE, shape: PS.SHAPE_CARD, orient: PS.ORIENT_STREAK, fadeIn: 0.04 };
        this._mysticOpts = { aspect: 1.0, gravity: 0.15, drag: 0.35, windFactor: 0.35, maxDist: 75, blend: PS.BLEND_ADDITIVE, shape: PS.SHAPE_ORB, orient: PS.ORIENT_BILLBOARD, fadeIn: 0.25 };
        this._ashOpts = { aspect: 1.15, gravity: -0.22, drag: 0.55, windFactor: 0.95, maxDist: 66, blend: PS.BLEND_ALPHA, shape: PS.SHAPE_SOFT, orient: PS.ORIENT_TUMBLE, fadeIn: 0.2 };
      }

      // Telemetry
      this._fpsFrames = 0;
      this._fpsAccum = 0;
      this._fps = 60;
      this.lastDrawCalls = 0;
      this.lastRayMarched = false;
      this.lastSoftParticles = false;
      this.lastTemporal = false;
    }

    _seedDistrictFogVolumes() {
      if (!this.fogVolumes) return;
      this.fogVolumes.removeByTag('district');
      const vols = this.profile.volumes || [];
      for (let i = 0; i < vols.length; i++) {
        this.fogVolumes.add(Object.assign({ tag: 'district' }, vols[i]));
      }
    }

    // ---- Public Local Fog Volume API ----
    addFogVolume(cfg) {
      return this.fogVolumes ? this.fogVolumes.add(cfg) : -1;
    }

    updateFogVolume(id, patch) {
      return this.fogVolumes ? this.fogVolumes.updateVolume(id, patch) : false;
    }

    removeFogVolume(id) {
      return this.fogVolumes ? this.fogVolumes.remove(id) : false;
    }

    // ---- Public Atmosphere Controls ----
    setEnabled(flag) {
      this.enabled = Boolean(flag);
      if (!this.enabled && this.temporalFilter) this.temporalFilter.resetHistory();
    }

    setQuality(quality) {
      const key = String(quality || 'high').toLowerCase();
      if (!QUALITY_CONFIG[key]) return;
      this.quality = key;
      this.qCfg = QUALITY_CONFIG[key];
      if (this.particles) this.particles.setQuality(key);
      if (this.temporalFilter) this.temporalFilter.resetHistory();
    }

    setTemporalReprojection(enabled) {
      this.temporalOverride = enabled === null ? null : Boolean(enabled);
      if (this.temporalFilter) this.temporalFilter.resetHistory();
    }

    setWeather(weatherName, transitionSec = 3.5) {
      if (this.weather.setWeather(weatherName, transitionSec)) {
        this._userOverrodeWeather = true;
        this.weather.autoCycle = false;
      }
    }

    setMode(mode) {
      const m = String(mode || 'district').toLowerCase();
      if (m === 'district') {
        this._userOverrodeWeather = false;
        this.weather.autoCycle = false;
        this.weather.setWeather(this.profile.defaultWeather, 2.5);
      } else if (m === 'cycle') {
        this._userOverrodeWeather = false;
        this.weather.autoCycle = true;
      } else {
        this.setWeather(m, 3.0);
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
      this.districtId = id;
      this.profile = DISTRICT_PROFILES[id];
      if (this.fog) this.fog.reset();
      if (this.temporalFilter) this.temporalFilter.resetHistory();
      this._seedDistrictFogVolumes();
      if (resetWeather && !this._userOverrodeWeather) {
        this.weather.setWeather(this.profile.defaultWeather, 2.5);
      }
      if (!this._userOverrodeWind) {
        this.wind.setWind(this.profile.defaultWind[0], this.profile.defaultWind[1]);
      }
    }

    update(dt) {
      if (!this.enabled || !this.hasGL) return;
      dt = Math.min(dt, 0.05);
      if (dt <= 0) return;

      this._fpsFrames++;
      this._fpsAccum += dt;
      if (this._fpsAccum >= 0.5) {
        this._fps = Math.round(this._fpsFrames / this._fpsAccum);
        this._fpsFrames = 0;
        this._fpsAccum = 0;
      }

      if (this.game.selectedDistrictId && this.game.selectedDistrictId !== this.districtId) {
        this._userOverrodeWeather = false;
        this._userOverrodeWind = false;
        this.setDistrict(this.game.selectedDistrictId, true);
      }

      const ws = this.weather.update(dt);
      // Weather 2.0 slowly shifts wind direction when user hasn't manually pinned it
      if (!this._userOverrodeWind) {
        const ang = this.weather.windAngleOffset;
        const c = Math.cos(ang), s = Math.sin(ang);
        const bx = this.profile.defaultWind[0], bz = this.profile.defaultWind[1];
        this.wind.setWind(bx * c - bz * s, bx * s + bz * c);
      }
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

      this.rain.update(dt, camPos, this._camFwd, ws, this.intensity, this.profile.rainTint);
      const hasVisualsSteam = Boolean(this.game.visuals && this.game.visuals.ready);
      this.fog.update(dt, camPos, this._camFwd, ws, this.intensity, this.profile, hasVisualsSteam);
      this.lightning.update(dt, camPos, this._camFwd, ws, this.intensity);

      this._updateAmbientEmitters(dt, camPos, this._camFwd, ws);
      this.particles.update(dt, this.wind);

      r.wetness = this.rain.wetness;
    }

    _updateAmbientEmitters(dt, camPos, camFwd, ws) {
      const P = this.particles;
      const budget = P.getBudgetRatio();
      const prof = this.profile;
      const inten = this.intensity;
      const cx = camPos[0] + camFwd[0] * 14.0;
      const cz = camPos[2] + camFwd[2] * 14.0;

      // 1. Dust motes inside nearby streetlamp cones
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
          sl.x + Math.cos(ang) * rad, 0.9 + Math.random() * 3.8, sl.z + Math.sin(ang) * rad,
          (Math.random() - 0.5) * 0.2, 0.08 + Math.random() * 0.16, (Math.random() - 0.5) * 0.2,
          2.6 + Math.random() * 1.8, 0.055, 0.095,
          lt[0] * 1.3, lt[1] * 1.2, lt[2] * 1.0, 0.36, this._dustOpts
        );
      }

      // 2. Flying newspapers & fallen leaves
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
            P.spawn(px, 0.4 + Math.random() * 3.6, pz, this.wind.x * 0.65, 0.45 + Math.random() * 0.7, this.wind.z * 0.65, 4.2 + Math.random() * 2.5, 0.38, 0.38, 0.78, 0.72, 0.58, 0.82, this._paperOpts);
          } else {
            this._leafOpts.rot = Math.random() * Math.PI * 2;
            this._leafOpts.rotSpd = (Math.random() - 0.5) * 6.0;
            const tone = Math.random();
            P.spawn(px, 0.8 + Math.random() * 5.5, pz, this.wind.x * 0.7, 0.2 + Math.random() * 0.6, this.wind.z * 0.7, 3.5 + Math.random() * 2.2, 0.16, 0.15, tone < 0.5 ? 0.42 : 0.58, tone < 0.5 ? 0.24 : 0.34, 0.11, 0.86, this._leafOpts);
          }
        }
      }

      // 3. Electrical wire sparks from overhead utility poles
      const sparkRate = ws.sparkRate * prof.sparkMult * inten * budget;
      if (sparkRate > 0.05) {
        this._sparkAcc += sparkRate * 1.4 * dt;
        if (this._sparkAcc >= 1.0) {
          this._sparkAcc -= 1.0;
          const side = Math.random() < 0.5 ? -1 : 1;
          const poleZ = Math.round((cz + 67) / 18) * 18 - 67;
          if (Math.abs(poleZ - camPos[2]) < 52) {
            const count = 4 + Math.floor(Math.random() * 6 * Math.min(1, budget));
            for (let s = 0; s < count; s++) {
              P.spawn(side * 12.6, 9.6, poleZ, -side * (1.2 + Math.random() * 2.8) + this.wind.x * 0.15, 1.2 + Math.random() * 2.4, (Math.random() - 0.5) * 3.0, 0.45 + Math.random() * 0.35, 0.38, 0.18, 1.4, 1.85, 2.5, 0.95, this._sparkOpts);
            }
          }
        }
      }

      // 4. Slow mystical glowing particles (strongest in Jazz Abyss)
      const mysticRate = prof.mysticMult * inten * budget;
      if (mysticRate > 0.05) {
        this._mysticAcc += mysticRate * 9.5 * dt;
        let mn = Math.min(4, Math.floor(this._mysticAcc));
        this._mysticAcc -= mn;
        const mt = prof.mysticTint;
        for (let i = 0; i < mn; i++) {
          P.spawn(cx + (Math.random() - 0.5) * 24.0, 0.35 + Math.random() * 4.5, cz + (Math.random() - 0.5) * 36.0, (Math.random() - 0.5) * 0.35, 0.28 + Math.random() * 0.45, (Math.random() - 0.5) * 0.35, 3.4 + Math.random() * 2.6, 0.12, 0.24, mt[0], mt[1], mt[2], 0.58, this._mysticOpts);
        }
      }

      // 5. Floating ash & furnace embers (Ash Heartland)
      const ashRate = prof.ashMult * inten * budget;
      if (ashRate > 0.05) {
        this._ashAcc += ashRate * 14.0 * dt;
        let an = Math.min(6, Math.floor(this._ashAcc));
        this._ashAcc -= an;
        for (let i = 0; i < an; i++) {
          this._ashOpts.rot = Math.random() * Math.PI * 2;
          this._ashOpts.rotSpd = (Math.random() - 0.5) * 2.8;
          if (Math.random() < 0.25) {
            // Rising hot air current ember
            P.spawn(cx + (Math.random() - 0.5) * 26.0, 0.6 + Math.random() * 6.0, cz + (Math.random() - 0.5) * 34.0, this.wind.x * 0.45, 0.85 + Math.random() * 0.9, this.wind.z * 0.45, 2.6 + Math.random() * 1.6, 0.10, 0.16, 2.2, 0.72, 0.20, 0.88, this._mysticOpts);
          } else {
            P.spawn(cx + (Math.random() - 0.5) * 26.0, 1.5 + Math.random() * 9.0, cz + (Math.random() - 0.5) * 34.0, this.wind.x * 0.5, -0.30 - Math.random() * 0.28, this.wind.z * 0.5, 3.5 + Math.random() * 2.0, 0.14, 0.11, 0.38, 0.35, 0.34, 0.55, this._ashOpts);
          }
        }
      }
    }

    injectLights(renderer) {
      if (!this.enabled || !this.hasGL) return;
      this.lightning.injectLight(renderer);
    }

    render(renderer) {
      if (!this.enabled || !this.hasGL) return;
      const r = renderer || this.renderer;
      const pp = this.game.postProcess;
      const linearScene = Boolean(pp && pp.capturing);
      const depthTex = pp && typeof pp.getDepthTexture === 'function' ? pp.getDepthTexture() : null;
      const ws = this.weather.state;
      const prof = this.profile;
      const q = this.qCfg;
      const fogDensity = 0.0068 + ws.fogDensity * 0.0065 * this.intensity;

      let totalCalls = 0;
      this.lastRayMarched = false;
      this.lastSoftParticles = false;
      this.lastTemporal = false;

      // ---- PASS A: Offscreen Ray-Marched Volumetric Fog + Optional Temporal Reprojection ----
      let fogTex = null;
      if (depthTex && this.volumetricFog && this.volumetricFog.available && q.raySteps > 0) {
        if (this.fogVolumes) {
          this.fogVolumes.packForGPU(r.camPos, q.maxFogVolumes);
        }
        const fo = this._fogOpts;
        fo.steps = q.raySteps;
        fo.resScale = q.fogResScale;
        fo.time = this.game.time || 0;
        fo.windX = this.wind.x;
        fo.windZ = this.wind.z;
        fo.baseDensity = prof.baseFogDensity * (0.45 + ws.fogDensity * 0.95) * this.intensity;
        fo.heightBase = prof.heightBase;
        fo.heightFalloff = prof.heightFalloff;
        fo.noiseScale = 0.105;
        fo.noiseStrength = 0.72;
        fo.maxRayDist = Math.min(115.0, ws.visibilityRange || 96.0);
        fo.anisotropy = prof.anisotropy;
        fo.scatterMult = (ws.scatterIntensity || 1.0) * (0.85 + 0.3 * this.intensity);
        fo.fogAlbedo[0] = prof.volFogAlbedo[0];
        fo.fogAlbedo[1] = prof.volFogAlbedo[1];
        fo.fogAlbedo[2] = prof.volFogAlbedo[2];
        const flashBoost = this.lightning.flashIntensity * 1.4;
        fo.moonColor[0] = prof.moonTint[0] * (0.65 + flashBoost);
        fo.moonColor[1] = prof.moonTint[1] * (0.70 + flashBoost * 1.1);
        fo.moonColor[2] = prof.moonTint[2] * (0.85 + flashBoost * 1.4);
        fo.ambientFogCol[0] = prof.ambientFogCol[0] * 0.35 + flashBoost * 0.06;
        fo.ambientFogCol[1] = prof.ambientFogCol[1] * 0.35 + flashBoost * 0.07;
        fo.ambientFogCol[2] = prof.ambientFogCol[2] * 0.35 + flashBoost * 0.11;

        fogTex = this.volumetricFog.renderOffscreen(r, depthTex, fo);
        if (fogTex) {
          this.lastRayMarched = true;
          const useTemp = this.temporalOverride !== null ? this.temporalOverride : q.temporal;
          if (useTemp && this.temporalFilter && this.temporalFilter.available) {
            fogTex = this.temporalFilter.filter(
              r, fogTex, depthTex, this.volumetricFog.invVP,
              this.volumetricFog.fboW, this.volumetricFog.fboH, 0.22
            );
            totalCalls += this.temporalFilter.lastDrawCalls;
            this.lastTemporal = true;
          }
        }
      }

      // ---- PASS B: Bind Color-Only Scene FBO (reads depthTex with ZERO WebGL feedback loop!) ----
      const boundColorOnly = Boolean(depthTex && pp && typeof pp.bindSceneColorOnly === 'function' && pp.bindSceneColorOnly());
      const gl = r.gl;

      // 1. Bilateral Upsample & Composite Ray-Marched Volumetric Fog onto HDR scene
      if (boundColorOnly && fogTex) {
        this.volumetricFog.compositeToScene(r, fogTex, depthTex, linearScene);
        totalCalls += this.volumetricFog.lastDrawCalls;
      }

      // 2. Depth-Occluded Screen-Space God Rays (Moon / Storm Flash + Boss Mystic Core)
      if (boundColorOnly && this.godRays && this.godRays.available && q.godRays !== 'off') {
        const ro = this._rayOpts;
        ro.mode = q.godRays;
        const flash = this.lightning.flashIntensity;
        ro.moonWorldPos = flash > 0.25 ? [this.lightning.flashX, 46, this.lightning.flashZ] : MOON_WORLD_POS;
        ro.moonWeight = Math.min(0.65, (0.20 + ws.fogDensity * 0.22 + flash * 0.35) * prof.moonMult * this.intensity);
        ro.moonRayColor[0] = prof.moonTint[0] * (1.0 + flash * 0.8);
        ro.moonRayColor[1] = prof.moonTint[1] * (1.05 + flash * 0.9);
        ro.moonRayColor[2] = prof.moonTint[2] * (1.2 + flash * 1.2);

        const g = this.game.guardian;
        if (g && g.alive) {
          ro.mysticWorldPos = [g.x, g.y + 3.6, g.z - 1.0];
          ro.mysticWeight = (0.14 + (g.phase - 1) * 0.06) * this.intensity;
          ro.mysticRayColor[0] = g.phase === 3 ? 1.4 : 1.05;
          ro.mysticRayColor[1] = g.phase === 3 ? 0.35 : 0.55;
          ro.mysticRayColor[2] = g.phase === 3 ? 0.22 : 0.30;
        } else {
          ro.mysticWeight = 0;
        }
        this.godRays.render(r, depthTex, ro, linearScene);
        totalCalls += this.godRays.lastDrawCalls;
      }

      // Unbind depthTex from all texture units & restore atlasTex on unit 2 BEFORE rebinding scene FBO
      // (prevents WebGL feedback loop between uAtlas/TEXTURE2 and scene DEPTH_ATTACHMENT!)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, r.atlasTex || null);
      gl.activeTexture(gl.TEXTURE0);

      // Restore hardware depth testing on main scene FBO for 3D volumetric cones & lightning bolts
      if (boundColorOnly && pp) pp.bindScene();
      gl.enable(gl.DEPTH_TEST);

      // 3. Batched streetlamp cones & neon sign rain halos (1 Draw Call; softened when Ray Marching is active)
      const volScale = this.lastRayMarched ? this.intensity * 0.52 : this.intensity;
      this.volumetric.render(r, this.game, ws, volScale, prof, this.quality, linearScene);
      totalCalls += this.volumetric.lastDrawCalls;

      // 4. Storm sky lightning bolts
      totalCalls += this.lightning.render(r);

      // 5. Soft Particles (bound to colorOnlyFbo so it can sample depthTex with zero feedback loop!)
      const useSoft = Boolean(q.softParticles && depthTex && pp && typeof pp.bindSceneColorOnly === 'function' && pp.bindSceneColorOnly());
      if (useSoft) this.lastSoftParticles = true;
      this.particles.render(r, linearScene, fogDensity, useSoft ? depthTex : null, useSoft);
      totalCalls += this.particles.lastDrawCalls;

      // Always unbind depthTex from all texture units & restore scene FBO + engine3d state
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, r.atlasTex || null);
      gl.activeTexture(gl.TEXTURE0);
      if (useSoft && pp) pp.bindScene();
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(r.prog);
      r.boundMesh = null;

      this.lastDrawCalls = totalCalls;
    }

    getStats() {
      return {
        engineVersion: '2.0',
        quality: this.quality,
        weather: this.weather.targetName,
        district: this.districtId,
        intensity: Number(this.intensity.toFixed(2)),
        wetness: this.rain ? Number(this.rain.wetness.toFixed(2)) : 0,
        rayMarched: this.lastRayMarched,
        raySteps: this.lastRayMarched ? this.qCfg.raySteps : 0,
        godRays: this.qCfg.godRays,
        softParticles: this.lastSoftParticles,
        temporalReprojection: this.lastTemporal,
        fogVolumes: this.fogVolumes ? this.fogVolumes.activeUploadCount : 0,
        activeParticles: this.particles ? this.particles.activeCount : 0,
        maxParticles: this.particles ? this.particles.maxParticles : 0,
        drawCalls: this.lastDrawCalls,
        fps: this._fps,
      };
    }

    dispose() {
      this.enabled = false;
      if (this.particles) this.particles.dispose();
      if (this.volumetric) this.volumetric.dispose();
      if (this.volumetricFog) this.volumetricFog.dispose();
      if (this.godRays) this.godRays.dispose();
      if (this.temporalFilter) this.temporalFilter.dispose();
      if (this.game && this.game.combatFeel) {
        if (this._prevCombatRain !== null) this.game.combatFeel.rainEnabled = this._prevCombatRain;
        if (this._prevCombatEmbers !== null) this.game.combatFeel.embersEnabled = this._prevCombatEmbers;
      }
    }
  }

  AtmosphereManager.DISTRICT_PROFILES = DISTRICT_PROFILES;
  AtmosphereManager.QUALITY_CONFIG = QUALITY_CONFIG;
  window.AtmosphereManager = AtmosphereManager;
})();
