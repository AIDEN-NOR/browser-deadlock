// visuals/ability-vfx.js — Sculpted 3D Ability Meshes & Stylized Noir VFX for Cursed Apple
// Replaces primitive boxes/cylinders/spheres with custom baked MeshBatch 3D models for all 9 hero skills:
//   Maestro Noir   : Curved 3D brass sound-wave crescents (Q), rotating art-deco tuning sigils (E),
//                    radial sunburst mandala + vertical organ-pipe light pillars (R).
//   Sister Sulfur  : Spinning brass-capped emerald flasks + ash clouds (Q), floating 3D debt needles +
//                    siphon orbs (E), cathedral-ribbed alchemical censer sanctuary cage (R).
//   Cobb Drowning  : Sculpted C-shaped curling ocean wave crest with foam curl (Q), 6 orbiting faceted
//                    salt-crystal aegis plates + segmented anchor chains (E), multi-arm spiral abyssal
//                    whirlpool with rising spectral sea-tendrils & anchor-chain spires (R).
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});
  const MAT = V.MAT || { metal: 7, brass: 7, cloth: 0, stone: 3, glass: 4 };
  const PI = Math.PI;
  const M4 = new Float32Array(16);

  class AbilityVFX {
    constructor(game) {
      this.game = game;
      this.r = game.renderer;
      this.time = 0;

      // Active 3D skill projectiles & transient sculpted effects
      this.projectiles = []; // sound crescents (Maestro Q), alchemical flasks (Sulfur Q), siphon orbs (Sulfur E)
      this.meshes = null;

      if (this.r && V.MeshBatch) {
        this._buildMeshes(this.r);
      }
    }

    reset() {
      this.projectiles = [];
    }

    _mk(r, fn) {
      const b = new V.MeshBatch();
      fn(b);
      return b.finish(r)[0];
    }

    _buildMeshes(r) {
      const m = {};

      // 1. COBB Q — Sculpted C-Shaped Curling Ocean Wave Crest (replaces flat cyan boxes!)
      m.tidalWave = this._mk(r, b => {
        const segsX = 12;
        const prof = [
          // [y, z, col] — smooth curling tsunami profile facing +Z
          [0.02, -1.35, [0.04, 0.22, 0.42]],
          [0.35, -0.85, [0.06, 0.36, 0.62]],
          [0.95, -0.45, [0.10, 0.54, 0.82]],
          [1.62, -0.05, [0.18, 0.78, 0.98]],
          [2.02,  0.48, [0.48, 0.94, 1.05]],
          [1.92,  0.96, [0.95, 1.15, 1.25]], // curling white-cyan foam lip!
          [1.48,  0.82, [0.65, 0.98, 1.12]],
        ];
        const W = 7.2;
        for (let ix = 0; ix < segsX; ix++) {
          const u0 = ix / segsX - 0.5;
          const u1 = (ix + 1) / segsX - 0.5;
          const x0 = u0 * W, x1 = u1 * W;
          // Natural arched wave height: taller in the middle, tapering cleanly at the edges
          const h0 = Math.cos(u0 * PI * 0.92);
          const h1 = Math.cos(u1 * PI * 0.92);
          // Swept-back crescent curve
          const zCurve0 = -u0 * u0 * 2.2;
          const zCurve1 = -u1 * u1 * 2.2;
          for (let ip = 0; ip < prof.length - 1; ip++) {
            const a = prof[ip], d = prof[ip + 1];
            const p00 = [x0, a[0] * (0.35 + 0.65 * h0), a[1] + zCurve0];
            const p10 = [x1, a[0] * (0.35 + 0.65 * h1), a[1] + zCurve1];
            const p11 = [x1, d[0] * (0.35 + 0.65 * h1), d[1] + zCurve1];
            const p01 = [x0, d[0] * (0.35 + 0.65 * h0), d[1] + zCurve0];
            const glow = ip >= 4 ? 0.95 : (ip >= 3 ? 0.45 : 0.15);
            b.quad(p00, p10, p11, p01, d[2], { two: true, g: glow });
          }
        }
        // Sculpted foam spray crests along the top lip
        for (let k = -4; k <= 4; k++) {
          const u = k / 9;
          const h = Math.cos(u * PI * 0.9);
          b.ball(u * W, (1.88 + (k % 2) * 0.16) * (0.4 + 0.6 * h), 0.85 - u * u * 2.2, 0.38, 0.24, 0.34, [1.05, 1.25, 1.35], { seg: 6, g: 0.95 });
        }
      });

      // 2. MAESTRO Q — Sculpted Curved Golden-Amber Acoustic Shockwave Crescent
      m.soundCrescent = this._mk(r, b => {
        const segs = 10;
        const span = 1.45; // radians
        const rad = 2.6;
        for (let i = 0; i < segs; i++) {
          const a0 = -span * 0.5 + (i / segs) * span;
          const a1 = -span * 0.5 + ((i + 1) / segs) * span;
          const e0 = Math.sin((i / segs) * PI);
          const e1 = Math.sin(((i + 1) / segs) * PI);
          const x0 = Math.sin(a0) * rad, z0 = Math.cos(a0) * rad - rad * 0.7;
          const x1 = Math.sin(a1) * rad, z1 = Math.cos(a1) * rad - rad * 0.7;
          const h0 = 0.28 + e0 * 0.48, h1 = 0.28 + e1 * 0.48;
          // Outer golden brass ribbon
          b.quad([x0, -h0 * 0.5, z0], [x1, -h1 * 0.5, z1], [x1, h1 * 0.5, z1], [x0, h0 * 0.5, z0], [1.45, 0.78, 0.20], { two: true, g: 0.95 });
          // Inner hot white-gold resonance core
          b.quad([x0 * 0.92, -h0 * 0.2, z0 + 0.16], [x1 * 0.92, -h1 * 0.2, z1 + 0.16], [x1 * 0.92, h1 * 0.2, z1 + 0.16], [x0 * 0.92, h0 * 0.2, z0 + 0.16], [1.85, 1.35, 0.65], { two: true, g: 1.0 });
        }
      });

      // 3. SISTER SULFUR Q — Sculpted 3D Brass-Capped Emerald Alchemical Flask
      m.sulfurFlask = this._mk(r, b => {
        b.ball(0, 0, 0, 0.24, 0.26, 0.24, [0.32, 1.55, 1.12], { seg: 8, g: 0.95 });
        b.tube([0, 0.20, 0], [0, 0.36, 0], 0.08, 0.10, [0.92, 0.72, 0.28], { sides: 8, m: MAT.brass });
        b.ring(0, 0, 0, 0.32, 0.028, [0.95, 0.75, 0.32], 'y', { segs: 12, sides: 4, g: 0.5 });
      });

      // 4. SISTER SULFUR E — Floating 3D Debt-Mark Needle/Caduceus Sigil
      m.debtMark = this._mk(r, b => {
        b.tube([0, -0.35, 0], [0, 0.42, 0], 0.015, 0.055, [0.48, 1.55, 1.65], { sides: 6, g: 0.95 });
        b.ring(0, 0.12, 0, 0.26, 0.025, [0.42, 1.45, 1.25], 'z', { segs: 10, sides: 4, g: 0.9 });
        b.ring(0, 0.12, 0, 0.26, 0.025, [0.42, 1.45, 1.25], 'x', { segs: 10, sides: 4, g: 0.9 });
      });

      // 5. COBB E — Sculpted 6-Plate Orbiting Salt-Crystal Aegis Shield
      m.saltAegis = this._mk(r, b => {
        const count = 6;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * PI * 2;
          const rad = 1.12;
          const cx = Math.sin(a) * rad, cz = Math.cos(a) * rad;
          // Faceted hexagonal crystal shield plate angled tangent to Cobb
          b.box(cx, 0, cz, 0.56, 0.82, 0.07, [0.28, 1.35, 1.45], { rot: [0.12, a, 0], g: 0.78 });
          b.box(cx, 0.44, cz, 0.38, 0.18, 0.06, [0.75, 1.55, 1.65], { rot: [0.12, a, 0], g: 0.95 });
          b.box(cx, -0.44, cz, 0.38, 0.18, 0.06, [0.18, 0.95, 1.15], { rot: [0.12, a, 0], g: 0.65 });
        }
        b.ring(0, -0.46, 0, 1.15, 0.032, [0.45, 1.45, 1.55], 'y', { segs: 18, sides: 4, g: 0.85 });
        b.ring(0, 0.46, 0, 1.05, 0.025, [0.65, 1.55, 1.65], 'y', { segs: 18, sides: 4, g: 0.85 });
      });

      // 6. MAESTRO R — Sculpted Art-Deco Sunburst Mandala & Organ-Pipe Light Pillars
      m.maestroStage = this._mk(r, b => {
        // Concentric geometric art-deco rings (unit radius 1.0, scaled by st.radius!)
        b.ring(0, 0.05, 0, 1.0, 0.022, [1.45, 1.05, 0.35], 'y', { segs: 28, sides: 4, g: 0.95 });
        b.ring(0, 0.05, 0, 0.72, 0.016, [0.85, 0.52, 1.55], 'y', { segs: 24, sides: 4, g: 0.9 });
        b.ring(0, 0.05, 0, 0.38, 0.018, [1.65, 1.25, 0.45], 'y', { segs: 18, sides: 4, g: 0.95 });
        // 12 Art-Deco radial sunburst rays on the street
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * PI * 2;
          const x0 = Math.sin(a) * 0.38, z0 = Math.cos(a) * 0.38;
          const x1 = Math.sin(a) * 0.98, z1 = Math.cos(a) * 0.98;
          b.tube([x0, 0.05, z0], [x1, 0.05, z1], 0.016, 0.008, i % 2 === 0 ? [1.5, 1.05, 0.35] : [0.85, 0.52, 1.55], { sides: 4, g: 0.9 });
        }
        // 6 tall Art-Deco brass organ-pipe light pillars around the rim
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * PI * 2;
          const px = Math.sin(a) * 0.96, pz = Math.cos(a) * 0.96;
          b.tube([px, 0.04, pz], [px, 0.58, pz], 0.032, 0.012, [1.55, 1.12, 0.38], { sides: 6, g: 0.95 });
          b.ball(px, 0.60, pz, 0.036, 0.036, 0.036, [1.85, 1.45, 0.65], { seg: 5, g: 1.0 });
        }
      });

      // 7. SISTER SULFUR R — Sculpted Cathedral-Ribbed Alchemical Anesthesia Sanctuary
      m.sulfurSanctuary = this._mk(r, b => {
        b.ring(0, 0.05, 0, 1.0, 0.020, [0.38, 1.45, 1.08], 'y', { segs: 28, sides: 4, g: 0.95 });
        b.ring(0, 0.05, 0, 0.62, 0.015, [0.95, 0.62, 1.55], 'y', { segs: 24, sides: 4, g: 0.85 });
        // 6 graceful gothic-deco curved ribs arching up into a glowing overhead halo crown
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * PI * 2;
          const sx = Math.sin(a), sz = Math.cos(a);
          const pts = [
            [sx * 0.98, 0.05, sz * 0.98],
            [sx * 0.94, 0.24, sz * 0.94],
            [sx * 0.72, 0.44, sz * 0.72],
            [sx * 0.34, 0.56, sz * 0.34],
          ];
          for (let k = 0; k < pts.length - 1; k++) {
            b.tube(pts[k], pts[k + 1], 0.018, 0.014, k % 2 === 0 ? [0.42, 1.45, 1.15] : [0.95, 0.65, 1.55], { sides: 5, g: 0.9 });
          }
        }
        // Overhead glowing sanctuary crown ring
        b.ring(0, 0.56, 0, 0.34, 0.022, [1.05, 0.75, 1.65], 'y', { segs: 18, sides: 4, g: 0.95 });
      });

      // 8. COBB R — Sculpted Multi-Arm Spiral Abyssal Whirlpool + Rising Sea-Tendrils
      // COBB Q (melee rework) — ground-hugging cleave arc + spray, matching the 70° sweep
      m.cobbCleave = this._mk(r, b => {
        const segs = 10;
        const R = 4.6;
        const half = 1.15; // ~66° half-angle
        for (let i = 0; i < segs; i++) {
          const a0 = -half + (2 * half) * (i / segs);
          const a1 = -half + (2 * half) * ((i + 1) / segs);
          const x0 = Math.sin(a0) * R, z0 = Math.cos(a0) * R;
          const x1 = Math.sin(a1) * R, z1 = Math.cos(a1) * R;
          b.quad([x0 * 0.55, 0.02, z0 * 0.55], [x1 * 0.55, 0.02, z1 * 0.55],
                 [x1, 0.05, z1], [x0, 0.05, z0], [0.25, 0.85, 1.1], { two: true, g: 0.4 });
          // sea-spray droplets
          const am = (a0 + a1) / 2;
          b.ball(Math.sin(am) * R * 0.75, 0.10, Math.cos(am) * R * 0.75, 0.10, 0.05, 0.10, [0.5, 1.0, 1.2], { g: 0.5, seg: 5 });
        }
        // anchor impact puff at the apex
        b.ball(0, 0.08, R * 0.6, 0.16, 0.08, 0.16, [0.7, 1.15, 1.3], { g: 0.6, seg: 6 });
      });

      m.cobbAbyss = this._mk(r, b => {
        // Outer foaming abyssal ring + inner maelstrom rings
        b.ring(0, 0.05, 0, 1.0, 0.028, [0.22, 0.92, 1.35], 'y', { segs: 28, sides: 4, g: 0.9 });
        b.ring(0, 0.06, 0, 0.58, 0.022, [0.48, 1.32, 1.65], 'y', { segs: 22, sides: 4, g: 0.95 });
        // 6 curved spiral vortex arms sweeping inward
        for (let arm = 0; arm < 6; arm++) {
          const baseA = (arm / 6) * PI * 2;
          for (let s = 0; s < 5; s++) {
            const t0 = s / 5, t1 = (s + 1) / 5;
            const r0 = 0.96 * (1 - t0 * 0.8), r1 = 0.96 * (1 - t1 * 0.8);
            const a0 = baseA + t0 * 1.4, a1 = baseA + t1 * 1.4;
            b.tube([Math.sin(a0) * r0, 0.05, Math.cos(a0) * r0], [Math.sin(a1) * r1, 0.05, Math.cos(a1) * r1], 0.026 * (1 - t0 * 0.5), 0.022 * (1 - t1 * 0.5), [0.18, 0.78, 1.25], { sides: 4, g: 0.85 });
          }
        }
        // 6 erupting curved dark-teal spectral anchor-tendrils rising around the abyss!
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * PI * 2 + 0.3;
          const sx = Math.sin(a), sz = Math.cos(a);
          const tx = Math.cos(a), tz = -Math.sin(a);
          const pts = [
            [sx * 0.82, 0.02, sz * 0.82],
            [sx * 0.88 + tx * 0.06, 0.22, sz * 0.88 + tz * 0.06],
            [sx * 0.76 + tx * 0.12, 0.42, sz * 0.76 + tz * 0.12],
            [sx * 0.58 + tx * 0.04, 0.58, sz * 0.58 + tz * 0.04],
          ];
          for (let k = 0; k < pts.length - 1; k++) {
            b.tube(pts[k], pts[k + 1], 0.036 * (1 - k * 0.25), 0.026 * (1 - k * 0.25), [0.16, 0.88, 1.25], { sides: 5, g: 0.85 });
          }
        }
      });

      this.meshes = m;
    }

    // -------------------------------------------------------------------------
    // SPAWNERS FOR 3D SKILL PROJECTILES
    // -------------------------------------------------------------------------
    spawnMaestroChord(x, y, z, yaw) {
      // 3 expanding curved golden acoustic shockwave crescents
      for (let i = 0; i < 3; i++) {
        const ang = yaw + (i - 1) * 0.20;
        this.projectiles.push({
          kind: 'sound_crescent',
          x: x + Math.sin(ang) * (1.2 + i * 0.3),
          y: y - 0.15,
          z: z + Math.cos(ang) * (1.2 + i * 0.3),
          dx: Math.sin(ang),
          dz: Math.cos(ang),
          yaw: ang,
          speed: 28.0 - Math.abs(i - 1) * 3.0,
          scale: 0.55,
          age: 0,
          maxAge: 0.72,
        });
      }
    }

    spawnSulfurFlasks(x, y, z, yaw) {
      // 3 spinning emerald alchemical flasks arcing forward
      for (let i = -1; i <= 1; i++) {
        const ang = yaw + i * 0.22;
        this.projectiles.push({
          kind: 'sulfur_flask',
          x: x + Math.sin(ang) * 0.9,
          y: y + 0.1,
          z: z + Math.cos(ang) * 0.9,
          dx: Math.sin(ang),
          dz: Math.cos(ang),
          vy: 2.2,
          yaw: ang,
          speed: 22.0,
          age: 0,
          maxAge: 0.68,
        });
      }
    }

    // COBB Q melee cleave — expanding arc sweep in the swing direction
    spawnCobbCleave(x, y, z, yaw, radius) {
      this.projectiles.push({
        kind: 'cobb_cleave',
        x, y, z, yaw, radius,
        age: 0,
        maxAge: 0.38,
      });
    }

    spawnSiphonOrb(fromPos) {
      // Glowing emerald-cyan soul orb physically flying back into Sister Sulfur!
      this.projectiles.push({
        kind: 'siphon_orb',
        x: fromPos[0], y: fromPos[1], z: fromPos[2],
        age: 0,
        maxAge: 0.55,
      });
    }

    // -------------------------------------------------------------------------
    // UPDATE LOOP
    // -------------------------------------------------------------------------
    update(dt) {
      this.time += dt;
      const p = this.game && this.game.player;

      for (const pr of this.projectiles) {
        pr.age += dt;
        if (pr.kind === 'sound_crescent') {
          pr.x += pr.dx * pr.speed * dt;
          pr.z += pr.dz * pr.speed * dt;
          pr.scale += dt * 2.1; // expands smoothly as the acoustic chord travels
        } else if (pr.kind === 'sulfur_flask') {
          pr.x += pr.dx * pr.speed * dt;
          pr.z += pr.dz * pr.speed * dt;
          pr.vy -= 7.5 * dt;
          pr.y = Math.max(0.25, pr.y + pr.vy * dt);
        } else if (pr.kind === 'cobb_cleave') {
          pr.radius += dt * 1.6; // arc grows as the sweep lands
        } else if (pr.kind === 'siphon_orb' && p) {
          const pull = Math.min(1, dt * 8.5);
          pr.x += (p.x - pr.x) * pull;
          pr.y += (p.y + 1.25 - pr.y) * pull;
          pr.z += (p.z - pr.z) * pull;
        }
      }
      this.projectiles = this.projectiles.filter(pr => pr.age < pr.maxAge);
    }

    // -------------------------------------------------------------------------
    // RENDER SCULPTED 3D SKILL MODELS
    // -------------------------------------------------------------------------
    render(r) {
      if (!this.meshes) return;
      const gl = r.gl;
      const m = this.meshes;
      const g = this.game;

      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      // 1. Sculpted 3D Projectiles (Maestro Sound Crescents, Sulfur Flasks, Siphon Orbs)
      for (const pr of this.projectiles) {
        const t = pr.age / pr.maxAge;
        const alpha = Math.max(0, 1 - t * t);
        if (pr.kind === 'sound_crescent' && m.soundCrescent) {
          CursedApple3D.mat4TRS(M4, [pr.x, pr.y, pr.z], 0, pr.yaw, 0, [pr.scale, 0.9 + t * 0.5, pr.scale]);
          r.drawBatchMesh(m.soundCrescent, M4, [1.2 * alpha, 0.95 * alpha, 0.55 * alpha, alpha], 9);
        } else if (pr.kind === 'sulfur_flask' && m.sulfurFlask) {
          CursedApple3D.mat4TRS(M4, [pr.x, pr.y, pr.z], pr.age * 9.0, pr.yaw, pr.age * 6.0, [1.15, 1.15, 1.15]);
          r.drawBatchMesh(m.sulfurFlask, M4, [1.0, 1.25, 1.0, alpha], 9);
          // Trailing emerald ash mist puff
          const ms = 0.45 + t * 1.1;
          r.drawTRS('sphere', [pr.x, pr.y, pr.z], 0, [ms, ms * 0.7, ms], [0.28, 0.92, 0.68, 0.22 * alpha], 4);
        } else if (pr.kind === 'siphon_orb') {
          const s = 0.34 * alpha + 0.12;
          r.drawTRS('sphere', [pr.x, pr.y, pr.z], 0, [s, s, s], [0.42, 1.55, 1.35, alpha], 4);
        }
      }

      // 1b. Cobb Q melee cleave arc
      for (const pr of this.projectiles) {
        if (pr.kind !== 'cobb_cleave' || !m.cobbCleave) continue;
        const t = pr.age / pr.maxAge;
        const alpha = Math.max(0, 1 - t * t);
        const sc = Math.max(0.4, pr.radius / 4.6);
        CursedApple3D.mat4TRS(M4, [pr.x, 0.05, pr.z], 0, pr.yaw, 0, [sc, 1.0, sc]);
        r.drawBatchMesh(m.cobbCleave, M4, [0.85 * alpha, 1.15 * alpha, 1.25 * alpha, 0.9 * alpha], 9);
      }

      // 2. Cobb Q — Sculpted C-Shaped Curling Ocean Wave Crest (replaces flat cyan boxes!)
      if (g.tidalWaves && m.tidalWave) {
        for (const w of g.tidalWaves) {
          const t = w.age / w.maxAge;
          const alpha = Math.max(0, 1 - t * t);
          const surge = 0.85 + 0.35 * Math.sin(t * PI);
          CursedApple3D.mat4TRS(M4, [w.x, 0.0, w.z], 0, w.yaw, 0, [1.0 + t * 0.18, surge, 1.0 + t * 0.15]);
          r.drawBatchMesh(m.tidalWave, M4, [0.95 * alpha, 1.05 * alpha, 1.15 * alpha, alpha], 9);
        }
      }

      // 3. Cobb E — Sculpted 6-Plate Orbiting Salt-Crystal Aegis Shield
      if (g.player && g.player.ward > 0 && m.saltAegis) {
        const p = g.player;
        const pulse = 1.0 + 0.04 * Math.sin(this.time * 9);
        CursedApple3D.mat4TRS(M4, [p.x, p.y + 1.12, p.z], 0, this.time * 1.85, 0, [pulse, 1.0, pulse]);
        r.drawBatchMesh(m.saltAegis, M4, [0.9, 1.15, 1.25, 0.82], 9);
      }

      // 4. Sister Sulfur E — Floating 3D Debt-Mark Needles spinning above marked enemies!
      if (g.creeps && m.debtMark) {
        for (const c of g.creeps) {
          if (c.hp > 0 && c.markedTimer > 0) {
            const bob = Math.sin(this.time * 6 + c.id) * 0.14;
            CursedApple3D.mat4TRS(M4, [c.x, c.y + 2.35 + bob, c.z], 0, this.time * 3.4, 0, [1.1, 1.1, 1.1]);
            r.drawBatchMesh(m.debtMark, M4, [0.9, 1.2, 1.2, 0.92], 9);
          }
        }
      }

      // 5. Sculpted 3D Hero Ultimates (R)
      if (g.storms) {
        for (const st of g.storms) {
          const t = st.age / st.maxAge;
          const env = Math.min(1, st.age * 3.5) * Math.max(0, 1 - Math.max(0, t - 0.8) / 0.2);
          const rad = st.radius * (0.94 + 0.06 * Math.sin(this.time * 4));

          if (st.kind === 'sulfur_anesthesia' && m.sulfurSanctuary) {
            CursedApple3D.mat4TRS(M4, [st.x, 0.02, st.z], 0, this.time * 0.55, 0, [rad, rad, rad]);
            r.drawBatchMesh(m.sulfurSanctuary, M4, [0.95 * env, 1.05 * env, 1.05 * env, 0.85 * env], 9);
          } else if (st.kind === 'cobb_abyss' && m.cobbAbyss) {
            CursedApple3D.mat4TRS(M4, [st.x, 0.02, st.z], 0, -this.time * 1.45, 0, [rad, rad * (0.85 + 0.15 * Math.sin(this.time * 5)), rad]);
            r.drawBatchMesh(m.cobbAbyss, M4, [0.85 * env, 1.05 * env, 1.2 * env, 0.9 * env], 9);
          } else if (m.maestroStage) {
            CursedApple3D.mat4TRS(M4, [st.x, 0.02, st.z], 0, this.time * 0.9, 0, [rad, rad * (0.9 + 0.15 * Math.sin(this.time * 8)), rad]);
            r.drawBatchMesh(m.maestroStage, M4, [1.15 * env, 0.98 * env, 0.95 * env, 0.9 * env], 9);
          }
        }
      }

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
    }
  }

  window.AbilityVFX = AbilityVFX;
})();
