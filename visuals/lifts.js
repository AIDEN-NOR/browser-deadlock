// Brass Bridge real physical freight elevators, animated gates, counterweights,
// spinning hoist sheaves, and elevated skywalk.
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
      c._hum.gain.gain.setTargetAtTime(0.0001, now, 0.06);
      c._hum.osc.stop(now + 0.25);
      c._hum.osc2.stop(now + 0.25);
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
    // Real moving elevator deck supports the player at any cab height c.y.
    if (aboard(x, d)) {
      const c = car(x);
      if (y >= c.y - 0.95 && y <= c.y + 3.4) return c.y;
      if (c.y === height && y >= height - 0.6) return height;
    }
    // Elevated skywalk & lift tower roofs.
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
          // Closed safety gates keep the rider safely inside while moving.
          p.x = s * Math.max(CAB_IN_MIN, Math.min(CAB_IN_MAX, u));
          p.z = Math.max(stop - CAB_IN_Z, Math.min(stop + CAB_IN_Z, p.z));
          return true;
        }
        if (c.y <= 0.1) {
          // Docked at street: street-side gate is OPEN, rear shaft wall closed.
          if (u > 9.5) {
            p.x = s * Math.min(CAB_IN_MAX, u);
            p.z = Math.max(stop - CAB_IN_Z, Math.min(stop + CAB_IN_Z, p.z));
            return true;
          }
        } else if (c.y >= height - 0.1) {
          // Docked at roof: roof-side gate is OPEN, street-side gate closed.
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
    // Upper roof landing gate: block walking into empty shaft when car is not docked at roof.
    if (p.y >= height - 0.3 && Math.abs(previousX) >= 14 && Math.abs(p.x) < 14.4 &&
        Math.abs(p.z - stop) < 2.05 && car(p.x).y !== height) {
      p.x = Math.sign(previousX) * 14.4;
      p.vx = 0;
    }
    // Lower street shaft barrier: block walking into shaft recess when car is elevated.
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
      return 'ЛИФТ ' + dir + '  ·  ' + Math.round(c.y) + ' м';
    }
    const level = station(p);
    if (level == null) return '';
    if (c.moving) return 'ЛИФТ В ПУТИ  ·  ' + Math.round(c.y) + ' м';
    if (c.y !== level) return '[F] ВЫЗВАТЬ ЛИФТ';
    if (!aboard(p.x, p.z)) return 'ЗАЙДИ В КАБИНУ ЛИФТА';
    return level ? '[F] СПУСТИТЬСЯ НА УЛИЦУ' : '[F] ПОДНЯТЬСЯ НА КРЫШУ';
  }

  function soundBell(audio, hz) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    const t = ctx.currentTime;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), v = ctx.createGain();
    o1.type = 'triangle'; o1.frequency.value = hz;
    o2.type = 'sine'; o2.frequency.value = hz * 2.02;
    v.gain.setValueAtTime(0.001, t);
    v.gain.linearRampToValueAtTime(0.16, t + 0.025);
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
    o1.connect(v); o2.connect(v); v.connect(audio.master);
    o1.start(t); o2.start(t);
    o1.stop(t + 0.75); o2.stop(t + 0.75);
  }

  function soundGateClank(audio) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(145, t);
    o.frequency.exponentialRampToValueAtTime(62, t + 0.14);
    v.gain.setValueAtTime(0.001, t);
    v.gain.linearRampToValueAtTime(0.11, t + 0.015);
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(v); v.connect(audio.master);
    o.start(t); o.stop(t + 0.18);
  }

  function updateHum(c, audio, speedRatio) {
    const ctx = audio?.ctx;
    if (!ctx || !audio.master) return;
    if (!c._hum) {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator(), osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      osc.type = 'sawtooth'; osc.frequency.value = 54;
      osc2.type = 'triangle'; osc2.frequency.value = 108;
      filter.type = 'lowpass'; filter.frequency.value = 210;
      gain.gain.setValueAtTime(0.001, t);
      osc.connect(filter); osc2.connect(filter);
      filter.connect(gain); gain.connect(audio.master);
      osc.start(t); osc2.start(t);
      c._hum = { ctx, osc, osc2, filter, gain };
    }
    const now = ctx.currentTime;
    const f = 52 + speedRatio * 34;
    c._hum.osc.frequency.setTargetAtTime(f, now, 0.05);
    c._hum.osc2.frequency.setTargetAtTime(f * 2.0, now, 0.05);
    c._hum.gain.gain.setTargetAtTime(0.025 + speedRatio * 0.045, now, 0.05);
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
    soundGateClank(audio);
    soundBell(audio, 96);
    return true;
  }

  function tick(p, dt, audio) {
    for (const c of cars) {
      // Smoothly animate street and roof safety gates.
      const wantStreet = (!c.moving && c.y <= 0.05) ? 1 : 0;
      const wantRoof = (!c.moving && c.y >= height - 0.05) ? 1 : 0;
      const gateStep = Math.min(1, dt * 6.0);
      c.gateStreet += (wantStreet - c.gateStreet) * gateStep;
      c.gateRoof += (wantRoof - c.gateRoof) * gateStep;

      if (!c.moving) continue;

      const prevY = c.y;
      c.time = Math.min(duration, c.time + dt);
      const t = c.time / duration;
      c.y = c.from + (height - 2 * c.from) * t * t * (3 - 2 * t);
      c.vel = dt > 0 ? (c.y - prevY) / dt : 0;
      c.beaconPhase = (c.beaconPhase || 0) + dt * 7.0;

      const speedRatio = Math.min(1, Math.abs(c.vel) / 7.5);
      updateHum(c, audio, speedRatio);

      // Carry the player physically if standing inside the moving cab!
      const playerOnCab = c.rider === p || (p && aboard(p.x, p.z) && Math.abs(p.y - prevY) <= 1.25);
      if (playerOnCab && p) {
        c.rider = p;
        const onDeck = p.y <= prevY + 0.18 && (p.vy || 0) <= 0.5;
        if (onDeck) {
          p.y = c.y;
          p._peakY = c.y;
          if ((p.vy || 0) < 0) p.vy = 0;
        } else {
          // Player jumped inside the moving cab: keep them above the rising floor.
          p.y = Math.max(c.y, p.y);
        }
        // Keep rider safely inside the closed cab gates while allowing free movement/shooting.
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
        c.moving = false;
        c.vel = 0;
        c.rider = null;
        stopHum(c);
        soundGateClank(audio);
        soundBell(audio, 660);
      }
    }
    // Return false so the player can walk, aim, shoot, and cast inside the real moving cab!
    return false;
  }

  function cabHit(ray, maxT) {
    let bestT = maxT, hit = null;
    for (const c of cars) {
      // Deck slab AABB: x in [s*9.5, s*14.0], y in [c.y-0.32, c.y+0.02], z in [stop-1.85, stop+1.85]
      const x0 = Math.min(c.side * CAB_MIN_X, c.side * CAB_MAX_X);
      const x1 = Math.max(c.side * CAB_MIN_X, c.side * CAB_MAX_X);
      const y0 = c.y - 0.34, y1 = c.y + 0.04;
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
      // Roof deck AABB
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

  const iron = [0.085, 0.115, 0.16], darkIron = [0.055, 0.072, 0.105];
  const brass = [0.73, 0.42, 0.14], lamp = [1, 0.72, 0.26];
  const cyan = [0.23, 1, 0.87], readyCol = [0.32, 0.96, 0.56];

  function build(renderer) {
    const b = new V.MeshBatch();
    const pipe = (a, d, r, col, g = 0) => b.tube(a, d, r, r, col, { sides: 8, g });

    // Main skywalk deck (z = -71, y = 20) + structural truss + waist-high safety railings!
    b.box(0, height - 0.16, span, 28.2, 0.32, 3.4, iron);
    for (const a of [-1, 1]) {
      const edge = span + a * 1.63;
      b.box(0, height - 0.24, edge, 28, 0.32, 0.16, brass);
      b.box(0, height + 0.01, edge - a * 0.15, 28, 0.025, 0.055, lamp, { g: 2 });
      // Waist-high brass handrail & mid-bar along skywalk edges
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

      // Shaft guide columns, counterweight rails, and overhead hoist gantry
      for (const a of [-1, 1]) {
        const d = stop + a * 1.93;
        box(13.67, 11.7, d, 0.32, 23.4, 0.35, brass);
        box(13.46, 11.7, d, 0.08, 23.4, 0.08, light, 2);
        // Street-side front guide rails (full height 0..23.4)
        pipe([s * 9.55, 0.05, d], [s * 9.55, 23.4, d], 0.065, iron);
        // Counterweight track rails along rear of shaft
        pipe([s * 13.78, 0.1, stop + a * 0.62], [s * 13.78, 23.4, stop + a * 0.62], 0.045, darkIron);
        // Overhead cantilever beams & cross-braces
        pipe([s * 9.5, 23.4, d], [s * 13.8, 23.4, d], 0.14, brass);
        pipe([s * 11.4, 0.05, d], [s * 11.4, 23.4, d], 0.043, iron);
        // Illuminated directional chevrons on facade above ground landing
        pipe([s * 13.4, 2.6, stop + a * 0.86], [s * 13.4, 3.45, stop], 0.085, light, 3);
      }

      // Overhead hoist motor housing & axle beam
      box(11.75, 23.62, stop, 4.4, 0.38, 4.15, darkIron);
      box(11.75, 23.88, stop, 1.4, 0.42, 1.6, brass);
      box(13.65, 23.4, stop, 0.4, 0.32, 4.2, iron);

      // Call-button brass pedestals at Ground (y=0) and Roof (y=20) stations
      for (const baseY of [0, height]) {
        const px = baseY === 0 ? 9.25 : 14.35;
        const pz = stop + 2.28;
        box(px, baseY + 0.68, pz, 0.34, 1.36, 0.34, darkIron);
        box(px, baseY + 1.38, pz, 0.40, 0.14, 0.40, brass);
      }

      // Roof parapet walls: South wall closed; North wall has an open portal to the rooftop route!
      box(20.5, 20.45, z - 6.4, 13, 0.9, 0.22, col);
      box(20.5, 20.94, z - 6.4, 13, 0.1, 0.26, brass);
      // North parapet left/right wings (leave 4.5m walkway opening toward z = -61.5!)
      box(24.6, 20.45, z + 6.4, 4.8, 0.9, 0.22, col);
      box(24.6, 20.94, z + 6.4, 4.8, 0.1, 0.26, brass);
      box(15.1, 20.45, z + 6.4, 2.2, 0.9, 0.22, col);
      box(15.1, 20.94, z + 6.4, 2.2, 0.1, 0.26, brass);
      // Outer parapet
      box(26.9, 20.5, z, 0.2, 1, 13, col);
      box(26.9, 21.02, z, 0.26, 0.1, 13, brass);

      // Copper condenser on the outside of the parapet
      pipe([s * 28, 17, z], [s * 28, 23, z], 1.3, iron);
      for (let j = 0; j < 4; j++) pipe([s * 28, 19 + j, z], [s * 28, 19.15 + j, z], 1.34, brass);

      // Illuminated rooftop deck guide strips toward skywalk & north passage
      for (let i = 0; i < 5; i++) box(15 + i * 2.35, 20.015, span, 0.96, 0.03, 0.11, light, 1);
      for (let i = 0; i < 4; i++) box(19.2, 20.015, z + 1.2 + i * 1.45, 0.12, 0.03, 0.85, light, 1);
    }

    return [{ pos: [0, 11, z], radius: 34, meshes: b.finish(renderer) }];
  }

  function draw(r) {
    for (const c of cars) {
      const s = c.side;
      const box = (u, y, d, w, h, l, col, m = 0) =>
        r.drawTRS('box', [u * s, c.y + y, d], 0, [w, h, l], col, m);
      const pulse = 0.55 + 0.45 * Math.sin(c.beaconPhase || 0);

      // 1. Heavy freight deck + brass threshold + safety edge lights
      box(11.75, -0.15, stop, 4.5, 0.30, 3.7, iron);
      box(11.75, -0.34, stop, 4.1, 0.12, 3.3, darkIron);
      box(9.53, 0.01, stop, 0.14, 0.06, 3.68, lamp, 4);
      box(13.92, 0.01, stop, 0.14, 0.06, 3.68, brass, 0);

      // 2. Full structural cab cage: 4 corner stanchions + side rails + overhead canopy crosshead
      for (const a of [-1, 1]) {
        const d = stop + a * 1.78;
        box(11.7, 1.02, d, 4.4, 0.10, 0.10, brass);
        box(11.7, 0.52, d, 4.3, 0.06, 0.06, iron);
        box(11.7, 3.16, d, 4.45, 0.14, 0.14, brass);
        for (const x of [9.6, 13.75]) {
          box(x, 1.58, d, 0.13, 3.18, 0.13, iron);
        }
      }
      // Overhead steel crosshead & warm cab lantern
      box(11.7, 3.22, stop, 4.5, 0.16, 0.42, darkIron);
      box(11.7, 3.34, stop, 0.65, 0.24, 0.65, brass);
      box(11.7, 3.04, stop, 0.52, 0.12, 0.52, lamp, 4);
      // Top amber warning beacon (pulses brightly while in transit)
      const beaconCol = c.moving ? [1.0, 0.68 * pulse + 0.25, 0.16] : [0.45, 0.30, 0.12];
      box(11.7, 3.54, stop, 0.24, 0.22, 0.24, beaconCol, c.moving ? 4 : 0);

      // 3. Animated sliding brass safety gates (street-side & roof-side)
      const drawGate = (uPos, openAmt) => {
        const closed = Math.max(0.08, 1 - openAmt * 0.88);
        const spanZ = 3.44 * closed;
        const centerZ = stop + (1 - closed) * 1.72;
        box(uPos, 1.12, centerZ, 0.08, 0.09, spanZ, brass);
        box(uPos, 0.56, centerZ, 0.06, 0.06, spanZ, iron);
        const bars = 5;
        for (let i = 0; i < bars; i++) {
          const f = bars > 1 ? i / (bars - 1) - 0.5 : 0;
          box(uPos, 0.58, centerZ + f * spanZ * 0.92, 0.055, 1.12, 0.055, brass);
        }
      };
      drawGate(9.62, c.gateStreet);
      drawGate(13.80, c.gateRoof);

      // 4. Upper roof landing shaft barrier (closed & glowing amber whenever car isn't docked at roof)
      if (c.gateRoof < 0.95) {
        const closed = Math.max(0.1, 1 - c.gateRoof * 0.9);
        const spanZ = 3.7 * closed;
        const centerZ = stop + (1 - closed) * 1.85;
        r.drawTRS('box', [14.08 * s, height + 0.96, centerZ], 0, [0.10, 0.11, spanZ], lamp, 4);
        r.drawTRS('box', [14.08 * s, height + 0.48, centerZ], 0, [0.08, 0.08, spanZ], iron, 0);
      }

      // 5. Dynamic taut hoist cables stretching from overhead sheave (y=23.4) to cab crosshead
      const topY = 23.45;
      const cabTop = c.y + 3.34;
      const cableLen = Math.max(0.2, topY - cabTop);
      const cableMid = (topY + cabTop) * 0.5;
      for (const dz of [-0.22, 0.22]) {
        r.drawTRS('box', [11.7 * s, cableMid, stop + dz], 0, [0.045, cableLen, 0.045], iron, 0);
      }

      // 6. Spinning brass overhead sheave (pulley) wheel (rotates with c.y)
      const wheelAngle = c.y * 1.35;
      r.drawTRS('torus', [11.7 * s, 23.52, stop], wheelAngle, [0.58, 0.58, 0.22], brass, 0);
      r.drawTRS('box', [11.7 * s, 23.52, stop], wheelAngle, [0.95, 0.09, 0.14], iron, 0);

      // 7. Moving cast-iron counterweight (moves opposite to the cab!) + its cable
      const cwY = Math.max(1.2, height - c.y + 1.2);
      r.drawTRS('box', [13.78 * s, cwY, stop], 0, [0.34, 1.85, 1.15], darkIron, 0);
      r.drawTRS('box', [13.78 * s, cwY + 0.96, stop], 0, [0.38, 0.12, 1.20], brass, 0);
      const cwCableLen = Math.max(0.2, topY - (cwY + 0.96));
      r.drawTRS('box', [13.78 * s, (topY + cwY + 0.96) * 0.5, stop], 0, [0.04, cwCableLen, 0.04], iron, 0);

      // 8. Station call-button status LEDs (ground & roof)
      const colG = c.moving ? [1, 0.65 * pulse + 0.25, 0.12] : (c.y <= 0.1 ? readyCol : lamp);
      const colR = c.moving ? [1, 0.65 * pulse + 0.25, 0.12] : (c.y >= height - 0.1 ? readyCol : lamp);
      r.drawTRS('box', [9.25 * s, 1.50, stop + 2.28], 0, [0.16, 0.14, 0.16], colG, 4);
      r.drawTRS('box', [14.35 * s, height + 1.50, stop + 2.28], 0, [0.16, 0.14, 0.16], colR, 4);
    }
  }

  V.Lifts = {
    z, stop, span, height, cars,
    reset, guard, use, tick, build, draw, prompt, floor, constrain,
    cabHit, isRiding, aboard
  };
})(window.CAVisuals);
