// visuals/ability-vfx.js — Phase 9 Cinematic Ability VFX Orchestrator for Cursed Apple
// Coordinates pooled GPU-batched soft particles, smooth energy ribbons, procedural branching
// lightning, animated abyssal water surfaces, transparent occult/alchemical magic surfaces,
// temporary dynamic point lights, and wet-pavement reflections for all 9 hero abilities.
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});
  const PI = Math.PI;
  const MAX_TEMP_LIGHTS = 6;

  class AbilityVFX {
    constructor(game) {
      this.game = game || null;
      this.r = game ? game.renderer : null;
      this.time = 0;
      this.quality = 'high';

      this.shaders = V.VFXShaderLibrary ? new V.VFXShaderLibrary(this.r ? this.r.gl : null) : null;
      this.particles = V.VFXParticlePool ? new V.VFXParticlePool(this.shaders) : null;
      this.ribbons = V.VFXRibbonPool ? new V.VFXRibbonPool(this.shaders) : null;
      this.lightning = V.VFXLightningPool ? new V.VFXLightningPool(this.shaders) : null;
      this.water = V.VFXWaterSystem ? new V.VFXWaterSystem(this.shaders) : null;
      this.magic = V.VFXMagicSystem ? new V.VFXMagicSystem(this.shaders) : null;

      // Temporary dynamic point lights (never permanent; auto-decay & recycle)
      this.tempLights = new Array(MAX_TEMP_LIGHTS);
      for (let i = 0; i < MAX_TEMP_LIGHTS; i++) {
        this.tempLights[i] = { active: false, x: 0, y: 0, z: 0, radius: 10, r: 1, g: 1, b: 1, age: 0, maxAge: 0.35 };
      }
      this._lightCursor = 0;

      // Internal trackers for continuous storm ambient emitters, Cobb shield state, and siphon orbs
      this._stormEmitTimer = 0;
      this._stormFinalTriggered = new WeakSet();
      this._prevWard = 0;
      this._shieldEmitTimer = 0;
      this._siphonParticles = []; // lightweight pooled streams for Sulfur E particle tracking
      this.lastDrawCalls = 0;
    }

    setQuality(level) {
      const k = String(level || 'high').toLowerCase();
      this.quality = (k === 'low' || k === 'medium' || k === 'high' || k === 'ultra') ? k : 'medium';
      if (this.particles) this.particles.setQuality(this.quality);
      if (this.ribbons) this.ribbons.setQuality(this.quality);
      if (this.lightning) this.lightning.setQuality(this.quality);
      if (this.water) this.water.setQuality(this.quality);
      if (this.magic) this.magic.setQuality(this.quality);
    }

    reset() {
      if (this.particles) this.particles.reset();
      if (this.ribbons) this.ribbons.reset();
      if (this.lightning) this.lightning.reset();
      if (this.water) this.water.reset();
      if (this.magic) this.magic.reset();
      for (let i = 0; i < MAX_TEMP_LIGHTS; i++) this.tempLights[i].active = false;
      this._lightCursor = 0;
      this._stormEmitTimer = 0;
      this._stormFinalTriggered = new WeakSet();
      this._prevWard = 0;
      this._shieldEmitTimer = 0;
      this._siphonParticles.length = 0;
      this.lastDrawCalls = 0;
    }

    addTempLight(x, y, z, radius, col, maxAge) {
      const l = this.tempLights[this._lightCursor];
      this._lightCursor = (this._lightCursor + 1) % MAX_TEMP_LIGHTS;
      l.active = true;
      l.x = x; l.y = y; l.z = z;
      l.radius = radius || 11.0;
      l.r = col[0]; l.g = col[1]; l.b = col[2];
      l.age = 0;
      l.maxAge = Math.max(0.08, maxAge || 0.35);
    }

    addDynamicLights(r) {
      if (!r || typeof r.addPointLight !== 'function') return;
      for (let i = 0; i < MAX_TEMP_LIGHTS; i++) {
        const l = this.tempLights[i];
        if (!l.active) continue;
        const t = l.age / l.maxAge;
        const env = Math.max(0, 1 - t * t);
        if (env <= 0.02) continue;
        r.addPointLight(l.x, l.y, l.z, l.radius * (0.75 + 0.25 * env), l.r * env, l.g * env, l.b * env);
      }
    }

    _getWind() {
      const w = this.game && this.game.atmosphere && this.game.atmosphere.wind;
      if (w && typeof w.x === 'number' && typeof w.z === 'number') return [w.x, w.z];
      const st = this.game && this.game.atmosphere && this.game.atmosphere.state;
      if (st && typeof st.windX === 'number') return [st.windX, st.windZ || 0];
      return [0.4, 0.2];
    }

    _getWetness() {
      if (this.game && this.game.renderer && typeof this.game.renderer.wetness === 'number') {
        return this.game.renderer.wetness;
      }
      return 0.65;
    }

    _spawnWetSplash(x, z, col, count) {
      if (!this.particles || this._getWetness() < 0.25) return;
      const n = this.particles.scaleCount(count || 6);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * PI * 2;
        const sp = 1.4 + Math.random() * 2.8;
        this.particles.spawn({
          kind: 'droplet',
          additive: false,
          x: x + (Math.random() - 0.5) * 0.6,
          y: 0.08,
          z: z + (Math.random() - 0.5) * 0.6,
          vx: Math.cos(a) * sp,
          vy: 2.0 + Math.random() * 2.4,
          vz: Math.sin(a) * sp,
          grav: 11.5,
          drag: 0.6,
          size0: 0.14,
          size1: 0.08,
          color: col || [0.65, 0.88, 0.96],
          alpha: 0.65,
          maxAge: 0.35 + Math.random() * 0.2,
        });
      }
    }

    // =========================================================================
    // MAESTRO NOIR — GOLDEN OCCULT MUSIC
    // =========================================================================

    // Cast-time emitters only. Existing pools control quality, lifetime and blending.
    _fan(x,y,z,yaw,arc,count,speed,kind,color,size,lift) {
      const pool=this.particles;
      if (!pool) return;
      const n=pool.scaleCount(count);
      const spray=kind==='droplet' || kind==='foam';
      for (let i=0;i<n;i++) {
        const a=yaw+arc*((i+.5)/n-.5);
        const f=.67+.33*Math.sin(i*2.4)**2;
        pool.spawn({x,y,z,kind,color,alpha:.84,additive:!spray && kind!=='bubble',
          vx:Math.sin(a)*speed*f,vz:Math.cos(a)*speed*f,vy:lift*f,
          size0:size*f,size1:kind==='foam'?size*1.6:size*.29,drag:.62,
          grav:spray?12:1.15,maxAge:spray ? .74 : 1.21,fadeIn:.05,bounce:.08});
      }
    }

    _coil(x,z,radius,sign,life,height,color) {
      this.ribbons?.spawnSpiralRibbon?.({x,y:.09,z,radius0:radius*.98,radius1:radius*.41,
        phase:sign>0?0:PI,turns:.74,rotSpeed:2.8,height0:.03,height1:height,
        width0:.11,width1:.012,alpha:.68,color,segs:32,maxAge:life});
    }

    // Q — АККОРД РАЗРЫВА
    spawnMaestroChord(x, y, z, yaw, opts) {
      // A widening chord of notes travelling down the firing line.
      this._fan(x,y,z,yaw,1.12,12,8,'note',[1,.74,.21],.28,1.8);
      // Three fine stave lines rising out of the chord.
      for (let i=0;i<3;i++) this.ribbons?.spawnSpiralRibbon?.({
        x,y,z,phase:Math.PI/2-yaw-.94,turns:.30,rotSpeed:0,
        radius0:1.04,radius1:1.78,height0:i*.105-.22,height1:i*.105+.13,
        width0:.041,width1:.009,color:[1,.68,.19],alpha:.83,maxAge:.43,segs:22
      });
      const o = opts || {};
      const range = o.range || 25;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);

      // 1. Brief golden energy concentration at casting origin + dynamic light
      this.addTempLight(x, y + 0.2, z, 13.5, [1.0, 0.76, 0.28], 0.36);
      if (this.particles) {
        this.particles.spawn({
          kind: 'flash',
          x, y, z,
          size0: 0.45, size1: 2.2,
          color: [1.0, 0.82, 0.34],
          alpha: 0.85,
          maxAge: 0.20,
          fadeIn: 0.05,
        });
      }

      // 2. Expanding curved golden sonic waves + distorted circular pressure waves
      if (this.magic) {
        for (let i = 0; i < 2; i++) {
          const ang = yaw + (i === 0 ? 0 : 0.06);
          this.magic.spawnSonicArc({
            x: x + fx * (0.9 + i * 0.6),
            y: Math.max(0.85, y - 0.15),
            z: z + fz * (0.9 + i * 0.6),
            dx: Math.sin(ang),
            dz: Math.cos(ang),
            yaw: ang,
            speed: (range * 1.15) - i * 4.5,
            scale0: 1.55 - i * 0.25,
            scale1: 5.4 + i * 0.9,
            height: 1.45 - i * 0.2,
            maxAge: 0.56 + i * 0.10,
          });
        }
        // Distorted circular pressure waves along path
        this.magic.spawnShockwave({
          x: x + fx * 2.4, y: 0.08, z: z + fz * 2.4,
          r0: 0.9, r1: 6.2,
          colorA: [1.0, 0.78, 0.28],
          colorB: [0.56, 0.28, 0.92],
          alpha: 0.78, distort: 1.1, maxAge: 0.46,
        });
        // Wet pavement golden reflection
        this.magic.spawnResidue({
          x: x + fx * 6.0, y: 0.04, z: z + fz * 6.0,
          radius: 4.5,
          colorA: [1.0, 0.72, 0.24],
          colorB: [0.42, 0.20, 0.72],
          alpha: 0.42, additive: true, maxAge: 0.55,
        });
      }

      // 3. Multiple streaks of golden fire + thin luminous ribbons
      if (this.ribbons) {
        const streakCount = this.quality === 'low' ? 3 : 5;
        for (let i = 0; i < streakCount; i++) {
          const u = (i / Math.max(1, streakCount - 1)) - 0.5;
          const ang = yaw + u * 0.52;
          const len = range * (0.58 + (1 - Math.abs(u)) * 0.26);
          const tx = x + Math.sin(ang) * len;
          const tz = z + Math.cos(ang) * len;
          this.ribbons.spawnBezierStream({
            from: [x, y, z],
            to: [tx, Math.max(0.35, y - 0.25 + (Math.random() - 0.5) * 0.4), tz],
            arcHeight: 0.4 + Math.abs(u) * 0.8,
            sideOffset: u * 2.2,
            style: i % 2 === 0 ? 1 : 0, // alternating golden fire streak & luminous ribbon
            color: i % 2 === 0 ? [1.0, 0.68, 0.18] : [0.95, 0.78, 0.36],
            width0: 0.24, width1: 0.06,
            alpha: 0.84,
            maxAge: 0.44 + Math.random() * 0.14,
          });
        }
      }

      // 4. Stylized floating musical notes, burning embers, and dark supernatural smoke behind wave
      if (this.particles) {
        const noteCount = this.particles.scaleCount(10);
        for (let i = 0; i < noteCount; i++) {
          const dist = 2.0 + Math.random() * (range * 0.55);
          const lat = (Math.random() - 0.5) * (2.0 + dist * 0.35);
          this.particles.spawn({
            kind: 'note',
            x: x + fx * dist + rx * lat,
            y: 0.7 + Math.random() * 1.4,
            z: z + fz * dist + rz * lat,
            vx: fx * (2.5 + Math.random() * 3.0) + rx * lat * 0.2,
            vy: 0.9 + Math.random() * 1.4,
            vz: fz * (2.5 + Math.random() * 3.0) + rz * lat * 0.2,
            drag: 1.6,
            curl: 0.8,
            size0: 0.34 + Math.random() * 0.18,
            size1: 0.24,
            color: i % 3 === 0 ? [0.76, 0.48, 1.0] : [1.0, 0.80, 0.28],
            alpha: 0.94,
            maxAge: 0.85 + Math.random() * 0.45,
          });
        }

        const emberCount = this.particles.scaleCount(18);
        for (let i = 0; i < emberCount; i++) {
          const sp = 5.0 + Math.random() * 10.0;
          const spread = (Math.random() - 0.5) * 0.68;
          const ang = yaw + spread;
          this.particles.spawn({
            kind: i % 3 === 0 ? 'spark' : 'ember',
            x: x + fx * (0.6 + Math.random() * 2.5),
            y: y + (Math.random() - 0.5) * 0.5,
            z: z + fz * (0.6 + Math.random() * 2.5),
            vx: Math.sin(ang) * sp,
            vy: 0.8 + Math.random() * 2.4,
            vz: Math.cos(ang) * sp,
            grav: i % 3 === 0 ? 6.5 : -0.4,
            drag: 1.3,
            curl: 0.6,
            size0: 0.18 + Math.random() * 0.10,
            size1: 0.05,
            color: [1.0, 0.72, 0.22],
            colorEnd: [0.85, 0.32, 0.08],
            alpha: 0.92,
            maxAge: 0.45 + Math.random() * 0.35,
          });
        }

        // Dark supernatural smoke dissipating behind the wave
        const smokeCount = this.particles.scaleCount(10);
        for (let i = 0; i < smokeCount; i++) {
          const d = 1.5 + Math.random() * 8.5;
          const lat = (Math.random() - 0.5) * 3.4;
          this.particles.spawn({
            kind: 'smoke',
            additive: false,
            x: x + fx * d + rx * lat,
            y: 0.45 + Math.random() * 0.8,
            z: z + fz * d + rz * lat,
            vx: fx * 1.4 + (Math.random() - 0.5) * 1.2,
            vy: 0.85 + Math.random() * 0.9,
            vz: fz * 1.4 + (Math.random() - 0.5) * 1.2,
            grav: -0.25,
            drag: 1.4,
            curl: 1.0,
            size0: 0.55,
            size1: 1.85,
            color: [0.09, 0.07, 0.13],
            alpha: 0.46,
            maxAge: 1.1 + Math.random() * 0.55,
          });
        }

        // Golden sparks & burning embers on actual enemy impacts
        if (o.hits && o.hits.length > 0) {
          const perHit = this.particles.scaleCount(8);
          for (let h = 0; h < o.hits.length; h++) {
            const hp = o.hits[h];
            this.addTempLight(hp[0], hp[1], hp[2], 9.0, [1.0, 0.68, 0.22], 0.28);
            for (let k = 0; k < perHit; k++) {
              const a = Math.random() * PI * 2;
              const sp = 2.4 + Math.random() * 4.8;
              this.particles.spawn({
                kind: k % 2 === 0 ? 'spark' : 'ember',
                x: hp[0], y: hp[1], z: hp[2],
                vx: Math.cos(a) * sp,
                vy: 1.5 + Math.random() * 3.2,
                vz: Math.sin(a) * sp,
                grav: 8.5,
                drag: 1.1,
                size0: 0.18, size1: 0.05,
                color: [1.0, 0.78, 0.28],
                alpha: 0.95,
                maxAge: 0.38 + Math.random() * 0.25,
              });
            }
          }
        }
      }
    }

    // E — ТЕНЬ ЗАПОНКИ (Branching supernatural violet chain lightning)
    spawnMaestroChain(hops, opts) {
      if (!hops || hops.length < 2) return;
      for (let i=1;i<Math.min(5,hops.length);i++) {
        const [x,y,z]=hops[i];
        this._fan(x,y,z,0,2*PI,7,2.4,'note',[.86,.55,1],.22,1.2);
        this.ribbons?.spawnBezierStream?.({from:hops[i-1],to:hops[i],arcHeight:.17,
          spiralAmp:.19,spiralFreq:2.5,spiralSpeed:14,width0:.065,width1:.014,
          color:[1,.8,.39],alpha:.8,maxAge:.43,segs:22});
      }
      const o = opts || {};
      if (this.lightning) {
        this.lightning.spawnChain(hops, {
          color: o.color || [0.60, 0.28, 1.0],
          maxAge: o.maxAge || 0.46,
        });
      }

      // Impact bursts, sparks, violet energy flashes & dynamic surface illumination per target
      for (let i = 1; i < hops.length; i++) {
        const p = hops[i];
        if (i <= 3) {
          this.addTempLight(p[0], p[1] + 0.2, p[2], 12.0, [0.68, 0.42, 1.0], 0.34);
        }
        if (this.magic) {
          this.magic.spawnShockwave({
            x: p[0], y: 0.07, z: p[2],
            r0: 0.35, r1: 2.6,
            colorA: [0.85, 0.64, 1.0],
            colorB: [0.42, 0.18, 0.85],
            alpha: 0.72, distort: 0.6, maxAge: 0.34,
          });
          this.magic.spawnResidue({
            x: p[0], y: 0.04, z: p[2],
            radius: 2.4,
            colorA: [0.68, 0.42, 1.0],
            colorB: [0.28, 0.12, 0.62],
            alpha: 0.48, additive: true, maxAge: 0.44,
          });
        }
        if (this.particles) {
          this.particles.spawn({
            kind: 'flash',
            x: p[0], y: p[1], z: p[2],
            size0: 0.35, size1: 1.65,
            color: [0.82, 0.62, 1.0],
            alpha: 0.88,
            maxAge: 0.22,
          });
          const spCount = this.particles.scaleCount(10);
          for (let k = 0; k < spCount; k++) {
            const a = Math.random() * PI * 2;
            const sp = 3.0 + Math.random() * 5.2;
            this.particles.spawn({
              kind: 'spark',
              x: p[0], y: p[1], z: p[2],
              vx: Math.cos(a) * sp,
              vy: 1.2 + Math.random() * 3.6,
              vz: Math.sin(a) * sp,
              grav: 10.0,
              drag: 1.2,
              size0: 0.18, size1: 0.04,
              color: k % 3 === 0 ? [0.95, 0.88, 1.0] : [0.66, 0.36, 1.0],
              alpha: 0.96,
              maxAge: 0.30 + Math.random() * 0.22,
            });
          }
        }
      }
    }

    // =========================================================================
    // SISTER SULFUR — ALCHEMY AND LIFE ENERGY
    // =========================================================================

    // Q — ПЕПЕЛЬНЫЙ ПАЛЛИАТИВ
    spawnSulfurFlasks(x, y, z, yaw, opts) {
      for (let i=-1;i<=1;i++) {
        const a=yaw+i*.2;
        this.ribbons?.spawnBezierStream?.({from:[x,y,z],to:[x+Math.sin(a)*3.2,y+.46,z+Math.cos(a)*3.2],
          arcHeight:.38,spiralAmp:.075,spiralFreq:1.75,spiralSpeed:10,
          color:i?[.25,1,.65]:[1,.74,.29],width0:.084,width1:.008,maxAge:.36,segs:16});
      }
      // Effervescence along the outward paths of the flasks.
      if (this.particles) for (let i=0;i<this.particles.scaleCount(15);i++) {
        const a=yaw+(i%3-1)*.20, speed=2+(i%5)*1.25;
        this.particles.spawn({kind:'bubble',x,y,z,additive:false,
          vx:Math.sin(a)*speed,vz:Math.cos(a)*speed,vy:.6+i%4*.48,
          grav:2.7,drag:.85,size0:.05,size1:.23,color:[.21,1,.63],alpha:.85,maxAge:.62});
      }
      const o = opts || {};
      const range = o.range || 23;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);

      this.addTempLight(x, y + 0.2, z, 11.0, [0.28, 0.96, 0.68], 0.32);

      // 1. Three rotating translucent glass flasks on curved trajectories with emerald trails
      for (let i = -1; i <= 1; i++) {
        const ang = yaw + i * 0.20;
        const dx = Math.sin(ang), dz = Math.cos(ang);
        const speed = Math.min(26, range * 0.92);
        const startPos = [x + dx * 0.6, y + 0.1, z + dz * 0.6];
        const landDist = Math.min(range * 0.62, 13.5) + (i === 0 ? 1.8 : 0);
        const landPos = [x + dx * landDist, 0.16, z + dz * landDist];

        if (this.ribbons) {
          this.ribbons.spawnBezierStream({
            from: startPos,
            to: landPos,
            arcHeight: 1.8,
            style: 0,
            color: [0.24, 0.96, 0.64],
            width0: 0.14, width1: 0.05,
            alpha: 0.72,
            maxAge: 0.56,
          });
        }

        if (this.magic) {
          this.magic.spawnFlask({
            x: startPos[0], y: startPos[1], z: startPos[2],
            vx: dx * speed,
            vy: 3.1,
            vz: dz * speed,
            yaw: ang,
            maxAge: 0.50,
            onImpact: (ix, iy, iz) => this._onFlaskShatter(ix, iy, iz),
          });
        }
      }

      // 2. Immediate gameplay-synchronized feedback on healed allies (mint illumination + upward motes + gentle pulse)
      const allies = o.allies || [];
      if (o.selfPos) allies.push(o.selfPos);
      for (let i = 0; i < allies.length; i++) {
        const al = allies[i];
        this._spawnHealFeedback(al[0], al[1] || 0.2, al[2]);
      }

      // 3. Immediate gameplay-synchronized feedback on poisoned enemies (toxic emerald vapor + residue + bubbles)
      const enemies = o.enemies || [];
      for (let i = 0; i < enemies.length; i++) {
        const en = enemies[i];
        this._spawnPoisonFeedback(en[0], en[1] || 0.8, en[2]);
      }

      // Forward cast vapor puff
      if (this.particles) {
        const n = this.particles.scaleCount(8);
        for (let i = 0; i < n; i++) {
          this.particles.spawn({
            kind: 'vapor',
            additive: false,
            x: x + fx * (0.8 + Math.random() * 1.5),
            y: y + (Math.random() - 0.5) * 0.4,
            z: z + fz * (0.8 + Math.random() * 1.5),
            vx: fx * (2.0 + Math.random() * 3.0) + (Math.random() - 0.5) * 1.5,
            vy: 0.5 + Math.random() * 0.8,
            vz: fz * (2.0 + Math.random() * 3.0) + (Math.random() - 0.5) * 1.5,
            drag: 1.8, curl: 1.0,
            size0: 0.35, size1: 1.15,
            color: [0.22, 0.90, 0.62],
            alpha: 0.44,
            maxAge: 0.7 + Math.random() * 0.35,
          });
        }
      }
    }

    _onFlaskShatter(x, y, z) {
      this.addTempLight(x, y + 0.4, z, 9.5, [0.24, 0.96, 0.62], 0.32);
      if (this.magic) {
        this.magic.spawnResidue({
          x, y: 0.04, z,
          radius: 2.3,
          colorA: [0.20, 0.90, 0.54],
          colorB: [0.05, 0.32, 0.18],
          alpha: 0.62, additive: false, maxAge: 3.4,
        });
        this.magic.spawnShockwave({
          x, y: 0.06, z,
          r0: 0.3, r1: 2.8,
          colorA: [0.34, 0.98, 0.72],
          colorB: [0.12, 0.58, 0.40],
          alpha: 0.68, distort: 0.5, maxAge: 0.38,
        });
      }
      if (!this.particles) return;

      // Glass fragmentation shards
      const shards = this.particles.scaleCount(7);
      for (let i = 0; i < shards; i++) {
        const a = Math.random() * PI * 2;
        const sp = 2.5 + Math.random() * 4.2;
        this.particles.spawn({
          kind: 'crystal',
          x, y: y + 0.15, z,
          vx: Math.cos(a) * sp,
          vy: 2.2 + Math.random() * 3.0,
          vz: Math.sin(a) * sp,
          grav: 13.0, bounce: 0.35, drag: 0.6,
          size0: 0.14, size1: 0.09,
          color: [0.80, 0.98, 0.94],
          alpha: 0.9,
          maxAge: 0.45 + Math.random() * 0.25,
        });
      }
      // Smooth liquid splashes & floating chemical droplets
      const drops = this.particles.scaleCount(8);
      for (let i = 0; i < drops; i++) {
        const a = Math.random() * PI * 2;
        const sp = 1.6 + Math.random() * 3.4;
        this.particles.spawn({
          kind: i % 3 === 0 ? 'bubble' : 'droplet',
          x, y: y + 0.15, z,
          vx: Math.cos(a) * sp,
          vy: i % 3 === 0 ? (0.8 + Math.random() * 1.1) : (2.4 + Math.random() * 2.8),
          vz: Math.sin(a) * sp,
          grav: i % 3 === 0 ? -0.35 : 11.0,
          drag: 0.9,
          size0: 0.16, size1: i % 3 === 0 ? 0.28 : 0.10,
          color: [0.28, 0.96, 0.66],
          alpha: 0.85,
          maxAge: 0.55 + Math.random() * 0.45,
        });
      }
      // Expanding toxic vapor
      const vaps = this.particles.scaleCount(7);
      for (let i = 0; i < vaps; i++) {
        const a = Math.random() * PI * 2;
        const r = Math.random() * 1.1;
        this.particles.spawn({
          kind: 'vapor',
          additive: false,
          x: x + Math.cos(a) * r, y: 0.25, z: z + Math.sin(a) * r,
          vx: Math.cos(a) * 0.8, vy: 0.6 + Math.random() * 0.6, vz: Math.sin(a) * 0.8,
          grav: -0.15, drag: 1.3, curl: 1.2,
          size0: 0.42, size1: 1.45,
          color: [0.16, 0.78, 0.48],
          alpha: 0.46,
          maxAge: 1.25 + Math.random() * 0.6,
        });
      }
    }

    _spawnHealFeedback(x, y, z) {
      if (this.magic) {
        this.magic.spawnShockwave({
          x, y: 0.07, z,
          r0: 0.35, r1: 2.2,
          colorA: [0.52, 1.0, 0.84],
          colorB: [0.26, 0.86, 0.74],
          alpha: 0.74, distort: 0.2, maxAge: 0.55,
        });
      }
      if (!this.particles) return;
      const n = this.particles.scaleCount(8);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * PI * 2;
        const r = 0.2 + Math.random() * 0.85;
        this.particles.spawn({
          kind: 'heal_mote',
          x: x + Math.cos(a) * r,
          y: Math.max(0.2, y) + Math.random() * 0.8,
          z: z + Math.sin(a) * r,
          vx: (Math.random() - 0.5) * 0.4,
          vy: 1.4 + Math.random() * 1.3,
          vz: (Math.random() - 0.5) * 0.4,
          drag: 0.8, curl: 0.55,
          size0: 0.22, size1: 0.10,
          color: [0.55, 1.0, 0.86],
          alpha: 0.90,
          maxAge: 0.75 + Math.random() * 0.4,
        });
      }
    }

    _spawnPoisonFeedback(x, y, z) {
      if (this.magic) {
        this.magic.spawnResidue({
          x, y: 0.04, z,
          radius: 1.7,
          colorA: [0.14, 0.76, 0.36],
          colorB: [0.04, 0.22, 0.12],
          alpha: 0.58, additive: false, maxAge: 2.8,
        });
      }
      if (!this.particles) return;
      const n = this.particles.scaleCount(6);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * PI * 2;
        const isBubble = i % 2 === 0;
        this.particles.spawn({
          kind: isBubble ? 'bubble' : 'vapor',
          additive: isBubble,
          x: x + Math.cos(a) * 0.55,
          y: y + Math.random() * 0.6,
          z: z + Math.sin(a) * 0.55,
          vx: Math.cos(a) * 0.45,
          vy: 0.65 + Math.random() * 0.75,
          vz: Math.sin(a) * 0.45,
          drag: 1.2, curl: 1.1,
          size0: isBubble ? 0.14 : 0.38,
          size1: isBubble ? 0.26 : 1.15,
          color: isBubble ? [0.36, 0.98, 0.62] : [0.12, 0.62, 0.34],
          alpha: isBubble ? 0.82 : 0.46,
          maxAge: 0.85 + Math.random() * 0.5,
        });
      }
    }

    // E — РЕВИЗИЯ (Curved enemy -> Sister Sulfur life-draining Bezier streams)
    spawnSulfurSiphon(casterPos, targets, opts) {
      if (!targets || targets.length === 0) return;
      const g = this.game;
      const [cx,cy,cz]=casterPos;
      for (const sign of [-1,1]) this._coil(cx,cz,1.07,sign,.78,cy+.62,[.27,1,.72]);
      this._fan(cx,cy,cz,0,2*PI,12,1.22,'heal_mote',[.55,1,.74],.17,1.1);
      const trackPlayerTorso = () => {
        if (g && g.player) return [g.player.x, g.player.y + 1.22, g.player.z];
        return casterPos;
      };

      this.addTempLight(casterPos[0], casterPos[1], casterPos[2], 12.0, [0.36, 0.98, 0.86], 0.48);

      for (let i = 0; i < targets.length; i++) {
        const from = targets[i];
        const side = (i % 2 === 0 ? 1 : -1) * (1.1 + (i % 3) * 0.45);
        // Primary curved Bezier stream: enemy -> Sister Sulfur
        if (this.ribbons) {
          this.ribbons.spawnBezierStream({
            from,
            to: casterPos,
            arcHeight: 1.35 + (i % 3) * 0.35,
            sideOffset: side,
            spiralAmp: 0.28,
            spiralFreq: 2.5,
            spiralSpeed: 10.0,
            phase: i * 1.4,
            style: 2, // siphon stream with directional pulse
            color: [0.30, 0.96, 0.82],
            width0: 0.24, width1: 0.16,
            alpha: 0.92,
            maxAge: 0.64,
            trackEnd: trackPlayerTorso,
          });
          // Secondary intertwining pale-cyan helix strand
          if (this.quality !== 'low') {
            this.ribbons.spawnBezierStream({
              from,
              to: casterPos,
              arcHeight: 1.05 + (i % 2) * 0.4,
              sideOffset: -side * 0.7,
              spiralAmp: 0.34,
              spiralFreq: 3.2,
              spiralSpeed: 12.0,
              phase: i * 1.4 + PI,
              style: 2,
              color: [0.64, 0.96, 1.0],
              width0: 0.13, width1: 0.09,
              alpha: 0.72,
              maxAge: 0.60,
              trackEnd: trackPlayerTorso,
            });
          }
        }

        // Luminous particles traveling along the curve from enemy -> player
        this._siphonParticles.push({
          fx: from[0], fy: from[1], fz: from[2],
          side,
          age: 0,
          maxAge: 0.56,
          emitAcc: 0,
        });

        // Brief glowing mark burst on affected enemy
        if (this.magic) {
          this.magic.spawnShockwave({
            x: from[0], y: 0.07, z: from[2],
            r0: 0.3, r1: 1.9,
            colorA: [0.38, 0.98, 0.86],
            colorB: [0.54, 0.42, 0.95],
            alpha: 0.76, distort: 0.35, maxAge: 0.42,
          });
        }
      }

      // Visible energy absorption around Sister Sulfur's torso + soft healing pulse
      if (this.magic) {
        this.magic.spawnAbsorbPulse(casterPos[0], casterPos[1], casterPos[2], [0.44, 1.0, 0.88], [0.22, 0.78, 0.72]);
      }
      this._spawnHealFeedback(casterPos[0], casterPos[1] - 0.9, casterPos[2]);
    }

    // Legacy compatibility wrapper
    spawnSiphonOrb(fromPos) {
      const p = this.game && this.game.player;
      const to = p ? [p.x, p.y + 1.22, p.z] : [fromPos[0], fromPos[1], fromPos[2] - 4];
      this.spawnSulfurSiphon(to, [fromPos]);
    }

    // =========================================================================
    // COBB THE DROWNING — ABYSSAL WATER
    // =========================================================================

    // Q — ПРИЛИВ ДОЛГА (Water buildup + curved crescent tidal wave + splashes + ripples)
    spawnCobbCleave(x, y, z, yaw, radius, opts) {
      const o = opts || {};
      const rad = radius || 4.6;
      // Spray breaks away from the curled lip, independently of the hit cone.
      this._fan(x,.52,z,yaw,2.38,28,rad*1.72,'droplet',[.57,.96,1],.14,4.6);
      const fx = Math.sin(yaw), fz = Math.cos(yaw);

      this.addTempLight(x + fx * (rad * 0.5), y + 0.9, z + fz * (rad * 0.5), 13.0, [0.18, 0.76, 0.96], 0.36);

      // 1. Curved crescent tidal wave mesh with animated water & white foam lip
      if (this.water) {
        this.water.spawnCleave(x, 0.02, z, yaw, rad);
      }

      // 2. Ground-level water ripples + wet sheen
      if (this.magic) {
        this.magic.spawnShockwave({
          x: x + fx * 1.1, y: 0.06, z: z + fz * 1.1,
          r0: 0.8, r1: rad * 1.18,
          colorA: [0.76, 0.96, 1.0],
          colorB: [0.08, 0.52, 0.78],
          alpha: 0.82, distort: 0.9, maxAge: 0.52,
        });
        this.magic.spawnResidue({
          x: x + fx * (rad * 0.45), y: 0.04, z: z + fz * (rad * 0.45),
          radius: rad * 0.85,
          colorA: [0.16, 0.68, 0.88],
          colorB: [0.04, 0.22, 0.42],
          alpha: 0.48, additive: true, maxAge: 0.75,
        });
      }

      // 3. Directional water splashes, ballistic droplets, fine mist & anchor buildup
      if (this.particles) {
        const dropCount = this.particles.scaleCount(22);
        for (let i = 0; i < dropCount; i++) {
          const a = yaw + (Math.random() - 0.5) * 2.2; // matches ~70 deg half-angle arc
          const sp = 4.2 + Math.random() * 6.8;
          const rStart = 0.6 + Math.random() * (rad * 0.55);
          this.particles.spawn({
            kind: i % 3 === 0 ? 'foam' : 'droplet',
            additive: false,
            x: x + Math.sin(a) * rStart,
            y: 0.35 + Math.random() * 0.8,
            z: z + Math.cos(a) * rStart,
            vx: Math.sin(a) * sp,
            vy: 2.2 + Math.random() * 3.8,
            vz: Math.cos(a) * sp,
            grav: i % 3 === 0 ? 3.5 : 13.5,
            drag: i % 3 === 0 ? 1.8 : 0.5,
            bounce: 0.28,
            size0: i % 3 === 0 ? 0.36 : 0.16,
            size1: i % 3 === 0 ? 1.05 : 0.10,
            color: i % 3 === 0 ? [0.78, 0.94, 1.0] : [0.24, 0.80, 0.96],
            alpha: i % 3 === 0 ? 0.52 : 0.82,
            maxAge: 0.46 + Math.random() * 0.32,
          });
        }

        // Heavy impact splash on actual hit enemies
        if (o.hits && o.hits.length > 0) {
          for (let h = 0; h < o.hits.length; h++) {
            const hp = o.hits[h];
            this._spawnWaterImpact(hp[0], hp[1], hp[2], 1.1);
          }
        }
      }
      this._spawnWetSplash(x + fx * 2.2, z + fz * 2.2, [0.45, 0.88, 0.98], 8);
    }

    _spawnWaterImpact(x, y, z, scale) {
      if (!this.particles) return;
      const n = this.particles.scaleCount(10);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * PI * 2;
        const sp = (2.2 + Math.random() * 4.5) * (scale || 1);
        this.particles.spawn({
          kind: i % 3 === 0 ? 'foam' : 'droplet',
          additive: false,
          x, y: y || 0.8, z,
          vx: Math.cos(a) * sp,
          vy: 2.6 + Math.random() * 3.8,
          vz: Math.sin(a) * sp,
          grav: 13.0, drag: 0.55, bounce: 0.3,
          size0: i % 3 === 0 ? 0.34 : 0.16,
          size1: i % 3 === 0 ? 0.92 : 0.09,
          color: i % 3 === 0 ? [0.88, 0.97, 1.0] : [0.22, 0.78, 0.96],
          alpha: 0.82,
          maxAge: 0.42 + Math.random() * 0.28,
        });
      }
    }

    // E — СОЛЯНАЯ БРОНЯ (Salt-crystal armor + curved spectral chains to pulled targets)
    spawnCobbArmor(casterPos, targets, opts) {
      this._fan(casterPos[0],.18,casterPos[2],0,2*PI,25,2.6,'foam',[.52,.88,1],.28,3.2);
      for (let i=0;i<2;i++) this.ribbons?.spawnSpiralRibbon?.({
        x:casterPos[0],y:.07,z:casterPos[2],phase:i*PI,turns:.81,rotSpeed:5,
        radius0:2,radius1:.72,height0:0,height1:2.08,width0:.14,width1:.018,
        color:[.41,.94,1],alpha:.65,maxAge:.57,segs:30
      });
      const o = opts || {};
      const g = this.game;
      const trackCobb = () => (g && g.player) ? [g.player.x, g.player.y + 1.25, g.player.z] : casterPos;

      this.addTempLight(casterPos[0], casterPos[1], casterPos[2], 13.5, [0.24, 0.90, 0.96], 0.45);

      if (this.magic) {
        this.magic.spawnShockwave({
          x: casterPos[0], y: 0.08, z: casterPos[2],
          r0: 0.7, r1: o.pullRadius || 9.0,
          colorA: [0.46, 0.96, 1.0],
          colorB: [0.08, 0.42, 0.68],
          alpha: 0.82, distort: 0.75, maxAge: 0.44,
        });
      }

      // Spectral segmented chains extending to pulled enemies with pull tension!
      if (this.ribbons && targets && targets.length > 0) {
        for (let i = 0; i < targets.length; i++) {
          const tgt = targets[i];
          const tPos = tgt.pos || tgt;
          const ref = tgt.entity || null;
          this.ribbons.spawnSpectralChain({
            from: casterPos,
            to: tPos,
            width: 0.30,
            sag: -0.75,
            tension: 1.25,
            color: [0.34, 0.88, 0.96],
            alpha: 0.96,
            maxAge: 0.56,
            trackStart: trackCobb,
            trackEnd: ref ? () => [ref.x, (ref.y || 0) + 1.2, ref.z] : null,
          });
          this._spawnWaterImpact(tPos[0], tPos[1], tPos[2], 0.85);
        }
      }

      // Salt crystal highlights & water surge around Cobb
      if (this.particles) {
        const n = this.particles.scaleCount(16);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * PI * 2;
          const sp = 2.0 + Math.random() * 3.5;
          this.particles.spawn({
            kind: i % 2 === 0 ? 'crystal' : 'droplet',
            additive: i % 2 === 0,
            x: casterPos[0] + Math.cos(a) * 0.9,
            y: casterPos[1] + (Math.random() - 0.5) * 0.8,
            z: casterPos[2] + Math.sin(a) * 0.9,
            vx: Math.cos(a) * sp,
            vy: 1.4 + Math.random() * 2.5,
            vz: Math.sin(a) * sp,
            grav: 8.5, drag: 1.0,
            size0: 0.20, size1: 0.08,
            color: i % 2 === 0 ? [0.72, 0.98, 1.0] : [0.22, 0.82, 0.96],
            alpha: 0.90,
            maxAge: 0.45 + Math.random() * 0.28,
          });
        }
      }
    }

    _onShieldAbsorb(p) {
      this._spawnWaterImpact(p.x, p.y + 1.1, p.z, 0.75);
      this.addTempLight(p.x, p.y + 1.2, p.z, 8.5, [0.32, 0.94, 1.0], 0.22);
    }

    _onShieldDeplete(p) {
      if (this.magic) {
        this.magic.spawnShockwave({
          x: p.x, y: p.y + 0.15, z: p.z,
          r0: 0.6, r1: 3.4,
          colorA: [0.68, 0.98, 1.0],
          colorB: [0.14, 0.62, 0.86],
          alpha: 0.76, distort: 0.4, maxAge: 0.36,
        });
      }
      if (!this.particles) return;
      // Shield fragmentation: salt crystal shards + water burst
      const n = this.particles.scaleCount(18);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * PI * 2;
        const sp = 3.2 + Math.random() * 4.8;
        this.particles.spawn({
          kind: i % 3 !== 0 ? 'crystal' : 'droplet',
          additive: i % 3 !== 0,
          x: p.x + Math.cos(a) * 0.9,
          y: p.y + 0.8 + Math.random() * 0.8,
          z: p.z + Math.sin(a) * 0.9,
          vx: Math.cos(a) * sp,
          vy: 1.8 + Math.random() * 3.4,
          vz: Math.sin(a) * sp,
          grav: 12.5, bounce: 0.38, drag: 0.6,
          size0: 0.24, size1: 0.10,
          color: [0.76, 0.98, 1.0],
          alpha: 0.92,
          maxAge: 0.55 + Math.random() * 0.3,
        });
      }
    }

    // =========================================================================
    // HERO ULTIMATES (R) — START & PULSE SYNCHRONIZATION
    // =========================================================================

    onStormStart(st) {
      if (!st) return;
      if (st.kind === 'maestro_march') {
        this._fan(st.x,.4,st.z,0,2*PI,30,st.radius*.84,'note',[1,.72,.24],.36,4.6);
        for (const sign of [-1,1]) this._coil(st.x,st.z,st.radius,sign,1.15,.22,[1,.72,.28]);
        // MAESTRO R — Expanding golden pressure wave + spiraling ribbons + light
        this.addTempLight(st.x, 2.2, st.z, 22.0, [1.0, 0.78, 0.30], 0.55);
        if (this.magic) {
          this.magic.spawnShockwave({
            x: st.x, y: 0.08, z: st.z,
            r0: 1.0, r1: st.radius * 1.15,
            colorA: [1.0, 0.82, 0.34],
            colorB: [0.56, 0.28, 0.95],
            alpha: 0.92, distort: 0.8, maxAge: 0.68,
          });
        }
        if (this.ribbons) {
          const n = this.quality === 'low' ? 2 : 4;
          for (let i = 0; i < n; i++) {
            this.ribbons.spawnSpiralRibbon({
              x: st.x, y: 0.15, z: st.z,
              radius0: st.radius * 0.92,
              radius1: st.radius * 0.38,
              height0: 0.2,
              height1: 7.5,
              turns: 1.6,
              rotSpeed: 1.4,
              phase: (i / n) * PI * 2,
              style: 0,
              color: i % 2 === 0 ? [1.0, 0.78, 0.28] : [0.68, 0.38, 1.0],
              width0: 0.18, width1: 0.046,
              alpha: 0.64,
              maxAge: Math.min(st.maxAge, 2.6),
            });
          }
        }
      } else if (st.kind === 'sulfur_anesthesia') {
        this._fan(st.x,.26,st.z,0,2*PI,34,st.radius*.92,'bubble',[.27,1,.73],.39,3.8);
        for (const sign of [-1,1]) this._coil(st.x,st.z,st.radius,sign,1.75,3.25,
          sign>0?[.44,1,.72]:[.71,.53,1]);
        // SISTER SULFUR R — Expanding alchemical dome pulse
        this.addTempLight(st.x, 2.5, st.z, 22.0, [0.32, 0.96, 0.80], 0.55);
        if (this.magic) {
          this.magic.spawnShockwave({
            x: st.x, y: 0.08, z: st.z,
            r0: 0.8, r1: st.radius,
            colorA: [0.36, 0.98, 0.82],
            colorB: [0.66, 0.46, 0.96],
            alpha: 0.86, distort: 0.4, maxAge: 0.65,
          });
        }
      } else if (st.kind === 'cobb_abyss') {
        // Pull the outer wake inward without masking the reticle.
        for (const sign of [-1,1]) this._coil(st.x,st.z,st.radius,sign,1.5,.58,[.35,.86,1]);
        // COBB R — Massive ocean vortex: dark blue concentration + expanding water shockwave + spirals + chains!
        // Whitewater crown around the perimeter, leaving the central sightline clear.
        if (this.particles) {
          const n=this.particles.scaleCount(54);
          for (let i=0;i<n;i++) {
            const a=i*2*PI/n, dx=Math.sin(a), dz=Math.cos(a);
            const d=st.radius*(.56+.09*Math.sin(5*a)), foam=i%3===0;
            this.particles.spawn({kind:foam?'foam':'droplet',additive:false,
              x:st.x+d*dx,y:.12,z:st.z+d*dz,vx:dx*4+dz*2,vz:dz*4-dx*2,
              vy:4+2.6*Math.cos(3*a)**2,grav:14,drag:.65,bounce:.11,
              size0:foam ? .41 : .16,size1:foam ? .74 : .03,color:[.43,.87,1],alpha:.82,maxAge:.94});
          }
        }
        this.addTempLight(st.x, 2.4, st.z, 24.0, [0.16, 0.76, 1.0], 0.65);
        if (this.magic) {
          this.magic.spawnShockwave({
            x: st.x, y: 0.08, z: st.z,
            r0: 0.9, r1: st.radius * 1.22,
            colorA: [0.80, 0.96, 1.0],
            colorB: [0.06, 0.44, 0.76],
            alpha: 0.94, distort: 1.15, maxAge: 0.62,
          });
        }
        if (this.ribbons) {
          const spN = this.quality === 'low' ? 2 : 4;
          for (let i = 0; i < spN; i++) {
            this.ribbons.spawnSpiralRibbon({
              x: st.x, y: 0.12, z: st.z,
              radius0: st.radius * 0.95,
              radius1: 1.4,
              height0: 0.1,
              height1: 4.8,
              turns: 1.8,
              rotSpeed: -2.1,
              phase: (i / spN) * PI * 2,
              style: 0,
              color: i % 2 === 0 ? [0.22, 0.82, 0.98] : [0.78, 0.96, 1.0],
              width0: 0.19, width1: 0.055,
              alpha: 0.59,
              maxAge: Math.min(st.maxAge, 2.8),
            });
          }
          // Spectral chains emerging from the abyss around the vortex!
          const chN = this.quality === 'low' ? 2 : 5;
          for (let i = 0; i < chN; i++) {
            const a = (i / chN) * PI * 2 + 0.25;
            const rOut = st.radius * 0.72;
            const bx = st.x + Math.cos(a) * rOut;
            const bz = st.z + Math.sin(a) * rOut;
            this.ribbons.spawnSpectralChain({
              from: [bx, 0.05, bz],
              to: [st.x + Math.cos(a + 0.4) * (rOut * 0.42), 4.2 + (i % 2) * 1.4, st.z + Math.sin(a + 0.4) * (rOut * 0.42)],
              width: 0.30,
              sag: 0.65,
              tension: 0.45,
              color: [0.24, 0.86, 0.98],
              alpha: 0.88,
              maxAge: 1.6 + (i % 2) * 0.5,
            });
          }
        }
        if (this.water) {
          this.water.spawnGeyser(st.x, st.z, 5.2, 1.45);
        }
        this._spawnWaterImpact(st.x, 0.5, st.z, 1.6);
      }
    }

    onStormPulse(st, sx, sz) {
      if (!st) return;
      if (this.magic) this.magic.triggerStormPulse(st);

      if (st.kind === 'maestro_march') {
        // Golden-violet orchestral sky bolt + pulse wave + sparks + notes
        if (this.lightning) {
          this.lightning.spawnBolt([sx + (Math.random() - 0.5) * 1.5, 13.0, sz + (Math.random() - 0.5) * 1.5], [sx, 0.15, sz], {
            color: [0.92, 0.64, 1.0],
            width: 0.34,
            jitter: 1.1,
            maxAge: 0.28,
            branches: this.quality === 'low' ? 1 : 2,
          });
        }
        if (this.magic) {
          this.magic.spawnShockwave({
            x: sx, y: 0.07, z: sz,
            r0: 0.4, r1: 3.0,
            colorA: [1.0, 0.80, 0.30],
            colorB: [0.62, 0.32, 0.96],
            alpha: 0.72, distort: 0.6, maxAge: 0.36,
          });
        }
        this.addTempLight(sx, 1.2, sz, 11.0, [1.0, 0.76, 0.32], 0.22);
        if (this.particles) {
          const n = this.particles.scaleCount(6);
          for (let i = 0; i < n; i++) {
            const a = Math.random() * PI * 2;
            const sp = 2.0 + Math.random() * 4.0;
            this.particles.spawn({
              kind: i === 0 ? 'note' : 'spark',
              x: sx, y: 0.35, z: sz,
              vx: Math.cos(a) * sp,
              vy: 1.8 + Math.random() * 2.8,
              vz: Math.sin(a) * sp,
              grav: i === 0 ? -0.5 : 8.5,
              drag: 1.2,
              size0: i === 0 ? 0.38 : 0.16,
              size1: i === 0 ? 0.24 : 0.05,
              color: [1.0, 0.80, 0.30],
              alpha: 0.92,
              maxAge: 0.45 + Math.random() * 0.3,
            });
          }
        }
      } else if (st.kind === 'sulfur_anesthesia') {
        // Gentle healing pulse & rising mint/turquoise healing motes
        if (this.magic) {
          this.magic.spawnShockwave({
            x: st.x, y: 0.07, z: st.z,
            r0: 1.0, r1: st.radius * 0.95,
            colorA: [0.46, 1.0, 0.84],
            colorB: [0.64, 0.46, 0.96],
            alpha: 0.56, distort: 0.25, maxAge: 0.52,
          });
        }
        if (this.particles) {
          const n = this.particles.scaleCount(7);
          for (let i = 0; i < n; i++) {
            const a = Math.random() * PI * 2;
            const r = Math.random() * st.radius * 0.82;
            this.particles.spawn({
              kind: i % 3 === 0 ? 'bubble' : 'heal_mote',
              x: st.x + Math.cos(a) * r,
              y: 0.25 + Math.random() * 0.7,
              z: st.z + Math.sin(a) * r,
              vx: (Math.random() - 0.5) * 0.4,
              vy: 1.2 + Math.random() * 1.4,
              vz: (Math.random() - 0.5) * 0.4,
              drag: 0.8, curl: 0.65,
              size0: 0.22, size1: 0.12,
              color: i % 2 === 0 ? [0.46, 1.0, 0.84] : [0.72, 0.58, 1.0],
              alpha: 0.85,
              maxAge: 0.95 + Math.random() * 0.5,
            });
          }
        }
      } else if (st.kind === 'cobb_abyss') {
        // Erupting water geyser + spectral abyssal chain + water splashes!
        if (this.water) {
          this.water.spawnGeyser(sx, sz, 3.8 + Math.random() * 2.6, 0.85 + Math.random() * 0.45);
        }
        if (this.ribbons && Math.random() < 0.65) {
          this.ribbons.spawnSpectralChain({
            from: [sx, 0.05, sz],
            to: [sx + (Math.random() - 0.5) * 2.2, 4.4 + Math.random() * 2.2, sz + (Math.random() - 0.5) * 2.2],
            width: 0.28,
            sag: 0.5,
            tension: 0.5,
            color: [0.22, 0.86, 0.98],
            alpha: 0.88,
            maxAge: 0.75,
          });
        }
        this.addTempLight(sx, 1.4, sz, 11.5, [0.18, 0.82, 1.0], 0.28);
        this._spawnWaterImpact(sx, 0.4, sz, 1.05);
      }
    }

    // =========================================================================
    // PER-FRAME UPDATE
    // =========================================================================
    update(dt) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;
      this.time += dt;

      const g = this.game;
      const camPos = (g && g.renderer && g.renderer.camPos) || (g && g.player ? [g.player.x, g.player.y + 3, g.player.z] : null);
      const [wx, wz] = this._getWind();

      // Decay temporary dynamic lights
      for (let i = 0; i < MAX_TEMP_LIGHTS; i++) {
        const l = this.tempLights[i];
        if (!l.active) continue;
        l.age += dt;
        if (l.age >= l.maxAge) l.active = false;
      }

      // Track Cobb's salt armor shield damage absorption & depletion automatically!
      if (g && g.player) {
        const curWard = g.player.ward || 0;
        if (this._prevWard > 0 && curWard < this._prevWard && g.selectedHeroId === 'cobb_the_drowning') {
          if (curWard <= 0) this._onShieldDeplete(g.player);
          else if (this._prevWard - curWard >= 6) this._onShieldAbsorb(g.player);
        }
        this._prevWard = curWard;

        // Ambient orbiting salt crystals while shield is active
        if (curWard > 0 && g.selectedHeroId === 'cobb_the_drowning' && this.particles) {
          this._shieldEmitTimer += dt;
          if (this._shieldEmitTimer >= 0.14) {
            this._shieldEmitTimer = 0;
            const a = this.time * 3.4 + Math.random() * 1.2;
            this.particles.spawn({
              kind: 'crystal',
              x: g.player.x + Math.cos(a) * 1.15,
              y: g.player.y + 0.65 + Math.random() * 0.9,
              z: g.player.z + Math.sin(a) * 1.15,
              vx: -Math.sin(a) * 1.2,
              vy: 0.45,
              vz: Math.cos(a) * 1.2,
              drag: 1.5,
              size0: 0.14, size1: 0.05,
              color: [0.68, 0.98, 1.0],
              alpha: 0.82,
              maxAge: 0.45,
            });
          }
        }
      }

      // Emit luminous particles traveling along Sister Sulfur E siphon curves (enemy -> player)
      for (let i = this._siphonParticles.length - 1; i >= 0; i--) {
        const sp = this._siphonParticles[i];
        sp.age += dt;
        sp.emitAcc += dt;
        if (sp.emitAcc >= 0.055 && this.particles && g && g.player) {
          sp.emitAcc = 0;
          const u = Math.min(1, sp.age / sp.maxAge);
          const tx = g.player.x, ty = g.player.y + 1.22, tz = g.player.z;
          const mx = (sp.fx + tx) * 0.5, my = Math.max(sp.fy, ty) + 1.4, mz = (sp.fz + tz) * 0.5;
          const iu = 1 - u;
          const px = iu * iu * sp.fx + 2 * iu * u * mx + u * u * tx;
          const py = iu * iu * sp.fy + 2 * iu * u * my + u * u * ty;
          const pz = iu * iu * sp.fz + 2 * iu * u * mz + u * u * tz;
          this.particles.spawn({
            kind: 'heal_mote',
            x: px, y: py, z: pz,
            vx: (tx - px) * 2.2,
            vy: (ty - py) * 2.2 + 0.4,
            vz: (tz - pz) * 2.2,
            drag: 1.4,
            size0: 0.22, size1: 0.08,
            color: [0.45, 1.0, 0.88],
            alpha: 0.92,
            maxAge: 0.28,
          });
        }
        if (sp.age >= sp.maxAge) this._siphonParticles.splice(i, 1);
      }

      // Continuous ambient particles & finale events for active hero ultimates
      if (g && g.storms && g.storms.length > 0) {
        this._stormEmitTimer += dt;
        const emitStep = this.quality === 'low' ? 0.22 : (this.quality === 'medium' ? 0.13 : 0.08);
        const doEmit = this._stormEmitTimer >= emitStep;
        if (doEmit) this._stormEmitTimer = 0;

        for (let i = 0; i < g.storms.length; i++) {
          const st = g.storms[i];
          const t = st.age / st.maxAge;

          // Powerful final pulse / eruption at t >= 0.82
          if (t >= 0.82 && !this._stormFinalTriggered.has(st)) {
            this._stormFinalTriggered.add(st);
            this._triggerStormFinale(st);
          }

          if (!doEmit || !this.particles) continue;

          if (st.kind === 'maestro_march') {
            // Rising embers, glowing dust, occasional musical notes, and dark boundary smoke
            const a = Math.random() * PI * 2;
            const rRim = st.radius * (0.85 + Math.random() * 0.20);
            this.particles.spawn({
              kind: 'smoke',
              additive: false,
              x: st.x + Math.cos(a) * rRim,
              y: 0.3,
              z: st.z + Math.sin(a) * rRim,
              vx: Math.cos(a) * 0.5, vy: 0.9 + Math.random() * 0.6, vz: Math.sin(a) * 0.5,
              grav: -0.2, drag: 1.2, curl: 1.0,
              size0: 0.65, size1: 1.9,
              color: [0.08, 0.06, 0.12],
              alpha: 0.42,
              maxAge: 1.3,
            });
            const a2 = Math.random() * PI * 2;
            const rIn = st.radius * (0.35 + Math.random() * 0.60);
            const isNote = Math.random() < 0.28;
            this.particles.spawn({
              kind: isNote ? 'note' : 'ember',
              x: st.x + Math.cos(a2) * rIn,
              y: 0.25 + Math.random() * 0.6,
              z: st.z + Math.sin(a2) * rIn,
              vx: -Math.sin(a2) * 1.4,
              vy: 1.6 + Math.random() * 1.8,
              vz: Math.cos(a2) * 1.4,
              drag: 0.9, curl: 0.7,
              size0: isNote ? 0.36 : 0.16,
              size1: isNote ? 0.24 : 0.06,
              color: Math.random() < 0.25 ? [0.74, 0.44, 1.0] : [1.0, 0.80, 0.28],
              alpha: 0.90,
              maxAge: 1.0 + Math.random() * 0.5,
            });
          } else if (st.kind === 'cobb_abyss') {
            // Suspended water droplets & fine swirling mist
            const a = Math.random() * PI * 2;
            const r = st.radius * (0.25 + Math.random() * 0.72);
            const isMist = Math.random() < 0.45;
            this.particles.spawn({
              kind: isMist ? 'foam' : 'droplet',
              additive: false,
              x: st.x + Math.cos(a) * r,
              y: 0.25 + Math.random() * 1.2,
              z: st.z + Math.sin(a) * r,
              vx: Math.sin(a) * 2.8 - Math.cos(a) * 1.2,
              vy: 1.6 + Math.random() * 2.2,
              vz: -Math.cos(a) * 2.8 - Math.sin(a) * 1.2,
              grav: isMist ? 0.4 : 8.0,
              drag: 1.0, curl: 0.8,
              size0: isMist ? 0.45 : 0.15,
              size1: isMist ? 1.25 : 0.09,
              color: isMist ? [0.76, 0.94, 1.0] : [0.22, 0.80, 0.96],
              alpha: isMist ? 0.42 : 0.78,
              maxAge: 0.75 + Math.random() * 0.45,
            });
          }
        }
      }

      if (this.particles) this.particles.update(dt, camPos, wx, wz);
      if (this.ribbons) this.ribbons.update(dt);
      if (this.lightning) this.lightning.update(dt);
      if (this.water) this.water.update(dt);
      if (this.magic) this.magic.update(dt, g);
    }

    _triggerStormFinale(st) {
      if (st.kind === 'maestro_march') {
        this.addTempLight(st.x, 2.8, st.z, 25.0, [1.0, 0.82, 0.36], 0.55);
        if (this.magic) {
          this.magic.spawnShockwave({
            x: st.x, y: 0.10, z: st.z,
            r0: 1.2, r1: st.radius * 1.32,
            colorA: [1.0, 0.86, 0.42],
            colorB: [0.68, 0.36, 1.0],
            alpha: 0.95, distort: 0.9, maxAge: 0.62,
          });
        }
      } else if (st.kind === 'cobb_abyss') {
        // Powerful final abyssal eruption!
        this.addTempLight(st.x, 3.0, st.z, 26.0, [0.28, 0.88, 1.0], 0.65);
        if (this.water) {
          this.water.spawnGeyser(st.x, st.z, 7.6, 2.2);
        }
        if (this.magic) {
          this.magic.spawnShockwave({
            x: st.x, y: 0.10, z: st.z,
            r0: 1.0, r1: st.radius * 1.35,
            colorA: [0.88, 0.98, 1.0],
            colorB: [0.08, 0.52, 0.86],
            alpha: 0.95, distort: 1.3, maxAge: 0.68,
          });
        }
        this._spawnWaterImpact(st.x, 0.6, st.z, 1.9);
      }
    }

    // =========================================================================
    // RENDER ALL VFX SUBSYSTEMS
    // =========================================================================
    render(r) {
      if (!r || !r.gl) return;
      let dc = 0;

      if (this.magic) {
        this.magic.render(r, this.game);
        dc += this.magic.drawCallsLastFrame;
      }
      if (this.water) {
        this.water.render(r, this.game);
        dc += this.water.drawCallsLastFrame;
      }
      if (this.ribbons) {
        this.ribbons.render(r);
        dc += this.ribbons.drawCallsLastFrame;
      }
      if (this.lightning) {
        this.lightning.render(r);
        dc += this.lightning.drawCallsLastFrame;
      }
      if (this.particles) {
        this.particles.render(r);
        dc += this.particles.drawCallsLastFrame;
      }

      this.lastDrawCalls = dc;
    }

    dispose(gl) {
      const g = gl || (this.r && this.r.gl);
      if (this.particles) this.particles.dispose(g);
      if (this.ribbons) this.ribbons.dispose(g);
      if (this.lightning) this.lightning.dispose(g);
      if (this.water) this.water.dispose(g);
      if (this.magic) this.magic.dispose(g);
      if (this.shaders) this.shaders.dispose(g);
    }

    getStats() {
      return {
        quality: this.quality,
        activeParticles: this.particles ? this.particles.activeCount : 0,
        maxParticles: this.particles ? this.particles.maxActive : 0,
        activeRibbons: this.ribbons ? this.ribbons.activeCount : 0,
        activeBolts: this.lightning ? this.lightning.activeCount : 0,
        activeCleaves: this.water ? this.water.cleaves.length : 0,
        activeGeysers: this.water ? this.water.geysers.length : 0,
        activeFlasks: this.magic ? this.magic.flasks.length : 0,
        activeRings: this.magic ? this.magic.rings.length : 0,
        activeTempLights: this.tempLights.reduce((acc, l) => acc + (l.active ? 1 : 0), 0),
        drawCallsLastFrame: this.lastDrawCalls,
      };
    }
  }

  V.AbilityVFX = AbilityVFX;
  window.AbilityVFX = AbilityVFX;
})();
