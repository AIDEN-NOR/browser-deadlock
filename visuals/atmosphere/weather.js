// visuals/atmosphere/weather.js — Dynamic Weather State Machine with Smooth Transitions
// States: clear, light_rain, rain (heavy_rain), storm, fog, wind
(function () {
  'use strict';

  const WEATHER_PRESETS = {
    clear: {
      rainRate: 0.0,
      rainSpeed: 18.0,
      fogDensity: 0.16,
      cloudDensity: 0.22,
      windMult: 0.45,
      gustScale: 0.4,
      lightningFreq: 0.0,
      volumetricBoost: 0.72,
      wetnessTarget: 0.12,
      debrisRate: 0.22,
      sparkRate: 0.15,
    },
    light_rain: {
      rainRate: 0.42,
      rainSpeed: 21.0,
      fogDensity: 0.36,
      cloudDensity: 0.58,
      windMult: 0.75,
      gustScale: 0.65,
      lightningFreq: 0.0,
      volumetricBoost: 1.0,
      wetnessTarget: 0.62,
      debrisRate: 0.32,
      sparkRate: 0.35,
    },
    rain: {
      rainRate: 0.85,
      rainSpeed: 26.0,
      fogDensity: 0.52,
      cloudDensity: 0.78,
      windMult: 1.05,
      gustScale: 0.9,
      lightningFreq: 0.12,
      volumetricBoost: 1.18,
      wetnessTarget: 0.92,
      debrisRate: 0.48,
      sparkRate: 0.55,
    },
    heavy_rain: {
      rainRate: 1.0,
      rainSpeed: 29.0,
      fogDensity: 0.62,
      cloudDensity: 0.88,
      windMult: 1.25,
      gustScale: 1.1,
      lightningFreq: 0.22,
      volumetricBoost: 1.25,
      wetnessTarget: 1.0,
      debrisRate: 0.58,
      sparkRate: 0.65,
    },
    storm: {
      rainRate: 1.15,
      rainSpeed: 32.0,
      fogDensity: 0.72,
      cloudDensity: 1.0,
      windMult: 1.75,
      gustScale: 1.55,
      lightningFreq: 1.0,
      volumetricBoost: 1.35,
      wetnessTarget: 1.0,
      debrisRate: 0.95,
      sparkRate: 1.25,
    },
    fog: {
      rainRate: 0.08,
      rainSpeed: 16.0,
      fogDensity: 1.0,
      cloudDensity: 0.75,
      windMult: 0.55,
      gustScale: 0.45,
      lightningFreq: 0.0,
      volumetricBoost: 1.55,
      wetnessTarget: 0.48,
      debrisRate: 0.25,
      sparkRate: 0.25,
    },
    wind: {
      rainRate: 0.05,
      rainSpeed: 22.0,
      fogDensity: 0.32,
      cloudDensity: 0.64,
      windMult: 1.95,
      gustScale: 1.7,
      lightningFreq: 0.0,
      volumetricBoost: 0.95,
      wetnessTarget: 0.24,
      debrisRate: 1.35,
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
      this.transitionDuration = Math.max(0, duration);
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

    update(dt) {
      if (this.transitionElapsed < this.transitionDuration) {
        this.transitionElapsed = Math.min(this.transitionDuration, this.transitionElapsed + dt);
        const raw = this.transitionDuration > 0 ? this.transitionElapsed / this.transitionDuration : 1;
        // Smoothstep S-curve for gradual onset & decay of precipitation
        const t = raw * raw * (3 - 2 * raw);
        for (let i = 0; i < KEYS.length; i++) {
          const k = KEYS[i];
          this.state[k] = this.fromState[k] + (this.targetState[k] - this.fromState[k]) * t;
        }
        if (raw >= 1) {
          this.currentName = this.targetName;
        }
      }

      if (this.autoCycle) {
        this._cycleTimer -= dt;
        if (this._cycleTimer <= 0) {
          this._cycleTimer = 38.0 + Math.random() * 25.0;
          const names = ['clear', 'light_rain', 'rain', 'storm', 'fog', 'wind'];
          const next = names[Math.floor(Math.random() * names.length)];
          if (next !== this.targetName) this.setWeather(next, 6.0);
        }
      }
      return this.state;
    }
  }

  AtmosphereWeather.PRESETS = WEATHER_PRESETS;
  window.AtmosphereWeather = AtmosphereWeather;
})();
