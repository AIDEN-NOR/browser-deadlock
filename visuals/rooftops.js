// Brass Bridge Rooftop Network, Parkour & Rooftop-to-Rooftop Ziplines:
// Walkable building roofs, elevated iron catwalks, Mid-Lane Brass Skywalk,
// smooth ramps, pressurized steam vent updrafts, automatic ledge mantling,
// and bidirectional glowing rooftop ziplines. Zero invisible walls.
(function(V) {
  'use strict';

  // Walkable elevated decks: flat roofs, catwalks, and mid-lane skywalk.
  // Aligned with actual rendered building heights at z = -54, -40, -26, -12, +2, +16.
  const decks = [
    // East rooftop corridor (side = +1)
    { id: 'east_roof_54', xMin: 13.8, xMax: 26.3, zMin: -60.5, zMax: -47.5, y: 22.2, kind: 'roof', side: 1, skirt: 2.2 },
    { id: 'east_roof_40', xMin: 13.8, xMax: 25.8, zMin: -46.9, zMax: -33.1, y: 26.4, kind: 'roof', side: 1, skirt: 2.6 },
    { id: 'east_roof_26', xMin: 13.8, xMax: 25.3, zMin: -32.8, zMax: -19.2, y: 22.2, kind: 'roof', side: 1, skirt: 2.2 },
    { id: 'east_roof_16', xMin: 13.8, xMax: 24.0, zMin: 9.5,   zMax: 22.5,  y: 26.4, kind: 'roof', side: 1, skirt: 2.6 },

    // Mid-lane Brass Skywalk spanning across the avenue at z = -26, y = 22.2
    { id: 'mid_skywalk', xMin: -14.2, xMax: 14.2, zMin: -27.7, zMax: -24.3, y: 22.2, kind: 'skywalk', side: 0 },

    // West rooftop corridor (side = -1):
    // Cantilevered facade catwalk at x in [-13.6, -10.2] clears the tall z=-40 brick facade (-13.8) completely.
    { id: 'west_catwalk_join', xMin: -18.5, xMax: -10.2, zMin: -63.0, zMax: -59.0, y: 20.0, kind: 'catwalk', side: -1 },
    { id: 'west_catwalk_south', xMin: -13.6, xMax: -10.2, zMin: -60.0, zMax: -28.0, y: 20.0, kind: 'catwalk', side: -1 },
    { id: 'west_landing_26', xMin: -14.2, xMax: -10.2, zMin: -28.2, zMax: -23.5, y: 22.2, kind: 'catwalk', side: -1 },
    { id: 'west_catwalk_north', xMin: -13.6, xMax: -10.2, zMin: -23.8, zMax: -17.5, y: 22.2, kind: 'catwalk', side: -1 },
    { id: 'west_roof_12_join', xMin: -16.5, xMax: -10.2, zMin: -18.8, zMax: -14.5, y: 22.2, kind: 'catwalk', side: -1 },
    { id: 'west_roof_12', xMin: -26.0, xMax: -13.8, zMin: -18.8, zMax: -5.2, y: 22.2, kind: 'roof', side: -1, skirt: 1.2 },
    { id: 'west_roof_02', xMin: -25.2, xMax: -13.8, zMin: -4.8, zMax: 8.8, y: 18.0, kind: 'roof', side: -1, skirt: 1.4 },
  ];

  // Wide, solid, gently sloped iron staircases connecting every roof tier!
  const ramps = [
    { id: 'east_ramp_lift', xMin: 16.0, xMax: 22.0, z0: -62.8, z1: -60.5, y0: 20.0, y1: 22.2 },
    { id: 'east_ramp_40', xMin: 20.5, xMax: 24.8, z0: -51.7, z1: -46.9, y0: 22.2, y1: 26.4 },
    { id: 'east_ramp_26', xMin: 15.2, xMax: 19.6, z0: -33.1, z1: -28.7, y0: 26.4, y1: 22.2 },
    { id: 'west_ramp_26', xMin: -13.6, xMax: -10.2, z0: -31.6, z1: -28.2, y0: 20.0, y1: 22.2 },
    { id: 'west_ramp_02', xMin: -22.5, xMax: -18.2, z0: -5.2, z1: -1.0, y0: 22.2, y1: 18.0 },
  ];

  // Industrial rooftop steam updraft vents (boost players onto higher roofs).
  const vents = [
    { id: 'east_vent', x: 18.4, y: 22.2, z: -49.2, r: 1.55, boost: 12.2 },
    { id: 'west_vent', x: -16.8, y: 18.0, z: -2.6, r: 1.55, boost: 12.2 },
  ];

  // Bidirectional Rooftop-to-Rooftop Ziplines!
  // Each cable connects roof point A (floor height a.roofY) to roof point B (floor height b.roofY).
  const ziplines = [
    {
      id: 'zip_w68_to_e40',
      name: 'ЗИПЛАЙН: КРЫША ↔ СНАЙПЕРСКАЯ',
      a: { x: -15.6, y: 22.85, z: -63.0, roofY: 20.0 },
      b: { x: 15.6,  y: 29.25, z: -40.0, roofY: 26.4 },
      sag: 1.2
    },
    {
      id: 'zip_e40_to_w12',
      name: 'ЗИПЛАЙН: МИД ↔ СЕВЕРНАЯ КРЫША',
      a: { x: 15.6,  y: 29.25, z: -34.5, roofY: 26.4 },
      b: { x: -15.6, y: 25.05, z: -12.0, roofY: 22.2 },
      sag: 1.1
    },
    {
      id: 'zip_w02_to_e16',
      name: 'ЗИПЛАЙН: СЕВЕР ↔ БАШНЯ СТРАЖА',
      a: { x: -15.6, y: 20.85, z: 5.5,  roofY: 18.0 },
      b: { x: 15.6,  y: 29.25, z: 16.0, roofY: 26.4 },
      sag: 1.0
    },
    {
      id: 'zip_east_express',
      name: 'ВОСТОЧНЫЙ ЭКСПРЕСС ПО КРЫШАМ',
      a: { x: 16.8, y: 25.05, z: -21.0, roofY: 22.2 },
      b: { x: 16.8, y: 29.25, z: 13.5,  roofY: 26.4 },
      sag: 1.1
    },
    {
      id: 'zip_west_express',
      name: 'ЗАПАДНЫЙ ЭКСПРЕСС ПО КРЫШАМ',
      a: { x: -12.0, y: 22.85, z: -61.5, roofY: 20.0 },
      b: { x: -15.8, y: 25.05, z: -15.5, roofY: 22.2 },
      sag: 1.4
    }
  ];

  let ventCooldown = 0;
  let steamTimer = 0;

  function reset() {
    ventCooldown = 0;
    steamTimer = 0;
  }

  function cablePos(line, t) {
    const u = Math.max(0, Math.min(1, t));
    const sag = 4 * u * (1 - u) * (line.sag || 1.0);
    return {
      x: line.a.x + (line.b.x - line.a.x) * u,
      y: line.a.y + (line.b.y - line.a.y) * u - sag,
      z: line.a.z + (line.b.z - line.a.z) * u
    };
  }

  function cableLength(line) {
    return Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y, line.b.z - line.a.z);
  }

  // Find nearest rooftop zipline anchor (or mid-air cable grab) within reach.
  function findZipline(p) {
    if (!p || p.onZipline || p.onLadder || p.y < 14.0) return null;
    let best = null, bestDist = 4.6;
    for (const line of ziplines) {
      const da = Math.hypot(p.x - line.a.x, p.z - line.a.z);
      if (da < bestDist && Math.abs(p.y - line.a.roofY) < 4.0) {
        bestDist = da;
        best = { line, t: 0.02, dir: 1 };
      }
      const db = Math.hypot(p.x - line.b.x, p.z - line.b.z);
      if (db < bestDist && Math.abs(p.y - line.b.roofY) < 4.0) {
        bestDist = db;
        best = { line, t: 0.98, dir: -1 };
      }
    }
    return best;
  }

  function useZipline(p, audio) {
    const hit = findZipline(p);
    if (!hit) return false;
    const { line, t, dir } = hit;
    const pos = cablePos(line, t);
    p.onZipline = true;
    p._roofZip = { line, t, dir, speed: 27.0, len: cableLength(line) };
    p.dashTimer = p.slideTimer = p.vx = p.vy = p.vz = 0;
    p.pendingSlam = false;
    p.x = pos.x;
    p.y = pos.y - 2.35;
    p.z = pos.z;
    p._peakY = p.y;
    // Face along the cable toward destination roof
    const tx = (line.b.x - line.a.x) * dir;
    const tz = (line.b.z - line.a.z) * dir;
    p.yaw = Math.atan2(tx, tz);
    if (audio && typeof audio.setZiplineActive === 'function') {
      audio.setZiplineActive(true);
    }
    return true;
  }

  function detachZipline(p, slam, audio) {
    if (!p || !p._roofZip) return false;
    p._roofZip = null;
    p.onZipline = false;
    if (audio && typeof audio.setZiplineActive === 'function') {
      audio.setZiplineActive(false);
    }
    p.vy = slam ? -11.5 : 0;
    p.pendingSlam = !!slam;
    return true;
  }

  function tickZipline(p, dt, game) {
    if (!p || !p._roofZip) return false;
    const rz = p._roofZip;
    const stepT = (rz.speed * dt) / Math.max(1, rz.len);
    rz.t += rz.dir * stepT;

    const arrived = (rz.dir > 0 && rz.t >= 1) || (rz.dir < 0 && rz.t <= 0);
    if (arrived) {
      const dest = rz.dir > 0 ? rz.line.b : rz.line.a;
      p.x = dest.x;
      p.y = dest.roofY;
      p.z = dest.z;
      p.vx = p.vy = p.vz = 0;
      p._peakY = dest.roofY;
      p.pendingSlam = false;
      p._roofZip = null;
      p.onZipline = false;
      if (game?.audio?.setZiplineActive) game.audio.setZiplineActive(false);
      if (game?.spawnBurstParticles) {
        game.spawnBurstParticles(dest.x, dest.roofY + 0.3, dest.z, [0.48, 1.0, 0.32], 14, 5.2, 0.2);
      }
      return true;
    }

    const pos = cablePos(rz.line, rz.t);
    p.x = pos.x;
    p.y = pos.y - 2.35;
    p.z = pos.z;
    p._peakY = p.y;
    p.vx = (rz.line.b.x - rz.line.a.x) * rz.dir * (rz.speed / Math.max(1, rz.len));
    p.vz = (rz.line.b.z - rz.line.a.z) * rz.dir * (rz.speed / Math.max(1, rz.len));
    p.vy = 0;
    if (game?.audio?.updateRailSound) game.audio.updateRailSound(rz.speed, 0.25);
    if (game?.particles && Math.random() < 0.72) {
      game.particles.push({
        x: pos.x, y: pos.y - 0.1, z: pos.z,
        vx: (Math.random() - 0.5) * 3.0,
        vy: -1.4 - Math.random() * 1.8,
        vz: (Math.random() - 0.5) * 3.0,
        color: [0.58, 1.0, 0.24],
        size: 0.06,
        age: 0,
        maxAge: 0.26,
      });
    }
    return true;
  }

  function rampY(rm, z) {
    const t = Math.max(0, Math.min(1, (z - rm.z0) / (rm.z1 - rm.z0)));
    return rm.y0 + (rm.y1 - rm.y0) * t;
  }

  function floor(x, z, curY, buildings) {
    let best = undefined;

    // 1. Check sloped ramps first for smooth climbing/descending without early snapping.
    for (const rm of ramps) {
      const zLo = Math.min(rm.z0, rm.z1), zHi = Math.max(rm.z0, rm.z1);
      if (x >= rm.xMin - 0.25 && x <= rm.xMax + 0.25 && z >= zLo && z <= zHi) {
        const y = rampY(rm, z);
        if (curY >= y - 1.05 && curY <= y + 1.35) {
          return y;
        }
      }
    }

    // 2. Check explicit rooftop decks, catwalks, and mid-lane skywalk.
    for (const d of decks) {
      if (x >= d.xMin - 0.35 && x <= d.xMax + 0.35 && z >= d.zMin - 0.35 && z <= d.zMax + 0.35) {
        if (curY >= d.y - 0.85 && (best === undefined || d.y > best)) {
          best = d.y;
        }
      }
    }

    // 3. Every building roof in game.buildings is walkable!
    if (buildings && curY >= 12.0) {
      for (const b of buildings) {
        if (!b) continue;
        const hw = b.w * 0.5 + 0.3, hd = b.d * 0.5 + 0.3;
        if (Math.abs(x - b.x) <= hw && Math.abs(z - b.z) <= hd) {
          if (curY >= b.h - 0.9 && (best === undefined || b.h > best)) {
            best = b.h;
          }
        }
      }
    }

    return best;
  }

  // Zero invisible walls on rooftops!
  // Above balcony/street height (y >= 11.5), allow complete horizontal freedom across
  // all roofs, skywalks, catwalks, and mid-air jumps — only clamp outer map void |x| <= 26.8.
  function constrain(p, buildings) {
    if (p.y < 11.5) return false;
    p.x = Math.max(-26.8, Math.min(26.8, p.x));
    return true;
  }

  function soundVent(audio) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.28);
    v.gain.setValueAtTime(0.001, t);
    v.gain.linearRampToValueAtTime(0.14, t + 0.04);
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    o.connect(v); v.connect(audio.master);
    o.start(t); o.stop(t + 0.36);
  }

  function soundMantle(audio) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(220, t + 0.11);
    v.gain.setValueAtTime(0.001, t);
    v.gain.linearRampToValueAtTime(0.12, t + 0.015);
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(v); v.connect(audio.master);
    o.start(t); o.stop(t + 0.16);
  }

  function update(p, dt, game) {
    if (!p || p.onZipline || p.onLadder) return;
    if (ventCooldown > 0) ventCooldown = Math.max(0, ventCooldown - dt);
    if (p._mantleTimer > 0) p._mantleTimer = Math.max(0, p._mantleTimer - dt);

    // 1. Smoothly hug sloped rooftop staircases when walking up or down
    if (p.y >= 16.5 && (p.vy || 0) <= 0.35) {
      for (const rm of ramps) {
        if (p.x >= rm.xMin - 0.35 && p.x <= rm.xMax + 0.35 &&
            p.z >= Math.min(rm.z0, rm.z1) - 0.35 && p.z <= Math.max(rm.z0, rm.z1) + 0.35) {
          const ry = rampY(rm, p.z);
          if (Math.abs(p.y - ry) <= 1.15) {
            p.y = ry;
            p.vy = 0;
            p._peakY = ry;
            break;
          }
        }
      }
    }

    // 2. Volumetric physical steam plumes rising from rooftop vents (uses soft GPU shader particles!)
    steamTimer -= dt;
    if (steamTimer <= 0 && game) {
      steamTimer = 0.065;
      const ps = game.atmosphere?.particles;
      for (const v of vents) {
        const dist = Math.hypot((p.x || 0) - v.x, (p.z || 0) - v.z);
        if (dist > 65) continue;
        if (ps && typeof ps.spawn === 'function') {
          // Layered colorful noir steam: warm amber-gold core + luminous turquoise-pearl billow
          for (let k = 0; k < 2; k++) {
            const ang = Math.random() * Math.PI * 2;
            const rr = Math.random() * v.r * 0.62;
            const warm = k === 0 && Math.random() < 0.45;
            const col = warm
              ? [1.0, 0.74, 0.36]
              : (Math.random() < 0.6 ? [0.42, 0.94, 0.92] : [0.76, 0.92, 0.98]);
            ps.spawn(
              v.x + Math.cos(ang) * rr,
              v.y + 0.35 + Math.random() * 0.25,
              v.z + Math.sin(ang) * rr,
              (Math.random() - 0.5) * 0.85,
              3.4 + Math.random() * 2.4,
              (Math.random() - 0.5) * 0.85,
              1.35 + Math.random() * 0.85,
              0.55 + Math.random() * 0.25,
              2.2 + Math.random() * 0.9,
              col[0], col[1], col[2],
              warm ? 0.34 : 0.28,
              0, 0.65
            );
          }
        }
        // Subtle rising luminous mist sparks for depth & motion readability
        if (game.particles && Math.random() < 0.45) {
          const ang = Math.random() * Math.PI * 2;
          const rr = Math.random() * v.r * 0.55;
          game.particles.push({
            x: v.x + Math.cos(ang) * rr,
            y: v.y + 0.4,
            z: v.z + Math.sin(ang) * rr,
            vx: (Math.random() - 0.5) * 0.9,
            vy: 4.2 + Math.random() * 2.5,
            vz: (Math.random() - 0.5) * 0.9,
            color: Math.random() < 0.35 ? [1.0, 0.76, 0.34] : [0.46, 0.98, 0.94],
            size: 0.08,
            age: 0,
            maxAge: 0.65 + Math.random() * 0.35
          });
        }
      }
    }

    // 3. Steam Vent Updrafts
    if (ventCooldown <= 0 && p.y >= 16.5) {
      for (const v of vents) {
        if (Math.hypot(p.x - v.x, p.z - v.z) <= v.r && Math.abs(p.y - v.y) <= 0.75) {
          p.vy = v.boost;
          p.y = v.y + 0.15;
          p._peakY = v.y;
          p.pendingSlam = false;
          ventCooldown = 0.65;
          soundVent(game?.audio);
          if (game?.spawnBurstParticles) {
            game.spawnBurstParticles(v.x, v.y + 0.3, v.z, [0.55, 0.92, 0.96], 18, 6.5, 0.22);
          }
          if (game?.addFloatingText) {
            game.addFloatingText(v.x, v.y + 2.2, v.z, '💨 ПОТОК ПАРА', '#72f2eb', 0.85);
          }
          break;
        }
      }
    }

    // 3. Automatic Ledge Mantle onto nearby slightly higher roofs
    if (p.y >= 15.0 && (Math.abs(p.vy || 0) > 0.05 || p.dashTimer > 0)) {
      const probeX = p.x + (p.vx || 0) * 0.08;
      const probeZ = p.z + (p.vz || 0) * 0.08;
      for (const d of decks) {
        if (probeX >= d.xMin - 0.45 && probeX <= d.xMax + 0.45 &&
            probeZ >= d.zMin - 0.45 && probeZ <= d.zMax + 0.45) {
          const diff = d.y - p.y;
          if (diff >= 0.25 && diff <= 2.45 && (p.vy || 0) > -8.5) {
            p.y = d.y;
            p.vy = 0;
            p._peakY = d.y;
            p._mantleTimer = 0.22;
            p.x = Math.max(d.xMin + 0.25, Math.min(d.xMax - 0.25, probeX));
            p.z = Math.max(d.zMin + 0.25, Math.min(d.zMax - 0.25, probeZ));
            soundMantle(game?.audio);
            if (game?.spawnBurstParticles) {
              game.spawnBurstParticles(p.x, d.y + 0.1, p.z, [0.95, 0.78, 0.42], 8, 3.2, 0.14);
            }
            break;
          }
        }
      }
    }
  }

  function rayHit(ray, maxT) {
    if (ray.dy >= -0.001) return null;
    let bestT = maxT, hit = null;
    for (const d of decks) {
      const t = (d.y - ray.oy) / ray.dy;
      if (t > 0.05 && t < bestT) {
        const x = ray.ox + t * ray.dx, z = ray.oz + t * ray.dz;
        if (x >= d.xMin && x <= d.xMax && z >= d.zMin && z <= d.zMax) {
          bestT = t;
          hit = { kind: 'wall', t, obj: null, point: [x, d.y, z], normal: [0, 1, 0] };
        }
      }
    }
    return hit;
  }

  function prompt(p) {
    if (!p) return '';
    if (p._roofZip) return '⚡ ПЕРЕЛЁТ ПО КРЫШАМ — [SPACE] СПРЫГНУТЬ';
    const zip = findZipline(p);
    if (zip) return '⚡ [F] ' + zip.line.name;
    if (p.y >= 16.5) {
      for (const v of vents) {
        if (Math.hypot(p.x - v.x, p.z - v.z) <= v.r + 1.4 && Math.abs(p.y - v.y) <= 1.0) {
          return '💨 ПАРОВОЙ ПОТОК — ВСТАНЬ ДЛЯ ПОДЪЁМА';
        }
      }
    }
    return '';
  }

  const iron = [0.085, 0.115, 0.16], darkIron = [0.055, 0.072, 0.105];
  const brass = [0.73, 0.42, 0.14], lamp = [1, 0.72, 0.26];
  const cyan = [0.23, 1, 0.87], zipCol = [0.54, 1.0, 0.18];

  function build(renderer) {
    const b = new V.MeshBatch();
    const pipe = (a, d, r, col, g = 0) => b.tube(a, d, r, r, col, { sides: 8, g });

    // 1. Mid-Lane Brass Skywalk at z = -26, y = 22.2
    const skyZ = -26.0, skyY = 22.2;
    b.box(0, skyY - 0.16, skyZ, 28.4, 0.32, 3.4, iron);
    for (const a of [-1, 1]) {
      const edge = skyZ + a * 1.64;
      b.box(0, skyY - 0.24, edge, 28.2, 0.30, 0.16, brass);
      b.box(0, skyY + 0.015, edge - a * 0.16, 28.0, 0.025, 0.055, cyan, { g: 2 });
      b.box(0, skyY + 1.02, edge, 28.0, 0.09, 0.10, brass);
      b.box(0, skyY + 0.54, edge, 28.0, 0.05, 0.07, iron);
      for (let x = -14; x <= 14; x += 2) {
        b.box(x, skyY + 0.51, edge, 0.09, 1.02, 0.09, iron);
        if (x < 14) {
          pipe([x, skyY - 0.14, edge], [x + 1, skyY - 0.86, edge], 0.06, iron);
          pipe([x + 1, skyY - 0.86, edge], [x + 2, skyY - 0.14, edge], 0.06, iron);
        }
      }
    }

    // 2. West Elevated Catwalks & Mid-Lane Landing Deck
    for (const d of decks) {
      if (d.kind !== 'catwalk') continue;
      const cx = (d.xMin + d.xMax) * 0.5, cz = (d.zMin + d.zMax) * 0.5;
      const w = d.xMax - d.xMin, l = d.zMax - d.zMin;
      b.box(cx, d.y - 0.16, cz, w, 0.32, l, iron);
      b.box(d.xMax - 0.12, d.y + 0.015, cz, 0.08, 0.03, l - 0.4, lamp, { g: 1.5 });
      if (d.id === 'west_catwalk_south' || d.id === 'west_catwalk_north') {
        const rx = d.xMax - 0.08;
        b.box(rx, d.y + 0.98, cz, 0.09, 0.09, l, brass);
        b.box(rx, d.y + 0.50, cz, 0.06, 0.06, l, iron);
        for (let zz = d.zMin + 0.5; zz <= d.zMax - 0.4; zz += 2.6) {
          b.box(rx, d.y + 0.49, zz, 0.08, 0.98, 0.08, iron);
        }
      }
      for (let zz = d.zMin + 2.0; zz <= d.zMax - 1.5; zz += 6.5) {
        pipe([d.xMin, d.y - 2.6, zz], [d.xMax - 0.2, d.y - 0.2, zz], 0.11, darkIron);
      }
    }

    // 3. Solid Rooftop Terrace Decks & Parapet Corner Lanterns on walkable building roofs
    for (const d of decks) {
      if (d.kind !== 'roof') continue;
      const cx = (d.xMin + d.xMax) * 0.5, cz = (d.zMin + d.zMax) * 0.5;
      const w = d.xMax - d.xMin, l = d.zMax - d.zMin;
      const streetEdge = d.side > 0 ? d.xMin + 0.18 : d.xMax - 0.18;
      const outerEdge = d.side > 0 ? d.xMax - 0.18 : d.xMin + 0.18;
      // Solid architectural roof plinth underneath so the deck never floats over shorter industrial buildings
      const sk = d.skirt || 0.6;
      b.box(cx, d.y - (sk + 0.08) * 0.5, cz, w, sk - 0.08, l, [0.11, 0.13, 0.17]);
      // Staggered sheet metal panels over a continuous waterproof substrate.
      b.box(cx,d.y-.046,cz,w,.068,l,[.032,.04,.05]);
      const metal={m:V.MAT.metal};
      for(let row=0;row<6;row++){
        const pz=d.zMin+(row+.5)*l/6;
        for(let col=0;col<4;col++){
          const px=d.xMin+(col+.5)*w/4;
          const patina=.011*((row*7+col*3)%5);
          b.box(px,d.y-.007,pz,w/4-.028,.014,l/6-.025,
            [.12+patina,.155+patina,.18+patina],metal);
          for(const a of [-1,1])
            b.box(px+a*(w/8-.09),d.y+.005,pz-l/12+.09,.048,.01,.048,[.36,.32,.24],metal);
        }
        const drain=outerEdge-d.side*.53;
        b.box(drain,d.y+.006,pz,.47,.012,l/6-.06,darkIron);
        for(let n=-5;n<=5;n++)
          b.box(drain,d.y+.019,pz+n*.17,.43,.018,.052,[.26,.27,.25],metal);
        b.box(outerEdge,d.y+.49,pz,.32,.98,.12,[.24,.27,.27],metal);
      }
      for(const h of [.25,.64])
        pipe([outerEdge-d.side*.18,d.y+h,d.zMin],[outerEdge-d.side*.18,d.y+h,d.zMax],.045,[.45,.24,.1]);
      b.box(streetEdge, d.y + 0.03, cz, 0.16, 0.05, l - 0.6, d.side > 0 ? cyan : lamp, { g: 1.6 });
      b.box(outerEdge, d.y + 0.48, cz, 0.24, 0.96, l, iron);
      b.box(outerEdge, d.y + 0.98, cz, 0.30, 0.10, l, brass);
    }

    // 4. Solid, brightly lit Industrial Iron Staircases connecting roof tiers
    for (const rm of ramps) {
      const cx = (rm.xMin + rm.xMax) * 0.5, w = rm.xMax - rm.xMin;
      const steps = 12;
      const dz = (rm.z1 - rm.z0) / steps;
      const dy = (rm.y1 - rm.y0) / steps;
      const lowY = Math.min(rm.y0, rm.y1);
      for (let i = 0; i < steps; i++) {
        const sz = rm.z0 + (i + 0.5) * dz;
        const sy = rm.y0 + (i + 0.5) * dy;
        // Solid step tread + riser body down to lower level so the staircase looks grounded & unmistakable
        const stepH = Math.max(0.28, sy - lowY + 0.25);
        b.box(cx, sy - stepH * 0.5, sz, w, stepH, Math.abs(dz) + 0.14, iron);
        // Glowing warm brass stair-nosing strip on every step for instant visual readability
        b.box(cx, sy + 0.025, sz, w - 0.18, 0.04, 0.10, lamp, { g: 1.2 });
      }
      for(const x of [rm.xMin+.28,rm.xMax-.28]){
        for(let i=0;i<steps;i++){
          b.box(x,rm.y0+(i+.5)*dy+.013,rm.z0+(i+.5)*dz-.085,.13,.024,.044,brass);
        }
      }
      // Solid side stringers, handrails & posts
      for (const sx of [rm.xMin + 0.08, rm.xMax - 0.08]) {
        pipe([sx, rm.y0 + 1.02, rm.z0], [sx, rm.y1 + 1.02, rm.z1], 0.07, brass);
        pipe([sx, rm.y0 + 0.52, rm.z0], [sx, rm.y1 + 0.52, rm.z1], 0.045, iron);
        pipe([sx, rm.y0 - 0.05, rm.z0], [sx, rm.y1 - 0.05, rm.z1], 0.12, darkIron);
        for (let k = 0; k <= 3; k++) {
          const f = k / 3;
          const pz = rm.z0 + (rm.z1 - rm.z0) * f;
          const py = rm.y0 + (rm.y1 - rm.y0) * f;
          b.box(sx, py + 0.50, pz, 0.09, 1.02, 0.09, iron);
        }
      }
    }

    // 5. Industrial Brass Steam Vent Housings
    for (const v of vents) {
      b.tube([v.x, v.y, v.z], [v.x, v.y + 0.38, v.z], v.r, v.r * 0.92, darkIron, { sides: 16 });
      b.tube([v.x, v.y + 0.36, v.z], [v.x, v.y + 0.46, v.z], v.r * 0.96, v.r * 0.96, brass, { sides: 16 });
      b.tube([v.x, v.y + 0.08, v.z], [v.x, v.y + 0.24, v.z], v.r * 0.78, v.r * 0.78, cyan, { sides: 14, g: 2.2 });
    }

    // Suspended cable shoes keep the boarding zone clear.
    for (const line of ziplines) {
      for (const end of [line.a, line.b]) {
        const {x,y,z,roofY}=end, side=Math.sign(x);
        const deck=decks.find(d=>d.kind==='roof' && x>=d.xMin && x<=d.xMax && z>=d.zMin && z<=d.zMax);
        const edge=deck ? (side>0?deck.xMax:deck.xMin) : side*26.9;
        // Tension wires run out to the parapet above head level.
        for(const a of [-1,1]){
          const ez=z+a*.86;
          pipe([x,y+.14,z],[edge,y+.7,ez],.024,iron);
          pipe([edge,roofY+.25,ez],[edge,y+.7,ez],.05,brass);
          b.box(edge,roofY+.26,ez,.2,.52,.24,iron);
          b.tube([x,y,z+a*.07],[x,y,z+a*.115],.21,.21,brass,{sides:16});
        }
        pipe([x,y,z-.15],[x,y,z+.15],.08,iron);
        b.ring(x,y,z,.17,.036,zipCol,'z',{segs:14,sides:5,g:1.55});
        // Flush landing plate, radial brass fasteners and inset luminous guide.
        b.tube([x,roofY+.008,z],[x,roofY+.023,z],.73,.71,iron,{sides:24});
        b.ring(x,roofY+.025,z,.55,.018,zipCol,'y',{segs:24,sides:4,g:.82});
        for(let k=0;k<8;k++){
          const a=k*Math.PI/4;
          b.box(x+.645*Math.cos(a),roofY+.029,z+.645*Math.sin(a),.045,.015,.045,brass);
        }
      }
      // Segmented catenary cable from A to B
      const segs = 14;
      let prev = cablePos(line, 0);
      for (let i = 1; i <= segs; i++) {
        const cur = cablePos(line, i / segs);
        pipe([prev.x, prev.y, prev.z], [cur.x, cur.y, cur.z], 0.055, zipCol, 2.4);
        prev = cur;
      }
    }

    return [{ pos: [0, 23, -24], radius: 120, cullable: false, meshes: b.finish(renderer) }];
  }

  // Animated turbine fan blades + sliding energy pulses along every rooftop zipline cable!
  // (No more torus rings — real volumetric steam plumes are emitted into AtmosphereParticleSystem in update()!)
  function draw(r, time) {
    const t = time || 0;
    for (const v of vents) {
      const a = t * 5.6;
      r.drawTRS('box', [v.x, v.y + 0.28, v.z], a, [v.r * 1.48, 0.06, 0.24], brass, 0);
      r.drawTRS('box', [v.x, v.y + 0.28, v.z], a + Math.PI * 0.5, [v.r * 1.48, 0.06, 0.24], brass, 0);
      // Warm-cyan turbine core glow inside the vent grate
      const glow = 0.72 + 0.28 * Math.sin(t * 4.5);
      r.drawTRS('box', [v.x, v.y + 0.16, v.z], a * 0.3, [v.r * 0.65, 0.08, v.r * 0.65], [0.38 * glow, 0.95 * glow, 0.94 * glow], 4);
    }
    // Glowing animated energy beads gliding along each rooftop zipline
    for (let li = 0; li < ziplines.length; li++) {
      const line = ziplines[li];
      for (let i = 0; i < 2; i++) {
        const u = ((t * 0.36 + li * 0.19 + i * 0.5) % 1);
        const pos = cablePos(line, u);
        r.drawTRS('sphere', [pos.x, pos.y, pos.z], 0, [0.22, 0.22, 0.22], [0.72, 1.0, 0.30], 4);
      }
    }
  }

  // Prevent the camera from ever clipping inside a building or underneath a roof slab
  // while on rooftops or flying on a rooftop zipline (which caused backface-culled invisible roofs!).
  function clipCamera(p, eye, buildings) {
    if (!p || !eye) return;
    if (p.y < 11.5 && !p._roofZip) return;

    // 1. Keep camera above any rooftop deck it hovers right underneath during a zipline approach
    for (const d of decks) {
      if (eye[0] >= d.xMin - 0.5 && eye[0] <= d.xMax + 0.5 &&
          eye[2] >= d.zMin - 0.5 && eye[2] <= d.zMax + 0.5) {
        if (eye[1] < d.y + 0.65 && eye[1] > d.y - 3.5) {
          eye[1] = d.y + 0.65;
        }
      }
    }

    // 2. Prevent camera from entering any solid building volume (left or right side)
    if (buildings) {
      for (const b of buildings) {
        if (!b) continue;
        const hw = b.w * 0.5 + 0.45, hd = b.d * 0.5 + 0.45;
        const bx = b.side * (b.quarter ? (V.Cellars?.end ?? V.Quarters?.back ?? 35) : b.court ? 23.8 : 13.8) + b.side * b.w * 0.5;
        if (Math.abs(eye[0] - bx) < hw && Math.abs(eye[2] - b.z) < hd && eye[1] < b.h + 0.65) {
          // If camera is near the top of the building, lift it cleanly above the roof;
          // if deep below a tall skyscraper wall (like z=-40 h=34.8), pull eye toward the street side of the facade!
          if (eye[1] > b.h - 4.5) {
            eye[1] = b.h + 0.75;
          } else {
            const frontX = b.side * (b.quarter ? (V.Cellars?.end ?? V.Quarters?.back ?? 35) : b.court ? 23.8 : 13.8);
            eye[0] = frontX - b.side * 0.55;
          }
        }
      }
    }
  }

  V.Rooftops = {
    decks, ramps, vents, ziplines,
    reset, floor, constrain, update, rayHit, prompt, build, draw, clipCamera,
    findZipline, useZipline, tickZipline, detachZipline, cablePos
  };
})(window.CAVisuals);
