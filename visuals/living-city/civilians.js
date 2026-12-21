// visuals/living-city/civilians.js
// Living 1949 Noir City Population, Fauna & Period 1940s Traffic:
// - Civilian NPCs: pedestrians (routes), police, vagrants, vendors, jazz musicians, talking pairs
// - Urban fauna: cats, rats, pigeons & crows (scatter on approach / gunfire)
// - Panic / flee / hide reaction to player gunfire & explosions (zero collision blocking!)
// - 1940s rounded sedans/taxis, Brooklyn streetcar tram, and parked period cars
// - Distance culling & LOD detail drop for 60 FPS
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  const QUALITY_CAP = {
    low:    { npcs: 10, animals: 6,  cars: 3, cullDist: 42, lodDist: 20 },
    medium: { npcs: 18, animals: 10, cars: 5, cullDist: 58, lodDist: 28 },
    high:   { npcs: 26, animals: 14, cars: 7, cullDist: 76, lodDist: 36 },
    ultra:  { npcs: 32, animals: 18, cars: 9, cullDist: 92, lodDist: 44 },
  };

  const ROLE_COLORS = {
    pedestrian: { coat: [0.18, 0.17, 0.21], hat: [0.10, 0.09, 0.12] },
    police:     { coat: [0.11, 0.16, 0.30], hat: [0.09, 0.14, 0.28] },
    vagrant:    { coat: [0.22, 0.18, 0.14], hat: [0.16, 0.13, 0.10] },
    vendor:     { coat: [0.42, 0.26, 0.14], hat: [0.68, 0.62, 0.50] },
    musician:   { coat: [0.28, 0.12, 0.16], hat: [0.12, 0.10, 0.12] },
    talker:     { coat: [0.24, 0.22, 0.19], hat: [0.14, 0.12, 0.11] },
  };

  const M4 = new Float32Array(16);
  const TINT_NEUTRAL = [1, 1, 1, 1];
  const GLB_DEFS = {
    man:      { url: 'assets/civilians/noir_man.glb?v=1',      targetHeight: 1.84 },
    police:   { url: 'assets/civilians/noir_police.glb?v=1',   targetHeight: 1.88 },
    musician: { url: 'assets/civilians/noir_musician.glb?v=1', targetHeight: 1.82 },
    vendor:   { url: 'assets/civilians/noir_vendor.glb?v=1',   targetHeight: 1.80 },
    car:      { url: 'assets/civilians/noir_car_1949.glb?v=1', targetHeight: 1.48 },
    cat:      { url: 'assets/civilians/noir_cat.glb?v=1',      targetHeight: 0.52 },
  };

  function bakeGlbToBatch(r, asset) {
    if (!r || !r.createBatchMesh || !asset || !asset.primitives) return null;
    const s = asset.autoScale || 1.0;
    const cx = asset.bounds ? asset.bounds.centerX : 0;
    const minY = asset.bounds ? asset.bounds.minY : 0;
    const cz = asset.bounds ? asset.bounds.centerZ : 0;
    let totalVerts = 0, totalIdx = 0;
    for (const p of asset.primitives) {
      totalVerts += p.vCount;
      totalIdx += p.indices ? p.indices.length : p.vCount;
    }
    if (totalVerts === 0 || totalVerts > 65535) return null;
    const pos = new Float32Array(totalVerts * 3);
    const nor = new Float32Array(totalVerts * 3);
    const col = new Float32Array(totalVerts * 4);
    const mat = new Float32Array(totalVerts * 2);
    const idx = new Uint16Array(totalIdx);
    let vOff = 0, iOff = 0;
    for (const p of asset.primitives) {
      const bc = p.baseColorFactor || [0.5, 0.5, 0.5, 1];
      const em = p.emissiveFactor || [0, 0, 0];
      const isEm = Math.max(em[0], em[1], em[2]) > 0.08;
      const cr = isEm ? Math.min(1.8, em[0] * 1.4 + bc[0] * 0.35) : bc[0];
      const cg = isEm ? Math.min(1.8, em[1] * 1.4 + bc[1] * 0.35) : bc[1];
      const cb = isEm ? Math.min(1.8, em[2] * 1.4 + bc[2] * 0.35) : bc[2];
      const glow = isEm ? 0.96 : 0.0;
      const metallic = p.metallicFactor !== undefined ? p.metallicFactor : 0.1;
      const rough = p.roughnessFactor !== undefined ? p.roughnessFactor : 0.65;
      for (let i = 0; i < p.vCount; i++) {
        const vi = vOff + i;
        pos[vi * 3]     = (p.pos[i * 3]     - cx) * s;
        pos[vi * 3 + 1] = (p.pos[i * 3 + 1] - minY) * s;
        pos[vi * 3 + 2] = (p.pos[i * 3 + 2] - cz) * s;
        if (p.norm) {
          nor[vi * 3]     = p.norm[i * 3];
          nor[vi * 3 + 1] = p.norm[i * 3 + 1];
          nor[vi * 3 + 2] = p.norm[i * 3 + 2];
        } else {
          nor[vi * 3 + 1] = 1;
        }
        col[vi * 4] = cr; col[vi * 4 + 1] = cg; col[vi * 4 + 2] = cb; col[vi * 4 + 3] = glow;
        mat[vi * 2] = metallic; mat[vi * 2 + 1] = rough;
      }
      if (p.indices) {
        for (let k = 0; k < p.indices.length; k++) idx[iOff++] = vOff + p.indices[k];
      } else {
        for (let k = 0; k < p.vCount; k++) idx[iOff++] = vOff + k;
      }
      vOff += p.vCount;
    }
    return r.createBatchMesh(pos, nor, col, mat, idx);
  }

  class LivingCivilians {
    constructor() {
      this.quality = 'high';
      this.time = 0;
      this.npcs = [];
      this.animals = [];
      this.vehicles = [];
      this.parked = [];
      this.meshes = {};
      this._meshesLoading = false;
      this.panicTimer = 0;
      this.panicOrigin = [0, 0];
      this._lastBulletCount = 0;
    }

    _ensureMeshes(r) {
      if (this._meshesLoading || !r || !r.createBatchMesh || typeof fetch !== 'function' || !window.CursedAppleGLTF?.parseGLB) return;
      this._meshesLoading = true;
      for (const kind in GLB_DEFS) {
        const def = GLB_DEFS[kind];
        fetch(def.url)
          .then(res => (res.ok ? res.arrayBuffer() : null))
          .then(buf => (buf ? window.CursedAppleGLTF.parseGLB(buf, def.targetHeight) : null))
          .then(asset => {
            if (!asset) return;
            const mesh = bakeGlbToBatch(r, asset);
            if (mesh) this.meshes[kind] = mesh;
          })
          .catch(() => {});
      }
    }

    setQuality(q) {
      this.quality = QUALITY_CAP[q] ? q : 'high';
    }

    build(game, quality) {
      this.setQuality(quality);
      this.npcs = [];
      this.animals = [];
      this.vehicles = [];
      this.parked = [];

      // 1. Fixed landmark characters: jazz musician outside «Последний свет», newspaper vendor, police, vagrants, talking pairs
      const fixed = [
        { role: 'musician', x: -11.4, z: -38.5, yaw: Math.PI * 0.5, stationary: true },
        { role: 'vendor',   x:  11.4, z: -26.0, yaw: -Math.PI * 0.5, stationary: true },
        { role: 'police',   x:  11.2, z: -10.0, yaw: -Math.PI * 0.5, stationary: false, zMin: -28, zMax: 8, dir: 1 },
        { role: 'police',   x: -11.2, z:  20.0, yaw:  Math.PI * 0.5, stationary: false, zMin: 4, zMax: 44, dir: -1 },
        { role: 'vagrant',  x: -11.6, z:  -4.0, yaw:  Math.PI * 0.4, stationary: true },
        { role: 'vagrant',  x:  11.6, z:  34.0, yaw: -Math.PI * 0.6, stationary: true },
        // Talking pairs
        { role: 'talker',   x: -11.1, z: -20.2, yaw: 0.2,  stationary: true },
        { role: 'talker',   x: -11.1, z: -19.0, yaw: Math.PI - 0.2, stationary: true },
        { role: 'talker',   x:  11.1, z:  28.2, yaw: 0.1,  stationary: true },
        { role: 'talker',   x:  11.1, z:  29.4, yaw: Math.PI - 0.1, stationary: true },
      ];
      for (let i = 0; i < fixed.length; i++) {
        const f = fixed[i];
        this.npcs.push({
          ...f,
          homeX: f.x, homeZ: f.z,
          spd: f.stationary ? 0 : 1.55,
          phase: i * 1.1,
          state: 'calm', // calm | flee | hide
          fleeDir: f.x < 0 ? -1 : 1,
        });
      }

      // Walking pedestrians along both sidewalks (x = ±10.9..±11.6, never blocking center road)
      for (let i = 0; i < 22; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const z = -66 + ((i * 11.7) % 132);
        const dir = i % 4 < 2 ? 1 : -1;
        this.npcs.push({
          role: 'pedestrian',
          x: side * (10.8 + (i % 3) * 0.35),
          z,
          homeX: side * 11.1,
          homeZ: z,
          yaw: dir > 0 ? 0 : Math.PI,
          zMin: -68, zMax: 68,
          dir,
          spd: 1.35 + (i % 4) * 0.22,
          stationary: false,
          phase: i * 0.73,
          state: 'calm',
          fleeDir: side,
        });
      }

      // 2. Urban fauna: cats, rats, pigeons, crows
      const faunaKinds = ['cat', 'rat', 'pigeon', 'crow'];
      for (let i = 0; i < 18; i++) {
        const kind = faunaKinds[i % 4];
        const side = i % 2 === 0 ? -1 : 1;
        this.animals.push({
          kind,
          x: side * (9.5 + (i % 4) * 0.65),
          y: kind === 'crow' ? 0.12 : 0.1,
          z: -62 + ((i * 13.3) % 124),
          vx: 0, vz: (i % 2 ? 1 : -1) * (kind === 'rat' ? 2.2 : 0.9),
          flying: false,
          phase: i * 1.4,
        });
      }

      // 3. 1940s moving cars & Brooklyn streetcar tram (staying in outer lane / overhead rails)
      const carPalette = [
        [0.14, 0.16, 0.20], // noir navy sedan
        [0.82, 0.62, 0.14], // 1949 NYC yellow cab
        [0.32, 0.11, 0.12], // burgundy coupe
        [0.12, 0.24, 0.18], // dark green sedan
      ];
      // Streetcar tram gliding along outer-left rail
      this.vehicles.push({
        kind: 'tram', x: -7.6, z: -55, dir: 1, spd: 5.8,
        col: [0.62, 0.18, 0.14], len: 8.6, w: 2.2, h: 2.8,
      });
      for (let i = 0; i < 8; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        this.vehicles.push({
          kind: 'car',
          x: dir > 0 ? 7.6 : -7.6,
          z: -68 + i * 18,
          dir,
          spd: 6.2 + (i % 3) * 1.4,
          col: carPalette[i % carPalette.length],
          len: 4.1, w: 1.75, h: 1.35,
        });
      }

      // Parked 1940s cars neatly along the curb
      for (let z = -54; z <= 54; z += 27) {
        this.parked.push({ x: -9.4, z, yaw: 0, col: carPalette[Math.abs(z) % carPalette.length] });
        this.parked.push({ x: 9.4, z: z + 12, yaw: Math.PI, col: carPalette[(Math.abs(z) + 1) % carPalette.length] });
      }
    }

    triggerPanic(x, z) {
      this.panicTimer = 9.0;
      this.panicOrigin[0] = x;
      this.panicOrigin[1] = z;
    }

    update(dt, game) {
      this.time += dt;
      const cfg = QUALITY_CAP[this.quality] || QUALITY_CAP.high;

      // Detect gunfire/explosions from game bullets
      const bCount = (game && game.bullets) ? game.bullets.length : 0;
      if (bCount > this._lastBulletCount && game && game.player) {
        this.triggerPanic(game.player.x, game.player.z);
      }
      this._lastBulletCount = bCount;
      if (this.panicTimer > 0) this.panicTimer = Math.max(0, this.panicTimer - dt);

      const px = game && game.player ? game.player.x : 0;
      const pz = game && game.player ? game.player.z : 0;

      // Update civilian NPCs
      for (let i = 0; i < cfg.npcs && i < this.npcs.length; i++) {
        const n = this.npcs[i];
        const distPanic = Math.hypot(n.x - this.panicOrigin[0], n.z - this.panicOrigin[1]);

        if (this.panicTimer > 0 && distPanic < 24 && n.role !== 'police') {
          n.state = distPanic < 10 ? 'hide' : 'flee';
          if (n.state === 'flee') {
            const awayZ = n.z >= this.panicOrigin[1] ? 1 : -1;
            n.z = Math.max(-70, Math.min(70, n.z + awayZ * 4.2 * dt));
            n.x += (n.fleeDir * 11.8 - n.x) * Math.min(1, dt * 3);
            n.yaw = awayZ > 0 ? 0 : Math.PI;
          }
        } else {
          n.state = 'calm';
          if (!n.stationary) {
            n.z += n.dir * n.spd * dt;
            if (n.z > (n.zMax ?? 68)) { n.dir = -1; n.yaw = Math.PI; }
            else if (n.z < (n.zMin ?? -68)) { n.dir = 1; n.yaw = 0; }
          }
        }
      }

      // Update urban fauna
      for (let i = 0; i < cfg.animals && i < this.animals.length; i++) {
        const a = this.animals[i];
        const dp = Math.hypot(a.x - px, a.z - pz);
        if ((a.kind === 'pigeon' || a.kind === 'crow') && (dp < 5.5 || this.panicTimer > 6.5)) {
          a.flying = true;
        }
        if (a.flying) {
          a.y += 2.6 * dt;
          a.z += (a.vz > 0 ? 4.5 : -4.5) * dt;
          if (a.y > 11) { a.flying = false; a.y = 0.12; a.z = -58 + Math.random() * 116; }
        } else {
          a.z += a.vz * dt;
          if (a.z > 66 || a.z < -66) a.vz = -a.vz;
        }
      }

      // Update 1940s traffic & tram (yield smoothly if player is directly in front)
      for (let i = 0; i < cfg.cars && i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        const nearPlayer = Math.abs(v.x - px) < 2.4 && Math.abs(v.z - pz) < 6.5;
        if (!nearPlayer) {
          v.z += v.dir * v.spd * dt;
          if (v.z > 76) v.z = -76;
          else if (v.z < -76) v.z = 76;
        }
      }
    }

    render(r, cam) {
      if (!r || !r.drawTRS) return 0;
      this._ensureMeshes(r);
      const canBatch = typeof r.drawBatchMesh === 'function' && window.CursedApple3D?.mat4TRS;
      const cfg = QUALITY_CAP[this.quality] || QUALITY_CAP.high;
      const cx = cam ? cam[0] : 0, cz = cam ? cam[2] : 0;
      let draws = 0;

      // 1. Render Blender-Sculpted Civilian NPCs (1 draw call each!) with distance culling & walk sway
      for (let i = 0; i < cfg.npcs && i < this.npcs.length; i++) {
        const n = this.npcs[i];
        const dist = Math.hypot(n.x - cx, n.z - cz);
        if (dist > cfg.cullDist) continue;

        const crouch = n.state === 'hide' ? 0.62 : 1.0;
        const moving = !n.stationary || n.state === 'flee';
        const freq = n.state === 'flee' ? 12 : 6;
        const bob = moving ? Math.abs(Math.sin(this.time * freq + n.phase)) * 0.06 : Math.sin(this.time * 1.8 + n.phase) * 0.015;
        const roll = moving ? Math.sin(this.time * freq + n.phase) * 0.055 : 0;

        const meshKey = n.role === 'police' ? 'police' : n.role === 'musician' ? 'musician' : n.role === 'vendor' ? 'vendor' : 'man';
        const mesh = this.meshes[meshKey];

        if (canBatch && mesh) {
          const shade = n.role === 'vagrant' ? 0.78 : (0.90 + (i % 3) * 0.08);
          const tint = [shade, shade * (n.role === 'talker' ? 0.96 : 1), shade, 1];
          window.CursedApple3D.mat4TRS(M4, [n.x, bob, n.z], 0, n.yaw, roll, [1.0, crouch, 1.0]);
          r.drawBatchMesh(mesh, M4, tint, 9);
          draws++;
        } else {
          const pal = ROLE_COLORS[n.role] || ROLE_COLORS.pedestrian;
          r.drawTRS('cylinder', [n.x, 0.78 * crouch + bob, n.z], n.yaw, [0.42, 1.05 * crouch, 0.34], pal.coat, 0);
          r.drawTRS('sphere',   [n.x, 1.48 * crouch + bob, n.z], n.yaw, [0.22, 0.24, 0.22], [0.76, 0.62, 0.52], 0);
          draws += 2;
        }
      }

      // 2. Render Fauna (Blender alley cat GLB + birds/rats)
      for (let i = 0; i < cfg.animals && i < this.animals.length; i++) {
        const a = this.animals[i];
        if (Math.hypot(a.x - cx, a.z - cz) > cfg.cullDist * 0.65) continue;
        if (a.kind === 'cat' && canBatch && this.meshes.cat) {
          const yaw = a.vz >= 0 ? 0 : Math.PI;
          window.CursedApple3D.mat4TRS(M4, [a.x, 0.02, a.z], 0, yaw, 0, [1, 1, 1]);
          r.drawBatchMesh(this.meshes.cat, M4, TINT_NEUTRAL, 9);
          draws++;
        } else {
          const col = a.kind === 'rat' ? [0.26, 0.24, 0.22] : a.kind === 'crow' ? [0.06, 0.06, 0.08] : [0.56, 0.58, 0.62];
          const sz = a.kind === 'rat' ? [0.12, 0.10, 0.24] : [0.16, 0.14, 0.22];
          const hop = a.flying ? Math.sin(this.time * 18 + a.phase) * 0.12 : Math.abs(Math.sin(this.time * 7 + a.phase)) * 0.04;
          r.drawTRS('sphere', [a.x, a.y + hop, a.z], 0, sz, col, 0);
          draws++;
        }
      }

      // 3. Render Blender 1940s Curved Sedans & Streetcar Tram
      for (let i = 0; i < cfg.cars && i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        const dist = Math.hypot(v.x - cx, v.z - cz);
        if (dist > cfg.cullDist + 15) continue;
        const yaw = v.dir > 0 ? 0 : Math.PI;
        if (v.kind === 'car' && canBatch && this.meshes.car) {
          const tint = [0.65 + v.col[0] * 1.1, 0.65 + v.col[1] * 1.1, 0.65 + v.col[2] * 1.1, 1];
          window.CursedApple3D.mat4TRS(M4, [v.x, 0.02, v.z], 0, yaw, 0, [1.0, 1.0, 1.0]);
          r.drawBatchMesh(this.meshes.car, M4, tint, 9);
          draws++;
        } else {
          r.drawTRS('cube', [v.x, v.h * 0.45, v.z], yaw, [v.w, v.h * 0.55, v.len], v.col, 0);
          r.drawTRS('cube', [v.x, v.h * 0.92, v.z - v.dir * 0.2], yaw, [v.w * 0.84, v.h * 0.46, v.len * 0.92], [0.95, 0.78, 0.42], 1.4);
          draws += 2;
        }
      }

      // 4. Parked 1940s Blender Sedans along curbs
      for (let i = 0; i < this.parked.length; i++) {
        const pk = this.parked[i];
        if (Math.hypot(pk.x - cx, pk.z - cz) > cfg.cullDist) continue;
        if (canBatch && this.meshes.car) {
          const tint = [0.65 + pk.col[0] * 1.1, 0.65 + pk.col[1] * 1.1, 0.65 + pk.col[2] * 1.1, 1];
          window.CursedApple3D.mat4TRS(M4, [pk.x, 0.02, pk.z], 0, pk.yaw, 0, [0.96, 0.96, 0.96]);
          r.drawBatchMesh(this.meshes.car, M4, tint, 9);
          draws++;
        } else {
          r.drawTRS('cube', [pk.x, 0.52, pk.z], pk.yaw, [1.7, 0.68, 3.9], pk.col, 0);
          draws++;
        }
      }

      return draws;
    }

    dispose() {
      this.npcs = [];
      this.animals = [];
      this.vehicles = [];
      this.parked = [];
    }
  }

  LC.LivingCivilians = LivingCivilians;
})();
