// visuals/atmosphere/rain.js — Wind-Driven 3D Rain, Ground Splashes, Puddle Ripples & Asphalt Wetness
// Uses AtmosphereParticleSystem for GPU-batched rendering (zero extra draw calls!).
(function () {
  'use strict';

  class AtmosphereRain {
    constructor(particles, wind) {
      this.particles = particles;
      this.wind = wind;

      // Smooth surface wetness [0.05 dry .. 1.0 soaked]
      this.wetness = 0.45;
      this._spawnAcc = 0;
      this._rippleAcc = 0;

      // Pre-allocated options objects (zero per-frame GC)
      this._dropOpts = {
        aspect: 0.035,
        gravity: 0,
        drag: 0,
        windFactor: 0,
        maxDist: 52,
        blend: AtmosphereParticleSystem.BLEND_ADDITIVE,
        shape: AtmosphereParticleSystem.SHAPE_RAIN,
        orient: AtmosphereParticleSystem.ORIENT_STREAK,
        fadeIn: 0.06,
      };
      this._splashOpts = {
        aspect: 0.9,
        gravity: -14.5,
        drag: 1.5,
        windFactor: 0.15,
        maxDist: 36,
        blend: AtmosphereParticleSystem.BLEND_ALPHA,
        shape: AtmosphereParticleSystem.SHAPE_ORB,
        orient: AtmosphereParticleSystem.ORIENT_BILLBOARD,
        fadeIn: 0.05,
      };
      this._rippleOpts = {
        aspect: 1.0,
        gravity: 0,
        drag: 0,
        windFactor: 0,
        maxDist: 44,
        blend: AtmosphereParticleSystem.BLEND_ADDITIVE,
        shape: AtmosphereParticleSystem.SHAPE_RING,
        orient: AtmosphereParticleSystem.ORIENT_GROUND,
        fadeIn: 0.12,
      };
    }

    update(dt, camPos, camFwd, weatherState, intensity, districtTint) {
      const rate = weatherState.rainRate * intensity;
      const targetWet = Math.min(1.0, Math.max(0.06, weatherState.wetnessTarget * (0.4 + 0.6 * intensity)));
      const wetRate = targetWet > this.wetness ? 0.18 : 0.05; // wets faster than it dries
      this.wetness += (targetWet - this.wetness) * Math.min(1.0, wetRate * dt);

      if (rate < 0.01) return;

      const P = this.particles;
      const budgetRatio = P.getBudgetRatio();
      const fallSpeed = weatherState.rainSpeed || 24.0;
      const wx = this.wind.x * 0.95;
      const wz = this.wind.z * 0.95;

      // Center rain box slightly ahead of camera so droplets fill the player's view
      const cx = camPos[0] + camFwd[0] * 12.0;
      const cy = Math.max(2.0, camPos[1]);
      const cz = camPos[2] + camFwd[2] * 12.0;

      // Rain tint (linear HDR-friendly subtle cool rain glint)
      const rr = districtTint ? districtTint[0] * 0.55 + 0.45 : 0.68;
      const rg = districtTint ? districtTint[1] * 0.55 + 0.45 : 0.78;
      const rb = districtTint ? districtTint[2] * 0.55 + 0.45 : 0.96;

      // Spawn rain streaks proportional to rainRate & quality budget
      const dropsPerSec = rate * 1450 * budgetRatio;
      this._spawnAcc += dropsPerSec * dt;
      let toSpawn = Math.min(140, Math.floor(this._spawnAcc));
      this._spawnAcc -= toSpawn;

      const streakLen = 0.39 + (fallSpeed / 30.0) * 0.42;
      const dropAlpha = 0.16 + 0.18 * Math.min(1.0, rate);
      this._dropOpts.maxDist = budgetRatio < 0.4 ? 36 : 54;

      for (let i = 0; i < toSpawn; i++) {
        // Biased slightly closer to camera for cinematic depth
        const rx = cx + (Math.random() - 0.5) * 34.0;
        const rz = cz + (Math.random() - 0.5) * 38.0;
        const ry = cy + 6.0 + Math.random() * 14.0;
        const spd = fallSpeed * (0.85 + Math.random() * 0.3);
        const life = (ry + 0.5) / spd;
        const len = streakLen * (0.65 + Math.random() * 0.65);
        P.spawn(
          rx, ry, rz,
          wx + (Math.random() - 0.5) * 0.6,
          -spd,
          wz + (Math.random() - 0.5) * 0.6,
          life,
          len, len,
          rr, rg, rb, dropAlpha * (0.8 + Math.random() * 0.55),
          this._dropOpts
        );
      }

      // Ground splashes & expanding puddle ripples on the wet street (|x| < 12.8)
      const ripplesPerSec = rate * 75 * budgetRatio * (0.35 + 0.65 * this.wetness);
      this._rippleAcc += ripplesPerSec * dt;
      let ripCount = Math.min(18, Math.floor(this._rippleAcc));
      this._rippleAcc -= ripCount;

      for (let i = 0; i < ripCount; i++) {
        const sx = cx + (Math.random() - 0.5) * 26.0;
        if (Math.abs(sx) > 12.6) continue;
        const sz = cz + (Math.random() - 0.5) * 32.0;
        if (sz < -96 || sz > 96) continue;

        // Expanding puddle ripple ring on asphalt
        this._rippleOpts.rot = Math.random() * Math.PI * 2;
        P.spawn(
          sx, 0.045, sz,
          0, 0, 0,
          0.38 + Math.random() * 0.25,
          0.10, 0.58 + Math.random() * 0.28,
          rr * 0.85, rg * 0.92, rb * 1.05, 0.26 * this.wetness,
          this._rippleOpts
        );

        // Micro ground splash droplets (50% chance to save budget)
        if (Math.random() < 0.55) {
          const splashes = budgetRatio >= 0.4 ? 2 : 1;
          for (let s = 0; s < splashes; s++) {
            const ang = Math.random() * Math.PI * 2;
            const hSpd = 0.6 + Math.random() * 1.1;
            P.spawn(
              sx, 0.08, sz,
              Math.cos(ang) * hSpd + wx * 0.15,
              1.6 + Math.random() * 1.5,
              Math.sin(ang) * hSpd + wz * 0.15,
              0.22 + Math.random() * 0.14,
              0.08, 0.03,
              rr * 0.7, rg * 0.8, rb * 0.95, 0.34,
              this._splashOpts
            );
          }
        }
      }
    }
  }

  window.AtmosphereRain = AtmosphereRain;
})();
