// visuals/combat-aftermath.js — Living Combat Decals, Puddle Soul Reflections & Destructible Street Props
// Zero external dependencies; uses engine3d.js drawTRS/drawBeam primitives with strict object pooling
// so intense firefights leave persistent scorched rings, lightning scars, bullet holes, blood-gold splashes,
// shattering crates, fluttering 1949 newspapers, and sparking broken streetlamps at full FPS.
(function () {
  'use strict';

  const MAX_DECALS = 96;
  const MAX_DEBRIS = 90;
  const MAX_SPARKS = 80;
  const MAX_PAPERS = 26;

  class CombatAftermath {
    constructor(game) {
      this.game = game;
      this.time = 0;

      // Ring-buffer pool for persistent decals (pyro rings, lightning chars, bullet marks, blood-gold splashes)
      this.decals = [];
      this._decalCursor = 0;

      // Physical tumbling debris (wood planks, glass shards, stone chips)
      this.debris = [];
      this._debrisCursor = 0;

      // Electric & ember sparks (from broken streetlamps and hot scorch rings)
      this.sparks = [];
      this._sparkCursor = 0;

      // Destructible wooden crates along the avenue
      this.crates = [];

      // Interactive loose 1949 newspapers that fly up from dashes, gunshots, and blasts
      this.papers = [];

      this._initPools();
      this.reset();
    }

    _initPools() {
      for (let i = 0; i < MAX_DECALS; i++) {
        this.decals.push({
          active: false,
          kind: 'pyro',
          x: 0, y: 0.022, z: 0,
          nx: 0, ny: 1, nz: 0,
          rotY: 0,
          radius: 1.0,
          age: 0,
          maxAge: 20,
          seed: i * 1.37,
          r: 1, g: 0.5, b: 0.2,
        });
      }
      for (let i = 0; i < MAX_DEBRIS; i++) {
        this.debris.push({
          active: false,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          rx: 0, ry: 0, rz: 0,
          vrx: 0, vry: 0, vrz: 0,
          sx: 0.4, sy: 0.08, sz: 0.16,
          col: [0.35, 0.22, 0.12],
          matType: 0,
          age: 0,
          maxAge: 3.5,
        });
      }
      for (let i = 0; i < MAX_SPARKS; i++) {
        this.sparks.push({
          active: false,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          col: [0.65, 0.9, 1.8],
          size: 0.08,
          age: 0,
          maxAge: 0.65,
        });
      }
    }

    reset() {
      this.time = 0;
      for (const d of this.decals) d.active = false;
      for (const p of this.debris) p.active = false;
      for (const s of this.sparks) s.active = false;

      // Reset streetlamp broken state
      if (this.game && this.game.streetLamps) {
        for (const sl of this.game.streetLamps) {
          sl.broken = false;
          sl.sparkTimer = 0;
          sl.sparkFlash = 0;
        }
      }

      this._spawnCrates();
      this._spawnNewspapers();
    }

    _spawnCrates() {
      this.crates = [];
      // Place 18 destructible crate clusters along curbs and near cover pillars
      const placements = [
        [-9.6, -54], [9.8, -50], [-10.2, -36], [9.5, -32],
        [-8.8, -18], [9.2, -16], [-10.0, -4], [10.1, 2],
        [-9.4, 14], [9.4, 18], [-10.2, 28], [9.8, 32],
        [-9.0, 44], [9.6, 46], [-10.0, 56], [10.0, 58],
        [-6.6, -24], [6.8, 22],
      ];
      for (let i = 0; i < placements.length; i++) {
        const [bx, bz] = placements[i];
        const rot = ((i * 73) % 100) * 0.01 - 0.5;
        this.crates.push({
          id: i,
          x: bx,
          y: 0.45,
          z: bz,
          size: 0.9,
          rotY: rot,
          hp: 28,
          maxHp: 28,
          alive: true,
          hitFlash: 0,
          hasTop: (i % 3 !== 0),
        });
      }
    }

    _spawnNewspapers() {
      this.papers = [];
      for (let i = 0; i < MAX_PAPERS; i++) {
        const side = (i % 2 === 0 ? -1 : 1);
        const onSidewalk = (i % 3 === 0);
        const x = onSidewalk ? side * (11.8 + (i % 4) * 0.35) : ((i * 37) % 19) - 9.5;
        const z = -72 + i * 5.6 + ((i * 19) % 5) - 2.5;
        const restY = onSidewalk ? 0.345 : 0.026;
        this.papers.push({
          x, y: restY, z,
          restY,
          vx: 0, vy: 0, vz: 0,
          rx: 0, ry: (i * 1.17) % (Math.PI * 2), rz: 0,
          vrx: 0, vry: 0, vrz: 0,
          airborne: false,
          flutterPhase: i * 0.9,
          shade: 0.72 + (i % 4) * 0.05,
        });
      }
    }

    // -------------------------------------------------------------------------
    // DECAL SPAWNERS
    // -------------------------------------------------------------------------
    _allocDecal() {
      const d = this.decals[this._decalCursor];
      this._decalCursor = (this._decalCursor + 1) % MAX_DECALS;
      d.active = true;
      d.age = 0;
      return d;
    }

    addPyroScorch(x, z, radius = 2.6) {
      const d = this._allocDecal();
      this.game.road?.stain(x,z,radius);
      d.kind = 'pyro';
      d.x = x; d.y = 0.022; d.z = z;
      d.nx = 0; d.ny = 1; d.nz = 0;
      d.rotY = Math.random() * Math.PI * 2;
      d.radius = radius;
      d.maxAge = 24.0;
      d.r = 1.65; d.g = 0.52; d.b = 0.12;
      // Scatter embers around the scorched ring
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        const dist = radius * (0.4 + Math.random() * 0.6);
        this.spawnSpark(
          x + Math.cos(a) * dist, 0.12, z + Math.sin(a) * dist,
          (Math.random() - 0.5) * 1.8, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 1.8,
          [1.8, 0.65, 0.18], 0.08, 0.7 + Math.random() * 0.5
        );
      }
      this.disturbArea(x, z, radius * 2.4, 5.8);
    }

    addLightningChar(x, z, radius = 1.65) {
      const d = this._allocDecal();
      this.game.road?.stain(x,z,radius);
      d.kind = 'lightning';
      d.x = x; d.y = 0.024; d.z = z;
      d.nx = 0; d.ny = 1; d.nz = 0;
      d.rotY = Math.random() * Math.PI * 2;
      d.radius = radius;
      d.maxAge = 18.0;
      d.r = 0.72; d.g = 0.45; d.b = 1.55;
      for (let i = 0; i < 5; i++) {
        this.spawnSpark(
          x + (Math.random() - 0.5) * 0.6, 0.15, z + (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 3.5, 2.0 + Math.random() * 3.0, (Math.random() - 0.5) * 3.5,
          [0.85, 0.62, 1.8], 0.07, 0.45 + Math.random() * 0.35
        );
      }
      this.disturbArea(x, z, radius * 2.5, 4.5);
    }

    addBulletMark(point, normal, surfaceKind = 'pillar') {
      const d = this._allocDecal();
      d.kind = surfaceKind === 'ground' ? 'bullet_ground' : 'bullet_wall';
      const offset = 0.035;
      d.x = point[0] + normal[0] * offset;
      d.y = point[1] + normal[1] * offset;
      d.z = point[2] + normal[2] * offset;
      d.nx = normal[0]; d.ny = normal[1]; d.nz = normal[2];
      d.rotY = Math.atan2(normal[0], normal[2]);
      d.radius = surfaceKind === 'ground' ? 0.24 : 0.20;
      d.maxAge = 26.0;
      d.r = 1.5; d.g = 0.78; d.b = 0.25;

      // Stone/brick impact sparks
      for (let i = 0; i < 4; i++) {
        this.spawnSpark(
          d.x, d.y, d.z,
          normal[0] * (1.8 + Math.random() * 2.2) + (Math.random() - 0.5) * 2.0,
          normal[1] * 1.5 + 0.8 + Math.random() * 1.8,
          normal[2] * (1.8 + Math.random() * 2.2) + (Math.random() - 0.5) * 2.0,
          [1.6, 1.05, 0.42], 0.055, 0.28 + Math.random() * 0.22
        );
      }

    }

    addBloodGoldSplash(x, z, isGoldHeavy = false, scale = 1.0) {
      const d = this._allocDecal();
      d.kind = 'blood_gold';
      d.x = x; d.y = 0.023; d.z = z;
      d.nx = 0; d.ny = 1; d.nz = 0;
      d.rotY = Math.random() * Math.PI * 2;
      d.radius = (0.72 + Math.random() * 0.55) * scale;
      d.maxAge = 28.0;
      if (isGoldHeavy) {
        // Soul-rich golden-amber occult splash reflecting in wet asphalt
        d.r = 1.25; d.g = 0.78; d.b = 0.18;
      } else {
        // Deep noir crimson with golden rim
        d.r = 0.78; d.g = 0.12; d.b = 0.10;
      }
    }

    // -------------------------------------------------------------------------
    // DEBRIS & SPARK SPAWNERS
    // -------------------------------------------------------------------------
    spawnDebris(x, y, z, vx, vy, vz, size, col, matType = 0, maxAge = 3.2) {
      const p = this.debris[this._debrisCursor];
      this._debrisCursor = (this._debrisCursor + 1) % MAX_DEBRIS;
      p.active = true;
      p.x = x; p.y = y; p.z = z;
      p.vx = vx; p.vy = vy; p.vz = vz;
      p.rx = Math.random() * 6.28;
      p.ry = Math.random() * 6.28;
      p.rz = Math.random() * 6.28;
      p.vrx = (Math.random() - 0.5) * 12;
      p.vry = (Math.random() - 0.5) * 12;
      p.vrz = (Math.random() - 0.5) * 12;
      p.sx = size[0]; p.sy = size[1]; p.sz = size[2];
      p.col = col;
      p.matType = matType;
      p.age = 0;
      p.maxAge = maxAge;
    }

    spawnSpark(x, y, z, vx, vy, vz, col, size = 0.07, maxAge = 0.55) {
      const s = this.sparks[this._sparkCursor];
      this._sparkCursor = (this._sparkCursor + 1) % MAX_SPARKS;
      s.active = true;
      s.x = x; s.y = y; s.z = z;
      s.vx = vx; s.vy = vy; s.vz = vz;
      s.col = col;
      s.size = size;
      s.age = 0;
      s.maxAge = maxAge;
    }

    // -------------------------------------------------------------------------
    // DESTRUCTIBLES & RAYCASTING
    // -------------------------------------------------------------------------
    raycastEnvironment(ray, maxT) {
      let bestT = maxT;
      let hit = null;

      // 1. Destructible wooden crates (sphere approx)
      for (const c of this.crates) {
        if (!c.alive) continue;
        const cy = c.hasTop ? 0.85 : 0.45;
        const rad = c.hasTop ? 0.92 : 0.68;
        const t = window.DeadlockGame.raySphere(ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz, c.x, cy, c.z, rad);
        if (t !== null && t < bestT) {
          bestT = t;
          const pt = [ray.ox + ray.dx * t, ray.oy + ray.dy * t, ray.oz + ray.dz * t];
          hit = { kind: 'crate', t, obj: c, point: pt, normal: [-ray.dx, 0.2, -ray.dz] };
        }
      }

      // 2. Streetlamp glass lanterns (shootable!)
      if (this.game && this.game.streetLamps) {
        for (const sl of this.game.streetLamps) {
          if (sl.broken) continue;
          const t = window.DeadlockGame.raySphere(ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz, sl.x, 5.15, sl.z, 0.85);
          if (t !== null && t < bestT) {
            bestT = t;
            const pt = [ray.ox + ray.dx * t, ray.oy + ray.dy * t, ray.oz + ray.dz * t];
            hit = { kind: 'lamp', t, obj: sl, point: pt, normal: [-ray.dx, -0.3, -ray.dz] };
          }
        }
      }

      // 3. Stone Cover Pillars (cylinder hit -> persistent bullet holes!)
      if (this.game && this.game.pillars) {
        for (const pil of this.game.pillars) {
          const rx = ray.ox - pil.x;
          const rz = ray.oz - pil.z;
          const a = ray.dx * ray.dx + ray.dz * ray.dz;
          if (a < 1e-6) continue;
          const b = 2 * (rx * ray.dx + rz * ray.dz);
          const rad = pil.r * 0.94;
          const c = rx * rx + rz * rz - rad * rad;
          const disc = b * b - 4 * a * c;
          if (disc < 0) continue;
          const t = (-b - Math.sqrt(disc)) / (2 * a);
          if (t > 0.2 && t < bestT) {
            const hy = ray.oy + ray.dy * t;
            if (hy >= 0.05 && hy <= pil.h + 0.4) {
              bestT = t;
              const hx = ray.ox + ray.dx * t;
              const hz = ray.oz + ray.dz * t;
              const nx = hx - pil.x;
              const nz = hz - pil.z;
              const nl = Math.hypot(nx, nz) || 1;
              hit = { kind: 'pillar', t, obj: pil, point: [hx, hy, hz], normal: [nx / nl, 0, nz / nl] };
            }
          }
        }
      }

      // 4. Side Tenement Brick Walls (x = ±14.0)
      if (Math.abs(ray.dx) > 1e-4) {
        const wallX = ray.dx > 0 ? 14.0 : -14.0;
        const t = (wallX - ray.ox) / ray.dx;
        if (t > 0.5 && t < bestT) {
          const hy = ray.oy + ray.dy * t;
          const hz = ray.oz + ray.dz * t;
          if (!window.CAVisuals?.Quarters?.at(wallX,hz) && hy >= 0.3 && hy <= 16.0 && hz >= -92 && hz <= 92) {
            bestT = t;
            hit = { kind: 'wall', t, obj: null, point: [wallX, hy, hz], normal: [ray.dx > 0 ? -1 : 1, 0, 0] };
          }
        }
      }

      const lifts=window.CAVisuals?.Lifts;
      if(lifts && ray.dy<-.001){
        const t=(lifts.height-ray.oy)/ray.dy;
        const x=ray.ox+t*ray.dx,z=ray.oz+t*ray.dz;
        if(t>.05 && t<bestT && lifts.floor(x,z,lifts.height)){
          bestT=t;hit={kind:'wall',t,obj:null,point:[x,lifts.height,z],normal:[0,1,0]};
        }
      }
      const quarterHit=window.CAVisuals?.Quarters?.wallHit(ray,bestT);
      if(quarterHit){hit=quarterHit;bestT=hit.t;}

      // 5. Wet Asphalt Ground Plane (y = 0)
      if (ray.dy < -0.01) {
        const t = -ray.oy / ray.dy;
        if (t > 0.5 && t < bestT) {
          const hx = ray.ox + ray.dx * t;
          const hz = ray.oz + ray.dz * t;
          if ((Math.abs(hx) <= 13.5 || window.CAVisuals?.Quarters?.at(hx,hz)) && Math.abs(hz) <= 95) {
            bestT = t;
            hit = { kind: 'ground', t, obj: null, point: [hx, 0.0, hz], normal: [0, 1, 0] };
          }
        }
      }

      return hit;
    }

    damageCrate(crate, dmg, blastCenter = null) {
      if (!crate || !crate.alive) return;
      crate.hp -= dmg;
      crate.hitFlash = 0.14;
      if (crate.hp <= 0) {
        crate.alive = false;
        const cx = crate.x, cz = crate.z;
        const count = crate.hasTop ? 14 : 10;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
          let dirX = Math.cos(ang), dirZ = Math.sin(ang);
          if (blastCenter) {
            const bx = cx - blastCenter[0], bz = cz - blastCenter[1];
            const bl = Math.hypot(bx, bz) || 1;
            dirX = dirX * 0.55 + (bx / bl) * 0.85;
            dirZ = dirZ * 0.55 + (bz / bl) * 0.85;
          }
          const spd = 2.6 + Math.random() * 4.2;
          const isBand = i % 4 === 0;
          this.spawnDebris(
            cx + (Math.random() - 0.5) * 0.5,
            0.35 + Math.random() * (crate.hasTop ? 1.0 : 0.5),
            cz + (Math.random() - 0.5) * 0.5,
            dirX * spd,
            2.8 + Math.random() * 4.0,
            dirZ * spd,
            isBand ? [0.55, 0.06, 0.08] : [0.46 + Math.random() * 0.25, 0.07, 0.16],
            isBand ? [0.14, 0.12, 0.12] : [0.34 + Math.random() * 0.1, 0.22, 0.12],
            0,
            3.6 + Math.random() * 1.4
          );
        }
        // Wood dust & brass splinter sparks
        for (let i = 0; i < 6; i++) {
          this.spawnSpark(
            cx, 0.6, cz,
            (Math.random() - 0.5) * 3.5, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3.5,
            [1.1, 0.78, 0.35], 0.065, 0.45
          );
        }
        this.disturbArea(cx, cz, 5.0, 4.0);
        if (this.game && this.game.audio && typeof this.game.audio.playPropBreak === 'function') {
          this.game.audio.playPropBreak('wood', [cx, 0.6, cz]);
        }
      } else {
        // Wood chip hit feedback
        for (let i = 0; i < 3; i++) {
          this.spawnDebris(
            crate.x, 0.55, crate.z,
            (Math.random() - 0.5) * 3.0, 1.8 + Math.random() * 1.8, (Math.random() - 0.5) * 3.0,
            [0.24, 0.05, 0.09], [0.38, 0.24, 0.13], 0, 1.8
          );
        }
        if (this.game && this.game.audio && typeof this.game.audio.playPropBreak === 'function') {
          this.game.audio.playPropBreak('impact', [crate.x, 0.6, crate.z]);
        }
      }
    }

    breakLamp(sl) {
      if (!sl || sl.broken) return;
      sl.broken = true;
      sl.sparkTimer = 0.25;
      sl.sparkFlash = 1.0;

      // Rain of glowing glass shards & electric blue-gold sparks
      for (let i = 0; i < 9; i++) {
        this.spawnDebris(
          sl.x + (Math.random() - 0.5) * 0.4,
          5.05 + (Math.random() - 0.5) * 0.3,
          sl.z + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 3.2,
          0.6 + Math.random() * 1.8,
          (Math.random() - 0.5) * 3.2,
          [0.14, 0.04, 0.14],
          [0.95, 0.85, 0.55],
          4,
          2.4
        );
      }
      for (let i = 0; i < 16; i++) {
        this.spawnSpark(
          sl.x, 5.15, sl.z,
          (Math.random() - 0.5) * 5.2,
          0.4 + Math.random() * 2.6,
          (Math.random() - 0.5) * 5.2,
          i % 2 === 0 ? [0.65, 1.15, 2.0] : [1.8, 1.25, 0.45],
          0.085,
          0.55 + Math.random() * 0.45
        );
      }
      if (this.game && this.game.audio && typeof this.game.audio.playPropBreak === 'function') {
        this.game.audio.playPropBreak('glass', [sl.x, 5.15, sl.z]);
      }
      if (this.game && typeof this.game.addFloatingText === 'function') {
        this.game.addFloatingText(sl.x, 5.6, sl.z, '⚡ ФОНАРЬ РАЗБИТ', '#8ad8ff', 1.1);
      }
    }

    // Blast shockwave (from Q, R, aerial slam, guardian explosion)
    triggerBlast(x, z, radius, dmg = 40) {
      this.disturbArea(x, z, radius * 1.9, 6.5);
      for (const c of this.crates) {
        if (!c.alive) continue;
        if (Math.hypot(c.x - x, c.z - z) <= radius + 1.2) {
          this.damageCrate(c, dmg, [x, z]);
        }
      }
      if (this.game && this.game.streetLamps) {
        for (const sl of this.game.streetLamps) {
          if (sl.broken) continue;
          if (Math.hypot(sl.x - x, sl.z - z) <= radius + 1.5) {
            this.breakLamp(sl);
          }
        }
      }
    }

    // Disturb loose street newspapers (bullet fly-by, player dash/slide, blasts)
    disturbArea(x, z, radius, force = 4.2) {
      for (const p of this.papers) {
        const dx = p.x - x;
        const dz = p.z - z;
        const dist = Math.hypot(dx, dz);
        if (dist < radius) {
          const factor = (1 - dist / radius) * force;
          const nx = dist > 0.05 ? dx / dist : (Math.random() - 0.5);
          const nz = dist > 0.05 ? dz / dist : (Math.random() - 0.5);
          p.vx += nx * factor * 0.85 + (Math.random() - 0.5) * 1.4;
          p.vy = Math.max(p.vy, 1.6 + factor * 0.55 + Math.random() * 1.2);
          p.vz += nz * factor * 0.85 + (Math.random() - 0.5) * 1.4;
          p.vrx = (Math.random() - 0.5) * 7.5;
          p.vry = (Math.random() - 0.5) * 6.5;
          p.vrz = (Math.random() - 0.5) * 7.5;
          p.airborne = true;
        }
      }
    }

    // -------------------------------------------------------------------------
    // UPDATE LOOP
    // -------------------------------------------------------------------------
    update(dt) {
      this.time += dt;

      // 1. Update decals & emit hot embers from fresh pyro scorch rings
      for (const d of this.decals) {
        if (!d.active) continue;
        d.age += dt;
        if (d.age >= d.maxAge) {
          d.active = false;
          continue;
        }
        if (d.kind === 'pyro' && d.age < 7.0 && Math.random() < dt * 2.4) {
          const a = Math.random() * Math.PI * 2;
          const rad = d.radius * (0.3 + Math.random() * 0.65);
          this.spawnSpark(
            d.x + Math.cos(a) * rad, 0.08, d.z + Math.sin(a) * rad,
            (Math.random() - 0.5) * 0.5, 0.85 + Math.random() * 1.1, (Math.random() - 0.5) * 0.5,
            [1.6, 0.55, 0.14], 0.055, 0.65
          );
        }
      }

      // 2. Update crate hit flashes
      for (const c of this.crates) {
        if (c.alive && c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt);
      }

      // 3. Broken streetlamps periodically sputter electric sparks
      if (this.game && this.game.streetLamps) {
        const px = this.game.player ? this.game.player.x : 0;
        const pz = this.game.player ? this.game.player.z : 0;
        for (const sl of this.game.streetLamps) {
          if (!sl.broken) continue;
          if (sl.sparkFlash > 0) sl.sparkFlash = Math.max(0, sl.sparkFlash - dt * 6.5);
          sl.sparkTimer -= dt;
          if (sl.sparkTimer <= 0) {
            sl.sparkTimer = 0.85 + Math.random() * 2.4;
            if (Math.hypot(sl.x - px, sl.z - pz) < 62) {
              sl.sparkFlash = 0.85;
              const n = 4 + Math.floor(Math.random() * 4);
              for (let i = 0; i < n; i++) {
                this.spawnSpark(
                  sl.x + (Math.random() - 0.5) * 0.25,
                  5.05,
                  sl.z + (Math.random() - 0.5) * 0.25,
                  (Math.random() - 0.5) * 2.8,
                  -0.2 + Math.random() * 1.2,
                  (Math.random() - 0.5) * 2.8,
                  i % 2 === 0 ? [0.6, 1.1, 2.0] : [1.65, 1.2, 0.45],
                  0.065,
                  0.45 + Math.random() * 0.4
                );
              }
            }
          }
        }
      }

      // 4. Update physical debris with gravity + wet-asphalt bounce
      for (const p of this.debris) {
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.maxAge) { p.active = false; continue; }
        p.vy -= 14.5 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;
        if (p.y < 0.05) {
          p.y = 0.05;
          p.vy = Math.abs(p.vy) * 0.34;
          p.vx *= 0.68;
          p.vz *= 0.68;
          p.vrx *= 0.55;
          p.vry *= 0.55;
          p.vrz *= 0.55;
          if (p.vy < 0.35) p.vy = 0;
        }
      }

      // 5. Update electric & ember sparks
      for (const s of this.sparks) {
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.maxAge) { s.active = false; continue; }
        s.vy -= 9.2 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        if (s.y < 0.04) {
          s.y = 0.04;
          s.vy = Math.abs(s.vy) * 0.42;
          s.vx *= 0.72;
          s.vz *= 0.72;
        }
      }

      // 6. Update interactive fluttering newspapers (also react to player movement/dashes)
      const pl = this.game && this.game.player;
      if (pl) {
        const pSpd = Math.hypot(pl.vx, pl.vz);
        if (pSpd > 6.5 || pl.dashTimer > 0 || pl.slideTimer > 0) {
          this.disturbArea(pl.x, pl.z, 3.6, pl.dashTimer > 0 ? 5.2 : 2.8);
        }
      }
      const windX = (this.game && this.game.atmosphere && this.game.atmosphere.wind)
        ? this.game.atmosphere.wind.x : 0.45;
      const windZ = (this.game && this.game.atmosphere && this.game.atmosphere.wind)
        ? this.game.atmosphere.wind.z : 0.25;

      for (const p of this.papers) {
        if (!p.airborne) continue;
        p.flutterPhase += dt * 7.5;
        // Aerodynamic flutter lift + wind drift
        p.vy += (-3.4 + Math.sin(p.flutterPhase) * 1.45) * dt;
        p.vx += (windX * 1.2 + Math.cos(p.flutterPhase * 0.7) * 0.8 - p.vx * 0.85) * dt;
        p.vz += (windZ * 1.2 + Math.sin(p.flutterPhase * 0.6) * 0.8 - p.vz * 0.85) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;
        // Keep within street bounds
        p.x = Math.max(-13.2, Math.min(13.2, p.x));
        p.z = Math.max(-86, Math.min(82, p.z));
        const floorY = Math.abs(p.x) > 11.7 ? 0.345 : 0.026;
        if (p.y <= floorY) {
          p.y = floorY;
          p.vx = 0; p.vy = 0; p.vz = 0;
          p.rx = 0; p.rz = 0;
          p.vrx = 0; p.vry = 0; p.vrz = 0;
          p.airborne = false;
        }
      }
    }

    // -------------------------------------------------------------------------
    // DYNAMIC POINT LIGHTS FROM BROKEN SPARKING LAMPS
    // -------------------------------------------------------------------------
    injectLights(r) {
      if (!this.game || !this.game.streetLamps) return;
      for (const sl of this.game.streetLamps) {
        if (sl.broken && sl.sparkFlash > 0.08) {
          const f = sl.sparkFlash;
          r.addPointLight(sl.x, 4.9, sl.z, 13.0, 0.55 * f, 0.85 * f, 1.5 * f);
        }
      }
    }

    // -------------------------------------------------------------------------
    // RENDER LOOP
    // -------------------------------------------------------------------------
    render(r) {
      const gl = r.gl;
      const camZ = r.camPos ? r.camPos[2] : 0;

      // 1. Opaque destructible crates
      for (const c of this.crates) {
        if (!c.alive || Math.abs(c.z - camZ) > 95) continue;
        const flash = c.hitFlash > 0 ? 0.35 : 0;
        const woodCol = [0.24 + flash, 0.15 + flash * 0.6, 0.09 + flash * 0.3];
        const bandCol = [0.09 + flash * 0.4, 0.08 + flash * 0.3, 0.09];
        r.drawTRS('box', [c.x, 0.45, c.z], c.rotY, [c.size, c.size, c.size], woodCol, 0);
        r.drawTRS('box', [c.x, 0.45, c.z], c.rotY, [c.size + 0.05, 0.11, c.size + 0.05], bandCol, 7);
        r.drawTRS('box', [c.x, 0.78, c.z], c.rotY, [c.size + 0.04, 0.08, c.size + 0.04], bandCol, 7);
        if (c.hasTop) {
          r.drawTRS('box', [c.x + 0.06, 1.24, c.z - 0.04], c.rotY + 0.38, [0.68, 0.68, 0.68], [0.28 + flash, 0.18 + flash * 0.5, 0.11], 0);
          r.drawTRS('box', [c.x + 0.06, 1.24, c.z - 0.04], c.rotY + 0.38, [0.72, 0.09, 0.72], bandCol, 7);
        }
      }

      // 2. Opaque tumbling debris & fluttering newspapers
      for (const p of this.debris) {
        if (!p.active || Math.abs(p.z - camZ) > 85) continue;
        const fade = p.age > p.maxAge - 0.6 ? Math.max(0, (p.maxAge - p.age) / 0.6) : 1.0;
        r.drawTRS('box', [p.x, p.y, p.z], p.ry, [p.sx * fade, p.sy * fade, p.sz * fade], p.col, p.matType, p.rx, p.rz);
      }

      for (const p of this.papers) {
        if (Math.abs(p.z - camZ) > 82) continue;
        r.drawTRS('box', [p.x, p.y, p.z], p.ry, [0.42, 0.012, 0.30], [p.shade, p.shade * 0.94, p.shade * 0.82], 0, p.rx, p.rz);
      }

      // 3. Translucent Living Decals & Wet-Puddle Soul Reflections
      gl.depthMask(false);

      for (const d of this.decals) {
        if (!d.active || Math.abs(d.z - camZ) > 95) continue;
        const lifeT = d.age / d.maxAge;
        const fadeOut = lifeT > 0.75 ? Math.max(0, 1 - (lifeT - 0.75) / 0.25) : 1.0;

        if (d.kind === 'pyro') {
          const heat = Math.max(0, 1 - d.age / 8.5);
          const pulse = 0.82 + 0.18 * Math.sin(this.time * 6.5 + d.seed);
          // Charred soot base
          r.drawTRS('cylinder', [d.x, 0.018, d.z], d.rotY, [d.radius * 2.0, 0.012, d.radius * 2.0], [0.02, 0.015, 0.015, 0.78 * fadeOut], 4);
          // Smoldering HDR ember ring
          if (heat > 0.02) {
            r.drawTRS('torus', [d.x, 0.04, d.z], d.rotY, [d.radius * 1.85, 0.14, d.radius * 1.85], [d.r * heat * pulse, d.g * heat * pulse, d.b * heat, 0.85 * heat], 4);
            r.drawTRS('cylinder', [d.x, 0.025, d.z], d.rotY, [d.radius * 0.9, 0.01, d.radius * 0.9], [1.35 * heat, 0.42 * heat, 0.08 * heat, 0.55 * heat], 4);
          }
        } else if (d.kind === 'lightning') {
          const oz = Math.max(0, 1 - d.age / 4.2);
          const crackle = 0.7 + 0.3 * Math.sin(this.time * 24.0 + d.seed);
          // Charred center crater
          r.drawTRS('cylinder', [d.x, 0.020, d.z], d.rotY, [d.radius * 1.65, 0.012, d.radius * 1.65], [0.015, 0.012, 0.028, 0.82 * fadeOut], 4);
          // Radiating charred star cracks (3 crossed bars)
          for (let k = 0; k < 3; k++) {
            const ang = d.rotY + k * 1.047;
            r.drawTRS('box', [d.x, 0.024, d.z], ang, [d.radius * 2.2, 0.01, 0.13], [0.03 + d.r * oz * crackle, 0.02 + d.g * oz * crackle, 0.05 + d.b * oz * crackle, (0.55 + 0.4 * oz) * fadeOut], 4);
          }
        } else if (d.kind === 'bullet_wall') {
          // The destruction pass owns the crater, cracks and stone chips.
          const hot = Math.max(0, 1 - d.age / .09);
          if (hot > 0 || !this.game?.destruction?.decals) {
            const size = .034 + .026 * hot;
            r.drawTRS('sphere', [d.x,d.y,d.z], 0, [size,size,size],
              [.025+hot*1.5,.02+hot*.76,.018+hot*.22,.86*fadeOut], 4);
          }
        } else if (d.kind === 'bullet_ground') {
          const hot = Math.max(0, 1 - d.age / 1.2);
          r.drawTRS('cylinder', [d.x, 0.022, d.z], d.rotY, [d.radius * 1.8, 0.01, d.radius * 1.8], [0.02 + hot * 1.1, 0.02 + hot * 0.55, 0.02 + hot * 0.15, 0.82 * fadeOut], 4);
        } else if (d.kind === 'blood_gold') {
          // Glossy blood-gold occult splash reflecting in wet asphalt puddles
          const shimmer = 0.78 + 0.22 * Math.sin(this.time * 4.2 + d.seed);
          r.drawTRS('cylinder', [d.x, 0.021, d.z], d.rotY, [d.radius * 1.9, 0.008, d.radius * 1.55], [d.r * shimmer, d.g * shimmer, d.b * shimmer, 0.58 * fadeOut], 4);
          // Golden wet specular halo / soul shadow reflection rim
          const rip = 1.0 + 0.12 * Math.sin(this.time * 3.1 + d.seed);
          r.drawTRS('torus', [d.x, 0.028, d.z], d.rotY, [d.radius * 1.75 * rip, 0.05, d.radius * 1.45 * rip], [1.35 * shimmer, 0.82 * shimmer, 0.24 * shimmer, 0.34 * fadeOut], 4);
          // Satellite droplet
          const sx = d.x + Math.cos(d.rotY) * d.radius * 0.95;
          const sz = d.z + Math.sin(d.rotY) * d.radius * 0.95;
          r.drawTRS('cylinder', [sx, 0.021, sz], d.rotY, [d.radius * 0.72, 0.008, d.radius * 0.62], [d.r, d.g, d.b, 0.48 * fadeOut], 4);
        }
      }

      // 4. Live Soul Shadow Reflections in Wet Puddles beneath active Soul Orbs!
      if (this.game && this.game.soulOrbs) {
        for (const orb of this.game.soulOrbs) {
          if (!orb.alive || Math.abs(orb.z - camZ) > 85) continue;
          const hFade = Math.max(0.15, 1.0 - orb.y * 0.11);
          const pulse = 0.85 + 0.2 * Math.sin(this.time * 8.0 + orb.x);
          const refR = (1.1 + orb.y * 0.14) * pulse;
          // Reflected inverted golden soul puddle shimmer
          r.drawTRS('cylinder', [orb.x, 0.022, orb.z], 0, [refR * 1.7, 0.008, refR * 1.7], [1.25 * hFade, 0.72 * hFade, 0.18 * hFade, 0.36 * hFade], 4);
          // Expanding rain ripple ring around the reflection
          const ripPhase = (this.time * 1.4 + orb.x * 0.3) % 1.0;
          const ripR = refR * (0.8 + ripPhase * 1.5);
          r.drawTRS('torus', [orb.x, 0.028, orb.z], 0, [ripR * 1.8, 0.04, ripR * 1.8], [1.45, 0.95, 0.35, 0.38 * (1 - ripPhase) * hFade], 4);
        }
      }

      // 5. HDR Electric & Ember Sparks (Additive)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      for (const s of this.sparks) {
        if (!s.active || Math.abs(s.z - camZ) > 85) continue;
        const alpha = Math.max(0, 1 - s.age / s.maxAge);
        const sz = s.size * (0.5 + 0.5 * alpha);
        r.drawTRS('sphere', [s.x, s.y, s.z], 0, [sz, sz * 1.6, sz], [s.col[0] * alpha, s.col[1] * alpha, s.col[2] * alpha, alpha], 4);
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
    }
  }

  window.CombatAftermath = CombatAftermath;
})();
