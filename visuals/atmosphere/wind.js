// visuals/atmosphere/wind.js — Smooth 3D Noir Wind & Gust Field for Cursed Apple
// Zero per-frame allocations; drives rain slant, ground fog drift, steam plumes, leaves & newspapers.
(function () {
  'use strict';

  class AtmosphereWind {
    constructor(wx = 0.25, wz = 0.15) {
      this.baseX = wx;
      this.baseZ = wz;
      this.targetX = wx;
      this.targetZ = wz;
      this.x = wx;
      this.z = wz;
      this.gust = 0;
      this.strength = Math.hypot(wx, wz);
      this.time = 0;
      this.gustScale = 1.0;
    }

    // Set target wind vector (world-space units/sec or normalized -1..1 scaled by weather)
    setWind(wx, wz) {
      this.targetX = Number.isFinite(wx) ? wx : 0;
      this.targetZ = Number.isFinite(wz) ? wz : 0;
    }

    setGustScale(s) {
      this.gustScale = Math.max(0, Number.isFinite(s) ? s : 1.0);
    }

    update(dt, weatherWindMult = 1.0) {
      this.time += dt;
      const k = 1.0 - Math.exp(-2.2 * dt);
      this.baseX += (this.targetX - this.baseX) * k;
      this.baseZ += (this.targetZ - this.baseZ) * k;

      // Layered smooth gust waves (no sudden snapping)
      const g1 = Math.sin(this.time * 0.55) * 0.5 + 0.5;
      const g2 = Math.sin(this.time * 1.43 + 1.7) * 0.5 + 0.5;
      const g3 = Math.sin(this.time * 0.21 + 4.1) * 0.5 + 0.5;
      this.gust = (g1 * g2 * 0.75 + g3 * 0.25) * this.gustScale;

      const mult = (1.0 + this.gust * 0.85) * weatherWindMult;
      // Scale normalized wind (-1..1) into realistic world drift (m/s)
      this.x = this.baseX * 6.5 * mult;
      this.z = this.baseZ * 6.5 * mult;
      this.strength = Math.hypot(this.x, this.z);
    }

    // Sample local wind turbulence into caller-provided vec2/object (zero allocation)
    sample(px, py, pz, out) {
      const swirl = Math.sin(px * 0.17 + pz * 0.13 + this.time * 1.2) * 0.65;
      const heightBoost = 0.7 + Math.min(1.6, py * 0.08);
      out.x = (this.x + swirl * (0.4 + this.gust)) * heightBoost;
      out.z = (this.z + Math.cos(pz * 0.15 - this.time * 0.9) * 0.45) * heightBoost;
      return out;
    }
  }

  window.AtmosphereWind = AtmosphereWind;
})();
