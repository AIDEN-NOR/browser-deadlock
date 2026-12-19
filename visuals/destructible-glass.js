// visuals/destructible-glass.js — Interactive Destructible Storefront & Window Glass for Cursed Apple
// Features:
//  - Two-stage gunshot destruction: 1st hit cracks the pane with jagged spiderweb lines; 2nd hit shatters it
//  - Single-hit dramatic dash-through shatter (Shift) with forward-flung shards & micro camera shake
//  - Pooled physical tumbling glass shards (strict cap MAX_SHARDS = 72, zero GC spikes / memory leaks)
//  - Persistent broken state for the entire match; clean reset() on new match
(function () {
  'use strict';

  const MAX_SHARDS = 72;

  class DestructibleGlass {
    constructor(game) {
      this.game = game;
      this.panes = [];
      this.shards = [];
      this._shardCursor = 0;

      for (let i = 0; i < MAX_SHARDS; i++) {
        this.shards.push({
          active: false,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          rx: 0, ry: 0, rz: 0,
          vrx: 0, vry: 0, vrz: 0,
          sx: 0.18, sy: 0.14, sz: 0.025,
          col: [0.62, 0.86, 0.96],
          age: 0,
          maxAge: 3.2,
        });
      }
    }

    registerPane(cfg) {
      this.panes.push({
        id: cfg.id,
        roomId: cfg.roomId,
        x: cfg.x,
        y: cfg.y,        // center Y
        z: cfg.z,        // center Z
        w: cfg.w || 3.4, // width along Z (for side-facing panes)
        h: cfg.h || 2.8, // height along Y
        normalX: cfg.normalX || 1, // +1 faces +X (left-side building), -1 faces -X (right-side building)
        tint: cfg.tint || [0.46, 0.76, 0.88],
        hp: 2,
        maxHp: 2,
        state: 'intact', // 'intact' | 'cracked' | 'broken'
        crackY: 0,
        crackZ: 0,
        crackSeed: (this.panes.length + 1) * 2.17,
      });
    }

    reset() {
      for (const p of this.panes) {
        p.hp = p.maxHp;
        p.state = 'intact';
        p.crackY = 0;
        p.crackZ = 0;
      }
      for (const s of this.shards) s.active = false;
    }

    _spawnShard(x, y, z, vx, vy, vz, col, scale = 1.0) {
      const s = this.shards[this._shardCursor];
      this._shardCursor = (this._shardCursor + 1) % MAX_SHARDS;
      s.active = true;
      s.x = x; s.y = y; s.z = z;
      s.vx = vx; s.vy = vy; s.vz = vz;
      s.rx = Math.random() * 6.28;
      s.ry = Math.random() * 6.28;
      s.rz = Math.random() * 6.28;
      s.vrx = (Math.random() - 0.5) * 14;
      s.vry = (Math.random() - 0.5) * 14;
      s.vrz = (Math.random() - 0.5) * 14;
      s.sx = (0.14 + Math.random() * 0.16) * scale;
      s.sy = (0.12 + Math.random() * 0.16) * scale;
      s.sz = 0.025;
      s.col = col;
      s.age = 0;
      s.maxAge = 2.6 + Math.random() * 1.2;
    }

    // Raycast against all non-broken glass panes (returns closest hit < maxT)
    raycast(ray, maxT) {
      if (Math.abs(ray.dx) < 1e-4) return null;
      let bestT = maxT;
      let hit = null;

      for (const pane of this.panes) {
        if (pane.state === 'broken') continue;
        const t = (pane.x - ray.ox) / ray.dx;
        if (t <= 0.25 || t >= bestT) continue;
        const hy = ray.oy + ray.dy * t;
        const hz = ray.oz + ray.dz * t;
        if (Math.abs(hy - pane.y) <= pane.h * 0.5 && Math.abs(hz - pane.z) <= pane.w * 0.5) {
          bestT = t;
          hit = {
            pane,
            t,
            point: [pane.x, hy, hz],
            normal: [ray.dx > 0 ? -1 : 1, 0, 0],
          };
        }
      }
      return hit;
    }

    // Gunshot reaction: 1st shot cracks with spiderweb lines; 2nd shot shatters along bullet trajectory
    hitByBullet(pane, hitPoint, rayDir) {
      if (!pane || pane.state === 'broken') return false;
      pane.hp -= 1;
      const hx = hitPoint[0], hy = hitPoint[1], hz = hitPoint[2];

      if (pane.hp > 0) {
        pane.state = 'cracked';
        pane.crackY = Math.max(-pane.h * 0.35, Math.min(pane.h * 0.35, hy - pane.y));
        pane.crackZ = Math.max(-pane.w * 0.35, Math.min(pane.w * 0.35, hz - pane.z));
        // Small spray of glass chips on crack
        for (let i = 0; i < 6; i++) {
          this._spawnShard(
            hx, hy, hz,
            rayDir[0] * (1.2 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.8,
            0.8 + Math.random() * 1.8,
            rayDir[2] * (1.2 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.8,
            [0.82, 0.96, 1.0],
            0.55
          );
        }
        if (this.game && this.game.audio && typeof this.game.audio.playPropBreak === 'function') {
          this.game.audio.playPropBreak('impact', hitPoint);
        }
        return false; // cracked, not yet passable
      }

      // 2nd shot -> full shatter!
      this._shatter(pane, hitPoint, [rayDir[0] * 4.5, 1.4, rayDir[2] * 4.5], 14);
      return true;
    }

    // Dash reaction: dramatic single-hit burst straight through the window!
    hitByDash(pane, dashDir) {
      if (!pane || pane.state === 'broken') return false;
      pane.hp = 0;
      const pt = [pane.x, pane.y, pane.z];
      this._shatter(pane, pt, [dashDir[0] * 9.5, 2.2, dashDir[1] * 9.5], 20);
      if (this.game && this.game.combatFeel) {
        this.game.combatFeel.addShake(0.11);
      }
      if (this.game && typeof this.game.addFloatingText === 'function') {
        this.game.addFloatingText(pane.x, pane.y + 1.2, pane.z, '💥 ВИТРИНА РАЗБИТА!', '#9ceeff', 1.15);
      }
      return true;
    }

    // Melee reaction: breaks glass in a single decisive cleave with directional impulse
    hitByMelee(pane, hitPoint, swingDir) {
      if (!pane || pane.state === 'broken') return false;
      pane.hp = 0;
      const pt = hitPoint || [pane.x, pane.y, pane.z];
      const dx = swingDir ? swingDir[0] : pane.normalX;
      const dz = swingDir ? swingDir[2] : 0;
      this._shatter(pane, pt, [dx * 7.2, 1.8, dz * 7.2], 18);
      if (this.game && this.game.combatFeel) this.game.combatFeel.addShake(0.09);
      return true;
    }

    // AoE blast shatter (from Q, R, or high-ground Drop-Slam)
    blastRadius(x, z, radius) {
      for (const pane of this.panes) {
        if (pane.state === 'broken') continue;
        const dx = pane.x - x, dz = pane.z - z;
        const dist = Math.hypot(dx, dz);
        if (dist <= radius) {
          const nx = dist > 0.1 ? dx / dist : pane.normalX;
          const nz = dist > 0.1 ? dz / dist : 0;
          pane.hp = 0;
          this._shatter(pane, [pane.x, pane.y, pane.z], [nx * 6.5, 2.0, nz * 6.5], 14);
        }
      }
    }

    _shatter(pane, origin, impulse, count) {
      pane.state = 'broken';
      const dest = this.game && this.game.destruction;
      if (dest && dest.debris) {
        // Primary irregular triangular glass shards + fine secondary glass chips
        for (let i = 0; i < count; i++) {
          const sy = pane.y + (Math.random() - 0.5) * pane.h * 0.85;
          const sz = pane.z + (Math.random() - 0.5) * pane.w * 0.85;
          const isFine = i % 3 === 0;
          dest.debris.spawn({
            material: 'glass',
            shape: 'glass_shard',
            x: pane.x + (Math.random() - 0.5) * 0.14,
            y: sy,
            z: sz,
            vx: impulse[0] * (0.55 + Math.random() * 0.8) + (Math.random() - 0.5) * 3.2,
            vy: impulse[1] + (Math.random() - 0.25) * 2.6,
            vz: impulse[2] * (0.55 + Math.random() * 0.8) + (Math.random() - 0.5) * 3.2,
            scale: isFine ? (0.10 + Math.random() * 0.08) : (0.20 + Math.random() * 0.18),
            color: isFine ? [0.95, 1.0, 1.0] : pane.tint,
            alpha: isFine ? 0.82 : 0.66,
            maxAge: 2.8 + Math.random() * 1.4,
          });
        }
        if (dest.vfx) {
          dest.vfx.spawnDust(origin[0], origin[1], origin[2], [pane.normalX, 0.2, 0], 6, [0.76, 0.92, 0.98]);
        }
      } else {
        for (let i = 0; i < count; i++) {
          const sy = pane.y + (Math.random() - 0.5) * pane.h * 0.85;
          const sz = pane.z + (Math.random() - 0.5) * pane.w * 0.85;
          this._spawnShard(
            pane.x + (Math.random() - 0.5) * 0.15,
            sy,
            sz,
            impulse[0] * (0.5 + Math.random() * 0.8) + (Math.random() - 0.5) * 3.4,
            impulse[1] + (Math.random() - 0.3) * 2.8,
            impulse[2] * (0.5 + Math.random() * 0.8) + (Math.random() - 0.5) * 3.4,
            i % 3 === 0 ? [1.05, 1.2, 1.3] : pane.tint,
            0.75 + Math.random() * 0.65
          );
        }
      }
      if (this.game && this.game.audio && typeof this.game.audio.playPropBreak === 'function') {
        this.game.audio.playPropBreak('glass', origin);
      }
      if (this.game && this.game.aftermath) {
        this.game.aftermath.disturbArea(pane.x, pane.z, 5.5, 4.2);
      }
    }

    update(dt) {
      for (const s of this.shards) {
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.maxAge) { s.active = false; continue; }
        s.vy -= 16.5 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.rx += s.vrx * dt;
        s.ry += s.vry * dt;
        s.rz += s.vrz * dt;
        if (s.y < 0.05) {
          s.y = 0.05;
          s.vy = Math.abs(s.vy) * 0.32;
          s.vx *= 0.66;
          s.vz *= 0.66;
          s.vrx *= 0.5; s.vry *= 0.5; s.vrz *= 0.5;
          if (s.vy < 0.28) s.vy = 0;
        }
      }
    }

    render(r) {
      const gl = r.gl;
      const camZ = r.camPos ? r.camPos[2] : 0;

      // 1. Render intact & cracked translucent glass panes + jagged frame remnants when broken
      gl.depthMask(false);
      for (const pane of this.panes) {
        if (Math.abs(pane.z - camZ) > 95) continue;

        if (pane.state === 'broken') {
          // Small jagged glass teeth remaining at top & bottom sill so broken state reads clearly
          for (let k = -2; k <= 2; k++) {
            const tz = pane.z + k * (pane.w * 0.19);
            r.drawTRS('box', [pane.x, pane.y - pane.h * 0.46, tz], 0.35 * k, [0.03, 0.22, 0.22], [0.75, 0.95, 1.05, 0.55], 4, 0.4 * k, 0);
            r.drawTRS('box', [pane.x, pane.y + pane.h * 0.46, tz + 0.12], -0.3 * k, [0.03, 0.18, 0.20], [0.75, 0.95, 1.05, 0.48], 4, -0.3 * k, 0);
          }
          continue;
        }

        // Translucent reflective storefront glass sheet
        const alpha = pane.state === 'cracked' ? 0.34 : 0.24;
        r.drawTRS('box', [pane.x, pane.y, pane.z], 0, [0.045, pane.h, pane.w], [pane.tint[0], pane.tint[1], pane.tint[2], alpha], 4);
        // Subtle diagonal specular reflection sheen across intact glass
        r.drawTRS('box', [pane.x + pane.normalX * 0.03, pane.y + 0.25, pane.z - 0.35], 0, [0.015, pane.h * 0.72, 0.32], [1.1, 1.25, 1.35, 0.16], 4, 0.45, 0);

        // Visible procedural spiderweb fracture pattern (radial + cross-ring cracks) when damaged!
        if (pane.state === 'cracked') {
          const cx = pane.x + pane.normalX * 0.04;
          const cy = pane.y + pane.crackY;
          const cz = pane.z + pane.crackZ;
          r.drawTRS('sphere', [cx, cy, cz], 0, [0.04, 0.12, 0.12], [1.15, 1.32, 1.42, 0.82], 4);
          for (let k = 0; k < 7; k++) {
            const ang = pane.crackSeed + k * 0.89 + (k % 2) * 0.14;
            const len = 0.65 + (k % 3) * 0.36;
            r.drawTRS('box', [cx, cy, cz], 0, [0.016, 0.028, len], [1.1, 1.32, 1.42, 0.78], 4, ang, 0);
            // Cross-ring fracture segment partway along radial crack
            const midR = len * 0.32;
            const my = cy + Math.sin(ang) * midR;
            const mz = cz + Math.cos(ang) * midR;
            r.drawTRS('box', [cx, my, mz], 0, [0.014, 0.022, 0.34], [1.0, 1.25, 1.38, 0.62], 4, ang + 1.45, 0);
          }
        }
      }

      // 2. Render physical tumbling glass shards
      for (const s of this.shards) {
        if (!s.active || Math.abs(s.z - camZ) > 85) continue;
        const fade = s.age > s.maxAge - 0.6 ? Math.max(0, (s.maxAge - s.age) / 0.6) : 1.0;
        r.drawTRS('box', [s.x, s.y, s.z], s.ry, [s.sx * fade, s.sy * fade, s.sz], [s.col[0], s.col[1], s.col[2], 0.78 * fade], 4, s.rx, s.rz);
      }

      gl.depthMask(true);
    }
  }

  window.DestructibleGlass = DestructibleGlass;
})();
