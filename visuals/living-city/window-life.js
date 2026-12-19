// visuals/living-city/window-life.js — MILESTONE C: Life behind windows (Phase 9)
// Lightweight procedural inhabitants: warm interior glows that switch on/off, dim industrial
// interiors, curtain motion, and human silhouettes (head/torso/arms/legs with a walk cycle) that
// read as figures behind glass. NO full NPCs or character rigs — only cheap primitives drawn at a
// thin window plane slightly proud of the baked facade, with a translucent glass sheen drawn over
// them so they appear to be behind the glass. Most windows stay quiet; a few occasionally stir.
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  const WARM = [1.0, 0.66, 0.28];
  const WARM_DIM = [0.42, 0.32, 0.18];
  const INDUSTRIAL = [0.55, 0.62, 0.75];
  const GLASS = [0.35, 0.45, 0.6];
  const SIL = [0.02, 0.018, 0.028];

  class LivingCityWindows {
    constructor() {
      this.preset = null; this.quality = 'high';
      this.windows = [];   // {x,y,z,sw,sh, lit, target, timer, restless, figure|null, kind}
      this.figures = [];   // references into windows for quick update
    }

    setQuality(q) {
      const p = LC.config.PRESETS[String(q || 'high').toLowerCase()] || LC.config.PRESETS.high;
      this.quality = p.name; this.preset = p.windows;
    }

    build(game, quality) {
      this.setQuality(quality || this.quality);
      this.windows.length = 0; this.figures.length = 0;
      if (!window.CAVisuals || !window.CAVisuals.rng) return 0;
      const S = this.preset;
      const rnd = window.CAVisuals.rng((LC.config.MASTER_SEED ^ 0x1D0F) >>> 0);
      const buildings = (game && game.buildings) ? game.buildings : [];

      // Per-building deterministic window population.
      for (const bd of buildings) {
        if (bd.court) continue;
        const innerFace = Math.abs(bd.x) - bd.w / 2;
        if (innerFace < 13.4 || innerFace > 14.4) continue;   // standard street-wall only (avoids floating)
        const xPlane = bd.side * (innerFace - 0.02);
        const floors = Math.max(1, Math.floor((bd.h - 6.0) / 3.2));
        const zSpan = bd.d - 2.4;
        const cols = Math.max(2, Math.round(zSpan / 3.0));
        const z0 = bd.z - zSpan / 2;

        // Collect candidate slots and pick a few "interesting" ones per building.
        const slots = [];
        for (let f = 0; f < floors; f++) {
          const y = 5.0 + f * 3.2;
          for (let c = 0; c < cols; c++) {
            const z = z0 + (c + 0.5) * (zSpan / cols);
            slots.push({ y, z });
          }
        }
        if (slots.length === 0) continue;
        const nLight = Math.min(S.lightsPerBuilding, 2 + Math.floor(rnd() * 3));
        for (let i = 0; i < nLight && slots.length; i++) {
          const idx = Math.floor(rnd() * slots.length);
          const slot = slots.splice(idx, 1)[0];
          const industrial = rnd() < 0.28;
          const lit = rnd() < 0.55;
          const w = {
            x: xPlane, y: slot.y, z: slot.z, side: bd.side,
            sw: 1.05 + rnd() * 0.2, sh: 1.65 + rnd() * 0.2,
            kind: industrial ? 'industrial' : 'warm',
            lit, target: lit, timer: 4 + rnd() * 20, restless: rnd() < 0.18,
            curtain: rnd() < 0.5, curPhase: rnd() * 6.283,
            figure: null,
            destroyed: false, reactTimer: 0,   // Phase 10: combat reaction / destruction
          };
          // Assign a silhouette to a subset of lit windows.
          if (lit && rnd() < 0.4 && this.figures.length < (S.activeBuildings * S.silhouettesPerBuilding)) {
            const crosser = rnd() < 0.16;
            w.figure = {
              phase: rnd() * 6.283,
              speed: (crosser ? 0.16 : 0.12) + rnd() * 0.1,
              active: rnd() < 0.55, activeTimer: 2 + rnd() * 10,
              restTimer: 3 + rnd() * 12,
              bounce: 0.05 + rnd() * 0.05,
              height: 1.5 + rnd() * 0.25,
              crossing: crosser,
              u: rnd() * 2 - 1,           // -1..1 horizontal position across window
              dir: rnd() < 0.5 ? -1 : 1,
            };
            this.figures.push(w);
          }
          this.windows.push(w);
        }
      }
      return this.windows.length;
    }

    update(dt) {
      const wins = this.windows;
      for (let i = 0; i < wins.length; i++) {
        const w = wins[i];
        if (w.destroyed) continue;             // Phase 10: broken window -> no activity
        // Phase 10: nearby combat -> occupants hide, lights off, curtains closed, then recover.
        if (w.reactTimer > 0) {
          w.reactTimer -= dt;
          w.target = 0;
          if (w.curtain === undefined) w.curtain = true;
        }
        // Light switch logic: most quiet; some restless toggle more often.
        w.timer -= dt;
        if (w.timer <= 0) {
          const base = w.restless ? (6 + Math.random() * 12) : (22 + Math.random() * 50);
          w.timer = base;
          // toggling toward target; occasionally flip
          if (Math.random() < (w.restless ? 0.7 : 0.18)) {
            w.target = (w.target > 0.5) ? 0.0 : 1.0;
          }
        }
        w.lit = w.lit + (w.target - w.lit) * Math.min(1, dt * 2.5);

        const fig = w.figure;
        if (fig) {
          fig.phase += dt * (0.5 + windGustGlobal(dt));
          if (fig.active) {
            fig.activeTimer -= dt;
            // move horizontally across the window (walk)
            fig.u += fig.dir * fig.speed * dt * (fig.crossing ? S_crossSpeed(this) : 1);
            const limit = fig.crossing ? 1.6 : 0.72;
            if (fig.u > limit) { fig.u = limit; fig.dir = -1; }
            else if (fig.u < -limit) { fig.u = -limit; fig.dir = 1; }
            if (fig.activeTimer <= 0) { fig.active = false; fig.restTimer = 4 + Math.random() * 14; }
          } else {
            fig.restTimer -= dt;
            if (fig.restTimer <= 0) { fig.active = true; fig.activeTimer = 4 + Math.random() * 10; }
          }
        }
      }
    }

    render(r, time) {
      const camZ = r.camPos ? r.camPos[2] : 0;
      const wins = this.windows;
      const budget = this.preset ? this.preset.drawBudget : 14;
      const radius = this.preset ? this.preset.drawRadius : 80;
      const figureBudget = this.preset ? (this.preset.figureBudget || 0) : 0;
      let litDrawn = 0, figsDrawn = 0;
      for (let i = 0; i < wins.length && litDrawn < budget; i++) {
        const w = wins[i];
        if (w.destroyed) continue;                     // Phase 10: broken window frame drawn by WindowCombat
        if (Math.abs(w.z - camZ) > radius) continue;   // distance cull
        if (w.lit < 0.02) continue;
        const col = w.kind === 'industrial' ? INDUSTRIAL : WARM;
        const dim = w.kind === 'industrial' ? 0.5 : 1.0;
        // interior glow panel (faces street)
        const a = 0.5 * w.lit * dim;
        r.drawTRS('box', [w.x, w.y, w.z], 0, [0.03, w.sh * 0.92, w.sw * 0.9], [col[0] * w.lit, col[1] * w.lit, col[2] * w.lit, a], 4);
        litDrawn++;

        // Curtains: subtle shifting cloth strips at both sides of the pane.
        if (this.preset.curtainMotion && w.curtain) {
          const cs = Math.sin(time * 0.8 + w.curPhase) * 0.03;
          r.drawTRS('box', [w.x - Math.sign(w.side) * 0.005, w.y, w.z - w.sw * 0.42 + cs], 0, [0.02, w.sh * 0.9, w.sw * 0.28], [0.16, 0.12, 0.1, 0.7 * w.lit], 5);
          r.drawTRS('box', [w.x - Math.sign(w.side) * 0.005, w.y, w.z + w.sw * 0.42 - cs], 0, [0.02, w.sh * 0.9, w.sw * 0.28], [0.16, 0.12, 0.1, 0.7 * w.lit], 5);
        }

        // Silhouette behind glass (hard per-frame cap so figures never blow the draw budget)
        const fig = w.figure;
        if (fig && fig.active && w.lit > 0.3 && w.reactTimer <= 0 && figsDrawn < figureBudget && Math.abs(w.z - camZ) < 46) {
          this._drawFigure(r, w, fig); figsDrawn++;
        }
      }
      return litDrawn;
    }

    _drawFigure(r, w, fig) {
      const s = Math.sign(w.side);
      const xp = w.x + s * 0.006;             // slightly streetward so visible over the wall
      const H = fig.height * (w.sh / 1.9);    // scale to window
      const baseY = w.y - w.sh * 0.42;        // feet near window sill
      const cz = w.z + fig.u * w.sw * 0.42;   // horizontal position across the pane
      const bounce = fig.active ? Math.abs(Math.sin(fig.phase * 6)) * fig.bounce : 0;
      const walk = Math.sin(fig.phase * 6);
      const legSwing = walk * 0.10 * H;
      const armSwing = -walk * 0.08 * H;

      const c = SIL;
      const legH = H * 0.42, torsoH = H * 0.34, headR = H * 0.085;
      const hipY = baseY + legH;
      const torsoY = hipY + torsoH * 0.5;
      const headY = hipY + torsoH + headR + 0.01 + bounce;

      // legs (two, alternate with walk cycle)
      r.drawTRS('box', [xp, baseY + legH * 0.5, cz - legSwing], 0, [0.02, legH, H * 0.06], [c[0], c[1], c[2], 0.96], 1, 0, 0);
      r.drawTRS('box', [xp, baseY + legH * 0.5, cz + legSwing], 0, [0.02, legH, H * 0.06], [c[0], c[1], c[2], 0.96], 1, 0, 0);
      // torso
      r.drawTRS('box', [xp, torsoY + bounce, cz], 0, [0.02, torsoH, H * 0.16], [c[0], c[1], c[2], 0.97], 1);
      // arms (swing opposite to legs)
      r.drawTRS('box', [xp, torsoY + bounce - torsoH * 0.1, cz - H * 0.1 - armSwing], 0, [0.02, torsoH * 0.8, H * 0.045], [c[0], c[1], c[2], 0.9], 1);
      r.drawTRS('box', [xp, torsoY + bounce - torsoH * 0.1, cz + H * 0.1 - armSwing], 0, [0.02, torsoH * 0.8, H * 0.045], [c[0], c[1], c[2], 0.9], 1);
      // head
      r.drawTRS('sphere', [xp, headY, cz], 0, [headR * 2, headR * 2.2, headR * 2], [c[0], c[1], c[2], 0.98], 1);
    }

    // Add up to `budget` warm point lights at the nearest lit windows to the camera.
    injectLights(r, budget) {
      if (!budget || budget <= 0 || !r || !r.addPointLight) return 0;
      const cam = r.camPos || [0, 4, -68];
      // find nearest lit warm windows without allocating: partial selection
      let n = 0;
      const wins = this.windows;
      // simple O(N*budget) selection of nearest by squared distance
      for (let pass = 0; pass < budget; pass++) {
        let best = -1, bestD = Infinity;
        for (let i = 0; i < wins.length; i++) {
          const w = wins[i];
          if (w.lit < 0.25 || w.kind !== 'warm' || w._litBy === pass) continue;
          if (w._litBy !== undefined && w._litBy >= 0) continue;
          const dx = w.x - cam[0], dy = w.y - cam[1], dz = w.z - cam[2];
          const d = dx * dx + dy * dy + dz * dz;
          if (d < bestD) { bestD = d; best = i; }
        }
        if (best < 0) break;
        const w = wins[best]; w._litBy = pass;
        r.addPointLight(w.x + Math.sign(w.side) * 0.4, w.y, w.z, 9.0, 1.0 * w.lit, 0.66 * w.lit, 0.3 * w.lit);
        n++;
      }
      // clear marks for next frame
      for (let i = 0; i < wins.length; i++) wins[i]._litBy = undefined;
      return n;
    }

    dispose() { this.windows.length = 0; this.figures.length = 0; }
  }

  // shared small helpers -------------------------------------------------------
  function windGustGlobal() { return 0.3; }
  function S_crossSpeed(inst) { return 1.35; }

  LC.LivingCityWindows = LivingCityWindows;
})();
