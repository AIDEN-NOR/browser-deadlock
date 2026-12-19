// visuals/living-city/street-motion.js — MILESTONE B: Animated street elements (Phase 9)
// Swinging hanging signs, rotating ventilation fans, flapping awnings & cloth banners,
// gently swaying suspended cables, drifting loose newspapers, and neon electrical flicker.
// Design: static mounts/brackets/housings are baked ONCE into MeshBatch meshes (few draw calls);
// only the moving parts are drawn per-frame via drawTRS. Bounded by the quality budget.
// IMPORTANT: never touches existing sign text/typography (no text is created here) and never
// animates the gameplay zipline.
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});
  const PI = Math.PI;

  const COL = {
    brass: [0.62, 0.44, 0.16],
    iron: [0.09, 0.085, 0.10],
    clothA: [0.55, 0.12, 0.12],
    clothB: [0.12, 0.28, 0.42],
    clothC: [0.42, 0.30, 0.12],
    paper: [0.72, 0.68, 0.58],
    blade: [0.30, 0.20, 0.10],
    neonG: [0.2, 1.0, 0.85],
    neonR: [1.0, 0.35, 0.3],
  };

  class LivingCityStreet {
    constructor() {
      this.preset = null; this.quality = 'high';
      this.movers = [];            // dynamic objects drawn per frame
      this.staticMeshes = [];      // baked mount meshes
      this.fans = [];              // rotating fans (subset of movers index)
      this.neonFlicker = [];       // {x,y,z,col,phase,next,on}
      this._r = null;
    }

    setQuality(q) {
      const cfg = LC.config;
      const p = cfg.PRESETS[String(q || 'high').toLowerCase()] || cfg.PRESETS.high;
      this.quality = p.name; this.preset = p.street;
    }

    build(game, quality) {
      this.setQuality(quality || this.quality);
      this.movers.length = 0; this.staticMeshes.length = 0; this.fans.length = 0; this.neonFlicker.length = 0;
      const V = window.CAVisuals;
      if (!V || !V.MeshBatch) return 0;         // cannot build without engine batch type
      const S = this.preset;
      const rnd = V.rng((LC.config.MASTER_SEED ^ 0x57B33) >>> 0);
      const batch = new V.MeshBatch();
      const buildings = (game && game.buildings) ? game.buildings : [];
      let budget = S.maxObjects;

      const addSign = (bd, u) => {
        const side = bd.side, ox = side * 12.4;
        // bracket arm
        batch.box(ox + side * -0.35, 4.4, bd.z + u, 0.9, 0.06, 0.06, COL.iron, { m: V.MAT.metal });
        // moving blade sign (two-sided board) hangs from the arm tip
        const hx = ox + side * -0.75;
        this.movers.push({
          kind: 'sign', x: hx, y: 4.05, z: bd.z + u,
          w: 0.5, h: 0.72, phase: rnd() * 6.283, axis: 'z',
          col: rnd() < 0.5 ? COL.blade : COL.clothC,
        });
      };
      const addFan = (bd, u) => {
        const side = bd.side, ox = side * 12.55;
        // housing
        batch.box(ox, 5.6, bd.z + u, 0.5, 0.5, 0.5, COL.iron, { m: V.MAT.metal });
        this.fans.push(this.movers.length);
        this.movers.push({ kind: 'fan', x: ox + side * -0.28, y: 5.6, z: bd.z + u, r: 0.34, spin: 2.5 + rnd() * 2.5, phase: rnd() * 6.283, col: COL.brass });
      };
      const addAwning = (bd, u) => {
        const side = bd.side, ox = side * 12.2;
        this.movers.push({
          kind: 'awning', x: ox + side * -0.7, y: 3.25, z: bd.z + u,
          w: 1.4, h: 0.06, d: 1.5, phase: rnd() * 6.283, axis: 'x',
          col: [0.5 + rnd() * 0.3, 0.18, 0.16],
        });
      };

      for (const bd of buildings) {
        if (bd.court) continue;
        if (budget <= 0) break;
        // hanging sign on many buildings
        if (rnd() < 0.55 && budget > 0) { addSign(bd, (rnd() - 0.5) * Math.min(6, bd.d * 0.5)); budget--; }
        // rotating vent fan on industrial-ish (tall) buildings
        if (this.preset.fanSpin && rnd() < 0.3 && budget > 0) { addFan(bd, (rnd() - 0.5) * Math.min(5, bd.d * 0.4)); budget--; }
        // fabric awning near shopfronts
        if (rnd() < 0.3 && budget > 0) { addAwning(bd, (rnd() - 0.5) * Math.min(5, bd.d * 0.4)); budget--; }
      }

      // Cloth banners strung across the avenue at the string-light Z positions
      const bannerZ = [-50, 14, 52];
      for (const z of bannerZ) {
        if (budget <= 0) break;
        this.movers.push({ kind: 'banner', x: 0, y: 6.4, z, w: 2.4, h: 1.1, phase: rnd() * 6.283, col: rnd() < 0.5 ? COL.clothA : COL.clothB });
        budget--;
      }

      // Suspended cables that sway (thin vertical hangers with a lamp/decor at the bottom)
      for (const z of [-38, 2, 40]) {
        if (budget <= 0) break;
        for (const sx of [-1, 1]) {
          if (budget <= 0) break;
          this.movers.push({ kind: 'cable', x: sx * 11.6, y: 7.0, z: z + sx * 1.5, len: 1.5, phase: rnd() * 6.283, col: COL.iron });
          budget--;
        }
      }

      // Loose drifting newspapers along the street (tumbling cards)
      const nPaper = this.preset.maxPapers;
      for (let i = 0; i < nPaper; i++) {
        this.movers.push({
          kind: 'paper', x: (rnd() - 0.5) * 20, y: 0.15 + rnd() * 0.25, z: -90 + rnd() * 180,
          phase: rnd() * 6.283, speed: 0.6 + rnd() * 0.9, col: COL.paper, spin: rnd() * 3,
        });
      }

      // Neon electrical flicker accent lights near the existing neon sign positions.
      const neon = (game && game.neonSigns) ? game.neonSigns : [];
      for (const ns of neon) {
        this.neonFlicker.push({ x: ns.x, y: ns.y, z: ns.z, col: ns.col || COL.neonG, phase: rnd() * 6.283, next: 2 + rnd() * 5, on: 1, t: 0 });
      }

      // Bake static mounts -> meshes (independent of the game's own draw path).
      const r = (game && game.renderer) ? game.renderer : null;
      if (r) { this._r = r; this.staticMeshes = batch.finish(r); }
      return this.movers.length;
    }

    update(dt, wind) {
      // advance mover phases using shared wind for organic variation
      const gust = wind ? wind.gustLevel() : 0.4;
      this._windGust = gust;
      const ang = wind ? wind.directionAngle : 0;
      const movers = this.movers;
      for (let i = 0; i < movers.length; i++) {
        const m = movers[i];
        m.phase += dt;
        if (m.kind === 'paper') {
          // papers drift forward (+z) with wind, wrap around the street
          const spd = m.speed * (0.6 + gust);
          m.z += spd * dt;
          m.x += Math.sin(m.phase * 1.7 + m.speed) * 0.6 * dt * (0.4 + gust);
          if (m.z > 96) m.z = -96;
          if (m.x > 11) m.x = -11; else if (m.x < -11) m.x = 11;
        }
      }
      // neon flicker scheduling
      for (let i = 0; i < this.neonFlicker.length; i++) {
        const f = this.neonFlicker[i];
        f.t -= dt;
        if (f.t <= 0) { f.on = (f.on > 0.5) ? 0.0 : 1.0; f.t = (f.on > 0.5) ? (1.5 + Math.random() * 4) : (0.05 + Math.random() * 0.12); }
      }
    }

    render(r, time) {
      // static baked mounts
      if (this.staticMeshes && this.staticMeshes.length) {
        for (let i = 0; i < this.staticMeshes.length; i++) r.drawBatchMesh(this.staticMeshes[i], null, null);
      }
      const camZ = r.camPos ? r.camPos[2] : 0;
      const camX = r.camPos ? r.camPos[0] : 0;
      const movers = this.movers;
      const budget = this.preset ? this.preset.drawBudget : 20;
      const radius = this.preset ? this.preset.drawRadius : 100;
      // Primary animated props (signs/fans/awnings/banners/cables) within a per-frame budget.
      let drawn = 0;
      for (let i = 0; i < movers.length && drawn < budget; i++) {
        const m = movers[i];
        if (m.kind === 'paper') continue;
        if (Math.abs(m.z - camZ) > radius || Math.abs(m.x - camX) > 40) continue;
        this._drawMover(r, m, time); drawn++;
      }
      // Drifting papers have their own small cap (cheap, not competing with the budget).
      let pd = 0;
      const maxPapers = this.preset ? this.preset.maxPapers : 6;
      for (let i = 0; i < movers.length && pd < maxPapers; i++) {
        const m = movers[i];
        if (m.kind !== 'paper') continue;
        if (Math.abs(m.z - camZ) > radius) continue;
        this._drawMover(r, m, time); pd++;
      }
      // neon flicker glow spheres (cheap, only when lit)
      for (let i = 0; i < this.neonFlicker.length; i++) {
        const f = this.neonFlicker[i];
        if (f.on < 0.5) continue;
        if (Math.abs(f.z - camZ) > 90) continue;
        r.drawTRS('sphere', [f.x, f.y, f.z], 0, [0.5, 0.5, 0.5], [f.col[0] * 0.9, f.col[1] * 0.9, f.col[2] * 0.9, 0.35], 4);
      }
    }

    _drawMover(r, m, time) {
      if (m.kind === 'sign') {
        // pendulum swing about horizontal axis, scaled by gust weight (metal = slow/heavy)
        const swing = Math.sin(m.phase * 1.3) * 0.16 * (0.5 + (this._windGust || 0.5) * 0.6);
        r.drawTRS('box', [m.x, m.y, m.z], 0, [m.w, m.h, 0.06], m.col, 1, 0, swing);
      } else if (m.kind === 'fan') {
        const a = m.phase * m.spin;
        // disc backplate + a rotating cross (3 draws instead of 5)
        r.drawTRS('disc', [m.x, m.y, m.z], a, [m.r * 2, m.r * 2, 1], [0.15, 0.15, 0.17], 2);
        r.drawTRS('box', [m.x, m.y, m.z], a, [m.r * 1.7, 0.05, 0.05], m.col, 0);
        r.drawTRS('box', [m.x, m.y, m.z], a + PI * 0.5, [0.05, m.r * 1.7, 0.05], m.col, 0);
      } else if (m.kind === 'awning') {
        const flap = Math.sin(m.phase * 2.1) * 0.08 * (0.4 + (this._windGust || 0.5));
        r.drawTRS('box', [m.x, m.y, m.z], 0, [m.w, m.h, m.d], m.col, 5, flap, 0);
      } else if (m.kind === 'banner') {
        const flap = Math.sin(m.phase * 1.6) * 0.12 * (0.4 + (this._windGust || 0.6));
        const flap2 = Math.cos(m.phase * 1.1) * 0.1;
        r.drawTRS('box', [m.x, m.y - m.h * 0.5, m.z], 0, [m.w, m.h, 0.05], m.col, 5, flap, flap2);
      } else if (m.kind === 'cable') {
        const sway = Math.sin(m.phase * 1.2 + m.x) * 0.10 * (0.5 + (this._windGust || 0.5));
        r.drawTRS('box', [m.x + sway, m.y - m.len * 0.5, m.z], 0, [0.035, m.len, 0.035], m.col, 2);
        r.drawTRS('sphere', [m.x + sway * 2, m.y - m.len, m.z], 0, [0.14, 0.14, 0.14], [1.0, 0.7, 0.3, 0.8], 4);
      } else if (m.kind === 'paper') {
        const tum = m.phase * m.spin;
        r.drawTRS('box', [m.x, m.y + Math.abs(Math.sin(m.phase * 2)) * 0.15, m.z], tum, [0.34, 0.01, 0.24], m.col, 5, tum * 0.7, tum * 0.5);
      }
    }

    // store latest gust for draw (set from update)
    setGust(g) { this._windGust = g; }

    dispose() {
      const r = this._r;
      if (r && this.staticMeshes) for (const m of this.staticMeshes) r.deleteBatchMesh(m);
      this.staticMeshes.length = 0; this.movers.length = 0; this.fans.length = 0; this.neonFlicker.length = 0;
    }
  }

  LC.LivingCityStreet = LivingCityStreet;
})();
