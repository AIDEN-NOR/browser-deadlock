// visuals/living-city/wind.js — Shared environmental wind for the Living City (Phase 9)
// Wraps the engine's AtmosphereWind so every Living City element moves with one coherent
// wind field. Zero per-frame allocations. Gracefully self-drives if no atmosphere exists
// (headless tests). Exposes a material-weight "gust response" so heavy metal signs barely
// move while light fabric flaps.
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  class LivingCityWind {
    constructor(opts) {
      opts = opts || {};
      const cfg = (window.CALivingCity && window.CALivingCity.config) || {};
      this.gustResponse = (cfg.WIND && cfg.WIND.gustResponse) ||
        { metal: 0.25, fabric: 1.0, cable: 0.7, paper: 1.6, banner: 1.15 };

      this.time = 0;
      // Fallback base direction (normalized-ish) used when no AtmosphereWind is present.
      this.baseX = opts.baseX !== undefined ? opts.baseX : 0.25;
      this.baseZ = opts.baseZ !== undefined ? opts.baseZ : 0.15;
      // Scalar gust envelope 0..~1.6 and a phase for flapping.
      this.gust = 0.0;
      this.directionAngle = Math.atan2(this.baseZ, this.baseX);
      this.strength = Math.hypot(this.baseX, this.baseZ) * 6.5;

      // Reusable scratch (no allocation in update/sample)
      this._vec = { x: 0, z: 0 };
      this._sampleOut = { x: 0, z: 0, speed: 0, angle: 0, gust: 0 };
      this._bound = opts.atmosphereWind || null;
    }

    // Bind/replace the engine wind source (an AtmosphereWind instance).
    bind(atmosphereWind) { this._bound = atmosphereWind || null; }

    // Sample world wind at a point. Writes into `out` (x,z metres/sec, speed, angle, gust).
    // Caller-provided out avoids allocation.
    sample(x, y, z, out) {
      out = out || this._sampleOut;
      const w = this._bound;
      if (w && typeof w.sample === 'function') {
        // AtmosphereWind.sample returns {x,z}; reuse our own object for the result.
        const s = w.sample(x, y, z, this._vec);
        out.x = s.x; out.z = s.z;
        out.gust = (w.gust !== undefined) ? w.gust : this.gust;
      } else {
        // Standalone fallback: layered sine gusts + positional swirl.
        const swirl = Math.sin(x * 0.17 + z * 0.13 + this.time * 1.2) * 0.6;
        const heightBoost = 0.7 + Math.min(1.6, y * 0.08);
        const gust = (Math.sin(this.time * 0.55) * 0.5 + 0.5) *
                     (Math.sin(this.time * 1.43 + 1.7) * 0.5 + 0.5);
        out.x = (this.baseX * 6.5 * (1 + gust * 0.85) + swirl) * heightBoost;
        out.z = (this.baseZ * 6.5 * (1 + gust * 0.85) + Math.cos(z * 0.15 - this.time * 0.9) * 0.45) * heightBoost;
        out.gust = gust;
      }
      out.speed = Math.hypot(out.x, out.z);
      out.angle = Math.atan2(out.z, out.x);
      return out;
    }

    // Per-material flutter multiplier (heavy metal ~0.25, paper ~1.6).
    weight(kind) {
      const g = this.gustResponse[kind];
      return g === undefined ? 1.0 : g;
    }

    // Scalar gust envelope for swinging/flapping amounts (0..~1.6).
    gustLevel() {
      const w = this._bound;
      if (w && w.gust !== undefined) return w.gust;
      return this.gust;
    }

    update(dt) {
      this.time += dt;
      if (!this._bound) {
        const g1 = Math.sin(this.time * 0.55) * 0.5 + 0.5;
        const g2 = Math.sin(this.time * 1.43 + 1.7) * 0.5 + 0.5;
        const g3 = Math.sin(this.time * 0.21 + 4.1) * 0.5 + 0.5;
        this.gust = g1 * g2 * 0.75 + g3 * 0.25;
        this.strength = Math.hypot(this.baseX, this.baseZ) * 6.5 * (1 + this.gust * 0.85);
        this.directionAngle = Math.atan2(this.baseZ, this.baseX);
      } else {
        this.gust = (this._bound.gust !== undefined) ? this._bound.gust : 0;
        this.strength = (this._bound.strength !== undefined) ? this._bound.strength : this.strength;
        this.directionAngle = Math.atan2(this._bound.z || 0, this._bound.x || 0);
      }
    }
  }

  LC.LivingCityWind = LivingCityWind;
})();
