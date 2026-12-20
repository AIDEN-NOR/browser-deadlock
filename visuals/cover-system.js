// visuals/cover-system.js — Tactical Cover, Peek & Shoot, Vaulting & Camera Anti-Clipping for Cursed Apple
// Features:
//  - Snap to high cover (pillars, walls) & low cover (interior counters, desks, balcony railings) with [G]
//  - Smooth Peek & Shoot when holding LMB (leans laterally from pillars/walls or rises over low counters)
//  - Smooth Vaulting over low obstacles with [Space]
//  - Smooth blended animation/pose transitions (coverBlend, peekBlend, vaultBlend)
//  - Real enemy damage blocking (blocks Guardian laser when tucked behind cover)
//  - Camera Wall & Ceiling Anti-Clipping (prevents camera from ever passing through walls or ceilings)
(function () {
  'use strict';

  class CoverSystem {
    constructor(game) {
      this.game = game;
      this.active = false;
      this.cover = null;        // { kind: 'pillar' | 'low' | 'wall', x, z, nx, nz, low, vaultable, obj }
      this.nearCover = null;    // nearest available cover candidate for HUD prompt

      // Smooth blended transition states (0..1)
      this.coverBlend = 0;
      this.peekBlend = 0;
      this.peekSide = 1;        // +1 right peek, -1 left peek

      // Vault state
      this.vaultActive = false;
      this.vaultTimer = 0;
      this.vaultDur = 0.36;
      this.vaultStart = [0, 0, 0];
      this.vaultEnd = [0, 0, 0];
    }

    reset() {
      this.active = false;
      this.cover = null;
      this.nearCover = null;
      this.coverBlend = 0;
      this.peekBlend = 0;
      this.vaultActive = false;
      this.vaultTimer = 0;
      const p = this.game && this.game.player;
      if (p) {
        p.inCover = false;
        p.coverBlend = 0;
        p.peekBlend = 0;
        p.vaultTimer = 0;
      }
    }

    // Find nearest cover surface (pillar, low furniture counter/desk, or room wall) within maxDist
    findNearestCover(px, py, pz, maxDist = 2.45) {
      const g = this.game;
      let best = null;
      let bestD = maxDist;

      // 1. Stone Cover Pillars (High Cover)
      if (g.pillars && py < 2.0) {
        for (const pil of g.pillars) {
          const dx = px - pil.x, dz = pz - pil.z;
          const dist = Math.hypot(dx, dz) - pil.r;
          if (dist < bestD) {
            const l = Math.hypot(dx, dz) || 1;
            const nx = dx / l, nz = dz / l;
            bestD = dist;
            best = {
              kind: 'pillar',
              label: 'КОЛОННА',
              snapX: pil.x + nx * (pil.r + 0.56),
              snapZ: pil.z + nz * (pil.r + 0.56),
              nx, nz, // normal pointing FROM cover TOWARD player
              low: false,
              vaultable: false,
              obj: pil,
            };
          }
        }
      }

      // 2. Low Interior Counters / Desks (Low Vaultable Cover!)
      if (g.interiors && g.interiors.furniture && py < 1.5) {
        for (const f of g.interiors.furniture) {
          if (!f.lowCover) continue;
          const cx = Math.max(f.xMin, Math.min(px, f.xMax));
          const cz = Math.max(f.zMin, Math.min(pz, f.zMax));
          const dx = px - cx, dz = pz - cz;
          const dist = Math.hypot(dx, dz);
          if (dist < bestD) {
            let nx = 0, nz = 0;
            if (dist > 1e-4) {
              nx = dx / dist; nz = dz / dist;
            } else {
              nx = px < (f.xMin + f.xMax) * 0.5 ? -1 : 1;
            }
            // Snap cleanly to the nearest face normal
            if (Math.abs(nx) >= Math.abs(nz)) { nx = Math.sign(nx) || 1; nz = 0; }
            else { nz = Math.sign(nz) || 1; nx = 0; }
            bestD = dist;
            best = {
              kind: 'low',
              label: f.kind === 'desk' ? 'СТОЛ' : 'СТОЙКА',
              snapX: nx !== 0 ? (nx > 0 ? f.xMax + 0.54 : f.xMin - 0.54) : cx,
              snapZ: nz !== 0 ? (nz > 0 ? f.zMax + 0.54 : f.zMin - 0.54) : cz,
              nx, nz,
              low: true,
              vaultable: true,
              obj: f,
            };
          }
        }
      }

      // 3. 2nd-Floor Balcony Iron Railings (Low Cover for sniping from height!)
      if (g.interiors && g.interiors.platforms && py >= 4.0) {
        for (const pl of g.interiors.platforms) {
          if (pz >= pl.zMin && pz <= pl.zMax && Math.sign(px) === pl.side) {
            const dist = Math.abs(px - pl.railX);
            if (dist < bestD) {
              bestD = dist;
              best = {
                kind: 'balcony_rail',
                label: 'ПЕРИЛА БАЛКОНА',
                snapX: pl.railX + pl.side * 0.58,
                snapZ: pz,
                nx: pl.side, nz: 0,
                low: true,
                vaultable: false,
                obj: pl,
              };
            }
          }
        }
      }

      return best;
    }

    // Toggle cover on [G]
    toggleCover() {
      const p = this.game && this.game.player;
      if (!p || p.onZipline || p.onLadder || this.vaultActive) return false;
      if (this.active) {
        this.exitCover();
        return true;
      }
      const cand = this.findNearestCover(p.x, p.y, p.z, 2.45);
      if (!cand) return false;
      this.active = true;
      this.cover = cand;
      p.inCover = true;
      p.vx = 0; p.vz = 0;
      if (this.game.audio && typeof this.game.audio.playDash === 'function') {
        this.game.audio.playDash();
      }
      return true;
    }

    exitCover() {
      this.active = false;
      this.cover = null;
      if (this.game && this.game.player) {
        this.game.player.inCover = false;
      }
    }

    // Attempt to vault over nearby low obstacle on [Space]
    tryVault() {
      const p = this.game && this.game.player;
      if (!p || p.onZipline || p.onLadder || this.vaultActive) return false;
      const cand = (this.active && this.cover && this.cover.vaultable)
        ? this.cover
        : this.findNearestCover(p.x, p.y, p.z, 1.85);
      if (!cand || !cand.vaultable || !cand.obj) return false;

      const f = cand.obj;
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      // Only vault if player is facing generally toward the obstacle (or already snapped to it)
      const towardDot = (-cand.nx) * fx + (-cand.nz) * fz;
      if (!this.active && towardDot < 0.25) return false;

      this.exitCover();
      this.vaultActive = true;
      this.vaultTimer = 0;
      p.vaultTimer = this.vaultDur;
      this.vaultStart = [p.x, p.y, p.z];

      // Land cleanly on the opposite side of the counter/desk
      const overX = cand.nx !== 0 ? (cand.nx > 0 ? f.xMin - 0.65 : f.xMax + 0.65) : p.x;
      const overZ = cand.nz !== 0 ? (cand.nz > 0 ? f.zMin - 0.65 : f.zMax + 0.65) : p.z;
      this.vaultEnd = [overX, p.y, overZ];

      if (this.game.audio && typeof this.game.audio.playDash === 'function') {
        this.game.audio.playDash();
      }
      this.game.spawnBurstParticles(p.x, p.y + 0.4, p.z, [0.95, 0.82, 0.55], 10, 4.5, 0.18);
      return true;
    }

    // Real enemy damage blocking: returns true if cover physically blocks an attacker at (ax, az)
    isBlockedFrom(ax, az) {
      const p = this.game && this.game.player;
      if (!p) return false;

      // 1. Tucked behind active cover (not peeking out to shoot)
      if (this.active && this.cover && this.coverBlend > 0.5 && this.peekBlend < 0.35) {
        const toAtkX = ax - p.x, toAtkZ = az - p.z;
        const l = Math.hypot(toAtkX, toAtkZ) || 1;
        // Cover normal points FROM cover TOWARD player, so attacker is on the opposite side when dot < -0.15
        const dot = (toAtkX / l) * this.cover.nx + (toAtkZ / l) * this.cover.nz;
        if (dot < -0.15) return true;
      }

      // 2. Standing inside any of the 4 interior rooms blocks direct street-level Guardian laser!
      if (this.game.interiors && this.game.interiors.isInsideAnyRoom(p.x, p.z)) {
        const rm = this.game.interiors.isInsideAnyRoom(p.x, p.z);
        // If attacker is outside on the avenue (|ax| < 11), room storefront walls shield the player
        if (rm && Math.abs(ax) < 11.5 && Math.abs(p.x) > 13.0) return true;
      }

      return false;
    }

    update(dt) {
      const g = this.game;
      const p = g && g.player;
      if (!p) return;

      // 1. Vaulting arc motion
      if (this.vaultActive) {
        this.vaultTimer += dt;
        p.vaultTimer = Math.max(0, this.vaultDur - this.vaultTimer);
        const t = Math.min(1, this.vaultTimer / this.vaultDur);
        const smooth = t * t * (3 - 2 * t);
        p.x = this.vaultStart[0] + (this.vaultEnd[0] - this.vaultStart[0]) * smooth;
        p.z = this.vaultStart[2] + (this.vaultEnd[2] - this.vaultStart[2]) * smooth;
        p.y = this.vaultStart[1] + Math.sin(t * Math.PI) * 1.05;
        p.vy = 0;
        if (t >= 1) {
          this.vaultActive = false;
          p.vaultTimer = 0;
          p.y = this.vaultStart[1];
        }
        return;
      }

      // 2. Refresh nearby cover candidate for HUD prompt
      this.nearCover = this.active ? this.cover : this.findNearestCover(p.x, p.y, p.z, 2.45);

      // Exit cover if player dashes, ziplines, or moves hard away with S
      if (this.active) {
        if (p.dashTimer > 0 || p.onZipline || p.onLadder || g.keys['KeyS']) {
          this.exitCover();
        }
      }

      // 3. Smooth cover & peek transitions
      const targetCover = this.active ? 1.0 : 0.0;
      this.coverBlend += (targetCover - this.coverBlend) * Math.min(1, dt * 11.0);

      const wantsPeek = this.active && (g.mouseDown || p.recoil > 0.15);
      const targetPeek = wantsPeek ? 1.0 : 0.0;
      this.peekBlend += (targetPeek - this.peekBlend) * Math.min(1, dt * 12.0);

      if (this.active && this.cover) {
        // Choose lateral peek side based on aim direction relative to cover tangent
        const tx = -this.cover.nz, tz = this.cover.nx;
        const aimX = Math.sin(p.yaw), aimZ = Math.cos(p.yaw);
        if (Math.abs(aimX * tx + aimZ * tz) > 0.1) {
          this.peekSide = (aimX * tx + aimZ * tz) >= 0 ? 1 : -1;
        }
        const peekOffset = this.cover.low ? 0.0 : (this.peekBlend * 0.72 * this.peekSide);
        const goalX = this.cover.snapX + tx * peekOffset;
        const goalZ = this.cover.snapZ + tz * peekOffset;
        const pull = Math.min(1, dt * 13.0);
        p.x += (goalX - p.x) * pull;
        p.z += (goalZ - p.z) * pull;
        p.vx = 0; p.vz = 0;

        // Subtle bonus regen while safely tucked in cover
        if (this.peekBlend < 0.25) {
          p.hp = Math.min(p.maxHp, p.hp + 18 * dt);
        }
      }

      // Publish blend values onto player for smooth camera & pose transitions
      p.inCover = this.active;
      p.coverBlend = this.coverBlend;
      p.peekBlend = this.peekBlend;
      p.coverLow = Boolean(this.cover && this.cover.low);
    }

    // -------------------------------------------------------------------------
    // CAMERA WALL & CEILING ANTI-CLIPPING
    // -------------------------------------------------------------------------
    clampCamera(cam) {
      const g = this.game;
      const p = g && g.player;
      if (!p || !cam || !cam.eye || !cam.target) return cam;

      if (Math.abs(p.x)>29 && window.CAVisuals?.Cellars) return cam;
      const eye = cam.eye.slice();
      const target = cam.target.slice();

      // Subtle tactical zoom & crouch offset when snapped to cover
      if (this.coverBlend > 0.01) {
        const crouchDrop = (1 - this.peekBlend) * 0.42 * this.coverBlend;
        eye[1] = Math.max(0.65, eye[1] - crouchDrop);
        // Pull camera slightly closer for cinematic over-the-shoulder noir cover framing
        const anchorX = p.x, anchorY = p.y + 1.45 - crouchDrop, anchorZ = p.z;
        const zoom = 1 - this.coverBlend * 0.18;
        eye[0] = anchorX + (eye[0] - anchorX) * zoom;
        eye[2] = anchorZ + (eye[2] - anchorZ) * zoom;
        eye[1] = Math.max(0.65, anchorY + (eye[1] - anchorY) * zoom);
      }

      // Anti-clipping ray-march from player shoulder -> desired camera eye
      const ox = p.x, oy = p.y + 1.45, oz = p.z;
      const dx = eye[0] - ox, dy = eye[1] - oy, dz = eye[2] - oz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 0.25) {
        const insideRoom = g.interiors ? g.interiors.isInsideAnyRoom(ox, oz) : null;
        let maxFrac = 1.0;

        // 1. Keep camera inside ceiling & room walls when inside an interior room
        if (insideRoom) {
          const margin = 0.42;
          const xMin = insideRoom.xMin + margin, xMax = insideRoom.xMax - margin;
          const zMin = insideRoom.zMin + margin, zMax = insideRoom.zMax - margin;
          const yMax = insideRoom.ceilY - 0.35;
          if (eye[1] > yMax && dy > 0.01) maxFrac = Math.min(maxFrac, (yMax - oy) / dy);
          if (eye[0] < xMin && dx < -0.01) maxFrac = Math.min(maxFrac, (xMin - ox) / dx);
          if (eye[0] > xMax && dx > 0.01) maxFrac = Math.min(maxFrac, (xMax - ox) / dx);
          if (eye[2] < zMin && dz < -0.01) maxFrac = Math.min(maxFrac, (zMin - oz) / dz);
          if (eye[2] > zMax && dz > 0.01) maxFrac = Math.min(maxFrac, (zMax - oz) / dz);
        } else if (p.y < 3.6) {
          // On the street: prevent camera from clipping into solid side tenement facades (±13.3m)
          const streetWall = 13.1;
          if (eye[0] < -streetWall && dx < -0.01) {
            if (!(g.interiors && g.interiors.isInsideAnyRoom(eye[0], eye[2]))) {
              maxFrac = Math.min(maxFrac, (-streetWall - ox) / dx);
            }
          }
          if (eye[0] > streetWall && dx > 0.01) {
            if (!(g.interiors && g.interiors.isInsideAnyRoom(eye[0], eye[2]))) {
              maxFrac = Math.min(maxFrac, (streetWall - ox) / dx);
            }
          }
        }

        // 2. Prevent camera from clipping inside stone cover pillars
        if (g.pillars) {
          for (const pil of g.pillars) {
            const pr = pil.r + 0.32;
            const steps = 6;
            for (let s = 1; s <= steps; s++) {
              const f = (s / steps) * maxFrac;
              const sx = ox + dx * f, sz = oz + dz * f;
              if (Math.hypot(sx - pil.x, sz - pil.z) < pr && (oy + dy * f) < pil.h) {
                maxFrac = Math.min(maxFrac, Math.max(0.28, (s - 1) / steps));
                break;
              }
            }
          }
        }

        maxFrac = Math.max(0.28, Math.min(1.0, maxFrac));
        eye[0] = ox + dx * maxFrac;
        eye[1] = Math.max(0.65, oy + dy * maxFrac);
        eye[2] = oz + dz * maxFrac;
      }

      return { eye, target };
    }

    // Minimalist Art-Deco HUD cover / vault / ladder contextual prompt
    renderHudPrompt(ctx) {
      const g = this.game;
      const p = g && g.player;
      if (!p || g.shopOpen || g.victory || g.directorActive) return;

      if (this.active && this.cover) {
        const hint = this.cover.vaultable
          ? `🛡 В УКРЫТИИ (${this.cover.label}) · [ЛКМ] ВЫГЛЯНУТЬ · [SPACE] ПЕРЕПРЫГНУТЬ · [G] ВЫЙТИ`
          : `🛡 В УКРЫТИИ (${this.cover.label}) · [ЛКМ] ВЫГЛЯНУТЬ · [G] ВЫЙТИ`;
        g.drawPill(ctx, 960, 868, hint, '#78e8ff');
      } else if (this.nearCover) {
        const hint = this.nearCover.vaultable
          ? `[G] УКРЫТЬСЯ (${this.nearCover.label}) · [SPACE] ПЕРЕПРЫГНУТЬ`
          : `[G] УКРЫТЬСЯ ЗА ${this.nearCover.label}`;
        g.drawPill(ctx, 960, 868, hint, '#ffd97d');
      } else if (p.onLadder) {
        g.drawPill(ctx, 960, 868, '🪜 ПОЖАРНАЯ ЛЕСТНИЦА · [W / SPACE] ВВЕРХ НА БАЛКОН', '#ffd166');
      }
    }
  }

  window.CoverSystem = CoverSystem;
})();
