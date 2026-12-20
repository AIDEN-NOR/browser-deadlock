// Brass Bridge realistic 1949 industrial freight elevators:
// Full wrought-iron & oak freight cage, expanding brass scissor gates,
// live 1940s semicircular floor-indicator dials, spinning twin hoist sheaves,
// stacked cast-iron counterweights, dynamic tungsten cab lighting, suspension
// jolt/sway, rail-seam clicks, and elevated skywalk.
(function(V){
  'use strict';
  const z = -68, stop = z + 3, span = z - 3, height = 20, duration = 4;
  const CAB_MIN_X = 9.5, CAB_MAX_X = 14.0;
  const CAB_IN_MIN = 9.85, CAB_IN_MAX = 13.52;
  const CAB_HALF_Z = 1.85, CAB_IN_Z = 1.52;

  const cars = [-1, 1].map(side => ({ side }));

  function stopHum(c) {
    if (!c._hum) return;
    try {
      const ctx = c._hum.ctx;
      const now = ctx.currentTime;
      c._hum.gain.gain.cancelScheduledValues(now);
      c._hum.gain.gain.setTargetAtTime(0.0001, now, 0.05);
      c._hum.osc.stop(now + 0.22);
      c._hum.osc2.stop(now + 0.22);
    } catch (_) {}
    c._hum = null;
  }

  function reset() {
    for (const c of cars) {
      stopHum(c);
      Object.assign(c, {
        y: 0,
        from: 0,
        time: 0,
        vel: 0,
        moving: false,
        rider: null,
        gateStreet: 1,
        gateRoof: 0,
        beaconPhase: 0,
        joltY: 0,
        joltV: 0,
        sway: 0,
        lastSeam: 0,
        _hum: null
      });
    }
  }
  reset();

  const car = x => cars[x < 0 ? 0 : 1];
  const aboard = (x, d) => {
    const u = Math.abs(x);
    return u >= CAB_MIN_X && u <= CAB_MAX_X && Math.abs(d - stop) <= CAB_HALF_Z;
  };

  function floor(x, d, y) {
    const u = Math.abs(x);
    if (aboard(x, d)) {
      const c = car(x);
      if (y >= c.y - 0.95 && y <= c.y + 3.4) return c.y;
      if (c.y === height && y >= height - 0.6) return height;
    }
    if (y >= height - 0.6) {
      if (Math.abs(d - span) <= 1.75 && u <= 14.2) return height;
      if (u >= 14 && u <= 27 && Math.abs(d - z) <= 6.5) return height;
    }
    return undefined;
  }

  function constrain(p) {
    const u = Math.abs(p.x);
    const s = Math.sign(p.x) || 1;
    const c = car(p.x);

    // 1. Inside or stepping onto the freight elevator cab (at ANY height).
    if (u >= 9.35 && Math.abs(p.z - stop) <= CAB_HALF_Z + 0.15) {
      const nearCab = Math.abs(p.y - c.y) <= 1.35 || c.rider === p;
      if (nearCab) {
        if (c.moving) {
          p.x = s * Math.max(CAB_IN_MIN, Math.min(CAB_IN_MAX, u));
          p.z = Math.max(stop - CAB_IN_Z, Math.min(stop + CAB_IN_Z, p.z));
          return true;
        }
        if (c.y <= 0.1) {
          if (u > 9.5) {
            p.x = s * Math.min(CAB_IN_MAX, u);
            p.z = Math.max(stop - CAB_IN_Z, Math.min(stop + CAB_IN_Z, p.z));
            return true;
          }
        } else if (c.y >= height - 0.1) {
          if (u < 14.2) {
            p.x = s * Math.max(CAB_IN_MIN, u);
            p.z = Math.max(stop - CAB_IN_Z, Math.min(stop + CAB_IN_Z, p.z));
            return true;
          }
        }
      }
    }

    // 2. On the lift tower roofs or main skywalk (y >= 19.4).
    if (p.y < height - 0.6 || Math.abs(p.z - z) > 9.5) return false;

    // Seamless handoff to Rooftops network with zero invisible walls:
    if (p.z > z + 5.6 && V.Rooftops && V.Rooftops.floor(p.x, p.z, p.y) !== undefined) {
      return false;
    }

    // Skywalk railings: keep walking players on the bridge; jumping vaults over!
    if (u < 14 && Math.abs(p.z - span) <= 2.15) {
      const jumpingOver = p.y > height + 0.45 || (p.vy || 0) > 1.0;
      if (!jumpingOver) {
        p.z = Math.max(span - 1.38, Math.min(span + 1.38, p.z));
      }
      return floor(p.x, p.z, p.y) === height;
    }

    // Lift tower roof decks: only clamp against actual visible parapet walls.
    if (u >= 14) {
      const inNorthPortal = u >= 15.8 && u <= 22.5;
      p.x = s * Math.min(26.45, u);
      p.z = Math.max(z - 6.0, p.z);
      if (!inNorthPortal) {
        p.z = Math.min(z + 6.0, p.z);
      }
      return floor(p.x, p.z, p.y) === height;
    }

    return floor(p.x, p.z, p.y) === height;
  }

  function guard(p, previousX) {
    if (p.y >= height - 0.3 && Math.abs(previousX) >= 14 && Math.abs(p.x) < 14.4 &&
        Math.abs(p.z - stop) < 2.05 && car(p.x).y !== height) {
      p.x = Math.sign(previousX) * 14.4;
      p.vx = 0;
    }
    if (p.y < 2.5 && Math.abs(previousX) <= 11.5 && Math.abs(p.x) > 11.4 &&
        Math.abs(p.z - stop) < 2.05 && car(p.x).y > 0.35) {
      p.x = Math.sign(p.x) * 11.4;
      p.vx = 0;
    }
  }

  function station(p) {
    if (p.onZipline || p.onLadder || Math.abs(p.z - stop) > 2.2) return;
    const u = Math.abs(p.x);
    if (u >= 7.8 && u <= 13.8 && Math.abs(p.y) < 0.45) return 0;
    if (u >= 9.4 && u <= 18.5 && Math.abs(p.y - height) < 0.45) return height;
  }

  function isRiding(p) {
    return cars.some(c => c.moving && (c.rider === p || (aboard(p.x, p.z) && Math.abs(p.y - c.y) < 1.2)));
  }

  function prompt(p) {
    const c = car(p.x);
    if (c.moving && (c.rider === p || (aboard(p.x, p.z) && Math.abs(p.y - c.y) < 1.35))) {
      const dir = c.vel >= 0 ? '▲' : '▼';
      const fl = Math.min(5, Math.max(1, 1 + Math.round((c.y / height) * 4)));
      return 'ЛИФТ ' + dir + '  ·  ЭТАЖ ' + fl + '  (' + Math.round(c.y) + ' м)';
    }
    const level = station(p);
    if (level == null) return '';
    if (c.moving) return 'ЛИФТ В ПУТИ  ·  ' + Math.round(c.y) + ' м';
    if (c.y !== level) return '[F] ВЫЗВАТЬ ЛИФТ';
    if (!aboard(p.x, p.z)) return 'ЗАЙДИ В КАБИНУ ЛИФТА';
    return level ? '[F] СПУСТИТЬСЯ НА УЛИЦУ' : '[F] ПОДНЯТЬСЯ НА КРЫШУ';
  }

  // --- Authentic 1940s mechanical elevator audio ---
  function soundBell(audio) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    const t = ctx.currentTime;
    // Warm struck bronze elevator chime (3 harmonic partials)
    const freqs = [587.3, 880.0, 1764.0];
    const amps = [0.14, 0.08, 0.035];
    freqs.forEach((f, idx) => {
      const o = ctx.createOscillator(), v = ctx.createGain();
      o.type = idx === 0 ? 'triangle' : 'sine';
      o.frequency.value = f;
      v.gain.setValueAtTime(0.0005, t);
      v.gain.linearRampToValueAtTime(amps[idx], t + 0.014);
      v.gain.exponentialRampToValueAtTime(0.0005, t + (idx === 2 ? 0.45 : 0.92));
      o.connect(v); v.connect(audio.master);
      o.start(t); o.stop(t + 0.96);
    });
  }

  function soundGateClank(audio, closing) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    const t = ctx.currentTime;
    // Double metallic scissor-gate rattle + latch click
    for (let i = 0; i < 2; i++) {
      const dt = i * 0.085;
      const o = ctx.createOscillator(), v = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(closing ? (165 - i * 45) : (120 + i * 55), t + dt);
      o.frequency.exponentialRampToValueAtTime(52, t + dt + 0.11);
      v.gain.setValueAtTime(0.001, t + dt);
      v.gain.linearRampToValueAtTime(0.095, t + dt + 0.012);
      v.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.12);
      o.connect(v); v.connect(audio.master);
      o.start(t + dt); o.stop(t + dt + 0.14);
    }
  }

  function soundRailClick(audio) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.045);
    v.gain.setValueAtTime(0.001, t);
    v.gain.linearRampToValueAtTime(0.045, t + 0.006);
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(v); v.connect(audio.master);
    o.start(t); o.stop(t + 0.06);
  }

  function updateHum(c, audio, speedRatio) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    if (!c._hum) {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator(), osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      osc.type = 'sawtooth'; osc.frequency.value = 50;
      osc2.type = 'triangle'; osc2.frequency.value = 100;
      filter.type = 'lowpass'; filter.frequency.value = 195;
      gain.gain.setValueAtTime(0.001, t);
      osc.connect(filter); osc2.connect(filter);
      filter.connect(gain); gain.connect(audio.master);
      osc.start(t); osc2.start(t);
      c._hum = { ctx, osc, osc2, filter, gain };
    }
    const now = ctx.currentTime;
    const f = 48 + speedRatio * 36;
    c._hum.osc.frequency.setTargetAtTime(f, now, 0.05);
    c._hum.osc2.frequency.setTargetAtTime(f * 2.01, now, 0.05);
    c._hum.gain.gain.setTargetAtTime(0.022 + speedRatio * 0.048, now, 0.05);
  }

  function use(p, audio) {
    const c = car(p.x), level = station(p);
    if (c.rider === p && c.moving) return true;
    if (level == null) return false;
    if (c.moving) return true;
    if (c.y === level) {
      if (!aboard(p.x, p.z)) return true;
      c.rider = p;
    }
    c.from = c.y;
    c.time = 0;
    c.moving = true;
    // Physical cable suspension jolt when motor engages!
    c.joltV = (c.from === 0 ? -0.45 : 0.45);
    c.lastSeam = Math.floor(c.y / 3.5);
    soundGateClank(audio, true);
    return true;
  }

  function tick(p, dt, audio, combatFeel) {
    for (const c of cars) {
      // Smooth damped suspension spring for realistic start/stop mechanical jolt
      const springDt = Math.min(0.05, dt);
      c.joltV += (-115 * c.joltY - 14 * c.joltV) * springDt;
      c.joltY += c.joltV * springDt;

      // Animate expanding brass scissor gates (fast close on launch, smooth open on arrival)
      const wantStreet = (!c.moving && c.y <= 0.05) ? 1 : 0;
      const wantRoof = (!c.moving && c.y >= height - 0.05) ? 1 : 0;
      const gateRate = c.moving ? 14.0 : 5.5;
      const gateStep = Math.min(1, dt * gateRate);
      c.gateStreet += (wantStreet - c.gateStreet) * gateStep;
      c.gateRoof += (wantRoof - c.gateRoof) * gateStep;

      if (!c.moving) {
        c.sway *= Math.max(0, 1 - dt * 8);
        continue;
      }

      const prevY = c.y;
      c.time = Math.min(duration, c.time + dt);
      const t = c.time / duration;
      c.y = c.from + (height - 2 * c.from) * t * t * (3 - 2 * t);
      c.vel = dt > 0 ? (c.y - prevY) / dt : 0;
      c.beaconPhase = (c.beaconPhase || 0) + dt * 7.5;

      const speedRatio = Math.min(1, Math.abs(c.vel) / 7.5);
      c.sway = Math.sin(c.beaconPhase * 2.4) * 0.012 * speedRatio;
      updateHum(c, audio, speedRatio);

      // Subtle metallic click each time the cab passes a 3.5m steel guide-rail joint!
      const seam = Math.floor(c.y / 3.5);
      if (seam !== c.lastSeam) {
        c.lastSeam = seam;
        if (c.rider === p) soundRailClick(audio);
      }

      const playerOnCab = c.rider === p || (p && aboard(p.x, p.z) && Math.abs(p.y - prevY) <= 1.25);
      if (playerOnCab && p) {
        if (c.time <= dt + 0.001 && combatFeel) combatFeel.addShake(0.035);
        c.rider = p;
        const onDeck = p.y <= prevY + 0.18 && (p.vy || 0) <= 0.5;
        if (onDeck) {
          p.y = c.y;
          p._peakY = c.y;
          if ((p.vy || 0) < 0) p.vy = 0;
        } else {
          p.y = Math.max(c.y, p.y);
        }
        const u = Math.abs(p.x);
        const s = c.side;
        if (u < CAB_IN_MIN || u > CAB_IN_MAX) {
          p.x = s * Math.max(CAB_IN_MIN, Math.min(CAB_IN_MAX, u));
        }
        if (Math.abs(p.z - stop) > CAB_IN_Z) {
          p.z = Math.max(stop - CAB_IN_Z, Math.min(stop + CAB_IN_Z, p.z));
        }
        p.pendingSlam = false;
      }

      if (t === 1) {
        const hadRider = c.rider === p;
        c.moving = false;
        c.vel = 0;
        c.rider = null;
        // Electromagnetic brake settle bounce
        c.joltV = c.y >= height - 0.1 ? 0.52 : -0.52;
        if (hadRider && combatFeel) combatFeel.addShake(0.045);
        stopHum(c);
        soundGateClank(audio, false);
        soundBell(audio);
      }
    }
    return false;
  }

  // Real dynamic tungsten cab lamp + amber transit beacon light sweeping the brick shaft!
  function injectLights(r) {
    if (!r || !r.addPointLight) return;
    const camZ = r.camPos ? r.camPos[2] : 0;
    if (Math.abs(camZ - stop) > 46) return;
    for (const c of cars) {
      const s = c.side;
      // Warm tungsten cage lantern inside the cab illuminates the hero & shaft walls
      r.addPointLight(11.7 * s, c.y + 2.85, stop, 9.5, 1.0, 0.72, 0.30);
      if (c.moving) {
        const pulse = 0.55 + 0.45 * Math.sin(c.beaconPhase || 0);
        r.addPointLight(11.7 * s, c.y + 3.65, stop, 6.5 * pulse, 1.0, 0.52, 0.12);
      }
    }
  }

  function cabHit(ray, maxT) {
    let bestT = maxT, hit = null;
    for (const c of cars) {
      const x0 = Math.min(c.side * CAB_MIN_X, c.side * CAB_MAX_X);
      const x1 = Math.max(c.side * CAB_MIN_X, c.side * CAB_MAX_X);
      const y1 = c.y + 0.04;
      const z0 = stop - CAB_HALF_Z, z1 = stop + CAB_HALF_Z;
      if (Math.abs(ray.dy) > 0.001) {
        const ty = (y1 - ray.oy) / ray.dy;
        if (ty > 0.05 && ty < bestT) {
          const hx = ray.ox + ty * ray.dx, hz = ray.oz + ty * ray.dz;
          if (hx >= x0 && hx <= x1 && hz >= z0 && hz <= z1) {
            bestT = ty;
            hit = { kind: 'wall', t: ty, obj: null, point: [hx, y1, hz], normal: [0, 1, 0] };
          }
        }
      }
      if (ray.dy < -0.001) {
        const tr = (height - ray.oy) / ray.dy;
        if (tr > 0.05 && tr < bestT) {
          const hx = ray.ox + tr * ray.dx, hz = ray.oz + tr * ray.dz;
          if (floor(hx, hz, height) === height) {
            bestT = tr;
            hit = { kind: 'wall', t: tr, obj: null, point: [hx, height, hz], normal: [0, 1, 0] };
          }
        }
      }
    }
    return hit;
  }

  const iron = [0.085, 0.115, 0.16], darkIron = [0.052, 0.068, 0.098];
  const steel = [0.16, 0.19, 0.23], oak = [0.24, 0.14, 0.085];
  const brass = [0.75, 0.45, 0.15], darkBrass = [0.46, 0.28, 0.10];
  const lamp = [1, 0.74, 0.28], cyan = [0.23, 1, 0.87], readyCol = [0.32, 0.96, 0.56];

  function build(renderer) {
    const b = new V.MeshBatch();
    const pipe = (a, d, r, col, g = 0) => b.tube(a, d, r, r, col, { sides: 8, g });

    // Main skywalk deck (z = -71, y = 20) + structural truss + waist-high safety railings
    b.box(0, height - 0.16, span, 28.2, 0.32, 3.4, iron);
    for (const a of [-1, 1]) {
      const edge = span + a * 1.63;
      b.box(0, height - 0.24, edge, 28, 0.32, 0.16, brass);
      b.box(0, height + 0.01, edge - a * 0.15, 28, 0.025, 0.055, lamp, { g: 2 });
      b.box(0, height + 1.02, edge, 27.8, 0.09, 0.10, brass);
      b.box(0, height + 0.54, edge, 27.8, 0.05, 0.07, iron);
      for (let x = -14; x <= 14; x += 2) {
        b.box(x, height + 0.51, edge, 0.09, 1.02, 0.09, iron);
        if (x < 14) {
          pipe([x, 19.86, edge], [x + 1, 19.15, edge], 0.06, iron);
          pipe([x + 1, 19.15, edge], [x + 2, 19.86, edge], 0.06, iron);
        }
      }
    }

    for (const { side: s } of cars) {
      const col = s < 0 ? [0.34, 0.16, 0.12] : [0.12, 0.25, 0.29];
      const light = s < 0 ? lamp : cyan;
      const box = (u, y, d, w, h, l, c, g = 0) => b.box(s * u, y, d, w, h, l, c, { g });

      // Lift tower building body & roof slab
      box(20.5, 9.9, z, 13, 19.8, 13, col);
      box(20.5, 19.8, z, 13.05, 0.4, 13, iron);

      // Street facade pilasters & lit 1940s windows
      for (let i = -3; i <= 3; i++) {
        const d = z + i * 1.84;
        box(13.91, 9.8, d - 0.89, 0.2, 19.6, 0.19, iron);
        for (let j = 0; j < 5; j++) {
          const y = 2.2 + 3.68 * j;
          box(13.96, y, d, 0.12, 2.4, 1.35, iron);
          if ((i + j + 4) % 3) box(13.88, y, d, 0.06, 2.1, 1.13, lamp, 0.65);
          box(13.8, y + 0.36, d, 0.12, 0.1, 1.3, iron);
          box(13.8, y, d, 0.12, 2.35, 0.07, iron);
        }
      }

      // Open industrial steel shaft tower with horizontal cross-bracing every 3.5m!
      for (const a of [-1, 1]) {
        const d = stop + a * 1.96;
        box(13.67, 11.7, d, 0.32, 23.4, 0.35, brass);
        box(13.46, 11.7, d, 0.08, 23.4, 0.08, light, 2);
        // Street-side corner I-beam guide columns
        box(9.42, 11.7, d, 0.22, 23.4, 0.22, darkIron);
        // Counterweight T-rails along rear of shaft
        pipe([s * 13.78, 0.1, stop + a * 0.62], [s * 13.78, 23.4, stop + a * 0.62], 0.048, steel);
        // Overhead cantilever beams & top tie-bars
        pipe([s * 9.35, 23.45, d], [s * 13.85, 23.45, d], 0.15, brass);
        pipe([s * 11.55, 0.05, d], [s * 11.55, 23.45, d], 0.045, steel);
        // Illuminated chevrons above ground station
        pipe([s * 13.4, 2.6, stop + a * 0.86], [s * 13.4, 3.45, stop], 0.085, light, 3);
      }
      // Horizontal shaft steel cross-girders & X-bracing along both sides every 3.5m
      for (let sy = 3.5; sy <= 21.0; sy += 3.5) {
        for (const a of [-1, 1]) {
          const d = stop + a * 1.96;
          box(11.55, sy, d, 4.2, 0.14, 0.14, iron);
          if (sy <= 17.5) {
            pipe([s * 9.5, sy, d], [s * 13.5, sy + 3.5, d], 0.04, darkIron);
          }
        }
      }

      // Overhead machine-room gantry, twin-sheave bridge & winding motor housing
      box(11.65, 23.62, stop, 4.65, 0.36, 4.25, darkIron);
      box(11.65, 24.08, stop, 1.85, 0.56, 2.25, iron);
      box(11.65, 24.40, stop, 1.92, 0.12, 2.32, brass);
      box(13.65, 23.4, stop, 0.42, 0.34, 4.25, iron);

      // 1940s Semicircular Brass Floor-Dial Housings at Ground (y=3.55) & Roof (y=23.15)
      for (const dialY of [3.55, height + 3.15]) {
        const dx = dialY < 10 ? 9.35 : 14.12;
        box(dx, dialY, stop, 0.18, 0.72, 1.55, darkBrass);
        box(dx - (dialY < 10 ? 0.08 : -0.08), dialY + 0.02, stop, 0.06, 0.56, 1.34, [0.14, 0.12, 0.09]);
      }

      // Call-button brass pedestals at Ground (y=0) and Roof (y=20) stations
      for (const baseY of [0, height]) {
        const px = baseY === 0 ? 9.15 : 14.35;
        const pz = stop + 2.28;
        box(px, baseY + 0.68, pz, 0.34, 1.36, 0.34, darkIron);
        box(px, baseY + 1.38, pz, 0.42, 0.14, 0.42, brass);
      }

      // Roof parapet walls (South closed; North has wide open portal to Rooftops!)
      box(20.5, 20.45, z - 6.4, 13, 0.9, 0.22, col);
      box(20.5, 20.94, z - 6.4, 13, 0.1, 0.26, brass);
      box(24.6, 20.45, z + 6.4, 4.8, 0.9, 0.22, col);
      box(24.6, 20.94, z + 6.4, 4.8, 0.1, 0.26, brass);
      box(15.1, 20.45, z + 6.4, 2.2, 0.9, 0.22, col);
      box(15.1, 20.94, z + 6.4, 2.2, 0.1, 0.26, brass);
      box(26.9, 20.5, z, 0.2, 1, 13, col);
      box(26.9, 21.02, z, 0.26, 0.1, 13, brass);

      // Copper condenser on outside of parapet
      pipe([s * 28, 17, z], [s * 28, 23, z], 1.3, iron);
      for (let j = 0; j < 4; j++) pipe([s * 28, 19 + j, z], [s * 28, 19.15 + j, z], 1.34, brass);

      // Illuminated rooftop deck guide strips
      for (let i = 0; i < 5; i++) box(15 + i * 2.35, 20.015, span, 0.96, 0.03, 0.11, light, 1);
      for (let i = 0; i < 4; i++) box(19.2, 20.015, z + 1.2 + i * 1.45, 0.12, 0.03, 0.85, light, 1);
    }

    return [{ pos: [0, 11, z], radius: 34, meshes: b.finish(renderer) }];
  }

  function draw(r) {
    for (const c of cars) {
      const s = c.side;
      // Visual cab height includes subtle physical cable suspension jolt!
      const cy = c.y + (c.joltY || 0);
      const swayZ = c.sway || 0;
      const box = (u, y, d, w, h, l, col, m = 0) =>
        r.drawTRS('box', [u * s, cy + y, d + swayZ], 0, [w, h, l], col, m);
      const pulse = 0.55 + 0.45 * Math.sin(c.beaconPhase || 0);

      // 1. Heavy steel under-chassis + riveted iron deck + oiled oak freight planks
      box(11.72, -0.18, stop, 4.46, 0.28, 3.68, iron);
      box(11.72, -0.38, stop, 4.05, 0.14, 3.25, darkIron);
      for (let p = -2; p <= 2; p++) {
        box(11.72, -0.02, stop + p * 0.68, 4.18, 0.05, 0.58, oak);
      }
      // Brass threshold plates + amber safety edge strip
      box(9.56, 0.015, stop, 0.16, 0.05, 3.66, lamp, 4);
      box(13.86, 0.015, stop, 0.16, 0.05, 3.66, brass, 0);

      // 2. Detailed 1949 Freight Cage: riveted lower wainscot + open iron lattice + brass trim
      for (const a of [-1, 1]) {
        const d = stop + a * 1.78;
        // Solid riveted iron lower wainscot panel (0..1.05m) with brass handrail cap
        box(11.7, 0.52, d, 4.32, 1.04, 0.08, darkIron);
        box(11.7, 1.06, d, 4.42, 0.10, 0.13, brass);
        box(11.7, 0.14, d, 4.38, 0.10, 0.11, darkBrass);
        // Open vertical iron cage bars from wainscot (1.06m) to canopy (3.14m)
        for (let ix = 0; ix < 6; ix++) {
          const xu = 9.95 + ix * 0.70;
          box(xu, 2.10, d, 0.05, 2.08, 0.05, iron);
        }
        // Horizontal mid-transom bar + top brass cornice
        box(11.7, 2.18, d, 4.36, 0.06, 0.07, steel);
        box(11.7, 3.16, d, 4.46, 0.14, 0.15, brass);
        // Heavy corner stanchions
        for (const x of [9.58, 13.78]) {
          box(x, 1.60, d, 0.15, 3.22, 0.15, darkIron);
        }
      }

      // Interior brass lever control panel mounted on north side wall inside cab
      box(11.7, 1.32, stop + 1.66, 0.42, 0.54, 0.12, darkBrass);
      box(11.7, 1.42, stop + 1.60, 0.14, 0.14, 0.08, c.moving ? [1, 0.65, 0.15] : readyCol, 4);

      // 3. Vaulted steel roof canopy, heavy crosshead I-beam, caged tungsten lantern & top beacon
      box(11.7, 3.24, stop, 4.48, 0.12, 3.68, darkIron);
      box(11.7, 3.38, stop, 4.56, 0.18, 0.48, steel);
      box(11.7, 3.52, stop, 0.72, 0.24, 0.72, brass); // cable shackle block
      // Overhead caged tungsten bulb lantern inside cab
      box(11.7, 3.08, stop, 0.46, 0.08, 0.46, darkBrass);
      r.drawTRS('sphere', [11.7 * s, cy + 2.94, stop + swayZ], 0, [0.18, 0.22, 0.18], lamp, 4);
      // Rotating amber safety beacon on roof of cab
      const beaconCol = c.moving ? [1.0, 0.62 * pulse + 0.28, 0.14] : [0.42, 0.28, 0.12];
      box(11.7, 3.74, stop, 0.24, 0.24, 0.24, beaconCol, c.moving ? 4 : 0);

      // 4. Authentic Expanding Brass Scissor / Pantograph Gates (street-side & roof-side)
      const drawScissorGate = (uPos, openAmt) => {
        const closed = Math.max(0.08, 1 - openAmt * 0.88);
        const spanZ = 3.44 * closed;
        const centerZ = stop + (1 - closed) * 1.72;
        // Top & bottom sliding tracks
        box(uPos, 2.28, centerZ, 0.08, 0.09, spanZ, brass);
        box(uPos, 1.18, centerZ, 0.06, 0.06, spanZ, darkBrass);
        box(uPos, 0.12, centerZ, 0.07, 0.08, spanZ, iron);
        // Vertical pickets that compress tightly together as the gate opens
        const pickets = 7;
        for (let i = 0; i < pickets; i++) {
          const f = i / (pickets - 1) - 0.5;
          const pz = centerZ + f * spanZ * 0.94;
          box(uPos, 1.20, pz, 0.05, 2.20, 0.05, brass);
        }
        // Diagonal scissor cross-latches (visual diamond lattice)
        if (closed > 0.22) {
          const diagZ = spanZ / 3.4;
          for (let i = -1; i <= 1; i++) {
            const pz = centerZ + i * diagZ;
            r.drawTRS('box', [uPos * s, cy + 1.18, pz + swayZ], 0, [0.04, 0.05, diagZ * 0.92], darkBrass, 0);
          }
        }
      };
      drawScissorGate(9.62, c.gateStreet);
      drawScissorGate(13.80, c.gateRoof);

      // 5. Upper roof landing shaft safety gate (closed & glowing amber whenever car isn't docked at roof)
      if (c.gateRoof < 0.95) {
        const closed = Math.max(0.1, 1 - c.gateRoof * 0.9);
        const spanZ = 3.7 * closed;
        const centerZ = stop + (1 - closed) * 1.85;
        r.drawTRS('box', [14.08 * s, height + 1.06, centerZ], 0, [0.10, 0.11, spanZ], lamp, 4);
        r.drawTRS('box', [14.08 * s, height + 0.54, centerZ], 0, [0.08, 0.08, spanZ], iron, 0);
      }

      // 6. Dual taut steel hoist cables stretching from twin overhead sheaves (y=23.5) to cab shackle
      const topY = 23.55;
      const cabTop = cy + 3.55;
      const cableLen = Math.max(0.2, topY - cabTop);
      const cableMid = (topY + cabTop) * 0.5;
      for (const dz of [-0.26, 0.26]) {
        r.drawTRS('box', [11.7 * s, cableMid, stop + dz], 0, [0.048, cableLen, 0.048], steel, 0);
      }

      // 7. Twin Spinning Brass-Rimmed Hoist Sheave (Pulley) Wheels at top of shaft
      const wheelAngle = c.y * 1.4;
      for (const dz of [-0.26, 0.26]) {
        r.drawTRS('torus', [11.7 * s, 23.62, stop + dz], wheelAngle, [0.64, 0.64, 0.16], brass, 0);
        r.drawTRS('box', [11.7 * s, 23.62, stop + dz], wheelAngle, [1.05, 0.09, 0.12], darkIron, 0);
      }

      // 8. Stacked Cast-Iron Counterweight (moves opposite to cab!) + counterweight cables
      const cwY = Math.max(1.3, height - c.y + 1.3);
      r.drawTRS('box', [13.78 * s, cwY, stop], 0, [0.32, 2.10, 1.22], darkIron, 0);
      for (let k = -2; k <= 2; k++) {
        r.drawTRS('box', [13.78 * s, cwY + k * 0.36, stop], 0, [0.38, 0.24, 1.12], steel, 0);
      }
      r.drawTRS('box', [13.78 * s, cwY + 1.08, stop], 0, [0.40, 0.14, 1.26], brass, 0);
      const cwCableLen = Math.max(0.2, topY - (cwY + 1.08));
      for (const dz of [-0.22, 0.22]) {
        r.drawTRS('box', [13.78 * s, (topY + cwY + 1.08) * 0.5, stop + dz], 0, [0.04, cwCableLen, 0.04], steel, 0);
      }

      // 9. Live 1940s Semicircular Floor-Indicator Dials (rotating glowing brass pointer!)
      const frac = Math.max(0, Math.min(1, c.y / height));
      const dialPosZ = stop + (frac - 0.5) * 1.05;
      for (const dialY of [3.55, height + 3.15]) {
        const dx = dialY < 10 ? 9.24 : 14.23;
        // Glowing indicator bar sliding across the brass dial from Ground (left) to Roof (right)
        r.drawTRS('box', [dx * s, dialY + 0.02, dialPosZ], 0, [0.07, 0.42, 0.12], lamp, 4);
      }

      // 10. Station Call-Button Status Lamps (ground & roof)
      const colG = c.moving ? [1, 0.65 * pulse + 0.25, 0.12] : (c.y <= 0.1 ? readyCol : lamp);
      const colR = c.moving ? [1, 0.65 * pulse + 0.25, 0.12] : (c.y >= height - 0.1 ? readyCol : lamp);
      r.drawTRS('box', [9.15 * s, 1.50, stop + 2.28], 0, [0.16, 0.14, 0.16], colG, 4);
      r.drawTRS('box', [14.35 * s, height + 1.50, stop + 2.28], 0, [0.16, 0.14, 0.16], colR, 4);
    }
  }

  V.Lifts = {
    z, stop, span, height, cars,
    reset, guard, use, tick, injectLights, build, draw, prompt, floor, constrain,
    cabHit, isRiding, aboard
  };
})(window.CAVisuals);
