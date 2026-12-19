// visuals/living-city/steam.js — MILESTONE A: Industrial steam & smoke system (Phase 9)
// A deterministic emitter CONTROLLER that feeds the engine's shared AtmosphereParticleSystem
// (SHAPE_SOFT): soft radial masks, depth-aware intersection fade, per-particle wind factor,
// buoyancy, drag and smoke lighting from the nearest streetlamps. No square sprites, no opaque
// spheres, no per-frame allocations, no unbounded accumulation (pool + per-emitter caps).
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  // Deterministic emitters. kind drives behaviour:
  //  manhole  — low steam seeping from a circular cover (slow-ish, spreading)
  //  drain    — gutter steam (gentle, short)
  //  pipe     — industrial pipe leak (steady jet)
  //  chimney  — rooftop chimney smoke plume (slow, tall, dark-grey)
  //  burst    — occasional pressure-release blast (rare, strong)
  const FIXED_MANHOLES = [[-5.5, -75], [4.2, -48], [-2.4, -18], [6.4, 8], [-6.2, 26], [2.6, 44], [-4.0, 62]];
  const FIXED_DRAINS = [];
  for (let z = -96; z <= 96; z += 28) { FIXED_DRAINS.push([-11.4, z]); FIXED_DRAINS.push([11.4, z]); }

  class LivingCitySteam {
    constructor() {
      this.emitters = [];
      this.quality = 'high';
      this.preset = null;
      this._live = 0;                 // approx live particle count attributable to steam
      this._cam = [0, 4, -68];
      this._scratchOpts = null;
      this._bufIdx = [];              // pool indices we spawned (best-effort accounting)
    }

    setQuality(q) {
      const cfg = LC.config;
      const p = cfg.PRESETS[String(q || 'high').toLowerCase()] || cfg.PRESETS.high;
      this.quality = p.name; this.preset = p.steam;
    }

    // Build deterministic emitters from world data. Call once per district (or once; the
    // geometry for Brass Bridge is fixed).
    build(game, quality) {
      this.setQuality(quality || this.quality);
      this.emitters.length = 0;
      const cfg = LC.config;
      const rnd = (window.CAVisuals && window.CAVisuals.rng)
        ? window.CAVisuals.rng(cfg.MASTER_SEED ^ 0x5EA11)
        : (function () { let s = 1234567; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();

      const push = (x, y, z, kind) => {
        // per-emitter randomized timing so sources never pulse in unison
        let interval, puffs, life, size, rise, spread, col, wf, maxDist;
        if (kind === 'chimney') {
          interval = 1.4 + rnd() * 1.6; puffs = 2; life = 4.2 + rnd() * 1.8;
          size = 0.9; rise = 1.5 + rnd() * 0.6; spread = 0.5;
          col = [0.30, 0.31, 0.36]; wf = 1.25; maxDist = 140;
        } else if (kind === 'pipe') {
          interval = 0.35 + rnd() * 0.5; puffs = 2; life = 1.8 + rnd() * 1.0;
          size = 0.55; rise = 1.9 + rnd() * 0.7; spread = 0.28;
          col = [0.62, 0.63, 0.7]; wf = 1.0; maxDist = 80;
        } else if (kind === 'burst') {
          interval = 6.0 + rnd() * 9.0; puffs = 5; life = 1.4 + rnd() * 0.6;
          size = 0.7; rise = 2.6; spread = 0.9;
          col = [0.66, 0.67, 0.74]; wf = 0.8; maxDist = 70;
        } else { // manhole / drain
          interval = (kind === 'drain' ? 1.8 : 1.1) + rnd() * 1.4; puffs = 2; life = 2.6 + rnd() * 1.2;
          size = 0.7; rise = 1.2 + rnd() * 0.5; spread = 0.42;
          col = [0.58, 0.6, 0.68]; wf = 1.15; maxDist = 90;
        }
        this.emitters.push({
          x, y, z, kind,
          interval, timer: rnd() * interval,   // desync starts
          puffs, life, size, rise, spread,
          col, wf, maxDist,
          phase: rnd() * 6.283, glow: 0
        });
      };

      // Fixed street-level steam sources
      for (const [x, z] of FIXED_MANHOLES) push(x, 0.06, z, 'manhole');
      for (const [x, z] of FIXED_DRAINS) if (rnd() < 0.6) push(x, 0.03, z, 'drain');

      // Building-derived sources: chimneys, pipe leaks, and rare bursts.
      const buildings = (game && game.buildings) ? game.buildings : [];
      for (const bd of buildings) {
        if (bd.court) continue;
        // rooftop chimney / vent plume on ~40% of buildings
        if (rnd() < 0.42) {
          const rx = bd.x + (rnd() - 0.5) * bd.w * 0.4;
          const rz = bd.z + (rnd() - 0.5) * bd.d * 0.4;
          push(rx, bd.h + 0.6, rz, 'chimney');
        }
        // industrial pipe leak at street level against the facade on ~35%
        if (rnd() < 0.35) {
          const dir = bd.side > 0 ? -1 : 1;   // toward the street
          push(bd.side * 12.3 + dir * 0.1, 1.1 + rnd() * 1.2, bd.z + (rnd() - 0.5) * bd.d * 0.6, 'pipe');
        }
        // occasional pressure-release burst point on a few buildings
        if (rnd() < 0.10) {
          push(bd.side * 12.6, 0.7, bd.z + (rnd() - 0.5) * 4, 'burst');
        }
      }
      this.setQuality(quality || this.quality);
      return this.emitters.length;
    }

    _spawnPuff(ps, e, rnd) {
      const S = this.preset;
      const jx = (rnd() - 0.5) * e.spread;
      const jz = (rnd() - 0.5) * e.spread;
      const vx = (rnd() - 0.5) * 0.5;
      const vz = (rnd() - 0.5) * 0.5;
      const vy = e.rise * (0.7 + rnd() * 0.6);
      const size0 = e.size * (0.55 + rnd() * 0.3);
      const size1 = e.size * (S.baseSize * (0.9 + rnd() * 0.8));
      const life = e.life * (0.85 + rnd() * 0.3);
      const alpha = 0.30 * (0.7 + rnd() * 0.5);
      const c = e.col;
      // warm tint if a nearby streetlamp will light it; base stays cool grey.
      ps.spawn(
        e.x + jx, e.y, e.z + jz,
        vx, vy, vz,
        life, size0, size1,
        c[0], c[1], c[2], alpha,
        this._opts(e, S)
      );
    }

    _opts(e, S) {
      const o = this._scratchOpts || (this._scratchOpts = {});
      o.aspect = 1.0;
      o.gravity = 0.02;           // slight buoyant acceleration upward handled via vy; keep tiny
      o.drag = 0.55;
      o.windFactor = S.windFactor * e.wf;
      o.maxDist = e.maxDist;
      o.blend = (window.AtmosphereParticleSystem ? window.AtmosphereParticleSystem.BLEND_ALPHA : 0);
      o.shape = (window.AtmosphereParticleSystem ? window.AtmosphereParticleSystem.SHAPE_SOFT : 0);
      o.orient = (window.AtmosphereParticleSystem ? window.AtmosphereParticleSystem.ORIENT_BILLBOARD : 0);
      o.fadeIn = 0.28;
      return o;
    }

    // update(dt, camPos, wind, atmosphere) — atmosphere gives us the shared particle pool.
    update(dt, camPos, wind, atmosphere) {
      if (!this.preset) this.setQuality(this.quality);
      const S = this.preset;
      const ps = atmosphere && atmosphere.particles;
      if (camPos) { this._cam[0] = camPos[0]; this._cam[1] = camPos[1]; this._cam[2] = camPos[2]; }
      const camZ = this._cam[2];
      const em = this.emitters;
      const rnd = this._rnd || (this._rnd = (function () { let s = 987654321 >>> 0 || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; })());

      // Determine which emitters are near enough to be "active" this frame (distance LOD).
      // Select nearest maxSources by simple distance from camera along Z+X.
      // To stay allocation-free we do a bounded selection without arrays: track top-N by distance.
      // For simplicity and determinism we instead activate by a Z-window and count budget.
      const cap = S.maxSources;
      let active = 0;
      for (let i = 0; i < em.length; i++) {
        const e = em[i];
        const dz = e.z - camZ;
        if (dz < -70 || dz > 150) continue;         // cull far/behind sources
        if (active >= cap) continue;                // hard per-frame emitter budget
        active++;

        e.timer -= dt;
        if (e.timer > 0) continue;
        // reset timer with variation; bursts fire a bigger group
        e.timer = e.interval * (0.7 + rnd() * 0.6);
        if (!ps) continue;                            // headless: advance timing only
        const puffs = (e.kind === 'burst') ? S.puffsPerSource + 3 : S.puffsPerSource;
        for (let k = 0; k < puffs; k++) this._spawnPuff(ps, e, rnd);
      }
    }

    // Approx count of steam emitters (for tests/debug).
    sourceCount() { return this.emitters.length; }

    dispose() { this.emitters.length = 0; this._scratchOpts = null; }
  }

  LC.LivingCitySteam = LivingCitySteam;
})();
