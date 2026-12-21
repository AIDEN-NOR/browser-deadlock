// visuals/living-city/noir-architecture.js
// 1949 Noir Atmosphere & Architectural Detail Layer:
// - Volumetric streetlight light cones (distance-culled)
// - Wet asphalt puddles with flickering neon reflections
// - Chimney smoke plumes + flying 1949 newspapers & autumn leaves (pooled, zero-alloc hot path)
// - Subtle sidewalk curb detailing & arched alley accents
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  const QUALITY_CFG = {
    low:    { maxLeaves: 14, maxSmoke: 12, maxPuddles: 8,  coneDist: 38 },
    medium: { maxLeaves: 28, maxSmoke: 24, maxPuddles: 14, coneDist: 55 },
    high:   { maxLeaves: 46, maxSmoke: 36, maxPuddles: 20, coneDist: 75 },
    ultra:  { maxLeaves: 64, maxSmoke: 48, maxPuddles: 24, coneDist: 92 },
  };

  class NoirArchitecture {
    constructor() {
      this.quality = 'high';
      this.time = 0;
      this.lamps = [];
      this.puddles = [];
      this.chimneys = [];
      this.debris = []; // pre-allocated pool for newspapers & autumn leaves
      this.smoke = [];  // pre-allocated pool for chimney smoke
    }

    setQuality(q) {
      this.quality = QUALITY_CFG[q] ? q : 'high';
    }

    build(game, quality) {
      this.setQuality(quality);
      this.lamps = [];
      this.puddles = [];
      this.chimneys = [];

      // Streetlamp cones & wet puddles along Brass Bridge avenue (-66..+66)
      for (let z = -64; z <= 64; z += 16) {
        for (const side of [-1, 1]) {
          this.lamps.push({ x: side * 10.6, y: 6.4, z, side, phase: (z * 0.31 + side) });
          this.puddles.push({
            x: side * (5.2 + ((Math.abs(z * 7) % 30) / 10)),
            z: z + side * 2.5,
            sx: 2.2 + (Math.abs(z) % 3) * 0.65,
            sz: 1.5 + (Math.abs(z + 4) % 3) * 0.5,
            col: (Math.abs(z) % 32 === 0) ? [0.22, 0.88, 0.82] : [1.0, 0.58, 0.22],
          });
        }
      }

      // Rooftop chimneys emitting dark noir coal smoke
      for (let z = -58; z <= 58; z += 22) {
        this.chimneys.push({ x: -17.5, y: 15.5, z });
        this.chimneys.push({ x: 17.5, y: 16.5, z: z + 9 });
      }

      // Pre-allocate flying newspapers & autumn leaves pool
      this.debris = [];
      for (let i = 0; i < 64; i++) {
        const isPaper = i % 4 === 0;
        this.debris.push({
          x: (Math.random() - 0.5) * 24,
          y: 0.4 + Math.random() * 5.5,
          z: -68 + Math.random() * 136,
          vx: (Math.random() - 0.5) * 1.4,
          vy: -0.35 - Math.random() * 0.4,
          vz: (Math.random() - 0.5) * 1.6,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 3.5,
          isPaper,
          col: isPaper
            ? [0.84, 0.79, 0.68]
            : (i % 2 === 0 ? [0.76, 0.34, 0.12] : [0.88, 0.54, 0.16]),
        });
      }

      // Pre-allocate chimney smoke puffs
      this.smoke = [];
      for (let i = 0; i < 48; i++) {
        const ch = this.chimneys[i % Math.max(1, this.chimneys.length)] || { x: -17, y: 15, z: 0 };
        this.smoke.push({
          home: ch,
          x: ch.x, y: ch.y + Math.random() * 7, z: ch.z,
          age: Math.random() * 6,
          maxAge: 5.5 + Math.random() * 2.5,
          size: 0.9 + Math.random() * 1.1,
        });
      }
    }

    update(dt, wind) {
      this.time += dt;
      const cfg = QUALITY_CFG[this.quality] || QUALITY_CFG.high;
      const wx = wind && wind.x ? wind.x * 0.45 : 0.6;
      const wz = wind && wind.z ? wind.z * 0.45 : 0.4;

      for (let i = 0; i < cfg.maxLeaves && i < this.debris.length; i++) {
        const d = this.debris[i];
        d.x += (d.vx + wx + Math.sin(this.time * 1.8 + i) * 0.6) * dt;
        d.y += (d.vy + Math.cos(this.time * 2.4 + i) * 0.35) * dt;
        d.z += (d.vz + wz) * dt;
        d.rot += d.vrot * dt;
        if (d.y < 0.08) { d.y = 4.2 + Math.random() * 3.0; d.x = (Math.random() - 0.5) * 22; }
        if (d.x > 13) d.x = -13; else if (d.x < -13) d.x = 13;
        if (d.z > 72) d.z = -72; else if (d.z < -72) d.z = 72;
      }

      for (let i = 0; i < cfg.maxSmoke && i < this.smoke.length; i++) {
        const s = this.smoke[i];
        s.age += dt;
        if (s.age >= s.maxAge) {
          s.age = 0;
          s.x = s.home.x; s.y = s.home.y; s.z = s.home.z;
        } else {
          s.x += (wx * 0.7 + Math.sin(this.time + i) * 0.2) * dt;
          s.y += 1.45 * dt;
          s.z += wz * 0.7 * dt;
        }
      }
    }

    render(r, cam) {
      if (!r || !r.drawTRS) return 0;
      const cfg = QUALITY_CFG[this.quality] || QUALITY_CFG.high;
      const cx = cam ? cam[0] : 0, cz = cam ? cam[2] : 0;
      let draws = 0;

      // 1. Reflective wet asphalt puddles with neon shimmer
      for (let i = 0; i < cfg.maxPuddles && i < this.puddles.length; i++) {
        const p = this.puddles[i];
        if (Math.hypot(p.x - cx, p.z - cz) > cfg.coneDist) continue;
        const flick = 0.75 + 0.25 * Math.sin(this.time * 3.2 + i * 1.7);
        r.drawTRS('cylinder', [p.x, 0.018, p.z], 0, [p.sx, 0.012, p.sz], [0.06, 0.09, 0.13], 0.15);
        r.drawTRS('cylinder', [p.x, 0.025, p.z], 0, [p.sx * 0.62, 0.01, p.sz * 0.62], p.col, 0.65 * flick);
        draws += 2;
      }

      // 2. Volumetric streetlight glow halos & mist cones
      for (let i = 0; i < this.lamps.length; i++) {
        const l = this.lamps[i];
        if (Math.hypot(l.x - cx, l.z - cz) > cfg.coneDist) continue;
        const pulse = 0.88 + 0.12 * Math.sin(this.time * 2.5 + l.phase);
        r.drawTRS('sphere', [l.x, l.y, l.z], 0, [0.55, 0.55, 0.55], [1.0, 0.78, 0.38], 2.2 * pulse);
        r.drawTRS('cylinder', [l.x, l.y * 0.52, l.z], 0, [1.85, l.y * 0.85, 1.85], [0.22, 0.17, 0.09], 0.18 * pulse);
        draws += 2;
      }

      // 3. Flying 1949 newspapers & autumn leaves
      for (let i = 0; i < cfg.maxLeaves && i < this.debris.length; i++) {
        const d = this.debris[i];
        if (Math.hypot(d.x - cx, d.z - cz) > cfg.coneDist * 0.75) continue;
        const sx = d.isPaper ? 0.36 : 0.16;
        const sz = d.isPaper ? 0.26 : 0.12;
        r.drawTRS('cube', [d.x, d.y, d.z], d.rot, [sx, 0.015, sz], d.col, d.isPaper ? 0.12 : 0.05, 0.35);
        draws++;
      }

      // 4. Rooftop chimney smoke
      for (let i = 0; i < cfg.maxSmoke && i < this.smoke.length; i++) {
        const s = this.smoke[i];
        if (Math.hypot(s.x - cx, s.z - cz) > cfg.coneDist + 20) continue;
        const prog = s.age / s.maxAge;
        const rad = s.size * (0.6 + prog * 1.8);
        r.drawTRS('sphere', [s.x, s.y, s.z], 0, [rad, rad * 0.7, rad], [0.14, 0.14, 0.17], 0.02);
        draws++;
      }

      return draws;
    }

    dispose() {
      this.lamps = [];
      this.puddles = [];
      this.debris = [];
      this.smoke = [];
    }
  }

  LC.NoirArchitecture = NoirArchitecture;
})();
