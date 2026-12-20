// Brass Bridge Rooftop Network & Traversal Mechanics:
// Walkable building roofs, elevated iron catwalks, Mid-Lane Brass Skywalk,
// smooth ramps, pressurized steam vent updrafts, and automatic ledge mantling.
(function(V) {
  'use strict';

  // Walkable elevated decks: flat roofs, catwalks, and mid-lane skywalk.
  // Aligned with game.buildings heights at z = -54 (22.2), -40 (26.4), -26 (22.2), -12 (22.2), +2 (18.0).
  const decks = [
    // East rooftop corridor (side = +1)
    { id: 'east_roof_54', xMin: 13.8, xMax: 26.3, zMin: -60.5, zMax: -47.5, y: 22.2, kind: 'roof', side: 1 },
    { id: 'east_roof_40', xMin: 13.8, xMax: 25.8, zMin: -46.9, zMax: -33.1, y: 26.4, kind: 'roof', side: 1 },
    { id: 'east_roof_26', xMin: 13.8, xMax: 25.3, zMin: -32.8, zMax: -19.2, y: 22.2, kind: 'roof', side: 1 },

    // Mid-lane Brass Skywalk spanning across the avenue at z = -26, y = 22.2
    { id: 'mid_skywalk', xMin: -14.2, xMax: 14.2, zMin: -27.7, zMax: -24.3, y: 22.2, kind: 'skywalk', side: 0 },

    // West rooftop corridor (side = -1)
    { id: 'west_catwalk_south', xMin: -20.5, xMax: -15.5, zMin: -62.0, zMax: -28.0, y: 20.0, kind: 'catwalk', side: -1 },
    { id: 'west_landing_26', xMin: -21.5, xMax: -13.8, zMin: -28.2, zMax: -23.5, y: 22.2, kind: 'catwalk', side: -1 },
    { id: 'west_catwalk_north', xMin: -20.5, xMax: -15.5, zMin: -23.8, zMax: -18.5, y: 22.2, kind: 'catwalk', side: -1 },
    { id: 'west_roof_12', xMin: -26.0, xMax: -13.8, zMin: -18.8, zMax: -5.2, y: 22.2, kind: 'roof', side: -1 },
    { id: 'west_roof_02', xMin: -25.2, xMax: -13.8, zMin: -4.8, zMax: 8.8, y: 18.0, kind: 'roof', side: -1 },
  ];

  // Sloped iron stairs/ramps connecting roof tiers smoothly.
  const ramps = [
    // East lift roof (z=-61.5, y=20.0) -> East Roof 54 (z=-60.2, y=22.2)
    { id: 'east_ramp_lift', xMin: 16.0, xMax: 22.0, z0: -62.2, z1: -59.4, y0: 20.0, y1: 22.2 },
    // East Roof 54 (y=22.2) -> East Roof 40 (y=26.4)
    { id: 'east_ramp_40', xMin: 22.0, xMax: 25.4, z0: -48.6, z1: -45.4, y0: 22.2, y1: 26.4 },
    // East Roof 40 (y=26.4) -> East Roof 26 (y=22.2)
    { id: 'east_ramp_26', xMin: 15.2, xMax: 19.2, z0: -33.8, z1: -31.2, y0: 26.4, y1: 22.2 },
    // West Catwalk (y=20.0) -> West Mid-Lane Landing (y=22.2)
    { id: 'west_ramp_26', xMin: -20.5, xMax: -15.5, z0: -28.8, z1: -26.0, y0: 20.0, y1: 22.2 },
    // West Roof 12 (y=22.2) -> West Roof 02 (y=18.0)
    { id: 'west_ramp_02', xMin: -22.5, xMax: -18.5, z0: -5.8, z1: -3.2, y0: 22.2, y1: 18.0 },
  ];

  // Industrial rooftop steam updraft vents (boost players onto higher roofs).
  const vents = [
    { id: 'east_vent', x: 18.4, y: 22.2, z: -49.2, r: 1.55, boost: 12.2 },
    { id: 'west_vent', x: -16.8, y: 18.0, z: -2.6, r: 1.55, boost: 12.2 },
  ];

  let ventCooldown = 0;

  function reset() {
    ventCooldown = 0;
  }

  function rampY(rm, z) {
    const t = Math.max(0, Math.min(1, (z - rm.z0) / (rm.z1 - rm.z0)));
    return rm.y0 + (rm.y1 - rm.y0) * t;
  }

  function floor(x, z, curY, buildings) {
    let best = undefined;

    // 1. Check sloped ramps first: when directly on a ramp footprint, return its exact
    // interpolated height so climbing/descending never snaps early to an adjacent flat deck.
    for (const rm of ramps) {
      const zLo = Math.min(rm.z0, rm.z1), zHi = Math.max(rm.z0, rm.z1);
      if (x >= rm.xMin - 0.25 && x <= rm.xMax + 0.25 && z >= zLo && z <= zHi) {
        const y = rampY(rm, z);
        if (curY >= y - 1.05 && curY <= y + 1.35) {
          return y;
        }
      }
    }

    // 2. Check explicit rooftop decks, catwalks, and mid-lane skywalk
    for (const d of decks) {
      if (x >= d.xMin - 0.35 && x <= d.xMax + 0.35 && z >= d.zMin - 0.35 && z <= d.zMax + 0.35) {
        if (curY >= d.y - 0.85 && (best === undefined || d.y > best)) {
          best = d.y;
        }
      }
    }

    // 3. Also allow landing on any standard building roof in game.buildings!
    if (buildings && curY >= 15.0) {
      for (const b of buildings) {
        if (!b || b.court || b.quarter) continue;
        const hw = b.w * 0.5 + 0.25, hd = b.d * 0.5 + 0.25;
        if (Math.abs(x - b.x) <= hw && Math.abs(z - b.z) <= hd) {
          if (curY >= b.h - 0.85 && (best === undefined || b.h > best)) {
            best = b.h;
          }
        }
      }
    }

    return best;
  }

  // Constrain player horizontally while on rooftops/catwalks/skywalks.
  // Keeps walking players safely inside outer parapets & skywalk railings;
  // jumping or dashing lets them leap gaps or drop-slam onto the avenue!
  function constrain(p, buildings) {
    if (p.y < 15.0) return false;
    const fY = floor(p.x, p.z, p.y, buildings);
    if (fY === undefined) {
      // Allow mid-air jumps/dashes between rooftops without snapping back to street [-11.4, +11.4]
      if (p.y >= 16.5 && Math.abs(p.x) <= 26.6 && p.z >= -86 && p.z <= 72) {
        p.x = Math.max(-26.4, Math.min(26.4, p.x));
        return true;
      }
      return false;
    }

    const jumping = p.y > fY + 0.55 || (p.vy || 0) > 1.5;

    // On Mid-Lane Skywalk: waist-high brass railings keep walking players on the bridge.
    if (Math.abs(p.x) < 13.8 && Math.abs(p.z + 26.0) <= 2.1) {
      if (!jumping) {
        p.z = Math.max(-27.35, Math.min(-24.65, p.z));
      }
      return true;
    }

    // On West Elevated Catwalks: outer side railings keep walking players on the catwalk.
    if (p.x <= -15.0 && p.x >= -21.0 && p.z >= -62.0 && p.z <= -18.5 && Math.abs(p.y - fY) < 0.8) {
      if (!jumping) {
        p.x = Math.max(-20.1, Math.min(-15.9, p.x));
      }
      return true;
    }

    // On outer building roofs: clamp to outer building wall parapet so you can't fall off the back of the map.
    if (Math.abs(p.x) >= 13.8) {
      const s = Math.sign(p.x);
      p.x = s * Math.min(25.8, Math.abs(p.x));
      return true;
    }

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

  // Per-frame rooftop mechanics: smooth ramp attachment, steam vent updrafts, and ledge mantling!
  function update(p, dt, game) {
    if (!p || p.onZipline || p.onLadder) return;
    if (ventCooldown > 0) ventCooldown = Math.max(0, ventCooldown - dt);
    if (p._mantleTimer > 0) p._mantleTimer = Math.max(0, p._mantleTimer - dt);

    // 1. Smoothly hug sloped rooftop ramps when walking up or down (no jitter/bouncing)
    if (p.y >= 17.0 && (p.vy || 0) <= 0.1) {
      for (const rm of ramps) {
        if (p.x >= rm.xMin - 0.25 && p.x <= rm.xMax + 0.25 &&
            p.z >= Math.min(rm.z0, rm.z1) - 0.25 && p.z <= Math.max(rm.z0, rm.z1) + 0.25) {
          const ry = rampY(rm, p.z);
          if (Math.abs(p.y - ry) <= 0.72) {
            p.y = ry;
            p.vy = 0;
            p._peakY = ry;
            break;
          }
        }
      }
    }

    // 2. Steam Vent Updrafts: launch player cleanly onto higher rooftop tiers!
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

    // 3. Automatic Ledge Mantle: when airborne near a slightly higher roof/catwalk edge (+0.25..+2.45m),
    // smoothly vault up onto the deck instead of bonking and falling 20m!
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
    if (!p || p.y < 16.5) return '';
    for (const v of vents) {
      if (Math.hypot(p.x - v.x, p.z - v.z) <= v.r + 1.4 && Math.abs(p.y - v.y) <= 1.0) {
        return '💨 ПАРОВОЙ ПОТОК — ВСТАНЬ ДЛЯ ПОДЪЁМА';
      }
    }
    return '';
  }

  const iron = [0.085, 0.115, 0.16], darkIron = [0.055, 0.072, 0.105];
  const brass = [0.73, 0.42, 0.14], lamp = [1, 0.72, 0.26], cyan = [0.23, 1, 0.87];

  function build(renderer) {
    const b = new V.MeshBatch();
    const pipe = (a, d, r, col, g = 0) => b.tube(a, d, r, r, col, { sides: 8, g });

    // 1. Mid-Lane Brass Skywalk at z = -26, y = 22.2 (with structural truss + waist-high handrails)
    const skyZ = -26.0, skyY = 22.2;
    b.box(0, skyY - 0.16, skyZ, 28.4, 0.32, 3.4, iron);
    for (const a of [-1, 1]) {
      const edge = skyZ + a * 1.64;
      b.box(0, skyY - 0.24, edge, 28.2, 0.30, 0.16, brass);
      b.box(0, skyY + 0.015, edge - a * 0.16, 28.0, 0.025, 0.055, cyan, { g: 2 });
      // Waist-high handrails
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
      // Side railings along the catwalk edges
      for (const rx of [d.xMin + 0.08, d.xMax - 0.08]) {
        if (d.id === 'west_landing_26' && rx > -14.5) continue; // open toward skywalk!
        b.box(rx, d.y + 0.98, cz, 0.09, 0.09, l, brass);
        b.box(rx, d.y + 0.50, cz, 0.06, 0.06, l, iron);
        for (let zz = d.zMin + 0.5; zz <= d.zMax - 0.4; zz += 2.6) {
          b.box(rx, d.y + 0.49, zz, 0.08, 0.98, 0.08, iron);
        }
      }
      // Cantilever support struts underneath the catwalk
      for (let zz = d.zMin + 2.0; zz <= d.zMax - 1.5; zz += 6.5) {
        pipe([d.xMin, d.y - 2.6, zz], [d.xMax - 0.2, d.y - 0.2, zz], 0.11, darkIron);
      }
    }

    // 3. Rooftop Deck Trim & Parapet Corner Lanterns on walkable building roofs
    for (const d of decks) {
      if (d.kind !== 'roof') continue;
      const cx = (d.xMin + d.xMax) * 0.5, cz = (d.zMin + d.zMax) * 0.5;
      const w = d.xMax - d.xMin, l = d.zMax - d.zMin;
      const streetEdge = d.side > 0 ? d.xMin + 0.18 : d.xMax - 0.18;
      const outerEdge = d.side > 0 ? d.xMax - 0.18 : d.xMin + 0.18;
      // Thin walkable iron roof cap + glowing street-edge safety trim
      b.box(cx, d.y - 0.05, cz, w, 0.10, l, darkIron);
      b.box(streetEdge, d.y + 0.02, cz, 0.14, 0.04, l - 0.8, d.side > 0 ? cyan : lamp, { g: 1.4 });
      // Outer parapet wall
      b.box(outerEdge, d.y + 0.48, cz, 0.24, 0.96, l, iron);
      b.box(outerEdge, d.y + 0.98, cz, 0.30, 0.10, l, brass);
    }

    // 4. Stepped Iron Ramps / Stairs connecting roof tiers
    for (const rm of ramps) {
      const cx = (rm.xMin + rm.xMax) * 0.5, w = rm.xMax - rm.xMin;
      const steps = 8;
      const dz = (rm.z1 - rm.z0) / steps;
      const dy = (rm.y1 - rm.y0) / steps;
      for (let i = 0; i < steps; i++) {
        const sz = rm.z0 + (i + 0.5) * dz;
        const sy = rm.y0 + (i + 0.5) * dy;
        b.box(cx, sy - 0.08, sz, w, 0.18, Math.abs(dz) + 0.12, iron);
        b.box(cx, sy + 0.02, sz, w - 0.2, 0.03, 0.08, brass);
      }
      // Side stringer handrails
      for (const sx of [rm.xMin + 0.08, rm.xMax - 0.08]) {
        pipe([sx, rm.y0 + 0.95, rm.z0], [sx, rm.y1 + 0.95, rm.z1], 0.055, brass);
        pipe([sx, rm.y0, rm.z0], [sx, rm.y1, rm.z1], 0.08, darkIron);
      }
    }

    // 5. Industrial Brass Steam Vent Housings
    for (const v of vents) {
      b.tube([v.x, v.y, v.z], [v.x, v.y + 0.38, v.z], v.r, v.r * 0.92, darkIron, { sides: 16 });
      b.tube([v.x, v.y + 0.36, v.z], [v.x, v.y + 0.46, v.z], v.r * 0.96, v.r * 0.96, brass, { sides: 16 });
      b.tube([v.x, v.y + 0.08, v.z], [v.x, v.y + 0.24, v.z], v.r * 0.78, v.r * 0.78, cyan, { sides: 14, g: 2.2 });
    }

    return [{ pos: [0, 22, -32], radius: 64, meshes: b.finish(renderer) }];
  }

  // Animated spinning fan blades & rising steam plumes on rooftop updraft vents
  function draw(r, time) {
    const t = time || 0;
    for (const v of vents) {
      // Spinning fan blades inside the vent
      const a = t * 5.2;
      r.drawTRS('box', [v.x, v.y + 0.28, v.z], a, [v.r * 1.45, 0.06, 0.22], brass, 0);
      r.drawTRS('box', [v.x, v.y + 0.28, v.z], a + Math.PI * 0.5, [v.r * 1.45, 0.06, 0.22], brass, 0);
      // Rising translucent steam rings
      for (let i = 0; i < 3; i++) {
        const k = ((t * 1.15 + i / 3) % 1);
        const ry = v.y + 0.45 + k * 3.8;
        const sc = v.r * (0.55 + k * 0.5);
        const alpha = (1 - k) * 0.42;
        r.drawTRS('torus', [v.x, ry, v.z], 0, [sc, 0.14, sc], [0.48, 0.94, 0.96, alpha], 4);
      }
    }
  }

  V.Rooftops = {
    decks, ramps, vents,
    reset, floor, constrain, update, rayHit, prompt, build, draw
  };
})(window.CAVisuals);
