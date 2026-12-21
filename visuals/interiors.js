// visuals/interiors.js — 4 Unique Enterable Interiors, Vertical Fire Escapes & 2nd-Floor Balconies
// Features:
//  - 4 unique noir 1949 rooms nestled cleanly into recessed building bays:
//      1. Джаз-бар «Синий Сакс» (left, z=-40)
//      2. Аптека Сестры (right, z=-12)
//      3. Оружейный магазин «Латунный Калибр» (left, z=16)
//      4. Заброшенный офис «Детектив 1949» (right, z=44)
//  - Multiple entry/exit routes per room (2 destructible storefront windows + 1 open side doorway)
//  - Full AABB physics for walls, furniture, floors, and multi-level platforms (extensible to rooftops)
//  - Climbable wrought-iron fire-escape ladders leading to accessible 2nd-floor balconies (y = 4.55m)
//  - High-ground Drop-Slam shockwave when leaping from balconies
//  - Interactive tactical stashes inside each room (no changes to soul/XP/talent economy)
//  - Distance culling for unseen interiors & getNavigationObstacles() API for future AI bot navigation
(function () {
  'use strict';

  // Exact recessed building slots along the avenue (5 full enterable Noir 1949 interiors)
  const ROOM_SLOTS = [
    {
      id: 'bar',
      name: 'ДЖАЗОВЫЙ БАР «ПОСЛЕДНИЙ СВЕТ»',
      side: -1,
      z: -40,
      lightCol: [1.0, 0.56, 0.22],
      wallCol: [0.22, 0.12, 0.11],
      floorCol: [0.16, 0.11, 0.08],
      glassTint: [0.68, 0.58, 0.42],
      stashTitle: 'КРЕПКИЙ ЭЛИКСИР «ПОСЛЕДНИЙ СВЕТ»',
      stashCol: [1.0, 0.72, 0.24],
    },
    {
      id: 'police',
      name: 'ПОЛИЦЕЙСКИЙ УЧАСТОК №14',
      side: 1,
      z: -12,
      lightCol: [0.34, 0.78, 1.0],
      wallCol: [0.16, 0.20, 0.25],
      floorCol: [0.18, 0.20, 0.22],
      glassTint: [0.42, 0.74, 0.88],
      stashTitle: 'ТАБЕЛЬНЫЙ СЕЙФ УЧАСТКА',
      stashCol: [0.36, 0.86, 1.0],
    },
    {
      id: 'armory',
      name: 'ОРУЖЕЙНЫЙ МАГАЗИН «ЛАТУННЫЙ КАЛИБР»',
      side: -1,
      z: 16,
      lightCol: [1.0, 0.38, 0.22],
      wallCol: [0.20, 0.15, 0.13],
      floorCol: [0.14, 0.13, 0.14],
      glassTint: [0.76, 0.52, 0.42],
      stashTitle: 'ЛАТУННЫЙ ЯЩИК ПАТРОНОВ',
      stashCol: [1.0, 0.58, 0.22],
    },
    {
      id: 'hotel',
      name: 'ЗАБРОШЕННЫЙ ОТЕЛЬ «АСТОРИЯ-1928»',
      side: 1,
      z: 44,
      lightCol: [0.88, 0.72, 0.36],
      wallCol: [0.20, 0.14, 0.17],
      floorCol: [0.15, 0.11, 0.10],
      glassTint: [0.64, 0.56, 0.48],
      stashTitle: 'КЛЮЧ ОТ НОМЕРА 409',
      stashCol: [0.96, 0.80, 0.44],
    },
    {
      id: 'metro',
      name: 'ПОДЗЕМНАЯ СТАНЦИЯ МЕТРО «СИНЯЯ ЛИНИЯ»',
      side: 1,
      z: -68,
      lightCol: [0.28, 0.94, 0.82],
      wallCol: [0.14, 0.18, 0.20],
      floorCol: [0.12, 0.13, 0.15],
      glassTint: [0.36, 0.82, 0.78],
      stashTitle: 'ТАЙНИК ДЕЖУРНОГО МЕТРО',
      stashCol: [0.30, 0.98, 0.86],
    },
  ];

  class InteriorsSystem {
    constructor(game) {
      this.game = game;
      this.glass = typeof DestructibleGlass === 'function' ? new DestructibleGlass(game) : null;
      this.time = 0;

      this.rooms = [];
      this.walls = [];        // AABB solid walls for collisions & bot nav
      this.furniture = [];    // AABB furniture (tagged with lowCover for Stage 2)
      this.portals = [];      // Doorways & glass window openings
      this.platforms = [];    // Multi-level walkable platforms (balconies; roof-extensible)
      this.ladders = [];      // Climbable iron fire escapes
      this.stashes = [];      // Interactive tactical pickups inside each room

      this._buildLayout();
    }

    static getRecessedSlots() {
      return ROOM_SLOTS.map(s => ({ side: s.side, z: s.z }));
    }

    _buildLayout() {
      for (const cfg of ROOM_SLOTS) {
        const s = cfg.side; // -1 (left) or +1 (right)
        const frontX = s * 12.2;
        const backX = s * 19.2;
        const xMin = Math.min(frontX, backX);
        const xMax = Math.max(frontX, backX);
        const zMin = cfg.z - 6.2;
        const zMax = cfg.z + 6.2;
        const ceilY = 4.25;

        const room = {
          id: cfg.id,
          name: cfg.name,
          side: s,
          z: cfg.z,
          frontX,
          backX,
          xMin,
          xMax,
          zMin,
          zMax,
          ceilY,
          lightCol: cfg.lightCol,
          wallCol: cfg.wallCol,
          floorCol: cfg.floorCol,
          glassTint: cfg.glassTint,
          midX: (xMin + xMax) * 0.5,
        };
        this.rooms.push(room);

        // 1. Solid perimeter walls (Back wall + North & South side walls)
        this.walls.push({ id: `${cfg.id}_back`, roomId: cfg.id, xMin: backX - 0.3, xMax: backX + 0.3, yMin: 0, yMax: ceilY, zMin, zMax });
        this.walls.push({ id: `${cfg.id}_south`, roomId: cfg.id, xMin, xMax, yMin: 0, yMax: ceilY, zMin: zMin - 0.25, zMax: zMin + 0.25 });
        this.walls.push({ id: `${cfg.id}_north`, roomId: cfg.id, xMin, xMax, yMin: 0, yMax: ceilY, zMin: zMax - 0.25, zMax: zMax + 0.25 });

        // 2. Storefront openings (2 destructible glass windows + 1 open flanking doorway)
        const win1Z = cfg.z - 3.3;
        const win2Z = cfg.z + 0.9;
        const doorZ = cfg.z + 4.55;

        const pane1Id = `${cfg.id}_win1`;
        const pane2Id = `${cfg.id}_win2`;
        if (this.glass) {
          this.glass.registerPane({ id: pane1Id, roomId: cfg.id, x: frontX, y: 1.65, z: win1Z, w: 3.4, h: 2.8, normalX: -s, tint: cfg.glassTint });
          this.glass.registerPane({ id: pane2Id, roomId: cfg.id, x: frontX, y: 1.65, z: win2Z, w: 3.4, h: 2.8, normalX: -s, tint: cfg.glassTint });
        }
        this.portals.push({ id: pane1Id, roomId: cfg.id, x: frontX, zMin: win1Z - 1.7, zMax: win1Z + 1.7, yMax: 3.05, paneId: pane1Id });
        this.portals.push({ id: pane2Id, roomId: cfg.id, x: frontX, zMin: win2Z - 1.7, zMax: win2Z + 1.7, yMax: 3.05, paneId: pane2Id });
        this.portals.push({ id: `${cfg.id}_door`, roomId: cfg.id, x: frontX, zMin: doorZ - 1.2, zMax: doorZ + 1.2, yMax: 3.05, paneId: null });

        // 3. Unique interior furniture (with AABB collisions + lowCover flag for Stage 2!)
        const counterX = s * 16.0;
        this.furniture.push({
          id: `${cfg.id}_counter`,
          roomId: cfg.id,
          kind: cfg.id === 'office' ? 'desk' : 'counter',
          xMin: counterX - 0.55,
          xMax: counterX + 0.55,
          yMin: 0,
          yMax: 1.12,
          zMin: cfg.z - 2.6,
          zMax: cfg.z + 1.8,
          lowCover: true,
          vaultable: true,
          col: cfg.id === 'pharmacy' ? [0.76, 0.80, 0.80] : (cfg.id === 'bar' ? [0.28, 0.14, 0.08] : [0.24, 0.18, 0.12]),
        });

        // Back-wall tall fixture (piano / medicine cabinet / gun rack / filing cabinets)
        const rackX = s * 18.2;
        this.furniture.push({
          id: `${cfg.id}_fixture`,
          roomId: cfg.id,
          kind: cfg.id === 'bar' ? 'piano' : (cfg.id === 'pharmacy' ? 'cabinet' : (cfg.id === 'armory' ? 'gunrack' : 'files')),
          xMin: rackX - 0.55,
          xMax: rackX + 0.55,
          yMin: 0,
          yMax: 2.35,
          zMin: cfg.z - 3.6,
          zMax: cfg.z - 1.2,
          lowCover: false,
          vaultable: false,
          col: cfg.id === 'pharmacy' ? [0.24, 0.45, 0.44] : [0.14, 0.11, 0.10],
        });

        // 4. Interactive tactical stash behind the counter
        this.stashes.push({
          id: `${cfg.id}_stash`,
          roomId: cfg.id,
          x: s * 17.5,
          y: 0.95,
          z: cfg.z + 0.4,
          title: cfg.stashTitle,
          col: cfg.stashCol,
          available: true,
          respawnTimer: 0,
        });

        // 5. Accessible 2nd-Floor Iron Balcony (y = 4.55m — roof-extensible platform array!)
        const balcXMin = Math.min(s * 11.1, s * 14.3);
        const balcXMax = Math.max(s * 11.1, s * 14.3);
        this.platforms.push({
          id: `${cfg.id}_balcony`,
          roomId: cfg.id,
          level: 2,
          side: s,
          xMin: balcXMin,
          xMax: balcXMax,
          zMin: zMin + 0.4,
          zMax: zMax - 0.4,
          y: 4.55,
          railX: s * 11.15,
        });

        // 6. Climbable wrought-iron fire-escape ladder leading to the 2nd-floor balcony
        this.ladders.push({
          id: `${cfg.id}_ladder`,
          roomId: cfg.id,
          side: s,
          x: s * 11.45,
          z: zMin + 0.9,
          yMin: 0,
          yMax: 4.65,
          balconyX: s * 12.6,
        });
      }
    }

    reset() {
      this.time = 0;
      if (this.glass) this.glass.reset();
      for (const st of this.stashes) {
        st.available = true;
        st.respawnTimer = 0;
      }
    }

    // -------------------------------------------------------------------------
    // BOT NAVIGATION & COVER SYSTEM OBSTACLE INTERFACE
    // -------------------------------------------------------------------------
    getNavigationObstacles() {
      const brokenIds = new Set();
      if (this.glass) {
        for (const p of this.glass.panes) {
          if (p.state === 'broken') brokenIds.add(p.id);
        }
      }
      return {
        walls: this.walls.map(w => ({ ...w })),
        furniture: this.furniture.map(f => ({ ...f })),
        portals: this.portals.map(pt => ({
          ...pt,
          passable: !pt.paneId || brokenIds.has(pt.paneId),
        })),
        platforms: this.platforms.map(pl => ({ ...pl })),
        ladders: this.ladders.map(ld => ({ ...ld })),
        coverObjects: this.furniture.filter(f => f.lowCover).map(f => ({ ...f })),
      };
    }

    // -------------------------------------------------------------------------
    // BULLET RAYCAST AGAINST GLASS & INTERIOR WALLS
    // -------------------------------------------------------------------------
    raycastBullet(ray, maxT) {
      if (!this.glass) return null;
      return this.glass.raycast(ray, maxT);
    }

    // -------------------------------------------------------------------------
    // PHYSICS: MULTI-LEVEL FLOORS, LADDER CLIMBING, ROOM ENTRY & FURNITURE AABB
    // -------------------------------------------------------------------------
    getGroundHeight(x, z, curY) {
      const liftY = window.CAVisuals?.Lifts?.floor(x, z, curY);
      const roofY = window.CAVisuals?.Rooftops?.floor(x, z, curY, this.game?.buildings);
      if (liftY != null && roofY != null) return Math.max(liftY, roofY);
      if (liftY != null) return liftY;
      if (roofY != null) return roofY;
      const cellar=window.CAVisuals?.Cellars;
      if(cellar?.contains(x,z))return cellar.grade(Math.abs(x));
      let bestY = this.game.road?.bed?.(x,z) ?? 0;
      for (const pl of this.platforms) {
        if (x >= pl.xMin - 0.35 && x <= pl.xMax + 0.35 && z >= pl.zMin - 0.35 && z <= pl.zMax + 0.35) {
          if (curY >= pl.y - 0.65 && pl.y > bestY) {
            bestY = pl.y;
          }
        }
      }
      return bestY;
    }

    isInsideAnyRoom(x, z) {
      for (const rm of this.rooms) {
        if (x >= rm.xMin - 0.1 && x <= rm.xMax + 0.1 && z >= rm.zMin && z <= rm.zMax) return rm;
      }
      return null;
    }

    update(dt) {
      this.time += dt;
      if (this.glass) this.glass.update(dt);

      const g = this.game;
      const p = g && g.player;
      if (!p) return;

      // Update stash timers & check player pickup
      for (const st of this.stashes) {
        if (!st.available) {
          st.respawnTimer -= dt;
          if (st.respawnTimer <= 0) st.available = true;
          continue;
        }
        if (p.y < 2.2 && Math.hypot(p.x - st.x, p.z - st.z) < 1.85) {
          this._collectStash(st);
        }
      }
    }

    _collectStash(st) {
      const g = this.game;
      const p = g.player;
      st.available = false;
      st.respawnTimer = 38.0;

      if (st.roomId === 'bar') {
        p.hp = Math.min(p.maxHp, p.hp + 180);
        p.stamina = p.maxStamina;
        g.addFloatingText(st.x, st.y + 1.2, st.z, '🍸 ЭЛИКСИР: +180 HP & РЫВКИ', '#ffd166', 1.3);
      } else if (st.roomId === 'pharmacy') {
        p.hp = Math.min(p.maxHp, p.hp + 260);
        p.ward = Math.max(p.ward, 100);
        p.wardTime = Math.max(p.wardTime, 6.0);
        g.addFloatingText(st.x, st.y + 1.2, st.z, '🧪 СЫВОРОТКА: +260 HP & ЩИТ', '#5ce6b8', 1.3);
      } else if (st.roomId === 'armory') {
        p.ammo = p.maxAmmo;
        p.reloadTimer = 0;
        p.tempoTimer = Math.max(p.tempoTimer || 0, 6.0);
        g.addFloatingText(st.x, st.y + 1.2, st.z, '🔫 ЛАТУНЬ: ПАТРОНЫ & +25% ТЕМП', '#ff9640', 1.3);
      } else {
        p.qCd *= 0.6; p.eCd *= 0.6; p.rCd *= 0.6;
        g.addFloatingText(st.x, st.y + 1.2, st.z, '📁 ДОСЬЕ 1949: -40% КД УМЕНИЙ', '#a8f078', 1.3);
        g.speakHeroQuote(1.0);
      }
      g.spawnBurstParticles(st.x, st.y, st.z, st.col, 22, 7.5, 0.25);
      if (g.audio && typeof g.audio.playSoulSecure === 'function') {
        g.audio.playSoulSecure([st.x, st.y, st.z]);
      }
    }

    // Called from game.js updatePlayer(dt) for ladder climbing, room bounds, glass dash-through & high-ground slams
    updatePlayerPhysics(p, dt) {
      const g = this.game;

      // 1. Fire-Escape Ladder Climbing (press W or Space when next to a ladder)
      p.onLadder = false;
      if (!p.onZipline && !g.shopOpen && !g.directorActive) {
        for (const ld of this.ladders) {
          const dist = Math.hypot(p.x - ld.x, p.z - ld.z);
          if (dist < 1.35 && p.y >= ld.yMin - 0.1 && p.y <= ld.yMax + 0.3) {
            const climbing = g.keys['KeyW'] || g.keys['Space'];
            const descending = g.keys['KeyS'];
            // Walking input also drives climbing. Keep horizontal motion on the
            // ladder until we reach the balcony or step off at street level.
            const ascending = climbing && p.y < ld.yMax - 0.1;
            if (ascending || (descending && p.y > 0.15)) {
              p.vx = p.vz = 0;
              p.z = ld.z;
              p.x = ld.x;
            }
            if (ascending) {
              p.onLadder = true;
              p.vy = 6.8;
              p.y = Math.min(ld.yMax, p.y + 6.8 * dt);
              // Step cleanly onto the 2nd-floor balcony at the top!
              if (p.y >= 4.45) {
                p.y = 4.55;
                p.vy = 0;
                p.x += (ld.balconyX - p.x) * Math.min(1, dt * 10);
              }
            } else if (descending && p.y > 0.15) {
              p.onLadder = true;
              p.vy = -5.5;
              p.y = Math.max(0, p.y - 5.5 * dt);
            }
            break;
          }
        }
      }

      const cellar=window.CAVisuals?.Cellars;
      // Resolve bends before sampling the sloping floor, including dash frames.
      if(cellar && Math.abs(p.x)>34.2)cellar.constrain(p,p.z-p.vz*dt);
      const below=cellar?.contains(p.x,p.z);
      if(below){
        const bed=cellar.grade(Math.abs(p.x));
        if(p.vy===0 || p.y<bed){p.y=bed;p._peakY=bed;}
        if(p.y>bed+cellar.clearance-2.22){
          p.y=bed+cellar.clearance-2.22;
          p.vy=Math.min(-.01,p.vy);
        }
      }
      // Rooftop traversal: smooth ramp attachment, steam vent updrafts & automatic ledge mantling
      window.CAVisuals?.Rooftops?.update(p, dt, g);

      // Track peak fall height for automatic High-Ground Drop-Slam shockwave!
      if (p.y > 0.2) {
        p._peakY = Math.max(p._peakY || 0, p.y);
      }
      const floorY = this.getGroundHeight(p.x, p.z, p.y);

      // Stay attached to a descending grade; never snap a jump or fall to the bed.
      if (g.road?.flooded && !p.onLadder && !p.onZipline && floorY<=0 &&
          (p.y<floorY || (p.vy===0 && p.y<=0 && p.y-floorY<.32))) p.y=floorY;

      // High-ground gravity & landing onto balconies or street
      if (!p.onLadder && (p.y > floorY || p.vy !== 0)) {
        p.vy -= 24.0 * dt;
        p.y += p.vy * dt;
        if (p.y <= floorY) {
          const droppedHigh = !below && (p._peakY || 0) - floorY >= 3.2;
          p.y = floorY;
          p.vy = 0;
          p._peakY = floorY;
          if (p.pendingSlam || (droppedHigh && floorY <= 0.1)) {
            p.pendingSlam = false;
            g.audio.playAbility('Q', [p.x, 0.3, p.z]);
            g.spawnBurstParticles(p.x, 0.3, p.z, [1.0, 0.72, 0.22], 28, 10.0, 0.28);
            if (g.aftermath) {
              g.aftermath.addPyroScorch(p.x, p.z, 3.4);
              g.aftermath.triggerBlast(p.x, p.z, 7.8, 55);
            }
            if (this.glass) this.glass.blastRadius(p.x, p.z, 6.5);
            if (g.combatFeel) g.combatFeel.addShake(0.14);
            for (const c of g.creeps) {
              if (c.team === -1 && c.hp > 0 && Math.hypot(c.x - p.x, c.z - p.z) < 7.8) {
                g.damageCreep(c, 68 * p.spiritMult, true, '💥 ');
              }
            }
            if (droppedHigh) {
              g.addFloatingText(p.x, p.y + 2.4, p.z, '💥 УДАР С ВЫСОТЫ!', '#ffd166', 1.25);
            }
          }
        }
      }

      // 2. Horizontal bounds: street corridor [-11.4, +11.4] EXCEPT open room portals, interiors, lifts & rooftops!
      const rad = 0.52;
      if (window.CAVisuals?.Lifts?.constrain(p) || window.CAVisuals?.Rooftops?.constrain(p, g.buildings) || window.CAVisuals?.Avenue?.constrain(p)) {
        // Elevated lift/rooftop or courtyard bounds already applied, including during jumps.
      } else if (p.y >= 3.8) {
        // On 2nd-floor balcony level: allow stepping along balcony [-14.2 .. +14.2]
        let onBalc = null;
        for (const pl of this.platforms) {
          if (p.z >= pl.zMin - 0.6 && p.z <= pl.zMax + 0.6 && Math.sign(p.x) === pl.side) {
            onBalc = pl;
            break;
          }
        }
        if (onBalc) {
          if (onBalc.side < 0) p.x = Math.max(onBalc.xMin + 0.3, p.x);
          else p.x = Math.min(onBalc.xMax - 0.3, p.x);
        } else {
          p.x = Math.max(-11.4, Math.min(11.4, p.x));
        }
      } else {
        // Ground level: check if player is entering/inside one of the 4 rooms
        let activeRoom = null;
        for (const rm of this.rooms) {
          if (p.z >= rm.zMin + 0.2 && p.z <= rm.zMax - 0.2 && Math.sign(p.x) === rm.side) {
            activeRoom = rm;
            break;
          }
        }

        if (!activeRoom) {
          p.x = Math.max(-11.4, Math.min(11.4, p.x));
        } else {
          const s = activeRoom.side;
          const frontX = activeRoom.frontX;
          const crossingFront = (s < 0 && p.x < frontX + rad && p.x > frontX - rad)
            || (s > 0 && p.x > frontX - rad && p.x < frontX + rad);

          if (crossingFront) {
            // Check if aligned with an open doorway or glass window portal
            let matchedPortal = null;
            for (const pt of this.portals) {
              if (pt.roomId === activeRoom.id && p.z >= pt.zMin + 0.2 && p.z <= pt.zMax - 0.2) {
                matchedPortal = pt;
                break;
              }
            }
            if (!matchedPortal) {
              // Hit solid storefront pillar between windows
              if (s < 0) p.x = p.x > frontX ? Math.max(frontX + rad, p.x) : Math.min(frontX - rad, p.x);
              else p.x = p.x < frontX ? Math.min(frontX - rad, p.x) : Math.max(frontX + rad, p.x);
            } else if (matchedPortal.paneId && this.glass) {
              const pane = this.glass.panes.find(pn => pn.id === matchedPortal.paneId);
              if (pane && pane.state !== 'broken') {
                if (p.dashTimer > 0) {
                  // DASH STRAIGHT THROUGH GLASS!
                  this.glass.hitByDash(pane, p.dashDir);
                } else {
                  // Solid unbroken glass blocks normal walking until shot or dashed through!
                  if (s < 0) p.x = p.x > frontX ? Math.max(frontX + rad, p.x) : Math.min(frontX - rad, p.x);
                  else p.x = p.x < frontX ? Math.min(frontX - rad, p.x) : Math.max(frontX + rad, p.x);
                }
              }
            }
          }

          // Clamp inside room back & side walls if already past storefront
          const insideX = (s < 0 && p.x < frontX) || (s > 0 && p.x > frontX);
          if (insideX) {
            p.x = Math.max(activeRoom.xMin + rad, Math.min(activeRoom.xMax - rad, p.x));
            p.z = Math.max(activeRoom.zMin + rad, Math.min(activeRoom.zMax - rad, p.z));
          }
        }
      }

      // 3. Interior Furniture AABB Collisions (skipped when vaulting over lowCover!)
      if (p.y < 1.35 && !p.vaultTimer) {
        for (const f of this.furniture) {
          if (p.y >= f.yMax) continue;
          const cx = Math.max(f.xMin, Math.min(p.x, f.xMax));
          const cz = Math.max(f.zMin, Math.min(p.z, f.zMax));
          const dx = p.x - cx, dz = p.z - cz;
          const d = Math.hypot(dx, dz);
          if (d < rad) {
            if (d > 1e-4) {
              p.x = cx + (dx / d) * rad;
              p.z = cz + (dz / d) * rad;
            } else {
              p.x += (p.x < (f.xMin + f.xMax) * 0.5 ? -rad : rad);
            }
          }
        }
      }

      p.z = Math.max(-88, Math.min(76, p.z));
    }

    // -------------------------------------------------------------------------
    // DYNAMIC INTERIOR LIGHTING (culled by distance!)
    // -------------------------------------------------------------------------
    injectLights(r) {
      const p = this.game && this.game.player;
      if (!p) return;
      for (const rm of this.rooms) {
        const dist = Math.hypot(rm.midX - p.x, rm.z - p.z);
        if (dist < 22.0) {
          const flick = rm.id === 'office' ? (0.75 + 0.25 * Math.sin(this.time * 14)) : 1.0;
          r.addPointLight(rm.midX, 3.2, rm.z, 14.0, rm.lightCol[0] * flick, rm.lightCol[1] * flick, rm.lightCol[2] * flick);
        }
      }
    }

    // -------------------------------------------------------------------------
    // RENDER 4 INTERIORS, BALCONIES, LADDERS & STASHES (with Visibility Culling)
    // -------------------------------------------------------------------------
    render(r) {
      const camZ = r.camPos ? r.camPos[2] : 0;

      for (const rm of this.rooms) {
        const distZ = Math.abs(rm.z - camZ);
        if (distZ > 92) continue;
        const s = rm.side;
        const w = rm.xMax - rm.xMin;
        const d = rm.zMax - rm.zMin;
        const fx = rm.frontX;

        // Exterior Storefront Mullions & Art-Deco Cornice (visible up to 92m)
        const frameCol = [0.12, 0.11, 0.14];
        const brassCol = [0.76, 0.56, 0.24];
        // Top header beam & awning trim above windows
        r.drawTRS('box', [fx, 3.65, rm.z], 0, [0.45, 1.2, d], frameCol, 0);
        r.drawTRS('box', [fx - s * 0.26, 3.12, rm.z], 0, [0.12, 0.16, d + 0.2], brassCol, 7);
        // Vertical storefront mullions separating windows & doorway
        for (const mz of [rm.zMin, rm.z - 1.35, rm.z + 2.9, rm.zMax]) {
          r.drawTRS('box', [fx, 1.65, mz], 0, [0.36, 3.3, 0.42], frameCol, 0);
        }
        // Glowing themed neon room sign above storefront
        r.drawTRS('box', [fx - s * 0.28, 3.72, rm.z - 0.8], 0, [0.09, 0.48, 5.2], [rm.lightCol[0] * 1.35, rm.lightCol[1] * 1.35, rm.lightCol[2] * 1.35], 4);

        // Visibility culling: only render full room interior geometry when within 54m!
        if (distZ <= 54) {
          // Floor, Ceiling, Back Wall & Side Walls
          r.drawTRS('box', [rm.midX, 0.04, rm.z], 0, [w, 0.08, d], rm.floorCol, 0);
          r.drawTRS('box', [rm.midX, rm.ceilY, rm.z], 0, [w, 0.16, d], [0.09, 0.09, 0.11], 0);
          r.drawTRS('box', [rm.backX, rm.ceilY * 0.5, rm.z], 0, [0.35, rm.ceilY, d], rm.wallCol, 1);
          r.drawTRS('box', [rm.midX, rm.ceilY * 0.5, rm.zMin], 0, [w, rm.ceilY, 0.3], rm.wallCol, 1);
          r.drawTRS('box', [rm.midX, rm.ceilY * 0.5, rm.zMax], 0, [w, rm.ceilY, 0.3], rm.wallCol, 1);

          // Hanging interior lamp fixture
          r.drawTRS('cylinder', [rm.midX, 3.85, rm.z], 0, [0.06, 0.65, 0.06], [0.12, 0.12, 0.14], 7);
          r.drawTRS('sphere', [rm.midX, 3.45, rm.z], 0, [0.46, 0.32, 0.46], [rm.lightCol[0] * 1.6, rm.lightCol[1] * 1.6, rm.lightCol[2] * 1.6], 4);

          // Room-specific furniture
          for (const f of this.furniture) {
            if (f.roomId !== rm.id) continue;
            const fw = f.xMax - f.xMin, fh = f.yMax - f.yMin, fd = f.zMax - f.zMin;
            const fcx = (f.xMin + f.xMax) * 0.5, fcz = (f.zMin + f.zMax) * 0.5;
            r.drawTRS('box', [fcx, fh * 0.5, fcz], 0, [fw, fh, fd], f.col, f.kind === 'counter' ? 0 : 3);
            if (f.lowCover) {
              // Counter/desk top surface trim + themed accent prop
              r.drawTRS('box', [fcx, fh + 0.04, fcz], 0, [fw + 0.14, 0.08, fd + 0.12], brassCol, 7);
              if (rm.id === 'bar') {
                // Glowing jazz-bar bottles on counter
                for (let k = -1; k <= 1; k++) {
                  r.drawTRS('cylinder', [fcx, fh + 0.26, fcz + k * 0.7], 0, [0.11, 0.36, 0.11], [1.2, 0.62, 0.22], 4);
                }
              } else if (rm.id === 'office') {
                // Iconic 1949 green banker's lamp on desk
                r.drawTRS('box', [fcx, fh + 0.34, fcz - 0.6], 0, [0.24, 0.18, 0.42], [0.35, 1.55, 0.58], 4);
              } else if (rm.id === 'pharmacy') {
                // Glowing emerald medicine jars
                for (let k = -1; k <= 1; k++) {
                  r.drawTRS('cylinder', [fcx, fh + 0.24, fcz + k * 0.65], 0, [0.14, 0.32, 0.14], [0.32, 1.45, 1.05], 4);
                }
              }
            }
          }

          // Interactive Loot Stash
          for (const st of this.stashes) {
            if (st.roomId !== rm.id || !st.available) continue;
            const bob = Math.sin(this.time * 3.8 + st.z) * 0.14;
            r.drawTRS('box', [st.x, st.y + bob, st.z], this.time * 1.8, [0.58, 0.48, 0.58], [st.col[0] * 1.25, st.col[1] * 1.25, st.col[2] * 1.25], 4);
            r.drawTRS('torus', [st.x, 0.12, st.z], this.time * 2.2, [1.05, 0.08, 1.05], [st.col[0], st.col[1], st.col[2], 0.55], 4);
          }
        }
      }

      // Render 2nd-Floor Iron Balconies & Fire-Escape Ladders
      const ironCol = [0.10, 0.11, 0.13];
      for (const pl of this.platforms) {
        if (Math.abs((pl.zMin + pl.zMax) * 0.5 - camZ) > 95) continue;
        const pw = pl.xMax - pl.xMin;
        const pd = pl.zMax - pl.zMin;
        const px = (pl.xMin + pl.xMax) * 0.5;
        const pz = (pl.zMin + pl.zMax) * 0.5;
        // Balcony deck + front iron railing
        r.drawTRS('box', [px, pl.y - 0.1, pz], 0, [pw, 0.18, pd], ironCol, 7);
        r.drawTRS('box', [pl.railX, pl.y + 0.92, pz], 0, [0.08, 0.08, pd], [0.65, 0.48, 0.22], 7);
        for (let rz = pl.zMin; rz <= pl.zMax + 0.1; rz += 1.9) {
          r.drawTRS('box', [pl.railX, pl.y + 0.46, rz], 0, [0.06, 0.92, 0.06], ironCol, 7);
        }
      }

      for (const ld of this.ladders) {
        if (Math.abs(ld.z - camZ) > 95) continue;
        const h = ld.yMax - ld.yMin;
        // Two iron ladder rails + glowing amber climb rungs
        r.drawTRS('box', [ld.x, h * 0.5, ld.z - 0.36], 0, [0.08, h, 0.08], ironCol, 7);
        r.drawTRS('box', [ld.x, h * 0.5, ld.z + 0.36], 0, [0.08, h, 0.08], ironCol, 7);
        for (let ry = 0.45; ry < h; ry += 0.55) {
          r.drawTRS('box', [ld.x, ry, ld.z], 0, [0.06, 0.06, 0.76], [0.78, 0.58, 0.26], 7);
        }
      }

      // Render Destructible Glass Panes & Physical Shards last (translucent pass!)
      if (this.glass) this.glass.render(r);
    }
  }

  window.InteriorsSystem = InteriorsSystem;
})();
