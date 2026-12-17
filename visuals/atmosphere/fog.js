// visuals/atmosphere/fog.js — Ground-Hugging Fog, Manhole Steam, Industrial Smoke & Drifting Clouds
// Uses AtmosphereParticleSystem for GPU-batched soft puffs (zero extra draw calls!).
(function () {
  'use strict';

  // Street manholes matching Cursed Apple's Manhattan avenue layout
  const MANHOLES = [
    [-5.5, -75], [4.2, -48], [-2.4, -18], [6.4, 8],
    [-6.2, 26], [2.6, 44], [-4.0, 62],
  ];

  // Industrial chimney stacks (primarily active in ash_heartland & brass_bridge)
  const CHIMNEYS = [
    [-26, 64, 136], [-9, 72, 136], [9, 64, 136], [26, 72, 136],
    [-19, 28, -32], [19, 30, 12], [-18, 26, 42],
  ];

  class AtmosphereFog {
    constructor(particles, wind) {
      this.particles = particles;
      this.wind = wind;

      this._groundAcc = 0;
      this._steamAcc = 0;
      this._smokeAcc = 0;
      this._cloudAcc = 0;
      this._seededClouds = false;

      // Pre-allocated options objects (zero GC churn)
      this._groundOpts = {
        aspect: 1.55,
        gravity: 0,
        drag: 0.25,
        windFactor: 0.65,
        maxDist: 92,
        blend: AtmosphereParticleSystem.BLEND_ALPHA,
        shape: AtmosphereParticleSystem.SHAPE_SOFT,
        orient: AtmosphereParticleSystem.ORIENT_BILLBOARD,
        fadeIn: 0.32,
      };
      this._steamOpts = {
        aspect: 1.0,
        gravity: 0.18,
        drag: 0.35,
        windFactor: 0.85,
        maxDist: 85,
        blend: AtmosphereParticleSystem.BLEND_ALPHA,
        shape: AtmosphereParticleSystem.SHAPE_SOFT,
        orient: AtmosphereParticleSystem.ORIENT_BILLBOARD,
        fadeIn: 0.22,
      };
      this._smokeOpts = {
        aspect: 1.15,
        gravity: 0.28,
        drag: 0.2,
        windFactor: 0.75,
        maxDist: 220,
        blend: AtmosphereParticleSystem.BLEND_ALPHA,
        shape: AtmosphereParticleSystem.SHAPE_SOFT,
        orient: AtmosphereParticleSystem.ORIENT_BILLBOARD,
        fadeIn: 0.25,
      };
      this._cloudOpts = {
        aspect: 2.3,
        gravity: 0,
        drag: 0,
        windFactor: 0.22,
        maxDist: 250,
        blend: AtmosphereParticleSystem.BLEND_ALPHA,
        shape: AtmosphereParticleSystem.SHAPE_SOFT,
        orient: AtmosphereParticleSystem.ORIENT_GROUND,
        fadeIn: 0.35,
      };
    }

    reset() {
      this._seededClouds = false;
    }

    update(dt, camPos, camFwd, weatherState, intensity, districtProfile, suppressDuplicateSteam) {
      const P = this.particles;
      const budget = P.getBudgetRatio();
      const fogCol = districtProfile.fogTint;
      const fogDensity = weatherState.fogDensity * intensity * districtProfile.fogMult;

      // 1. Ground-hugging rolling fog banks across the avenue
      if (fogDensity > 0.05) {
        this._groundAcc += fogDensity * 11.0 * budget * dt;
        let n = Math.min(4, Math.floor(this._groundAcc));
        this._groundAcc -= n;
        const cx = camPos[0] + camFwd[0] * 18.0;
        const cz = camPos[2] + camFwd[2] * 18.0;
        for (let i = 0; i < n; i++) {
          const fx = cx + (Math.random() - 0.5) * 28.0;
          const fz = cz + (Math.random() - 0.5) * 56.0;
          const fy = 0.55 + Math.random() * 1.45;
          this._groundOpts.rot = (Math.random() - 0.5) * 0.4;
          this._groundOpts.rotSpd = (Math.random() - 0.5) * 0.08;
          P.spawn(
            fx, fy, fz,
            this.wind.x * 0.28, 0.04 + Math.random() * 0.06, this.wind.z * 0.28,
            5.5 + Math.random() * 4.0,
            4.8 + Math.random() * 2.5,
            8.2 + Math.random() * 3.5,
            fogCol[0], fogCol[1], fogCol[2],
            Math.min(0.24, 0.08 + fogDensity * 0.12),
            this._groundOpts
          );
        }
      }

      // 2. Manhole steam plumes (skip if street-details.js already draws them AND user opted to keep duplicates off)
      const steamMult = districtProfile.steamMult * intensity;
      if (!suppressDuplicateSteam && steamMult > 0.05) {
        this._steamAcc += steamMult * 14.0 * budget * dt;
        let sn = Math.min(5, Math.floor(this._steamAcc));
        this._steamAcc -= sn;
        for (let i = 0; i < sn; i++) {
          const mh = MANHOLES[Math.floor(Math.random() * MANHOLES.length)];
          const dx = mh[0] - camPos[0], dz = mh[1] - camPos[2];
          if (dx * dx + dz * dz > 78 * 78) continue;
          this._steamOpts.rot = Math.random() * Math.PI * 2;
          this._steamOpts.rotSpd = (Math.random() - 0.5) * 0.6;
          P.spawn(
            mh[0] + (Math.random() - 0.5) * 0.35,
            0.22,
            mh[1] + (Math.random() - 0.5) * 0.35,
            this.wind.x * 0.15 + (Math.random() - 0.5) * 0.25,
            1.25 + Math.random() * 0.75,
            this.wind.z * 0.15 + (Math.random() - 0.5) * 0.25,
            2.6 + Math.random() * 1.4,
            0.65, 2.85 + Math.random() * 1.1,
            fogCol[0] * 1.25 + 0.14, fogCol[1] * 1.25 + 0.14, fogCol[2] * 1.25 + 0.16,
            0.18 * Math.min(1.2, steamMult),
            this._steamOpts
          );
        }
      }

      // 3. Industrial chimney smoke plumes
      const smokeMult = districtProfile.smokeMult * intensity;
      if (smokeMult > 0.05) {
        this._smokeAcc += smokeMult * 9.0 * budget * dt;
        let kn = Math.min(3, Math.floor(this._smokeAcc));
        this._smokeAcc -= kn;
        for (let i = 0; i < kn; i++) {
          const ch = CHIMNEYS[Math.floor(Math.random() * CHIMNEYS.length)];
          this._smokeOpts.rot = Math.random() * Math.PI * 2;
          this._smokeOpts.rotSpd = (Math.random() - 0.5) * 0.25;
          P.spawn(
            ch[0] + (Math.random() - 0.5) * 1.4,
            ch[1],
            ch[2] + (Math.random() - 0.5) * 1.4,
            this.wind.x * 0.45 + 0.3,
            2.2 + Math.random() * 1.4,
            this.wind.z * 0.45,
            6.5 + Math.random() * 3.5,
            3.2, 11.5 + Math.random() * 4.0,
            0.09, 0.085, 0.095,
            0.22 * Math.min(1.2, smokeMult),
            this._smokeOpts
          );
        }
      }

      // 4. Drifting high-altitude noir clouds across the moon & skyline
      const cloudDensity = weatherState.cloudDensity * intensity;
      if (cloudDensity > 0.05) {
        if (!this._seededClouds) {
          this._seededClouds = true;
          const seedCount = Math.max(4, Math.round(14 * budget * cloudDensity));
          for (let i = 0; i < seedCount; i++) {
            this._spawnCloud(camPos, fogCol, cloudDensity, Math.random() * 12.0);
          }
        }
        this._cloudAcc += cloudDensity * 1.4 * budget * dt;
        if (this._cloudAcc >= 1.0) {
          this._cloudAcc -= 1.0;
          this._spawnCloud(camPos, fogCol, cloudDensity, 0);
        }
      }
    }

    _spawnCloud(camPos, fogCol, cloudDensity, initialAge) {
      this._cloudOpts.rot = (Math.random() - 0.5) * 0.5;
      const idx = this.particles.spawn(
        camPos[0] + (Math.random() - 0.5) * 180.0,
        46.0 + Math.random() * 22.0,
        camPos[2] + 35.0 + Math.random() * 130.0,
        this.wind.x * 0.35 + 1.2,
        0,
        this.wind.z * 0.35,
        16.0 + Math.random() * 10.0,
        26.0 + Math.random() * 18.0,
        34.0 + Math.random() * 22.0,
        fogCol[0] * 1.15 + 0.04, fogCol[1] * 1.15 + 0.04, fogCol[2] * 1.3 + 0.06,
        Math.min(0.24, 0.09 + cloudDensity * 0.14),
        this._cloudOpts
      );
      if (idx >= 0 && initialAge > 0) {
        this.particles.age[idx] = Math.min(initialAge, this.particles.life[idx] * 0.7);
      }
    }
  }

  window.AtmosphereFog = AtmosphereFog;
})();
