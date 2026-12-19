// visuals/destructible-props.js — Destructible Wooden Props, Explosive Industrial Barrels & Street Lights
// Handles:
//  - Wooden crates (with one-time soul/heal rewards — never farmable), pallets, benches, barricades, furniture
//  - Explosive industrial barrels: damage states, pre-detonation smoke/sparks, delayed chain reactions,
//    radial damage with distance falloff & pillar LOS checks, knockback, scorch marks, temporary fire
//  - Destructible street lights: flicker-before-failure, bulb shatter, electrical discharge, real light deactivation
//  - Spatial grid partitioning for fast raycast / radius / collision queries & immediate collision removal on break
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});

  const BARREL_CONFIG = {
    hp: 36,
    blastRadius: 6.8,
    maxCreepDmg: 115,
    maxPlayerDmg: 28,
    maxGuardianDmg: 85,
    chainFuse: 0.26,
    burnFuse: 0.45,
    fireDuration: 4.4,
  };

  class DestructibleProps {
    constructor(game, manager) {
      this.game = game || null;
      this.manager = manager || null;
      this.props = [];
      this.fires = []; // temporary burning patches after barrel detonation
      this._grid = new Map();
      this._cellSize = 12;
      this._nextId = 1;
      this.reset();
    }

    _cellKey(x, z) {
      return ((Math.floor(x / this._cellSize) + 128) << 10) | (Math.floor(z / this._cellSize) + 128);
    }

    _rebuildGrid() {
      this._grid.clear();
      for (let i = 0; i < this.props.length; i++) {
        const pr = this.props[i];
        const k = this._cellKey(pr.x, pr.z);
        let bucket = this._grid.get(k);
        if (!bucket) { bucket = []; this._grid.set(k, bucket); }
        bucket.push(pr);
      }
    }

    register(cfg) {
      const prop = {
        id: cfg.id || ('prop_' + (this._nextId++)),
        kind: cfg.kind || 'crate', // 'crate'|'pallet'|'bench'|'barricade'|'furniture'|'barrel'|'streetlight'
        material: cfg.material || 'wood',
        x: cfg.x || 0,
        y: cfg.y || 0,
        z: cfg.z || 0,
        rotY: cfg.rotY || 0,
        hx: cfg.hx || 0.5, // half-extents for raycast & collision
        hy: cfg.hy || 0.5,
        hz: cfg.hz || 0.5,
        radius: cfg.radius || Math.hypot(cfg.hx || 0.5, cfg.hz || 0.5),
        hp: cfg.hp || 32,
        maxHp: cfg.hp || 32,
        damageThreshold: cfg.damageThreshold || 0,
        state: 'intact', // 'intact' | 'damaged' | 'burning' | 'flickering' | 'destroyed'
        blocksMovement: cfg.blocksMovement !== false,
        reward: cfg.reward || null, // null | 'soul' | 'heal'
        rewardClaimed: false,
        exploded: false,
        fuseTimer: 0,
        flickerTimer: 0,
        sparkTimer: 0,
        hitFlash: 0,
        lampRef: cfg.lampRef || null,
      };
      this.props.push(prop);
      return prop;
    }

    reset() {
      this.props.length = 0;
      this.fires.length = 0;
      this._nextId = 1;

      // 1. Destructible wooden props placed along sidewalks & tactical lane edges (away from player spawn z=-58)
      const woodenSpecs = [
        // Reward crates (designated, one-time soul or small heal)
        { kind: 'crate', x: -8.6, y: 0.45, z: -34, hx: 0.48, hy: 0.45, hz: 0.48, hp: 30, reward: 'soul', rotY: 0.15 },
        { kind: 'crate', x:  8.8, y: 0.45, z: -12, hx: 0.48, hy: 0.45, hz: 0.48, hp: 30, reward: 'heal', rotY: -0.22 },
        { kind: 'crate', x: -8.9, y: 0.45, z:  16, hx: 0.48, hy: 0.45, hz: 0.48, hp: 30, reward: 'soul', rotY: 0.32 },
        { kind: 'crate', x:  8.7, y: 0.45, z:  38, hx: 0.48, hy: 0.45, hz: 0.48, hp: 30, reward: 'heal', rotY: -0.14 },
        // Shipping pallets
        { kind: 'pallet', x: -9.8, y: 0.14, z: -22, hx: 0.72, hy: 0.14, hz: 0.62, hp: 22, blocksMovement: false, rotY: 0.08 },
        { kind: 'pallet', x:  9.8, y: 0.14, z:   6, hx: 0.72, hy: 0.14, hz: 0.62, hp: 22, blocksMovement: false, rotY: -0.12 },
        { kind: 'pallet', x: -9.6, y: 0.14, z:  34, hx: 0.72, hy: 0.14, hz: 0.62, hp: 22, blocksMovement: false, rotY: 0.25 },
        // Art-Deco wooden street benches along curbs
        { kind: 'bench', x: -10.4, y: 0.42, z: -42, hx: 0.36, hy: 0.42, hz: 1.05, hp: 34, rotY: 0 },
        { kind: 'bench', x:  10.4, y: 0.42, z: -26, hx: 0.36, hy: 0.42, hz: 1.05, hp: 34, rotY: Math.PI },
        { kind: 'bench', x: -10.4, y: 0.42, z:   4, hx: 0.36, hy: 0.42, hz: 1.05, hp: 34, rotY: 0 },
        { kind: 'bench', x:  10.4, y: 0.42, z:  28, hx: 0.36, hy: 0.42, hz: 1.05, hp: 34, rotY: Math.PI },
        // Small wooden barricades (destructible tactical blockers)
        { kind: 'barricade', x: -6.2, y: 0.55, z: -28, hx: 1.05, hy: 0.55, hz: 0.28, hp: 48, rotY: 0.18 },
        { kind: 'barricade', x:  6.4, y: 0.55, z:  -4, hx: 1.05, hy: 0.55, hz: 0.28, hp: 48, rotY: -0.16 },
        { kind: 'barricade', x: -6.0, y: 0.55, z:  24, hx: 1.05, hy: 0.55, hz: 0.28, hp: 48, rotY: 0.12 },
        // Cafe / storefront wooden furniture
        { kind: 'furniture', x: -10.2, y: 0.44, z: -8, hx: 0.42, hy: 0.44, hz: 0.42, hp: 20, rotY: 0.4 },
        { kind: 'furniture', x:  10.2, y: 0.44, z: 18, hx: 0.42, hy: 0.44, hz: 0.42, hp: 20, rotY: -0.3 },
      ];
      for (const s of woodenSpecs) {
        this.register(Object.assign({ material: 'wood' }, s));
      }

      // 2. Strategically placed Explosive Industrial Barrels (kept well away from player spawn z=-58!)
      const barrelSpecs = [
        // Pair 1 (demonstrates controlled chain reaction)
        { x: -7.4, z: -36 }, { x: -6.1, z: -34.6 },
        // Mid-lane tactical barrels
        { x:  7.6, z: -18 },
        { x: -7.2, z:   2 },
        // Pair 2 near upper-mid skirmish
        { x:  7.1, z:  20 }, { x:  8.3, z:  21.5 },
        // Approach to Guardian
        { x: -7.5, z:  42 },
        { x:  7.4, z:  50 },
      ];
      for (const b of barrelSpecs) {
        this.register({
          kind: 'barrel',
          material: 'metal',
          x: b.x, y: 0.58, z: b.z,
          hx: 0.42, hy: 0.58, hz: 0.42,
          radius: 0.46,
          hp: BARREL_CONFIG.hp,
          blocksMovement: true,
        });
      }

      // 3. Selected destructible street lights (every 2nd lamp on main lane — preserves unrelated city lighting)
      if (this.game && Array.isArray(this.game.streetLamps)) {
        for (let i = 0; i < this.game.streetLamps.length; i++) {
          const sl = this.game.streetLamps[i];
          sl.broken = false;
          sl.flickerTimer = 0;
          sl.sparkTimer = 0;
          sl.sparkFlash = 0;
          // Register main combat corridor lamps (z between -48 and +58)
          if (sl.z >= -48 && sl.z <= 58) {
            this.register({
              kind: 'streetlight',
              material: 'electrical',
              x: sl.x, y: 5.05, z: sl.z,
              hx: 0.52, hy: 0.55, hz: 0.52,
              radius: 0.58,
              hp: 26,
              blocksMovement: false,
              lampRef: sl,
            });
          }
        }
      }

      this._rebuildGrid();
    }

    // Spatial query: return non-destroyed props within radius of (x, z)
    queryRadius(x, z, radius, out) {
      const res = out || [];
      res.length = 0;
      const r2 = radius * radius;
      const minCX = Math.floor((x - radius) / this._cellSize);
      const maxCX = Math.floor((x + radius) / this._cellSize);
      const minCZ = Math.floor((z - radius) / this._cellSize);
      const maxCZ = Math.floor((z + radius) / this._cellSize);
      for (let cx = minCX; cx <= maxCX; cx++) {
        for (let cz = minCZ; cz <= maxCZ; cz++) {
          const key = ((cx + 128) << 10) | (cz + 128);
          const bucket = this._grid.get(key);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const pr = bucket[i];
            if (pr.state === 'destroyed') continue;
            const dx = pr.x - x, dz = pr.z - z;
            const eff = radius + pr.radius;
            if (dx * dx + dz * dz <= eff * eff) res.push(pr);
          }
        }
      }
      return res;
    }

    // Raycast against all non-destroyed props (returns closest hit < maxT)
    raycast(ray, maxT) {
      let bestT = maxT;
      let hit = null;
      for (let i = 0; i < this.props.length; i++) {
        const pr = this.props[i];
        if (pr.state === 'destroyed') continue;

        // Slab AABB intersection around (pr.x, pr.y, pr.z)
        const minX = pr.x - pr.hx, maxX = pr.x + pr.hx;
        const minY = pr.y - pr.hy, maxY = pr.y + pr.hy;
        const minZ = pr.z - pr.hz, maxZ = pr.z + pr.hz;

        let tmin = 0.15, tmax = bestT;
        let nx = 0, ny = 0, nz = 0;

        // X slab
        if (Math.abs(ray.dx) < 1e-6) {
          if (ray.ox < minX || ray.ox > maxX) continue;
        } else {
          const inv = 1 / ray.dx;
          let t1 = (minX - ray.ox) * inv, t2 = (maxX - ray.ox) * inv;
          let s = -1;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
          if (t1 > tmin) { tmin = t1; nx = s; ny = 0; nz = 0; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) continue;
        }
        // Y slab
        if (Math.abs(ray.dy) < 1e-6) {
          if (ray.oy < minY || ray.oy > maxY) continue;
        } else {
          const inv = 1 / ray.dy;
          let t1 = (minY - ray.oy) * inv, t2 = (maxY - ray.oy) * inv;
          let s = -1;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
          if (t1 > tmin) { tmin = t1; nx = 0; ny = s; nz = 0; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) continue;
        }
        // Z slab
        if (Math.abs(ray.dz) < 1e-6) {
          if (ray.oz < minZ || ray.oz > maxZ) continue;
        } else {
          const inv = 1 / ray.dz;
          let t1 = (minZ - ray.oz) * inv, t2 = (maxZ - ray.oz) * inv;
          let s = -1;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
          if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = s; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) continue;
        }

        if (tmin > 0.15 && tmin < bestT) {
          bestT = tmin;
          hit = {
            prop: pr,
            t: tmin,
            point: [ray.ox + ray.dx * tmin, ray.oy + ray.dy * tmin, ray.oz + ray.dz * tmin],
            normal: [nx || 0, ny || 1, nz || 0],
            material: pr.material,
          };
        }
      }
      return hit;
    }

    damage(prop, amount, point, dir, source) {
      if (!prop || prop.state === 'destroyed') return false;
      if (amount < prop.damageThreshold) return false;

      const hitPt = point || [prop.x, prop.y, prop.z];
      const hitDir = dir || [0, 0.3, 1];
      prop.hp -= amount;
      prop.hitFlash = 1.0;

      const mgr = this.manager;
      const vfx = mgr && mgr.vfx;
      const debris = mgr && mgr.debris;
      const decals = mgr && mgr.decals;

      // Street light handling: flicker before failure -> shatter + disable light
      if (prop.kind === 'streetlight') {
        if (prop.hp > 0 && prop.state === 'intact') {
          prop.state = 'flickering';
          prop.flickerTimer = 0.85;
          if (prop.lampRef) prop.lampRef.flickerTimer = 0.85;
          if (vfx) vfx.spawnElectric(prop.x, prop.y, prop.z, 8);
          if (debris) debris.spawnBurst('glass', prop.x, prop.y, prop.z, hitDir, 4, { color: [0.95, 0.88, 0.65], scale: 0.14 });
          this._playSound('impact', hitPt);
          return false;
        }
        this._destroyStreetLight(prop, hitDir);
        return true;
      }

      // Explosive barrel handling: damaged smoke/sparks -> burning fuse -> detonation
      if (prop.kind === 'barrel') {
        if (prop.hp > 0) {
          if (prop.hp <= prop.maxHp * 0.65) {
            prop.state = 'damaged';
            if (vfx) {
              vfx.spawnSmoke(prop.x, prop.y + 0.55, prop.z, 3, { size0: 0.25, size1: 0.85 });
              vfx.spawnSparks(hitPt[0], hitPt[1], hitPt[2], hitDir, 6, [1.0, 0.72, 0.28]);
            }
          }
          if (decals) decals.add(hitPt, [-hitDir[0], -hitDir[1], -hitDir[2]], 'metal', { radius: 0.16 });
          this._playSound('impact', hitPt);
          return false;
        }
        // Trigger delayed fuse on chain reaction or subtle delay, or instant on heavy blast/overkill
        if (prop.state !== 'burning' && !prop.exploded) {
          if (source === 'chain') {
            prop.state = 'burning';
            prop.fuseTimer = BARREL_CONFIG.chainFuse;
            if (vfx) vfx.spawnSparks(prop.x, prop.y + 0.5, prop.z, [0, 1, 0], 10);
          } else if (amount < prop.maxHp * 1.4 && source !== 'ability') {
            prop.state = 'burning';
            prop.fuseTimer = BARREL_CONFIG.burnFuse;
            if (vfx) {
              vfx.spawnFire(prop.x, prop.y + 0.55, prop.z, 5, 0.35);
              vfx.spawnSparks(prop.x, prop.y + 0.5, prop.z, [0, 1, 0], 10);
            }
          } else {
            this._detonateBarrel(prop);
          }
        }
        return true;
      }

      // Wooden props (crate, pallet, bench, barricade, furniture)
      if (prop.hp > 0) {
        if (prop.hp <= prop.maxHp * 0.6) prop.state = 'damaged';
        if (debris) debris.spawnBurst('wood', hitPt[0], hitPt[1], hitPt[2], hitDir, 4, { color: [0.42, 0.27, 0.15], scale: 0.18, speed: 3.8 });
        if (vfx) vfx.spawnDust(hitPt[0], hitPt[1], hitPt[2], [-hitDir[0], 0.5, -hitDir[2]], 4, [0.48, 0.38, 0.26]);
        if (decals) decals.add(hitPt, [-hitDir[0], -hitDir[1], -hitDir[2]], 'wood', { radius: 0.15 });
        this._playSound('impact', hitPt);
        return false;
      }

      this._destroyWoodProp(prop, hitDir);
      return true;
    }

    _destroyWoodProp(prop, dir) {
      if (prop.state === 'destroyed') return;
      prop.state = 'destroyed';
      prop.hp = 0;
      prop.blocksMovement = false;

      const mgr = this.manager;
      const count = prop.kind === 'barricade' ? 14 : prop.kind === 'bench' ? 12 : 9;
      if (mgr && mgr.debris) {
        mgr.debris.spawnBurst('wood', prop.x, prop.y + 0.15, prop.z, dir || [0, 0.4, 0], count, {
          color: prop.kind === 'bench' ? [0.32, 0.20, 0.12] : [0.44, 0.28, 0.16],
          scale: prop.kind === 'barricade' ? 0.36 : 0.28,
          speed: 5.4,
          spread: 3.2,
        });
      }
      if (mgr && mgr.vfx) {
        mgr.vfx.spawnDust(prop.x, prop.y + 0.2, prop.z, [0, 0.8, 0], 7, [0.48, 0.40, 0.28]);
      }
      this._playSound('wood', [prop.x, prop.y, prop.z]);

      // One-time reward pickup from designated crates (never farmable!)
      if (prop.reward && !prop.rewardClaimed && this.game) {
        prop.rewardClaimed = true;
        if (prop.reward === 'soul' && typeof this.game.spawnSoulOrb === 'function') {
          this.game.spawnSoulOrb(prop.x, prop.y + 0.65, prop.z, 25, false);
        } else if (prop.reward === 'heal' && this.game.player && this.game.player.hp > 0) {
          const p = this.game.player;
          if (Math.hypot(p.x - prop.x, p.z - prop.z) < 28) {
            const heal = 65;
            p.hp = Math.min(p.maxHp, p.hp + heal);
            if (typeof this.game.addFloatingText === 'function') {
              this.game.addFloatingText(prop.x, prop.y + 1.4, prop.z, `+${heal} ♥ ПРИПАСЫ`, '#6ef7a3', 1.15);
            }
          }
        }
      }
    }

    _destroyStreetLight(prop, dir) {
      if (prop.state === 'destroyed') return;
      prop.state = 'destroyed';
      prop.hp = 0;
      prop.sparkTimer = 4.2;
      if (prop.lampRef) {
        prop.lampRef.broken = true;
        prop.lampRef.flickerTimer = 0;
        prop.lampRef.sparkTimer = 4.5;
      }
      const mgr = this.manager;
      if (mgr && mgr.debris) {
        mgr.debris.spawnBurst('glass', prop.x, prop.y, prop.z, dir || [0, -0.3, 0], 10, { color: [0.95, 0.90, 0.72], scale: 0.16, speed: 3.4 });
        mgr.debris.spawnBurst('metal', prop.x, prop.y + 0.15, prop.z, [0, 0.2, 0], 4, { color: [0.22, 0.24, 0.28], scale: 0.18, speed: 2.6 });
      }
      if (mgr && mgr.vfx) {
        mgr.vfx.spawnElectric(prop.x, prop.y, prop.z, 14);
        mgr.vfx.spawnSmoke(prop.x, prop.y + 0.1, prop.z, 4, { size0: 0.2, size1: 0.7, maxAge: 1.1 });
      }
      this._playSound('glass', [prop.x, prop.y, prop.z]);
    }

    _hasBlastLOS(ax, az, bx, bz) {
      const pillars = this.game && this.game.pillars;
      if (!pillars) return true;
      const vx = bx - ax, vz = bz - az;
      const len2 = vx * vx + vz * vz;
      if (len2 < 1e-4) return true;
      for (let i = 0; i < pillars.length; i++) {
        const pil = pillars[i];
        const t = Math.max(0, Math.min(1, ((pil.x - ax) * vx + (pil.z - az) * vz) / len2));
        const cx = ax + vx * t, cz = az + vz * t;
        if (Math.hypot(pil.x - cx, pil.z - cz) < (pil.r || 1.2) + 0.15) return false;
      }
      return true;
    }

    _detonateBarrel(prop) {
      if (!prop || prop.exploded) return;
      prop.exploded = true;
      prop.state = 'destroyed';
      prop.hp = 0;
      prop.fuseTimer = 0;
      prop.blocksMovement = false;

      const x = prop.x, y = prop.y, z = prop.z;
      const R = BARREL_CONFIG.blastRadius;
      const g = this.game;
      const mgr = this.manager;

      // Visual explosion: metal fragments, dark noir smoke, fire, sparks, scorch decal
      if (mgr && mgr.debris) {
        mgr.debris.spawnBurst('metal', x, y + 0.35, z, [0, 0.8, 0], 14, { color: [0.36, 0.18, 0.14], scale: 0.28, speed: 7.5, spread: 4.2 });
        mgr.debris.spawnBurst('concrete', x, 0.18, z, [0, 0.9, 0], 6, { color: [0.28, 0.26, 0.25], scale: 0.20, speed: 5.5, spread: 3.4 });
      }
      if (mgr && mgr.vfx) {
        mgr.vfx.spawnFire(x, y + 0.2, z, 10, 0.9);
        mgr.vfx.spawnSmoke(x, y + 0.4, z, 10, { size0: 0.55, size1: 2.3, rise: 1.9, spread: 2.0, alpha: 0.48, maxAge: 2.4 });
        mgr.vfx.spawnSparks(x, y + 0.4, z, [0, 0.9, 0], 16, [1.0, 0.65, 0.2]);
      }
      if (mgr && mgr.decals) {
        mgr.decals.addScorch(x, 0.02, z, 2.5);
      }
      // Temporary burning fire patch
      this.fires.push({ x, y: 0.05, z, age: 0, maxAge: BARREL_CONFIG.fireDuration, emitTimer: 0 });
      if (this.fires.length > 8) this.fires.shift();

      this._playSound('explosion', [x, y, z]);
      if (g && g.combatFeel && typeof g.combatFeel.addShake === 'function') {
        const p = g.player;
        const pDist = p ? Math.hypot(p.x - x, p.z - z) : 20;
        if (pDist < 24) g.combatFeel.addShake(Math.max(0.05, 0.18 * (1 - pDist / 24)));
      }

      // Radial gameplay damage with distance falloff + pillar LOS check + knockback
      if (g && !g.menuMode) {
        if (Array.isArray(g.creeps)) {
          for (let i = 0; i < g.creeps.length; i++) {
            const c = g.creeps[i];
            if (c.hp <= 0) continue;
            const dx = c.x - x, dz = c.z - z;
            const dist = Math.hypot(dx, dz);
            if (dist > R) continue;
            if (!this._hasBlastLOS(x, z, c.x, c.z)) continue;
            const falloff = 1 - (dist / R) * 0.72;
            const dmg = Math.round(BARREL_CONFIG.maxCreepDmg * falloff);
            if (c.team === -1 && typeof g.damageCreep === 'function') {
              g.damageCreep(c, dmg, true, '💥');
            } else {
              c.hp -= Math.round(dmg * 0.35);
            }
            const inv = dist > 0.1 ? 1 / dist : 1;
            const kb = 3.2 * falloff;
            c.x = Math.max(-10.5, Math.min(10.5, c.x + dx * inv * kb));
            c.z = Math.max(-72, Math.min(72, c.z + dz * inv * kb));
            if (c.team === -1 && !c.trip && typeof g.tripCreep === 'function') g.tripCreep(c, true);
          }
        }
        if (g.guardian && g.guardian.alive) {
          const gd = Math.hypot(g.guardian.x - x, g.guardian.z - z);
          if (gd <= R + 2.5 && this._hasBlastLOS(x, z, g.guardian.x, g.guardian.z)) {
            const falloff = 1 - Math.min(1, gd / (R + 2.5)) * 0.65;
            if (typeof g.damageGuardian === 'function') g.damageGuardian(Math.round(BARREL_CONFIG.maxGuardianDmg * falloff));
          }
        }
        // Balanced player blast damage + gentle knockback (never unavoidable at spawn)
        if (g.player && g.player.hp > 0) {
          const p = g.player;
          const dx = p.x - x, dz = p.z - z;
          const pd = Math.hypot(dx, dz);
          if (pd <= R && this._hasBlastLOS(x, z, p.x, p.z)) {
            const falloff = 1 - (pd / R) * 0.75;
            const selfDmg = Math.round(BARREL_CONFIG.maxPlayerDmg * falloff);
            if (p.ward > 0) {
              const abs = Math.min(p.ward, selfDmg);
              p.ward -= abs;
              p.hp = Math.max(1, p.hp - (selfDmg - abs));
            } else {
              p.hp = Math.max(1, p.hp - selfDmg);
            }
            const inv = pd > 0.1 ? 1 / pd : 1;
            p.vx = (p.vx || 0) + dx * inv * 6.5 * falloff;
            p.vz = (p.vz || 0) + dz * inv * 6.5 * falloff;
          }
        }
      }

      // Controlled chain reactions on nearby barrels & destruction of nearby wooden props + glass
      const nearby = this.queryRadius(x, z, R);
      for (let i = 0; i < nearby.length; i++) {
        const other = nearby[i];
        if (other === prop || other.state === 'destroyed') continue;
        const dist = Math.hypot(other.x - x, other.z - z);
        if (dist > R) continue;
        if (!this._hasBlastLOS(x, z, other.x, other.z)) continue;
        const falloff = 1 - (dist / R) * 0.65;
        const dir = dist > 0.1 ? [(other.x - x) / dist, 0.4, (other.z - z) / dist] : [0, 0.5, 1];
        this.damage(other, Math.round(70 * falloff), [other.x, other.y, other.z], dir, 'chain');
      }
      if (g && g.interiors && g.interiors.glass) {
        g.interiors.glass.blastRadius(x, z, R * 1.15);
      }
      if (g && g.aftermath && typeof g.aftermath.disturbArea === 'function') {
        g.aftermath.disturbArea(x, z, R * 1.1, 6.0);
      }
      // Phase 10: barrel blasts can rupture nearby steam/water pipes & react Combat World objects.
      if (g && g.combatWorld && typeof g.combatWorld.onExplosion === 'function') {
        g.combatWorld.onExplosion(x, y || 0, z, R, BARREL_CONFIG.maxCreepDmg, 'b' + prop.id);
      }
    }

    // Resolve player cylinder against intact solid props (destroyed props immediately stop blocking!)
    resolvePlayerCollision(player) {
      if (!player || player.hp <= 0 || player.onZipline || player.onLadder || (player.y || 0) > 1.2) return;
      const prRad = 0.52;
      const nearby = this.queryRadius(player.x, player.z, 2.2);
      for (let i = 0; i < nearby.length; i++) {
        const pr = nearby[i];
        if (!pr.blocksMovement || pr.state === 'destroyed') continue;
        const minD = pr.radius + prRad;
        const dx = player.x - pr.x, dz = player.z - pr.z;
        const d = Math.hypot(dx, dz);
        if (d < minD && d > 1e-4) {
          const push = minD - d;
          const nx = dx / d, nz = dz / d;
          player.x = Math.max(-11.2, Math.min(11.2, player.x + nx * push));
          player.z = Math.max(-88, Math.min(76, player.z + nz * push));
          const vn = (player.vx || 0) * nx + (player.vz || 0) * nz;
          if (vn < 0) {
            player.vx -= vn * nx;
            player.vz -= vn * nz;
          }
        }
      }
    }

    update(dt) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;
      const vfx = this.manager && this.manager.vfx;

      for (let i = 0; i < this.props.length; i++) {
        const pr = this.props[i];
        if (pr.hitFlash > 0) pr.hitFlash = Math.max(0, pr.hitFlash - dt * 5.0);

        if (pr.kind === 'barrel') {
          if (pr.state === 'damaged') {
            pr.sparkTimer -= dt;
            if (pr.sparkTimer <= 0) {
              pr.sparkTimer = 0.24 + Math.random() * 0.22;
              if (vfx) {
                vfx.spawnSmoke(pr.x, pr.y + 0.58, pr.z, 1, { size0: 0.22, size1: 0.78, alpha: 0.34, maxAge: 1.1 });
                if (Math.random() < 0.65) vfx.spawnSparks(pr.x, pr.y + 0.55, pr.z, [0, 1, 0], 2);
              }
            }
          } else if (pr.state === 'burning' && !pr.exploded) {
            pr.fuseTimer -= dt;
            pr.sparkTimer -= dt;
            if (pr.sparkTimer <= 0) {
              pr.sparkTimer = 0.07;
              if (vfx) {
                vfx.spawnFire(pr.x, pr.y + 0.56, pr.z, 2, 0.28);
                vfx.spawnSparks(pr.x, pr.y + 0.58, pr.z, [0, 1, 0], 3);
              }
            }
            if (pr.fuseTimer <= 0) this._detonateBarrel(pr);
          }
        } else if (pr.kind === 'streetlight') {
          if (pr.state === 'flickering') {
            pr.flickerTimer -= dt;
            if (pr.lampRef) pr.lampRef.flickerTimer = Math.max(0, pr.flickerTimer);
            pr.sparkTimer -= dt;
            if (pr.sparkTimer <= 0) {
              pr.sparkTimer = 0.14 + Math.random() * 0.12;
              if (vfx) vfx.spawnElectric(pr.x, pr.y, pr.z, 4);
            }
            if (pr.flickerTimer <= 0) this._destroyStreetLight(pr, [0, -0.3, 0]);
          } else if (pr.state === 'destroyed' && pr.sparkTimer > 0) {
            pr.sparkTimer -= dt;
            if (Math.random() < dt * 2.2 && vfx) {
              vfx.spawnElectric(pr.x, pr.y - 0.1, pr.z, 3);
            }
          }
        }
      }

      // Update temporary barrel fire patches
      for (let i = this.fires.length - 1; i >= 0; i--) {
        const f = this.fires[i];
        f.age += dt;
        if (f.age >= f.maxAge) {
          this.fires.splice(i, 1);
          continue;
        }
        f.emitTimer -= dt;
        if (f.emitTimer <= 0) {
          f.emitTimer = 0.11;
          const intensity = 1 - f.age / f.maxAge;
          if (vfx) {
            vfx.spawnFire(f.x, f.y, f.z, intensity > 0.4 ? 2 : 1, 0.55 * intensity);
            if (Math.random() < 0.55) vfx.spawnSmoke(f.x, f.y + 0.4, f.z, 1, { size0: 0.3, size1: 1.1, alpha: 0.28 * intensity, maxAge: 1.3 });
          }
        }
      }
    }

    render(r) {
      if (!r || !r.drawTRS) return;
      const camZ = r.camPos ? r.camPos[2] : 0;

      for (let i = 0; i < this.props.length; i++) {
        const pr = this.props[i];
        if (Math.abs(pr.z - camZ) > 85) continue;

        if (pr.state === 'destroyed') {
          // Subtle broken remnants on ground (non-blocking)
          if (pr.kind === 'streetlight') {
            // Damaged tilted dark metal housing
            r.drawTRS('box', [pr.x, pr.y + 0.05, pr.z], 0.4, [0.32, 0.18, 0.32], [0.12, 0.13, 0.16, 1], 0, 0.35, 0.25);
          } else if (pr.kind === 'barrel') {
            // Crushed scorched barrel rim
            r.drawTRS('cylinder', [pr.x, 0.09, pr.z], pr.rotY, [0.82, 0.14, 0.82], [0.12, 0.09, 0.09, 1], 0);
          }
          continue;
        }

        const fl = pr.hitFlash;
        const dmgRatio = 1 - pr.hp / pr.maxHp;

        if (pr.kind === 'barrel') {
          // Industrial explosive drum: weathered crimson steel + yellow-black hazard band
          const bodyCol = pr.state === 'burning'
            ? [0.95, 0.34, 0.14, 1]
            : [0.52 + fl * 0.4 + dmgRatio * 0.2, 0.14 + fl * 0.25, 0.12 + fl * 0.1, 1];
          r.drawTRS('cylinder', [pr.x, pr.y, pr.z], pr.rotY, [0.76, 1.14, 0.76], bodyCol, 0);
          // Metallic upper/lower chimes + hazard stripe
          r.drawTRS('cylinder', [pr.x, pr.y + 0.42, pr.z], pr.rotY, [0.80, 0.08, 0.80], [0.22, 0.22, 0.24, 1], 0);
          r.drawTRS('cylinder', [pr.x, pr.y - 0.42, pr.z], pr.rotY, [0.80, 0.08, 0.80], [0.22, 0.22, 0.24, 1], 0);
          r.drawTRS('cylinder', [pr.x, pr.y + 0.06, pr.z], pr.rotY, [0.78, 0.16, 0.78],
            pr.state === 'burning' ? [1.2, 0.72, 0.18, 1] : [0.78, 0.56, 0.14, 1], pr.state === 'burning' ? 4 : 0);
        } else if (pr.kind === 'crate') {
          const woodCol = [0.36 + fl * 0.35 - dmgRatio * 0.08, 0.23 + fl * 0.22 - dmgRatio * 0.05, 0.13 + fl * 0.1, 1];
          r.drawTRS('box', [pr.x, pr.y, pr.z], pr.rotY, [pr.hx * 2, pr.hy * 2, pr.hz * 2], woodCol, 0, dmgRatio * 0.08, 0);
          // Subtle glowing band on designated reward crates
          if (pr.reward && !pr.rewardClaimed) {
            const rc = pr.reward === 'heal' ? [0.28, 0.88, 0.52, 0.9] : [0.95, 0.76, 0.26, 0.9];
            r.drawTRS('box', [pr.x, pr.y + 0.05, pr.z], pr.rotY, [pr.hx * 2.06, 0.10, pr.hz * 2.06], rc, 4);
          }
        } else if (pr.kind === 'pallet') {
          const c = [0.34 + fl * 0.3, 0.22 + fl * 0.2, 0.13, 1];
          r.drawTRS('box', [pr.x, pr.y, pr.z], pr.rotY, [pr.hx * 2, 0.08, pr.hz * 2], c, 0);
          r.drawTRS('box', [pr.x, pr.y + 0.08, pr.z], pr.rotY, [pr.hx * 1.9, 0.06, pr.hz * 0.35], [0.28, 0.18, 0.10, 1], 0);
        } else if (pr.kind === 'bench') {
          const c = [0.28 + fl * 0.3, 0.18 + fl * 0.18, 0.11, 1];
          // Seat + backrest + iron legs
          r.drawTRS('box', [pr.x, pr.y, pr.z], pr.rotY, [0.58, 0.10, 2.05], c, 0, dmgRatio * 0.06, 0);
          r.drawTRS('box', [pr.x - Math.cos(pr.rotY) * 0.24, pr.y + 0.32, pr.z], pr.rotY, [0.09, 0.42, 2.05], c, 0, 0, 0.12);
          r.drawTRS('box', [pr.x, 0.20, pr.z - 0.85], pr.rotY, [0.50, 0.40, 0.08], [0.14, 0.15, 0.18, 1], 0);
          r.drawTRS('box', [pr.x, 0.20, pr.z + 0.85], pr.rotY, [0.50, 0.40, 0.08], [0.14, 0.15, 0.18, 1], 0);
        } else if (pr.kind === 'barricade') {
          const c = [0.38 + fl * 0.3, 0.24 + fl * 0.18, 0.13, 1];
          // Horizontal timber rails + posts
          r.drawTRS('box', [pr.x, pr.y + 0.24, pr.z], pr.rotY, [pr.hx * 2.0, 0.22, 0.16], c, 0, 0, dmgRatio * 0.1);
          r.drawTRS('box', [pr.x, pr.y - 0.12, pr.z], pr.rotY, [pr.hx * 1.95, 0.20, 0.16], [0.32, 0.20, 0.11, 1], 0);
          r.drawTRS('box', [pr.x - Math.cos(pr.rotY) * 0.85, pr.y, pr.z + Math.sin(pr.rotY) * 0.85], pr.rotY, [0.16, 1.05, 0.18], [0.22, 0.15, 0.10, 1], 0);
          r.drawTRS('box', [pr.x + Math.cos(pr.rotY) * 0.85, pr.y, pr.z - Math.sin(pr.rotY) * 0.85], pr.rotY, [0.16, 1.05, 0.18], [0.22, 0.15, 0.10, 1], 0);
        } else if (pr.kind === 'furniture') {
          const c = [0.32 + fl * 0.3, 0.19 + fl * 0.18, 0.12, 1];
          r.drawTRS('cylinder', [pr.x, pr.y + 0.34, pr.z], pr.rotY, [0.82, 0.07, 0.82], c, 0);
          r.drawTRS('cylinder', [pr.x, pr.y - 0.04, pr.z], pr.rotY, [0.12, 0.72, 0.12], [0.15, 0.15, 0.18, 1], 0);
        }
      }
    }

    _playSound(kind, pos) {
      const audio = this.game && this.game.audio;
      if (!audio) return;
      if (kind === 'explosion' && typeof audio.playThunder === 'function') {
        audio.playThunder(pos, 0.85);
      } else if (typeof audio.playPropBreak === 'function') {
        audio.playPropBreak(kind, pos);
      }
    }
  }

  V.DestructibleProps = DestructibleProps;
  V.BARREL_CONFIG = BARREL_CONFIG;
})();
