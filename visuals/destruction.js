// visuals/destruction.js — Centralized Phase 8 Destruction Manager
// Coordinates DebrisPhysics, DestructionVFX, ImpactDecals, DestructibleProps, and DestructibleGlass.
// Clean public API for game.js: register(), raycast(), hit(), explode(), onMelee(), onAbility(),
// resolvePlayerCollision(), setQuality(), update(), render(), addDynamicLights(), reset(), getStats().
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});

  const MATERIAL_RESPONSE = {
    glass:      { debrisCol: [0.68, 0.90, 0.98], dustCol: [0.76, 0.92, 0.98], sparks: false, chips: 5, decal: 'crack' },
    wood:       { debrisCol: [0.42, 0.27, 0.15], dustCol: [0.48, 0.38, 0.26], sparks: false, chips: 4, decal: 'wood' },
    concrete:   { debrisCol: [0.44, 0.43, 0.42], dustCol: [0.52, 0.50, 0.48], sparks: false, chips: 5, decal: 'concrete' },
    brick:      { debrisCol: [0.48, 0.22, 0.17], dustCol: [0.54, 0.32, 0.26], sparks: false, chips: 5, decal: 'brick' },
    metal:      { debrisCol: [0.55, 0.58, 0.64], dustCol: [0.35, 0.36, 0.40], sparks: true,  chips: 3, decal: 'metal' },
    ceramic:    { debrisCol: [0.76, 0.72, 0.64], dustCol: [0.72, 0.68, 0.62], sparks: false, chips: 5, decal: 'ceramic' },
    electrical: { debrisCol: [0.35, 0.42, 0.50], dustCol: [0.45, 0.55, 0.65], sparks: true,  chips: 4, decal: 'electrical' },
  };

  class DestructionManager {
    constructor(game) {
      this.game = game || null;
      this.quality = 'medium';
      this.debris = V.DebrisPhysics ? new V.DebrisPhysics(game) : null;
      this.vfx = V.DestructionVFX ? new V.DestructionVFX(game) : null;
      this.decals = V.ImpactDecals ? new V.ImpactDecals(game) : null;
      this.props = V.DestructibleProps ? new V.DestructibleProps(game, this) : null;
    }

    setQuality(level) {
      const key = String(level || 'medium').toLowerCase();
      this.quality = (key === 'low' || key === 'medium' || key === 'high') ? key : 'medium';
      if (this.debris) this.debris.setQuality(this.quality);
      if (this.vfx) this.vfx.setQuality(this.quality);
      if (this.decals) this.decals.setQuality(this.quality);
    }

    register(cfg) {
      return this.props ? this.props.register(cfg) : null;
    }

    reset() {
      if (this.debris) this.debris.reset();
      if (this.vfx) this.vfx.reset();
      if (this.decals) this.decals.reset();
      if (this.props) this.props.reset();
    }

    raycast(ray, maxT) {
      return this.props ? this.props.raycast(ray, maxT) : null;
    }

    resolvePlayerCollision(player) {
      if (this.game && this.game.menuMode) return;
      if (this.props) this.props.resolvePlayerCollision(player);
    }

    // Unified impact entry point for bullets, melee, or environmental surface strikes.
    hit(opts) {
      if (!opts) return false;
      if (this.game && this.game.menuMode) return false;

      if (opts.prop && this.props) {
        return this.props.damage(opts.prop, opts.damage || 25, opts.point, opts.dir, opts.source || 'bullet');
      }

      // Static architectural / street surface hit (walls, pillars, curbs, road, metal)
      const mat = MATERIAL_RESPONSE[opts.material] ? opts.material : 'concrete';
      const resp = MATERIAL_RESPONSE[mat];
      const pt = opts.point || [0, 1, 0];
      const norm = opts.normal || [0, 1, 0];

      if (this.decals) {
        this.decals.add(pt, norm, resp.decal, { radius: opts.radius });
      }
      if (this.debris && resp.chips > 0) {
        this.debris.spawnBurst(mat, pt[0] + norm[0] * 0.05, pt[1] + norm[1] * 0.05, pt[2] + norm[2] * 0.05, norm, resp.chips, {
          color: resp.debrisCol,
          scale: 0.14,
          speed: 3.6,
          spread: 2.2,
          maxAge: 2.8,
        });
      }
      if (this.vfx) {
        this.vfx.spawnDust(pt[0], pt[1], pt[2], norm, 4, resp.dustCol);
        if (resp.sparks) {
          if (mat === 'electrical') this.vfx.spawnElectric(pt[0], pt[1], pt[2], 7);
          else this.vfx.spawnSparks(pt[0], pt[1], pt[2], norm, 8, [1.0, 0.82, 0.38]);
        }
      }
      return false;
    }

    // Radial explosion / shockwave destruction of props, glass, and surfaces
    explode(x, y, z, radius, force, opts) {
      if (this.game && this.game.menuMode) return;
      const o = opts || {};
      const R = radius || 6.0;
      const dmg = force || 65;
      const eventId = 'x' + (this._explodeSeq = (this._explodeSeq || 0) + 1);

      if (this.props) {
        const near = this.props.queryRadius(x, z, R);
        for (let i = 0; i < near.length; i++) {
          const pr = near[i];
          if (pr.state === 'destroyed') continue;
          const dist = Math.hypot(pr.x - x, pr.z - z);
          if (dist > R + pr.radius) continue;
          const falloff = Math.max(0.25, 1 - (dist / (R + pr.radius)) * 0.7);
          const inv = dist > 0.1 ? 1 / dist : 1;
          const dir = [(pr.x - x) * inv, 0.45, (pr.z - z) * inv];
          this.props.damage(pr, Math.round(dmg * falloff), [pr.x, pr.y, pr.z], dir, o.source || 'ability');
        }
      }

      if (this.game && this.game.interiors && this.game.interiors.glass && !o.skipGlass) {
        this.game.interiors.glass.blastRadius(x, z, R * (o.glassScale || 1.0));
      }

      if (this.decals && o.scorch !== false) {
        this.decals.addScorch(x, Math.max(0.02, y || 0.02), z, Math.min(3.0, R * 0.38));
      }

      // Phase 10: let the persistent Combat World react (pipes rupture, windows break, puddles electrify).
      if (this.game && this.game.combatWorld && typeof this.game.combatWorld.onExplosion === 'function') {
        this.game.combatWorld.onExplosion(x, y || 0, z, R, dmg, eventId);
      }
    }

    // Melee strike interaction against props and storefront glass
    onMelee(x, y, z, yaw, range, damage, heroId) {
      if (this.game && this.game.menuMode) return 0;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const R = range || 4.2;
      let broken = 0;

      if (this.props) {
        const near = this.props.queryRadius(x + fx * 1.4, z + fz * 1.4, R);
        for (let i = 0; i < near.length; i++) {
          const pr = near[i];
          if (pr.state === 'destroyed') continue;
          const vx = pr.x - x, vz = pr.z - z;
          const dist = Math.hypot(vx, vz) || 1;
          const dot = (vx * fx + vz * fz) / dist;
          if (dist <= R + pr.radius && (dist < 1.8 || dot > 0.15)) {
            if (this.props.damage(pr, damage || 45, [pr.x, pr.y, pr.z], [fx, 0.35, fz], 'melee')) broken++;
          }
        }
      }

      // Allow melee swings to shatter storefront glass within reach
      const glass = this.game && this.game.interiors && this.game.interiors.glass;
      if (glass && Array.isArray(glass.panes)) {
        for (let i = 0; i < glass.panes.length; i++) {
          const pane = glass.panes[i];
          if (pane.state === 'broken') continue;
          const dx = pane.x - x, dz = pane.z - z;
          if (Math.hypot(dx, dz) <= R + 1.1) {
            if (glass.hitByMelee(pane, [pane.x, pane.y, pane.z], [fx, 0.25, fz])) broken++;
          }
        }
      }

      if (heroId === 'cobb_the_drowning' && broken > 0 && this.vfx) {
        this.vfx.spawnWaterSpray(x + fx * 1.8, y + 0.8, z + fz * 1.8, [fx, 0.5, fz], 6);
      }
      return broken;
    }

    // Supernatural hero ability interaction (distinct per hero, respects existing road-damage.js)
    onAbility(heroId, key, x, y, z, yaw, radius) {
      if (this.game && this.game.menuMode) return;
      const fx = Math.sin(yaw || 0), fz = Math.cos(yaw || 0);
      const R = radius || (key === 'R' ? 9.5 : 6.0);

      if (heroId === 'maestro_noir') {
        // Golden sparks, sonic pressure shattering glass at extended range, directional fragmentation
        if (this.vfx) {
          this.vfx.spawnSparks(x + fx * 2.5, (y || 0) + 1.2, z + fz * 2.5, [fx, 0.3, fz], key === 'R' ? 16 : 10, [1.0, 0.78, 0.28]);
          this.vfx.spawnDust(x + fx * 3.0, (y || 0) + 0.5, z + fz * 3.0, [fx, 0.4, fz], 6, [0.58, 0.48, 0.34]);
        }
        this.explode(x + fx * (key === 'Q' ? 5.0 : 2.0), y, z + fz * (key === 'Q' ? 5.0 : 2.0), R, key === 'R' ? 75 : 42, {
          source: 'ability',
          glassScale: 1.45, // sonic pressure shatters nearby glass panes dramatically
          scorch: key === 'Q' || key === 'R',
        });
      } else if (heroId === 'sister_sulfur') {
        // Chemical surface damage, emerald vapor, corrosion decals on ground & nearby props
        const cx = x + fx * (key === 'Q' ? 5.5 : 2.5);
        const cz = z + fz * (key === 'Q' ? 5.5 : 2.5);
        if (this.vfx) {
          this.vfx.spawnChemicalVapor(cx, (y || 0) + 0.1, cz, key === 'R' ? 14 : 9, key === 'R' ? 3.2 : 1.8);
        }
        if (this.decals) {
          this.decals.addCorrosion(cx, 0.02, cz, [0, 1, 0], key === 'R' ? 2.4 : 1.4);
        }
        this.explode(cx, y, cz, R * 0.85, key === 'R' ? 55 : 34, {
          source: 'ability',
          glassScale: 0.75,
          scorch: false,
        });
      } else if (heroId === 'cobb_the_drowning') {
        // Heavy physical impacts, strong shockwaves, concrete debris, water spray, powerful prop destruction
        const cx = key === 'R' ? x : x + fx * 2.4;
        const cz = key === 'R' ? z : z + fz * 2.4;
        if (this.debris) {
          this.debris.spawnBurst('concrete', cx, (y || 0) + 0.2, cz, [fx * 0.4, 0.9, fz * 0.4], key === 'R' ? 14 : 7, {
            color: [0.34, 0.35, 0.37],
            scale: key === 'R' ? 0.115 : 0.075,
            speed: key === 'R' ? 4.3 : 2.9,
            spread: 4.0,
          });
        }
        if (this.vfx) {
          this.vfx.spawnWaterSpray(cx, (y || 0) + 0.25, cz, [fx * 0.5, 0.8, fz * 0.5], key === 'R' ? 16 : 10);
          this.vfx.spawnDust(cx, (y || 0) + 0.2, cz, [0, 0.8, 0], 8, [0.40, 0.44, 0.46]);
        }
        this.explode(cx, y, cz, R, key === 'R' ? 110 : 75, {
          source: 'ability',
          glassScale: 1.2,
          scorch: false,
        });
      }
    }

    // Add warm dynamic lights from temporary burning barrel fires
    addDynamicLights(r) {
      if (!r || !this.props || this.props.fires.length === 0) return;
      const f = this.props.fires[this.props.fires.length - 1];
      const life = Math.max(0, 1 - f.age / f.maxAge);
      if (life > 0.05) {
        const flick = 0.82 + 0.18 * Math.sin((this.game ? this.game.time : 0) * 26);
        r.addPointLight(f.x, f.y + 0.7, f.z, 11.0 * life, 1.0 * flick, 0.46 * flick, 0.14 * flick);
      }
    }

    update(dt) {
      if (this.game && this.game.menuMode) return;
      const camPos = (this.game && this.game.renderer && this.game.renderer.camPos) || null;
      if (this.props) this.props.update(dt);
      if (this.debris) this.debris.update(dt, camPos);
      if (this.vfx) this.vfx.update(dt, camPos);
      if (this.decals) this.decals.update(dt);
    }

    render(r) {
      if (!r) return;
      if (this.props) this.props.render(r);
      if (this.decals) this.decals.render(r);
      if (this.debris) this.debris.render(r);
      if (this.vfx) this.vfx.render(r);
    }

    getStats() {
      let intactProps = 0, destroyedProps = 0;
      if (this.props) {
        for (let i = 0; i < this.props.props.length; i++) {
          if (this.props.props[i].state === 'destroyed') destroyedProps++;
          else intactProps++;
        }
      }
      return {
        quality: this.quality,
        activeDebris: this.debris ? this.debris.activeCount : 0,
        sleepingDebris: this.debris ? this.debris.sleepingCount : 0,
        maxDebris: this.debris ? this.debris.maxActive : 0,
        activeVFX: this.vfx ? this.vfx.activeCount : 0,
        maxVFX: this.vfx ? this.vfx.maxActive : 0,
        activeDecals: this.decals ? this.decals.activeCount : 0,
        maxDecals: this.decals ? this.decals.maxActive : 0,
        intactProps,
        destroyedProps,
        activeFires: this.props ? this.props.fires.length : 0,
      };
    }

    dispose(gl) {
      if (this.debris) this.debris.dispose(gl);
      if (this.vfx) this.vfx.dispose(gl);
      if (this.decals) this.decals.dispose(gl);
    }
  }

  V.DestructionManager = DestructionManager;
  V.DESTRUCTION_MATERIALS = MATERIAL_RESPONSE;
})();
