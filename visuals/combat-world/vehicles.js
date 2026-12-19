// visuals/combat-world/vehicles.js — MILESTONE G
// A small set of original 1940s vehicles near street edges (single-lane route preserved). Each is
// baked ONCE into a MeshBatch (rounded primitives: ball fenders, tube tyres, ring rims, rounded body)
// -> quality + 1 draw call. Damage stages 1..4 with a SINGLE explosion at stage 4, then a persistent
// blackened wreck. Debris/fire/smoke reuse the shared DestructionVFX/DebrisPhysics managers.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});
  const PI = Math.PI;

  const PAINT = {
    sedan: [[0.30, 0.10, 0.10], [0.12, 0.18, 0.26], [0.20, 0.22, 0.16]],
    van:   [[0.22, 0.20, 0.14], [0.26, 0.14, 0.10]],
    truck: [[0.16, 0.20, 0.16], [0.24, 0.16, 0.10]],
  };

  class Vehicles {
    constructor(o) { this.o = o; this.vehicles = []; this._r = null; }
    _mgr() { return this.o.game && this.o.game.destruction; }

    releaseMeshes() {
      for (const v of this.vehicles) {
        for (const meshes of [v.meshIntact,v.meshWreck]) {
          for (const mesh of meshes || []) this._r?.deleteBatchMesh?.(mesh);
        }
      }
      this.vehicles.length=0;
    }

    build(game) {
      this.releaseMeshes();
      const r = game && game.renderer;
      if (!r || !r.createBatchMesh) return 0;
      this._r = r;
      const ds = this.o.damageState;
      const specs = CW.config.VEHICLES;
      const detail = (CW.config.PRESETS[this.o.quality] || CW.config.PRESETS.high).vehicles.detail;
      for (let i = 0; i < specs.length; i++) {
        const sp = specs[i];
        const paint = PAINT[sp.kind][i % PAINT[sp.kind].length];
        const dims = this._dims(sp.kind);
        const obj = {
          _cwId: 'veh_' + i, _cwModule: this, type: 'vehicle', kind: sp.kind,
          x: sp.x, y: 0, z: sp.z, rotY: sp.rotY || 0, radius: dims.hl + 0.3,
          hl: dims.hl, hw: dims.hw, hp: 100, maxHp: 100, stage: 0, state: 'intact',
          exploded: false, smokeTimer: 0, fireTimer: 0, paint: paint,
          meshIntact: null, meshWreck: null,
        };
        obj.meshIntact = this._bake(r, obj, false, detail);
        obj.meshWreck = this._bake(r, obj, true, detail);
        this.vehicles.push(obj);
        ds.register(obj);
      }
      return this.vehicles.length;
    }

    _dims(kind) {
      if (kind === 'truck') return { hl: 2.6, hw: 1.05 };
      if (kind === 'van') return { hl: 2.2, hw: 1.0 };
      return { hl: 2.0, hw: 0.92 }; // sedan
    }

    // Bake one vehicle into a single mesh (local frame at x,z,rotY).
    _bake(r, obj, wreck, detail) {
      const V = window.CAVisuals;
      const b = new V.MeshBatch();
      b.setFrame(obj.x, 0, obj.z, obj.rotY);
      const paint = wreck ? [0.09, 0.08, 0.08] : obj.paint;
      const chrome = wreck ? [0.12, 0.11, 0.10] : [0.72, 0.74, 0.78];
      const glass = wreck ? [0.06, 0.06, 0.07] : [0.20, 0.30, 0.36];
      const rubber = [0.05, 0.05, 0.06];
      const trim = [0.45, 0.34, 0.14];
      const hw = obj.hw, hl = obj.hl;
      const bodyY = wreck ? 0.62 : 0.78;
      const bodyH = wreck ? 0.5 : 0.62;

      // wheels: 4 tyres (tube along X) + rims (ring)
      const wr = 0.46, wz = hl * 0.62, wxo = hw - 0.02;
      for (const sz of [-wz, wz]) {
        for (const sx of [-wxo, wxo]) {
          const half = 0.12;
          b.tube([sx - half, wreck ? 0.30 : wr, sz], [sx + half, wreck ? 0.30 : wr, sz], wr, wr, rubber, { sides: detail > 0 ? 14 : 8, m: [0.05, 0.9] });
          if (!wreck) b.ring(sx + Math.sign(sx) * (half + 0.01), wr, sz, wr * 0.55, 0.06, chrome, 'x', { segs: 12, sides: 4, m: [0.9, 0.3] });
        }
      }

      // chassis / lower body
      b.box(0, bodyY, 0, hw * 2, bodyH * 0.5, hl * 2, paint, { m: [0.25, 0.5] });
      // rounded body core (ball) for smooth silhouette
      b.ball(0, bodyY + bodyH * 0.35, 0, hw * 0.98, bodyH * 0.6, hl * 0.82, paint, { seg: detail > 0 ? 12 : 8, m: [0.25, 0.45] });

      // cabin / roof
      const cabinZ = obj.kind === 'van' ? hl * 0.15 : obj.kind === 'truck' ? hl * 0.45 : 0;
      const cabinH = obj.kind === 'van' ? 1.35 : 1.05;
      const cabinHalf = obj.kind === 'van' ? hl * 0.55 : hl * 0.42;
      if (!wreck) {
        b.box(0, bodyY + bodyH * 0.5 + cabinH * 0.5, cabinZ, hw * 1.75, cabinH, cabinHalf * 2, paint, { m: [0.25, 0.5] });
        b.ball(0, bodyY + bodyH * 0.5 + cabinH, cabinZ, hw * 0.86, 0.28, cabinHalf * 0.95, paint, { seg: 10, m: [0.25, 0.5] });
        // windows (front/rear/side glass)
        b.box(0, bodyY + bodyH * 0.5 + cabinH * 0.55, cabinZ + cabinHalf, hw * 1.5, cabinH * 0.55, 0.04, glass, { m: [0.1, 0.15] });
        b.box(0, bodyY + bodyH * 0.5 + cabinH * 0.55, cabinZ - cabinHalf, hw * 1.5, cabinH * 0.55, 0.04, glass, { m: [0.1, 0.15] });
        b.box(hw * 0.88, bodyY + bodyH * 0.5 + cabinH * 0.55, cabinZ, 0.04, cabinH * 0.5, cabinHalf * 1.6, glass, { m: [0.1, 0.15] });
        b.box(-hw * 0.88, bodyY + bodyH * 0.5 + cabinH * 0.55, cabinZ, 0.04, cabinH * 0.5, cabinHalf * 1.6, glass, { m: [0.1, 0.15] });
      } else {
        // crumpled cabin stub + broken roof edge
        b.box(0, bodyY + bodyH * 0.5 + 0.25, cabinZ, hw * 1.6, 0.5, cabinHalf * 1.5, paint, { rot: [0.12, 0, 0.05], m: [0.2, 0.7] });
      }

      // fenders: squashed balls over wheels
      for (const sz of [-wz, wz]) {
        b.ball(hw - 0.02, bodyY - 0.1, sz, 0.28, 0.34, wr + 0.16, paint, { seg: 8, m: [0.3, 0.5] });
        b.ball(-(hw - 0.02), bodyY - 0.1, sz, 0.28, 0.34, wr + 0.16, paint, { seg: 8, m: [0.3, 0.5] });
      }
      // bumpers (front & back) + headlights
      b.box(0, bodyY - 0.16, hl + 0.02, hw * 1.9, 0.12, 0.1, chrome, { m: [0.9, 0.3] });
      b.box(0, bodyY - 0.16, -hl - 0.02, hw * 1.9, 0.12, 0.1, chrome, { m: [0.9, 0.3] });
      if (!wreck) {
        for (const sx of [-hw * 0.7, hw * 0.7]) {
          b.ball(sx, bodyY + 0.08, hl - 0.02, 0.13, 0.13, 0.10, [1.0, 0.9, 0.6], { seg: 8, g: 1.2, m: [0.2, 0.2] });
        }
        // chrome side trim + brass luggage rack hint
        b.box(0, bodyY + 0.06, 0, hw * 2.02, 0.04, hl * 1.6, chrome, { m: [0.9, 0.3] });
      } else {
        // burnt-out, blackened shell accents
        b.box(0, bodyY + 0.1, 0, hw * 1.9, 0.06, hl * 1.5, [0.03, 0.03, 0.03], { m: [0.1, 0.9] });
      }
      // truck flatbed
      if (obj.kind === 'truck') {
        const bedZ = -hl * 0.35;
        for (const sx of [-hw * 0.9, hw * 0.9]) for (const sz of [-0.5, 0.5]) b.box(sx, bodyY + 0.35, bedZ + sz, 0.08, 0.7, 0.08, [0.12, 0.12, 0.14], { m: [0.4, 0.6] });
        if (!wreck) b.box(0, bodyY + 0.7, bedZ, hw * 1.9, 0.08, hl * 0.9, [0.2, 0.16, 0.12], { m: [0.1, 0.8] });
      }

      return b.finish(r);
    }

    _stageFor(ratio) {
      if (ratio <= 0) return 4;
      if (ratio <= 0.30) return 3;
      if (ratio <= 0.60) return 2;
      if (ratio <= 0.85) return 1;
      return 0;
    }

    damage(obj, amount, point, dir, source, eventId) {
      if (!obj || obj.stage >= 4) return false;
      const now = this.o.time;
      if (!this.o.damageState.allow(obj, eventId, now)) return false;
      if (!this.o.damageState.isSpawnSafe(obj.x, obj.z)) return false;
      obj.hp -= (amount || 20);
      const ratio = Math.max(0, obj.hp) / obj.maxHp;
      const stage = this._stageFor(ratio);
      const mgr = this._mgr();
      if (stage > obj.stage) {
        obj.stage = stage; obj.state = stage >= 4 ? 'destroyed' : 'damaged';
        if (stage === 2 && mgr && mgr.vfx) { mgr.vfx.spawnSparks(obj.x, obj.y + 1, obj.z, [0, 0.5, 0], 6, [1.0, 0.8, 0.4]); if (mgr.debris) mgr.debris.spawnBurst('glass', obj.x, obj.y + 1.1, obj.z, [0, 0.2, 0], 6, { color: [0.7, 0.85, 0.95], scale: 0.1 }); obj.smokeTimer = 0.6; }
        if (stage === 3 && mgr && mgr.vfx) { mgr.vfx.spawnSmoke(obj.x, obj.y + 1.2, obj.z, 6, { size0: 0.3, size1: 1.4, alpha: 0.4, maxAge: 2.0 }); obj.fireTimer = 0.3; this.o.playSound('impact', [obj.x, obj.y + 1, obj.z]); }
        if (stage === 4) { this._explode(obj); return true; }
      }
      return false;
    }

    _explode(obj) {
      if (obj.exploded) return;         // NEVER explode twice
      obj.exploded = true;
      obj.stage = 4; obj.state = 'destroyed'; obj._cwDestroyed = true;
      if (this.o.damageState) this.o.damageState.markDestroyed(obj);
      const mgr = this._mgr();
      const x = obj.x, y = 0.8, z = obj.z;
      if (mgr && mgr.vfx) {
        mgr.vfx.spawnFire(x, y, z, 14, 1.1);
        mgr.vfx.spawnSmoke(x, y + 0.4, z, 12, { size0: 0.6, size1: 2.4, rise: 1.8, spread: 2.0, alpha: 0.5, maxAge: 2.6 });
        mgr.vfx.spawnSparks(x, y + 0.3, z, [0, 0.9, 0], 18, [1.0, 0.65, 0.2]);
      }
      if (CW.VFXMaterial) {
        CW.VFXMaterial.burst(this.o, 'metal', x, y, z, [0, 0.8, 0], { count: 14, scale: 0.24, speed: 7.0, spread: 4.0 });
        CW.VFXMaterial.burst(this.o, 'glass', x, y + 0.6, z, [0, 0.6, 0], { count: 10, scale: 0.12, speed: 5.0 });
      } else if (mgr && mgr.debris) {
        mgr.debris.spawnBurst('metal', x, y, z, [0, 0.8, 0], 14, { color: [0.2, 0.12, 0.08], scale: 0.24, speed: 7.0, spread: 4.0 });
        mgr.debris.spawnBurst('glass', x, y + 0.6, z, [0, 0.6, 0], 10, { color: [0.7, 0.85, 0.95], scale: 0.12, speed: 5.0 });
      }
      if (mgr && mgr.decals && mgr.decals.addScorch) mgr.decals.addScorch(x, 0.02, z, 2.0);
      this.o.playSound('explosion', [x, y, z]);
      // radial gameplay damage with LOS, team rules, spawn safety (enemy creeps + player + guardian)
      const g = this.o.game;
      if (g && !g.menuMode) {
        const R = 5.5;
        if (Array.isArray(g.creeps)) for (const c of g.creeps) {
          if (c.hp <= 0) continue; const d = Math.hypot(c.x - x, c.z - z); if (d > R) continue;
          if (!this.o.damageState.isSpawnSafe(c.x, c.z)) continue;
          const dmg = Math.round(70 * (1 - d / R * 0.7));
          if (c.team === -1 && g.damageCreep) g.damageCreep(c, dmg, true, '💥'); else c.hp -= Math.round(dmg * 0.35);
        }
        if (g.player && g.player.hp > 0) {
          const pd = Math.hypot(g.player.x - x, g.player.z - z);
          if (pd < R && this.o.damageState.isSpawnSafe(g.player.x, g.player.z)) {
            const selfDmg = Math.round(20 * (1 - pd / R * 0.75));
            g.player.hp = Math.max(1, g.player.hp - selfDmg);
          }
        }
      }
      obj.fireTimer = 2.5; // brief burning wreck smolder
    }

    onExplosion(x, y, z, radius, force, eventId) {
      const near = this.o.damageState.queryNear(x, z, radius);
      for (let i = 0; i < near.length; i++) {
        const v = near[i];
        if (v.type !== 'vehicle' || v.stage >= 4) continue;
        if (Math.hypot(v.x - x, v.z - z) > radius + v.radius) continue;
        this.damage(v, 50, [v.x, 1, v.z], [v.x - x, 0.3, v.z - z], 'ability', eventId);
      }
    }

    raycast(ray, maxT) {
      let best = null, bestT = maxT;
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (v.stage >= 4) continue; // wreck not a bullet target (walk-through)
        // use a generous AABB sized to the vehicle footprint
        const c = Math.cos(v.rotY), s = Math.sin(v.rotY);
        const hx = Math.abs(c) * v.hw + Math.abs(s) * v.hl + 0.1;
        const hz = Math.abs(s) * v.hw + Math.abs(c) * v.hl + 0.1;
        const minX = v.x - hx, maxX = v.x + hx, minY = 0.2, maxY = 1.9, minZ = v.z - hz, maxZ = v.z + hz;
        let tmin = 0.3, tmax = bestT;
        const slab = (o, d, mn, mx) => { if (Math.abs(d) < 1e-6) return (o < mn || o > mx) ? null : [tmin, tmax]; let t1 = (mn - o) / d, t2 = (mx - o) / d; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } return [t1, t2]; };
        const sx = slab(ray.ox, ray.dx, minX, maxX); if (!sx) continue; tmin = Math.max(tmin, sx[0]); tmax = Math.min(tmax, sx[1]);
        const sy = slab(ray.oy, ray.dy, minY, maxY); if (!sy) continue; tmin = Math.max(tmin, sy[0]); tmax = Math.min(tmax, sy[1]);
        const sz = slab(ray.oz, ray.dz, minZ, maxZ); if (!sz) continue; tmin = Math.max(tmin, sz[0]); tmax = Math.min(tmax, sz[1]);
        if (tmin > tmax) continue;
        if (tmin > 0.3 && tmin < bestT) { bestT = tmin; best = { kind: 'vehicle', obj: v, t: tmin, point: [ray.ox + ray.dx * tmin, ray.oy + ray.dy * tmin, ray.oz + ray.dz * tmin], normal: [0, 1, 0] }; }
      }
      return best;
    }

    // Thin collision resolve (same pattern as destruction.resolvePlayerCollision). Intact vehicles
    // block; wrecks do not. Vehicles sit at street edges (|x|~10.5) so the lane stays open.
    resolvePlayerCollision(player) {
      if (!player || player.hp <= 0 || player.onZipline || player.onLadder || (player.y || 0) > 1.2) return;
      const prRad = 0.55;
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (v.stage >= 4) continue;
        const minD = v.hw + prRad;
        const dx = player.x - v.x, dz = player.z - v.z;
        const d = Math.hypot(dx, dz);
        if (d < minD && d > 1e-4) {
          const push = minD - d, nx = dx / d, nz = dz / d;
          player.x = Math.max(-11.2, Math.min(11.2, player.x + nx * push));
          player.z = Math.max(-88, Math.min(76, player.z + nz * push));
        }
      }
    }

    update(dt) {
      const mgr = this._mgr();
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (v.stage === 3 && !v.exploded) {
          v.fireTimer -= dt; v.smokeTimer -= dt;
          if (v.fireTimer <= 0 && mgr && mgr.vfx) { v.fireTimer = 0.18; mgr.vfx.spawnFire(v.x, v.y + 0.8, v.z, 2, 0.4); if (Math.random() < 0.6) mgr.vfx.spawnSmoke(v.x, v.y + 1.1, v.z, 1, { size0: 0.3, size1: 1.1, alpha: 0.3, maxAge: 1.4 }); }
        } else if (v.stage >= 4 && v.fireTimer > 0) {
          v.fireTimer -= dt;
          if (mgr && mgr.vfx && Math.random() < dt * 6) mgr.vfx.spawnSmoke(v.x, v.y + 0.7, v.z, 1, { size0: 0.3, size1: 1.2, alpha: 0.25, maxAge: 1.6 });
        } else if (v.stage === 2 && v.smokeTimer > 0) {
          v.smokeTimer -= dt;
          if (mgr && mgr.vfx && Math.random() < dt * 4) mgr.vfx.spawnSmoke(v.x, v.y + 1.0, v.z, 1, { size0: 0.25, size1: 0.9, alpha: 0.22, maxAge: 1.2 });
        }
      }
    }

    injectLights(r) {
      // stage-3/4 fires shed warm light briefly (bounded: only nearest vehicles)
      const camZ = r.camPos ? r.camPos[2] : 0;
      let budget = 1;
      for (let i = 0; i < this.vehicles.length && budget > 0; i++) {
        const v = this.vehicles[i];
        if (v.fireTimer > 0 && Math.abs(v.z - camZ) < 60) {
          const f = 0.7 + 0.3 * Math.sin(this.o.time * 22 + v.x);
          r.addPointLight(v.x, 1.2, v.z, 10.0, 1.0 * f, 0.5 * f, 0.16 * f); budget--;
        }
      }
    }

    render(r) {
      const cfg = CW.config.PRESETS[this.o.quality].vehicles;
      const camZ = r.camPos ? r.camPos[2] : 0;
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (Math.abs(v.z - camZ) > cfg.drawRadius) continue;
        const meshes = (v.stage >= 4) ? v.meshWreck : v.meshIntact;
        if (meshes) for (let k = 0; k < meshes.length; k++) r.drawBatchMesh(meshes[k], null, null);
      }
    }

    reset() {
      for (const v of this.vehicles) { v.hp = v.maxHp; v.stage = 0; v.state = 'intact'; v.exploded = false; v.smokeTimer = 0; v.fireTimer = 0; v._cwDestroyed = false; }
    }
  }

  CW.Vehicles = Vehicles;
})();
