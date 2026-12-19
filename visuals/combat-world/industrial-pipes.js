// visuals/combat-world/industrial-pipes.js — MILESTONE C
// Interactive industrial pipes on building facades (steam + water). Persistent rupture state:
// a damage event triggers a dense burst (steam provides ~3-6s visual concealment) that decays into
// a permanent smaller leak + visible rupture. Steam reuses the Living City shared particle pool +
// wind field (AtmosphereParticleSystem SHAPE_SOFT); water reuses DestructionVFX.spawnWaterSpray and
// tracks growing ground puddles for the water+electricity interaction. No new particle engine.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});
  const SOFT = 0; // SHAPE_SOFT

  class IndustrialPipes {
    constructor(o) {
      this.o = o;
      this.pipes = [];
      this.puddles = [];      // {x,z,r,maxR,age,wet}
      this._windVec = { x: 0.2, z: 0.1, speed: 0, angle: 0, gust: 0.4 };
    }
    _mgr() { return this.o.game && this.o.game.destruction; }
    _parts() { const a = this.o.game && this.o.game.atmosphere; return a && a.particles; }
    _wind() { const g = this.o.game; return (g && g.livingCity && g.livingCity.wind) || (g && g.atmosphere && g.atmosphere.wind) || null; }

    build(game) {
      this.pipes.length = 0; this.puddles.length = 0;
      const cfg = CW.config.PIPES;
      const ds = this.o.damageState;
      for (let i = 0; i < cfg.length; i++) {
        const p = cfg[i];
        const x = p.side * 12.4;
        const obj = {
          _cwId: 'pipe_' + i, _cwModule: this, type: 'pipe', kind: p.kind,
          x, y: p.y, z: p.z, side: p.side, len: p.len, radius: 1.2,
          hx: 0.4, hy: 0.4, hz: p.len * 0.5,
          hp: p.hp, maxHp: p.hp, state: 'intact',
          burst: 0, leak: 0, emitTimer: 0, puddleId: null,
        };
        this.pipes.push(obj);
        ds.register(obj);
      }
      return this.pipes.length;
    }

    damage(obj, amount, point, dir, source, eventId) {
      if (!obj || obj.state === 'ruptured') return false;
      const now = this.o.time;
      if (!this.o.damageState.allow(obj, eventId, now)) return false;
      if (!this.o.damageState.isSpawnSafe(obj.x, obj.z)) return false;
      obj.hp -= (amount || 15);
      if (obj.hp > 0) {
        // initial puncture: small hiss, keep intact-ish but marked
        obj.state = obj.state === 'intact' ? 'leaking' : obj.state;
        obj.leak = Math.max(obj.leak, 0.4);
        this._sound(obj.kind === 'steam' ? 'impact' : 'impact', obj);
        return false;
      }
      // Rupture
      obj.state = 'ruptured'; obj.hp = 0; obj._cwDestroyed = true; this.o.damageState.markDestroyed(obj);
      obj.burst = CW.config.STEAM_BURST.duration;
      obj.leak = 1.0;
      this._ruptureEffect(obj, dir);
      if (obj.kind === 'water') {
        this._addPuddle(obj);
      }
      return true;
    }

    _ruptureEffect(obj, dir) {
      const mgr = this._mgr();
      const d = dir && (Math.abs(dir[0]) + Math.abs(dir[2]) > 0.01) ? dir : [obj.side * -1, 0.3, 0];
      if (CW.VFXMaterial) CW.VFXMaterial.burst(this.o, 'metal', obj.x, obj.y, obj.z, [d[0], 0.4, d[2]], { count: 8, speed: 4.5 });
      else if (mgr && mgr.debris) mgr.debris.spawnBurst('metal', obj.x, obj.y, obj.z, [d[0], 0.4, d[2]], 8, { color: [0.4, 0.3, 0.2], scale: 0.16, speed: 4.5 });
      if (obj.kind === 'water' && mgr && mgr.vfx) {
        mgr.vfx.spawnWaterSpray(obj.x + obj.side * -0.5, obj.y, obj.z, [obj.side * -1, 0.35, 0], CW.config.WATER.sprayPerBurst);
      }
      this._sound(obj.kind === 'steam' ? 'impact' : 'glass', obj);
    }

    _addPuddle(obj) {
      if (this.puddles.length >= CW.config.PRESETS[this.o.quality].puddles.max) {
        // recycle oldest
        this.puddles.shift();
      }
      const p = { x: obj.x + obj.side * -1.2, z: obj.z, r: 0.5, maxR: CW.config.WATER.puddleMax, age: 0, wet: 1, pipe: obj };
      this.puddles.push(p);
      obj.puddleId = p;
    }

    _sound(kind, obj) { this.o.playSound(kind, [obj.x, obj.y, obj.z]); }

    _emitSteam(obj, count, intensity) {
      const ps = this._parts(); if (!ps) return;
      const w = this._wind(); let wx = 0.2, wz = 0.1;
      if (w && typeof w.sample === 'function') { const s = w.sample(obj.x, obj.y, obj.z, this._windVec); wx = s.x; wz = s.z; }
      const dirX = obj.side * -1;
      for (let k = 0; k < count; k++) {
        const sx = obj.x + dirX * (0.3 + Math.random() * 0.8);
        const sy = obj.y + (Math.random() - 0.5) * 0.4;
        const sz = obj.z + (Math.random() - 0.5) * 0.5;
        const vx = dirX * (1.6 + Math.random() * 2.2) * intensity;
        const vy = 1.2 + Math.random() * 2.4 * intensity;
        const vz = (Math.random() - 0.5) * 1.4;
        const size0 = 0.5, size1 = (1.6 + intensity * 2.4) * (0.8 + Math.random() * 0.5);
        const life = 1.8 + Math.random() * 1.4 * intensity;
        ps.spawn(sx, sy, sz, vx, vy, vz, life, size0, size1,
          0.66, 0.68, 0.74, 0.34 * (0.6 + intensity * 0.6),
          { aspect: 1.0, gravity: 0.02, drag: 0.5, windFactor: 1.1, maxDist: 90,
            blend: (window.AtmosphereParticleSystem ? window.AtmosphereParticleSystem.BLEND_ALPHA : 1 - 1),
            shape: SOFT, orient: 0, fadeIn: 0.15 });
      }
    }

    update(dt) {
      const ps = this._parts();
      const mgr = this._mgr();
      const steamCfg = CW.config.STEAM_BURST;
      for (let i = 0; i < this.pipes.length; i++) {
        const obj = this.pipes[i];
        if (obj.burst > 0) {
          obj.burst = Math.max(0, obj.burst - dt);
          obj.emitTimer -= dt;
          if (obj.emitTimer <= 0) {
            obj.emitTimer = 0.05;
            const inten = Math.min(1, obj.burst / steamCfg.duration + 0.25);
            if (obj.kind === 'steam') this._emitSteam(obj, 3 + Math.round(inten * 5), inten);
            else if (mgr && mgr.vfx) mgr.vfx.spawnWaterSpray(obj.x + obj.side * -0.5, obj.y, obj.z, [obj.side * -1, 0.4, 0], 4);
          }
        } else if (obj.state === 'ruptured') {
          // persistent smaller leak
          obj.emitTimer -= dt;
          if (obj.emitTimer <= 0) {
            obj.emitTimer = obj.kind === 'steam' ? steamCfg.leakInterval : CW.config.WATER.dripInterval;
            if (obj.kind === 'steam') this._emitSteam(obj, 2, 0.4);
            else if (mgr && mgr.vfx) mgr.vfx.spawnWaterSpray(obj.x, obj.y - 0.2, obj.z, [obj.side * -1, 0.2, 0], 2);
          }
        }
      }
      // grow puddles + ripple
      for (let i = 0; i < this.puddles.length; i++) {
        const p = this.puddles[i];
        p.age += dt;
        p.r += (p.maxR - p.r) * Math.min(1, dt * 0.8);
        p.wet = 1;
      }
    }

    onExplosion(x, y, z, radius, force, eventId) {
      const cfg = CW.config.INTERACTION.explosionPipe;
      const near = this.o.damageState.queryNear(x, z, radius + cfg.radius * 0.2);
      for (let i = 0; i < near.length; i++) {
        const p = near[i];
        if (p.type !== 'pipe' || p.state === 'ruptured') continue;
        if (Math.hypot(p.x - x, p.z - z) > radius + p.radius) continue;
        this.damage(p, 999, [p.x, p.y, p.z], [p.x - x, 0.3, p.z - z], 'ability', eventId);
      }
    }

    raycast(ray, maxT) {
      let best = null, bestT = maxT;
      for (let i = 0; i < this.pipes.length; i++) {
        const p = this.pipes[i];
        if (p.state === 'ruptured') continue;
        const minX = p.x - p.hx, maxX = p.x + p.hx, minY = p.y - p.hy, maxY = p.y + p.hy, minZ = p.z - p.hz, maxZ = p.z + p.hz;
        let tmin = 0.2, tmax = bestT, ok = true;
        const slab = (o, d, mn, mx) => {
          if (Math.abs(d) < 1e-6) { return (o < mn || o > mx) ? null : [tmin, tmax]; }
          let t1 = (mn - o) / d, t2 = (mx - o) / d; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
          return [t1, t2];
        };
        const sx = slab(ray.ox, ray.dx, minX, maxX); if (!sx) continue; tmin = Math.max(tmin, sx[0]); tmax = Math.min(tmax, sx[1]);
        const sy = slab(ray.oy, ray.dy, minY, maxY); if (!sy) continue; tmin = Math.max(tmin, sy[0]); tmax = Math.min(tmax, sy[1]);
        const sz = slab(ray.oz, ray.dz, minZ, maxZ); if (!sz) continue; tmin = Math.max(tmin, sz[0]); tmax = Math.min(tmax, sz[1]);
        if (tmin > tmax) continue;
        if (tmin > 0.2 && tmin < bestT) { bestT = tmin; best = { kind: 'pipe', obj: p, t: tmin, point: [ray.ox + ray.dx * tmin, ray.oy + ray.dy * tmin, ray.oz + ray.dz * tmin], normal: [p.side, 0, 0] }; }
      }
      return best;
    }

    // Fire suppression hook (Milestone D fire+water): does a puddle exist near (x,z)?
    puddleNear(x, z, r) {
      for (let i = 0; i < this.puddles.length; i++) {
        const p = this.puddles[i];
        if (Math.hypot(p.x - x, p.z - z) <= r + p.r) return p;
      }
      return null;
    }

    injectLights(r) {
      // water spray / steam rupture occasional cool glint — keep 0 to avoid extra lights (perf)
    }

    render(r) {
      const cfg = CW.config.PRESETS[this.o.quality].pipes;
      const camZ = r.camPos ? r.camPos[2] : 0;
      for (let i = 0; i < this.pipes.length; i++) {
        const p = this.pipes[i];
        if (Math.abs(p.z - camZ) > cfg.drawRadius) continue;
        const col = p.kind === 'steam' ? [0.42, 0.30, 0.22] : [0.26, 0.30, 0.34];
        // pipe run along Z (cylinder) with brackets
        r.drawTRS('cylinder', [p.x, p.y, p.z], 0, [0.28, p.len, 0.28], col, 2, Math.PI / 2, 0);
        for (const zo of [-p.len * 0.4, p.len * 0.4]) r.drawTRS('box', [p.x, p.y, p.z + zo], 0, [0.3, 0.34, 0.12], [0.2, 0.17, 0.14], 2);
        if (p.state === 'ruptured') {
          // visible rupture gap + bent flange
          r.drawTRS('box', [p.x, p.y, p.z], 0, [0.34, 0.34, 0.5], [0.12, 0.10, 0.09], 0);
          r.drawTRS('cylinder', [p.x + p.side * -0.2, p.y, p.z + 0.4], -p.side * 0.6, [0.24, 0.5, 0.24], col, 2, Math.PI / 2, 0);
        }
      }
      // puddles: dark reflective disc + ripple ring
      for (let i = 0; i < this.puddles.length; i++) {
        const p = this.puddles[i];
        if (Math.abs(p.z - camZ) > cfg.drawRadius) continue;
        r.drawTRS('disc', [p.x, 0.02, p.z], 0, [p.r * 2, 1, p.r * 2], [0.02, 0.03, 0.05, 0.55], 2);
        const rip = (p.age % 1.5) / 1.5;
        r.drawTRS('torus', [p.x, 0.03, p.z], 0, [p.r * (0.6 + rip), 0.01, p.r * (0.6 + rip)], [0.4, 0.5, 0.65, 0.3 * (1 - rip)], 4);
      }
    }

    reset() {
      for (const p of this.pipes) { p.hp = p.maxHp; p.state = 'intact'; p.burst = 0; p.leak = 0; p.emitTimer = 0; p._cwDestroyed = false; p.puddleId = null; }
      this.puddles.length = 0;
    }
  }

  CW.IndustrialPipes = IndustrialPipes;
})();
