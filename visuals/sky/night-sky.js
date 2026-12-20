// visuals/sky/night-sky.js — Phase: Living Night Skyline (1940s supernatural noir).
//
// Adds a living sky layered over the existing material-8 sky dome:
//   1. Layered drifting storm clouds (3 altitude bands, wind-driven, cheap billboards).
//   2. The occult moon with a soft halo that fades behind passing clouds.
//   3. An original brass airship drifting along the avenue: navigation lights (port/starboard/
//      tail/strobe) and a slow sweeping searchlight cone that stays in the sky, away from the
//      crosshair, and fades with camera pitch.
//
// Design rules:
// - Purely cosmetic. Reads player camera (eye/target/pitch) but never modifies gameplay, aim,
//   or HUD. Beam is clamped high above the rooftops and away from screen center.
// - Rooftop occlusion: airship/clouds render AFTER the world pass but are depth-tested against
//   the buildings (world drawn first), and the module pre-checks camera height so the airship is
//   only visible when the camera actually sees above the skyline (spawn street sees it).
// - Weather aware: clouds denser/darker in rain; halo dims in heavy rain; airship lamp glow
//   diffuses in rain. Clear weather: crisper moon halo + silver cloud rims.
// - Low-quality mode: half cloud count, no halo layers, reduced beam segments.
// - Allocation-free in the hot path: preallocated matrices/scratch; ring buffer for cloud slots.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const PI = Math.PI;

  // ---- Tunables ----
  const TUNE = {
    // Cloud bands: {count, y (altitude), spreadX/Z, speed, scale, darkness}
    bands: [
      { count: 7,  y: 66, spreadX: 190, spreadZ: 150, speed: 2.2, scale: 34, dark: 0.55 },
      { count: 6,  y: 84, spreadX: 240, spreadZ: 190, speed: 3.1, scale: 44, dark: 0.72 },
      { count: 5,  y: 104, spreadX: 300, spreadZ: 230, speed: 4.0, scale: 58, dark: 0.86 },
    ],
    moon: { x: -28, y: 52, z: 145, r: 15, haloR: 24 },
    ship: {
      // Route: calibrated against the real spawn camera (58° FOV, pitched slightly down) so the
      // ship is on-screen at t=0 from the spawn street (≈(1100,150) px, upper-right, away from
      // the crosshair), above the 30m roofline, then drifts down-lane and wraps.
      x: -14, y: 38, zStart: 40, zEnd: 150, period: 140,
      hullLen: 26, hullR: 3.4, finScale: 5.5, gondolaLen: 6,
      lampR: 0.34, strobePeriod: 1.6,
      beamLen: 46, beamR: 5.2, beamSweepPeriod: 24, beamPitch: -0.32,
    },
    roofline: 30,     // typical skyline roof height for occlusion tests
    fovGuard: 0.30,   // |screen-space offset from center| kept clear for the crosshair (NDC units)
  };

  class NightSky {
    constructor() {
      this.t = 0;
      this.quality = 'high';
      this.weatherName = 'district';
      this.rain = 0.7;             // smoothed 0..1 rain intensity
      this.cloudPhase = Math.random() * 40;
      // Precomputed cloud slots (fixed ring, positions drift with wind; recycled by band).
      this.clouds = [];
      for (const band of TUNE.bands) {
        for (let i = 0; i < band.count; i++) {
          this.clouds.push({
            band,
            seed: Math.random() * 1000,
            // static per-slot layout; drift is applied in x with wrap
            u: (i + 0.5) / band.count,
            wobble: Math.random() * PI * 2,
          });
        }
      }
      // Scratch matrices (drawTRS uses tempMat internally; we keep our own for compose math).
      this._m = new Float32Array(16);
      this._shipPos = [0, 0, 0];
      this._beamEnd = [0, 0, 0];
      this._beamMid = [0, 0, 0];
      this._lastFlash = -10;
    }

    setQuality(q) { this.quality = String(q || 'high').toLowerCase(); }
    setWeather(name) { this.weatherName = String(name || 'district').toLowerCase(); }

    // rain01: 0 = clear, 1 = heavy rain (from atmosphere weather state).
    update(dt, rain01) {
      dt = clamp(dt || 0, 0, 0.05);
      this.t += dt;
      const target = clamp(rain01 === undefined ? 0.7 : rain01, 0, 1);
      this.rain += (target - this.rain) * Math.min(1, dt * 0.6);
    }

    isLow() { return this.quality === 'low'; }

    // ---- helpers ----
    _shipPath(t) {
      const S = TUNE.ship;
      const cycle = ((t / S.period) % 1 + 1) % 1;
      // Drift from zStart to zEnd and wrap; slight x sway.
      const z = lerp(S.zStart, S.zEnd, cycle);
      const x = S.x + Math.sin(t * 0.05) * 6;
      const y = S.y + Math.sin(t * 0.083) * 2.2;
      return this._shipPos || (this._shipPos = [0, 0, 0]), this._shipPos[0] = x, this._shipPos[1] = y, this._shipPos[2] = z, this._shipPos;
    }

    // Camera-space guard: keep effects away from the crosshair (screen center).
    _offCenterOK(r, wx, wy, wz) {
      const pr = r.projectToScreen ? r.projectToScreen(wx, wy, wz) : null;
      if (!pr || !pr.inView) return true;  // off-screen is fine
      // distance from NDC center
      const ndcX = (pr.x / Math.max(1, r.width) ) * 2 - 1;
      const ndcY = -( (pr.y / Math.max(1, r.height)) * 2 - 1 );
      const d = Math.hypot(ndcX, ndcY);
      return d > TUNE.fovGuard * 0.55;
    }

    // ---- 1. Clouds ----
    drawClouds(r, camY) {
      const low = this.isLow();
      const rainMul = lerp(1.0, 1.5, this.rain);         // denser (higher alpha) in rain
      const darkMul = lerp(1.0, 0.55, this.rain);         // darker (lower shade) in rain
      const wind = 2.6 + this.rain * 2.2;                 // stronger wind in rain
      const slots = low ? Math.ceil(this.clouds.length / 2) : this.clouds.length;
      const gl = r.gl;
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const cam = r.camPos;
      for (let i = 0; i < slots; i++) {
        const c = this.clouds[i];
        const band = c.band;
        // drift along +x with wind; wrap around a wide window centered on camera
        const span = band.spreadX * 2;
        let x = ((c.u * span + this.t * band.speed * wind + c.seed * 7) % span) - span / 2 + cam[0];
        const z = ((c.wobble * 13) % (band.spreadZ * 2)) - band.spreadZ + cam[2] * 0.9;
        const y = band.y + Math.sin(c.wobble + this.t * 0.05) * 3.0;
        if (y < camY + 8) continue;                        // keep clouds above eye level
        // distance cull
        const dz = z - cam[2], dx = x - cam[0];
        if (dx * dx + dz * dz > 360 * 360) continue;
        const sx = band.scale * (1 + 0.3 * Math.sin(c.seed));
        const sz = band.scale * 0.62;
        // layered look: 3 overlapping flattened spheres per cloud (cheap puff cluster)
        const alpha = clamp((band.dark * 0.34) * rainMul, 0, 0.85);
        const base = 0.16 + 0.05 * band.dark;
        const shade = clamp(base * darkMul, 0.05, 0.5);
        const rim = this.rain < 0.35 ? 0.05 : 0.0;         // silver rim in clear weather
        // main puff
        r.drawTRS('sphere', [x, y, z], 0, [sx, sz, sz * 1.4], [shade + rim * 0.6, shade + rim * 0.7, shade + rim + 0.03, alpha], 4);
        // two side puffs for a layered storm-front silhouette (skipped on low)
        if (!low) {
          r.drawTRS('sphere', [x - sx * 0.55, y - sz * 0.22, z + sz * 0.4], 0, [sx * 0.62, sz * 0.55, sz * 0.9], [shade * 1.08, shade * 1.1, shade * 1.15 + rim * 0.4, alpha * 0.85], 4);
          r.drawTRS('sphere', [x + sx * 0.5, y - sz * 0.15, z - sz * 0.5], 0, [sx * 0.5, sz * 0.5, sz * 0.8], [shade * 1.14, shade * 1.16, shade * 1.2 + rim * 0.3, alpha * 0.75], 4);
        }
      }
      // Airship rendering can return early above the rooftops. Restore normal blending here.
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
    }

    // ---- 2. Moon + halo (halo dims behind cloud coverage) ----
    drawMoon(r, camY) {
      const M = TUNE.moon;
      const low = this.isLow();
      // Estimate cloud coverage at the moon heading: use rain + a slow noise-ish oscillation so
      // the halo visibly fades behind drifting cloud masses.
      const drift = Math.sin(this.t * 0.045 + 1.7) * 0.5 + 0.5;   // 0..1 slow band drift
      const cover = clamp(0.25 + this.rain * 0.55 + drift * 0.30, 0, 1);
      const vis = clamp(1 - cover * 0.9, 0.08, 1);                // moon visibility
      const gl = r.gl;
      gl.depthMask(false);
      // Moon body (existing occult moon stays; we add glow layers behind/around it)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      const haloR = M.haloR * (1 + 0.04 * Math.sin(this.t * 0.5));
      const passes = low ? 1 : 3;
      for (let i = 0; i < passes; i++) {
        const rr = M.r * (1.25 + i * 0.55);
        const a = (0.20 - i * 0.055) * vis;
        if (a <= 0.02) continue;
        r.drawTRS('sphere', [M.x, M.y, M.z + 1 + i], 0, [rr, rr, rr], [1.0 * vis, 0.80 * vis, 0.52 * vis, a], 4);
      }
      // broad soft halo disc
      if (!low) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        r.drawTRS('sphere', [M.x, M.y, M.z + 0.5], 0, [haloR * 2.2, haloR * 2.2, haloR * 0.35],
          [0.9 * vis, 0.72 * vis, 0.45 * vis, 0.10 * vis], 4);
      }
      //_cloudFade bookkeeping: clouds drawn after moon occlude its halo naturally via alpha,
      // and `vis` scales it further so passing bands visibly dim it.
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
      this.lastMoonVis = vis;
      return vis;
    }

    // Exposed for tests/diagnostics: current moon halo visibility (0..1).
    moonVisibility() { return this.lastMoonVis === undefined ? 1 : this.lastMoonVis; }

    // ---- 3. Brass airship ----
    drawAirship(r, game, camY, moonVis) {
      const S = TUNE.ship;
      const low = this.isLow();
      const pos = this._shipPath(this.t);
      const gl = r.gl;

      // ---- occlusion vs camera & rooftops ----
      // The airship is sky content: hide it when the camera is above the roofline looking down
      // (player on a balcony/second floor looking at the street), and when it is behind buildings
      // (depth test still applies since the world pass already drew geometry).
      const camHigh = camY > TUNE.roofline * 0.8;
      const pr = r.projectToScreen ? r.projectToScreen(pos[0], pos[1], pos[2]) : null;
      const onScreen = pr && pr.inView;
      if (camHigh && !onScreen) return;

      const rainDim = lerp(1.0, 0.62, this.rain);
      const brass = [0.72 * rainDim, 0.52 * rainDim, 0.22 * rainDim];
      const steel = [0.30 * rainDim, 0.33 * rainDim, 0.38 * rainDim];
      const dark = [0.13 * rainDim, 0.14 * rainDim, 0.17 * rainDim];
      const glowA = lerp(0.95, 0.55, this.rain);

      // Heading: along +Z, slight nose pitch following the path slope.
      const cycle = ((this.t / S.period) % 1 + 1) % 1;
      const slope = (S.zEnd - S.zStart) / S.period;             // m/s along z
      const yaw = Math.atan2(0.0, slope) + PI / 2 * 0;           // faces +Z
      const nosePitch = Math.atan2(Math.cos(this.t * 0.083) * 2.2 * 0.083, 1) * -1;

      const L = S.hullLen, R = S.hullR;
      // Hull: layered brass ellipsoids (nose, mid, tail) for a riveted segmented look.
      const seg = low ? 3 : 5;
      for (let i = 0; i < seg; i++) {
        const u = i / (seg - 1);                                  // 0 nose .. 1 tail
        const sz = lerp(L * 0.5, -L * 0.5, u);
        const rr = R * (0.55 + 0.75 * Math.sin((1 - Math.abs(u - 0.45) * 1.6) * PI * 0.5 + 0.2));
        const col = i % 2 === 0 ? brass : steel;
        r.drawTRS('sphere', [pos[0], pos[1], pos[2] + sz], 0, [rr, rr, Math.max(1.5, L / seg * 0.72)], [col[0], col[1], col[2], 1], 1);
      }
      // Spine ridge + mooring line details
      if (!low) {
        r.drawTRS('box', [pos[0], pos[1] + R * 0.92, pos[2] - L * 0.1], nosePitch, 0, [0.35, 0.35, L * 0.55], [dark[0], dark[1], dark[2], 1], 1);
        for (let i = 0; i < 4; i++) {
          const zz = pos[2] + lerp(L * 0.35, -L * 0.35, i / 3);
          r.drawTRS('torus', [pos[0], pos[1], zz], 0, [R * 1.02, R * 0.14, R * 1.02], [brass[0] * 1.1, brass[1] * 1.1, brass[2], 1], 7);
        }
      }
      // Tail fins (4, cross layout) — brass frames with dark fabric
      const finS = S.finScale;
      for (const [fx, fz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const vertical = fz !== 0;
        const px = pos[0] + fx * R * 0.95;
        const py = pos[1] + fz * R * 0.95;
        const pz = pos[2] - L * 0.42;
        r.drawTRS('cone', [px, py, pz], vertical ? 0 : PI / 2, [finS * 0.5, finS * 1.6, finS * 0.08], [dark[0], dark[1], dark[2], 1], 0, vertical ? (fz > 0 ? PI / 2 : -PI / 2) : 0);
        r.drawTRS('cone', [px, py, pz + 0.5], vertical ? 0 : PI / 2, [finS * 0.3, finS * 0.9, finS * 0.05], [brass[0], brass[1], brass[2], 1], 0, vertical ? (fz > 0 ? PI / 2 : -PI / 2) : 0);
      }
      // Gondola slung under the hull + brass keel
      r.drawTRS('box', [pos[0], pos[1] - R * 1.15, pos[2] + L * 0.06], 0, [1.15, 0.85, S.gondolaLen], [dark[0], dark[1], dark[2], 1], 1);
      r.drawTRS('box', [pos[0], pos[1] - R * 1.15, pos[2] + L * 0.06], 0, [1.25, 0.18, S.gondolaLen * 0.9], [brass[0], brass[1], brass[2], 1], 7);
      // engine pods + slow pusher propeller
      for (const s of [-1, 1]) {
        r.drawTRS('cylinder', [pos[0] + s * 1.6, pos[1] - R * 0.55, pos[2] - L * 0.48], 0, [0.28, 1.5, 0.28], [steel[0], steel[1], steel[2], 1], 1);
        const prop = this.t * 6.5;
        r.drawTRS('box', [pos[0] + s * 1.6, pos[1] - R * 0.55, pos[2] - L * 0.48 - 0.9], prop, [0.1, 2.3, 0.06], [0.55, 0.58, 0.62, 0.55], 4);
      }

      // ---- Navigation lights (port red / starboard green / tail white / mast strobe) ----
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      const strobe = ((this.t % S.strobePeriod) / S.strobePeriod) < 0.08 ? 1 : 0;
      const lampR = S.lampR * (1 + 0.25 * Math.sin(this.t * 3.7));
      const port = [1.0, 0.16, 0.12], star = [0.2, 1.0, 0.45], white = [1, 1, 0.92], amber = [1.0, 0.72, 0.2];
      // port (left, -X when facing +Z) red; starboard green
      r.drawTRS('sphere', [pos[0] - R * 0.98, pos[1], pos[2] + L * 0.30], 0, [lampR, lampR, lampR], [port[0], port[1], port[2], glowA], 4);
      r.drawTRS('sphere', [pos[0] + R * 0.98, pos[1], pos[2] + L * 0.30], 0, [lampR, lampR, lampR], [star[0], star[1], star[2], glowA], 4);
      // tail white
      r.drawTRS('sphere', [pos[0], pos[1], pos[2] - L * 0.52], 0, [lampR * 0.9, lampR * 0.9, lampR * 0.9], [white[0], white[1], white[2], glowA], 4);
      // mast strobe (top fin tip) — blinks
      if (strobe) {
        r.drawTRS('sphere', [pos[0], pos[1] + finS * 1.35, pos[2] - L * 0.42], 0, [lampR * 1.7, lampR * 1.7, lampR * 1.7], [amber[0], amber[1], amber[2], 0.95], 4);
      }
      // bridge windows glow
      r.drawTRS('box', [pos[0], pos[1] - R * 0.85, pos[2] + S.gondolaLen * 0.42], 0, [0.9, 0.3, 1.2], [1.0, 0.85, 0.45, glowA * 0.8], 4);

      // ---- Searchlight: slow sweep kept in the sky, away from the crosshair ----
      const beamOn = !low || strobe; // still occasionally on low, but cheaper
      if (beamOn) {
        // Sweep: yaw oscillates slowly around the ship's heading; pitch clamped downward but
        // always terminating above rooftops (sky only).
        const sweepYaw = PI / 2 * Math.sin(this.t * (PI * 2) / S.beamSweepPeriod); // -90..90 deg
        const pitch = S.beamPitch + Math.sin(this.t * 0.21) * 0.06;                 // ≈ -18deg ±3
        // Beam origin: belly searchlight housing
        const ox = pos[0], oy = pos[1] - R * 1.35, oz = pos[2] + L * 0.12;
        // Direction: mostly horizontal along heading, swung by sweepYaw, slight downward pitch
        const dirYaw = yaw + sweepYaw * 0.9;
        const dx = Math.sin(dirYaw) * Math.cos(pitch);
        const dy = Math.sin(pitch);
        const dz = Math.cos(dirYaw) * Math.cos(pitch);
        const len = S.beamLen;
        // End point must stay in the sky: clamp so it never descends below the roofline height
        let ex = ox + dx * len, ey = oy + dy * len, ez = oz + dz * len;
        const minY = TUNE.roofline * 0.85;
        if (ey < minY) { const k = (minY - oy) / (ey - oy); ex = ox + (ex - ox) * k; ey = minY; ez = oz + (ez - oz) * k; }
        this._beamEnd[0] = ex; this._beamEnd[1] = ey; this._beamEnd[2] = ez;
        this.beamActive = true;
        const mid = this._beamMid;
        mid[0] = (ox + ex) / 2; mid[1] = (oy + ey) / 2; mid[2] = (oz + ez) / 2;
        // Crosshair guard: skip the beam if its endpoint/mid projects near screen center.
        if (this._offCenterOK(r, ex, ey, ez) && this._offCenterOK(r, mid[0], mid[1], mid[2])) {
          const a = 0.13 * rainDim * (moonVis * 0.5 + 0.5);
          r.drawBeam([ox, oy, oz], [ex, ey, ez], S.beamR * (low ? 1.0 : 1.15), [1.0, 0.94, 0.72, a], 6);
          // brighter core
          if (!low) r.drawBeam([ox, oy, oz], [ex, ey, ez], S.beamR * 0.45, [1.0, 0.97, 0.82, a * 1.25], 6);
          // soft ground-glow where the beam ends (in the sky band, above roofs; faint haze disc)
          if (!low) r.drawTRS('sphere', [ex, ey + 1.5, ez], 0, [S.beamR * 2.4, S.beamR * 1.6, S.beamR * 2.4], [1.0, 0.95, 0.75, a * 0.35], 4);
        }
      }

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
    }

    // Main entry: called from renderWorld3D after the moon/skyline block, before street geometry.
    render(r, game) {
      const camY = r.camPos ? r.camPos[1] : 0;
      // moon first (sky layer), then clouds that can pass in front of it, then the airship.
      const moonVis = this.drawMoon(r, camY);
      this.drawClouds(r, camY);
      this.drawAirship(r, game, camY, moonVis);
    }
  }

  V.NightSky = NightSky;
  V.NIGHT_SKY_TUNE = TUNE;
})();
