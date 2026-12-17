// visuals/atmosphere/weather.js — Dynamic Weather System 2.0
// States: clear, light_rain, rain (heavy_rain), storm, fog, wind
// New in 2.0:
// - Gradual approaching-storm build-up (cloudiness -> wind shift -> distant flashes -> downpour)
// - Slow surface drying curve after rain ends
// - Dynamic visibility range & volumetric scattering intensity modulation
// - Shifting wind direction & variable gust surges
// - Random atmospheric micro-events (fog roll-in, wind squall, sudden mist clearing)
(function () {
  'use strict';

  const WEATHER_PRESETS = {
    clear: {
      rainRate: 0.0,
      rainSpeed: 18.0,
      fogDensity: 0.14,
      cloudDensity: 0.22,
      windMult: 0.45,
      gustScale: 0.4,
      lightningFreq: 0.0,
      volumetricBoost: 0.75,
      scatterIntensity: 0.72,
      visibilityRange: 135.0,
      wetnessTarget: 0.10,
      debrisRate: 0.22,
      sparkRate: 0.15,
    },
    light_rain: {
      rainRate: 0.42,
      rainSpeed: 21.0,
      fogDensity: 0.34,
      cloudDensity: 0.58,
      windMult: 0.78,
      gustScale: 0.65,
      lightningFreq: 0.0,
      volumetricBoost: 1.0,
      scatterIntensity: 1.02,
      visibilityRange: 112.0,
      wetnessTarget: 0.62,
      debrisRate: 0.32,
      sparkRate: 0.35,
    },
    rain: {
      rainRate: 0.85,
      rainSpeed: 26.0,
      fogDensity: 0.50,
      cloudDensity: 0.78,
      windMult: 1.08,
      gustScale: 0.92,
      lightningFreq: 0.12,
      volumetricBoost: 1.18,
      scatterIntensity: 1.18,
      visibilityRange: 96.0,
      wetnessTarget: 0.92,
      debrisRate: 0.48,
      sparkRate: 0.55,
    },
    heavy_rain: {
      rainRate: 1.0,
      rainSpeed: 29.0,
      fogDensity: 0.60,
      cloudDensity: 0.88,
      windMult: 1.28,
      gustScale: 1.12,
      lightningFreq: 0.24,
      volumetricBoost: 1.26,
      scatterIntensity: 1.25,
      visibilityRange: 88.0,
      wetnessTarget: 1.0,
      debrisRate: 0.58,
      sparkRate: 0.65,
    },
    storm: {
      rainRate: 1.15,
      rainSpeed: 32.0,
      fogDensity: 0.68,
      cloudDensity: 1.0,
      windMult: 1.80,
      gustScale: 1.60,
      lightningFreq: 1.0,
      volumetricBoost: 1.38,
      scatterIntensity: 1.42,
      visibilityRange: 84.0,
      wetnessTarget: 1.0,
      debrisRate: 0.95,
      sparkRate: 1.25,
    },
    fog: {
      rainRate: 0.06,
      rainSpeed: 16.0,
      fogDensity: 0.96,
      cloudDensity: 0.76,
      windMult: 0.52,
      gustScale: 0.45,
      lightningFreq: 0.0,
      volumetricBoost: 1.55,
      scatterIntensity: 1.48,
      visibilityRange: 76.0,
      wetnessTarget: 0.48,
      debrisRate: 0.25,
      sparkRate: 0.25,
    },
    wind: {
      rainRate: 0.04,
      rainSpeed: 22.0,
      fogDensity: 0.30,
      cloudDensity: 0.64,
      windMult: 2.0,
      gustScale: 1.75,
      lightningFreq: 0.0,
      volumetricBoost: 0.95,
      scatterIntensity: 0.92,
      visibilityRange: 118.0,
      wetnessTarget: 0.22,
      debrisRate: 1.4,
      sparkRate: 0.85,
    },
  };

  const KEYS = Object.keys(WEATHER_PRESETS.clear);

  class AtmosphereWeather {
    constructor(initial = 'rain') {
      this.currentName = WEATHER_PRESETS[initial] ? initial : 'rain';
      this.targetName = this.currentName;
      this.transitionDuration = 4.0;
      this.transitionElapsed = 4.0;
      this.autoCycle = false;
      this._cycleTimer = 45.0;

      // Weather 2.0 dynamic micro-events & storm approach
      this.windAngleOffset = 0;
      this._windDriftPhase = 0;
      this._eventTimer = 22.0;
      this.activeEvent = null; // { kind: 'squall'|'fog_bank'|'clearing', age, duration }
      this.stormApproach = 0;  // 0..1 gradual storm build-up factor

      this.fromState = Object.assign({}, WEATHER_PRESETS[this.currentName]);
      this.targetState = Object.assign({}, WEATHER_PRESETS[this.currentName]);
      this.state = Object.assign({}, WEATHER_PRESETS[this.currentName]);
    }

    setWeather(name, duration = 4.0) {
      const key = String(name || 'rain').toLowerCase().replace(/\s+/g, '_');
      if (!WEATHER_PRESETS[key]) return false;
      this.targetName = key;
      this.fromState = Object.assign({}, this.state);
      this.targetState = Object.assign({}, WEATHER_PRESETS[key]);
      // Approaching a storm builds gradually over a longer horizon if duration wasn't forced to 0
      this.transitionDuration = (key === 'storm' && duration > 0) ? Math.max(duration, 6.0) : Math.max(0, duration);
      this.transitionElapsed = 0;
      if (this.transitionDuration <= 0.001) {
        this.currentName = key;
        for (let i = 0; i < KEYS.length; i++) {
          const k = KEYS[i];
          this.state[k] = this.targetState[k];
        }
      }
      return true;
    }

    triggerEvent(kind, duration = 9.0) {
      this.activeEvent = { kind, age: 0, duration };
    }

    update(dt) {
      this._windDriftPhase += dt * 0.09;
      this.windAngleOffset = Math.sin(this._windDriftPhase) * 0.35 + Math.cos(this._windDriftPhase * 0.43) * 0.2;

      if (this.transitionElapsed < this.transitionDuration) {
        this.transitionElapsed = Math.min(this.transitionDuration, this.transitionElapsed + dt);
        const raw = this.transitionDuration > 0 ? this.transitionElapsed / this.transitionDuration : 1;
        const t = raw * raw * (3 - 2 * raw);
        // Staged storm approach: clouds & wind rise early; heavy rain & lightning peak later
        const isStormIn = this.targetName === 'storm';
        for (let i = 0; i < KEYS.length; i++) {
          const k = KEYS[i];
          let tk = t;
          if (isStormIn) {
            if (k === 'cloudDensity' || k === 'windMult') tk = Math.min(1, t * 1.35);
            else if (k === 'lightningFreq' || k === 'rainRate') tk = Math.max(0, (t - 0.25) / 0.75);
          }
          // Slower surface drying when transitioning to lower wetness
          if (k === 'wetnessTarget' && this.targetState[k] < this.fromState[k]) {
            tk = t * 0.45;
          }
          this.state[k] = this.fromState[k] + (this.targetState[k] - this.fromState[k]) * tk;
        }
        if (raw >= 1) {
          this.currentName = this.targetName;
        }
      }

      // Track storm approach factor
      const targetStorm = this.targetName === 'storm' ? 1.0 : (this.targetName === 'heavy_rain' ? 0.45 : 0.0);
      this.stormApproach += (targetStorm - this.stormApproach) * Math.min(1, dt * 0.25);

      // Random atmospheric micro-events (subtle, never obscures gameplay)
      this._eventTimer -= dt;
      if (this._eventTimer <= 0 && !this.activeEvent) {
        this._eventTimer = 24.0 + Math.random() * 20.0;
        const r = Math.random();
        const kind = r < 0.4 ? 'squall' : (r < 0.75 ? 'fog_bank' : 'clearing');
        this.triggerEvent(kind, 8.0 + Math.random() * 6.0);
      }

      if (this.activeEvent) {
        const ev = this.activeEvent;
        ev.age += dt;
        const env = Math.sin(Math.min(1, ev.age / ev.duration) * Math.PI);
        if (ev.kind === 'squall') {
          this.state.windMult = this.targetState.windMult + env * 0.75;
          this.state.gustScale = this.targetState.gustScale + env * 0.65;
          this.state.debrisRate = this.targetState.debrisRate + env * 0.55;
        } else if (ev.kind === 'fog_bank') {
          this.state.fogDensity = Math.min(1.05, this.targetState.fogDensity + env * 0.22);
          this.state.scatterIntensity = this.targetState.scatterIntensity + env * 0.25;
        } else if (ev.kind === 'clearing') {
          this.state.fogDensity = Math.max(0.08, this.targetState.fogDensity - env * 0.22);
          this.state.cloudDensity = Math.max(0.15, this.targetState.cloudDensity - env * 0.25);
        }
        if (ev.age >= ev.duration) {
          this.activeEvent = null;
        }
      }

      if (this.autoCycle) {
        this._cycleTimer -= dt;
        if (this._cycleTimer <= 0) {
          this._cycleTimer = 42.0 + Math.random() * 26.0;
          const names = ['clear', 'light_rain', 'rain', 'storm', 'fog', 'wind'];
          const next = names[Math.floor(Math.random() * names.length)];
          if (next !== this.targetName) this.setWeather(next, 6.5);
        }
      }
      return this.state;
    }
  }

  AtmosphereWeather.PRESETS = WEATHER_PRESETS;
  window.AtmosphereWeather = AtmosphereWeather;
})();
