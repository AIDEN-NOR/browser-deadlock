// visuals/combat-vfx.js — allocation-free pooled combat VFX (tracers, spark bursts, shell casings,
// melee slash ribbons). Fixed-capacity ring buffers; never grows, never allocates per frame.
// Rendered in the main 3D pass via drawTRS. Purely visual — no gameplay coupling.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const PI = Math.PI;

  function Ring(cap, factory) {
    this.cap = cap; this.n = 0; this.head = 0;
    this.items = new Array(cap);
    for (let i = 0; i < cap; i++) this.items[i] = factory ? factory() : {};
  }
  Ring.prototype.spawn = function () {
    // reuse slot at head; caller mutates and sets active flags + age
    const it = this.items[this.head];
    this.head = (this.head + 1) % this.cap;
    return it;
  };

  // Hero muzzle colors
  const MUZZLE_COL = {
    maestro_noir: [1.0, 0.78, 0.30],
    sister_sulfur: [0.35, 1.0, 0.65],
    cobb_the_drowning: [0.30, 0.92, 0.96],
  };
  const SHELL_COL = {
    maestro_noir: [0.82, 0.62, 0.22],   // brass
    sister_sulfur: [0.7, 0.85, 0.8],    // glass
    cobb_the_drowning: [0.5, 0.5, 0.55],// steel
  };

  class CombatVFX {
    constructor() {
      this.tracers = new Ring(48, () => ({ age: 1, maxAge: 0.11, p1: [0,0,0], p2: [0,0,0], col: [1,1,1], thick: 0.09 }));
      this.sparks = new Ring(64, () => ({ age: 1, maxAge: 0.4, x:0,y:0,z:0, vx:0,vy:0,vz:0, col:[1,1,1], size:0.1, grav:1 }));
      this.shells = new Ring(32, () => ({ age: 1, maxAge: 0.7, x:0,y:0,z:0, vx:0,vy:0,vz:0, col:[1,1,1], spin:0 }));
      this.slashes = new Ring(16, () => ({ age: 1, maxAge: 0.26, x:0,y:0,z:0, yaw:0, side:1, col:[1,1,1], wide:1, arc:0 }));
      this.muzzle = { age: 1, maxAge: 0.08, x:0,y:0,z:0, col:[1,1,1], size:0.3 };
    }
    reset() {
      for (const r of [this.tracers, this.sparks, this.shells, this.slashes]) {
        for (const it of r.items) it.age = 1;
      }
      this.muzzle.age = 1;
    }

    // Fire tracer from -> to with hero-tinted muzzle flash + shell casing ejection.
    fire(heroId, from, to, opts) {
      const o = opts || {};
      const col = MUZZLE_COL[heroId] || [1, 0.8, 0.35];
      const t = this.tracers.spawn();
      t.age = 0; t.maxAge = 0.085;
      t.p1[0]=from[0]; t.p1[1]=from[1]; t.p1[2]=from[2];
      t.p2[0]=to[0]; t.p2[1]=to[1]; t.p2[2]=to[2];
      t.col[0]=col[0]; t.col[1]=col[1]; t.col[2]=col[2];
      t.thick = o.thickness || 0.09;
      // muzzle flash glow
      this.muzzle.age = 0; this.muzzle.maxAge = 0.08;
      this.muzzle.x = from[0]; this.muzzle.y = from[1]; this.muzzle.z = from[2];
      this.muzzle.col[0]=col[0]; this.muzzle.col[1]=col[1]; this.muzzle.col[2]=col[2];
      this.muzzle.size = o.flash || 0.3;
      // shell casing (brass/glass/steel) — ejected to the shooter's right & up
      const shell = this.shells.spawn();
      shell.age = 0; shell.maxAge = 0.7;
      const sc = SHELL_COL[heroId] || [0.8,0.6,0.25];
      shell.col[0]=sc[0]; shell.col[1]=sc[1]; shell.col[2]=sc[2];
      shell.x = from[0]; shell.y = from[1]; shell.z = from[2];
      const side = o.right || [1,0,0];
      shell.vx = side[0]*1.6 + (Math.random()-0.5)*0.6;
      shell.vy = 1.9 + Math.random()*0.8;
      shell.vz = side[2]*1.6 + (Math.random()-0.5)*0.6;
      shell.spin = Math.random()*PI*2;
    }

    // Spark/debris burst at an impact point (creep/guardian/cover/env).
    spark(x, y, z, col, count) {
      col = col || [1, 0.66, 0.22];
      const n = Math.min(count || 8, 12);
      for (let i = 0; i < n; i++) {
        const s = this.sparks.spawn();
        s.age = 0; s.maxAge = 0.3 + Math.random()*0.18;
        s.x = x; s.y = y; s.z = z;
        const a = Math.random()*PI*2, sp = 2.2 + Math.random()*4.5, up = 1.5 + Math.random()*3.5;
        s.vx = Math.cos(a)*sp; s.vz = Math.sin(a)*sp; s.vy = up;
        s.col[0]=col[0]; s.col[1]=col[1]; s.col[2]=col[2];
        s.size = 0.05 + Math.random()*0.05; s.grav = 1;
      }
    }

    // Melee swing arc ribbon (synced to combatFeel.meleeSwing). wide/empowered -> bigger teal arc.
    slash(x, y, z, yaw, heroId, empowered) {
      const sl = this.slashes.spawn();
      sl.age = 0; sl.maxAge = empowered ? 0.34 : 0.24;
      sl.x = x; sl.y = y; sl.z = z; sl.yaw = yaw;
      sl.side = (Math.random() > 0.5) ? 1 : -1;
      sl.wide = empowered ? 2.1 : 1.0;
      sl.arc = empowered ? 2.4 : 1.5;
      const c = empowered ? [0.35, 1.0, 0.92] : (heroId === 'cobb_the_drowning' ? [0.3, 0.9, 0.95] : [1.0, 0.72, 0.3]);
      sl.col[0]=c[0]; sl.col[1]=c[1]; sl.col[2]=c[2];
    }

    update(dt) {
      dt = Math.min(Math.max(dt||0,0),0.05);
      const step = (r, extra) => { for (const it of r.items) { if (it.age < it.maxAge) { it.age += dt; if (extra) extra(it, dt); } } };
      step(this.tracers);
      step(this.sparks, (s) => { s.vy -= 12*s.grav*dt; s.x += s.vx*dt; s.y += s.vy*dt; s.z += s.vz*dt; if (s.y < 0.05) { s.y = 0.05; s.vy *= -0.3; s.vx *= 0.6; s.vz *= 0.6; } });
      step(this.shells, (s) => { s.vy -= 12*dt; s.x += s.vx*dt; s.y += s.vy*dt; s.z += s.vz*dt; s.spin += dt*14; if (s.y < 0.03) { s.y = 0.03; s.vy *= -0.35; s.vx *= 0.7; s.vz *= 0.7; } });
      step(this.slashes);
      if (this.muzzle.age < this.muzzle.maxAge) this.muzzle.age += dt;
    }

    render(r, liveMuzzle=null) {
      // Tracers (tapered streak between p1,p2)
      for (const t of this.tracers.items) {
        if (t.age >= t.maxAge) continue;
        const a = 1 - t.age / t.maxAge;
        const dx = t.p2[0]-t.p1[0], dy = t.p2[1]-t.p1[1], dz = t.p2[2]-t.p1[2];
        const len = Math.hypot(dx,dy,dz); if (len < 1e-4) continue;
        if (typeof r.drawBeam === 'function') {
          r.drawBeam(liveMuzzle || t.p1, t.p2, t.thick * Math.sqrt(a), [t.col[0], t.col[1], t.col[2], a], 4, 'sphere');
        } else {
          const mx = (t.p1[0]+t.p2[0])*0.5, my=(t.p1[1]+t.p2[1])*0.5, mz=(t.p1[2]+t.p2[2])*0.5;
          const yaw = Math.atan2(dx, dz);
          const pitch = -Math.asin(Math.max(-1, Math.min(1, dy/len)));
          r.drawTRS('sphere', [mx,my,mz], yaw, [t.thick, t.thick, len], [t.col[0],t.col[1],t.col[2],a], 4, pitch, 0);
        }
      }
      // Muzzle flash glow (bright, brief)
      if (!liveMuzzle && this.muzzle.age < this.muzzle.maxAge) {
        const a = 1 - this.muzzle.age / this.muzzle.maxAge;
        const s = this.muzzle.size * (0.7 + 0.5*(1-a));
        r.drawTRS('sphere', [this.muzzle.x,this.muzzle.y,this.muzzle.z], 0, [s,s,s], [this.muzzle.col[0]*1.6,this.muzzle.col[1]*1.6,this.muzzle.col[2]*1.6,a*0.9], 4);
      }
      // Sparks
      for (const s of this.sparks.items) {
        if (s.age >= s.maxAge) continue;
        const a = 1 - s.age / s.maxAge;
        r.drawTRS('sphere', [s.x,s.y,s.z], s.age*10, [s.size,s.size,s.size], [s.col[0]*1.4,s.col[1]*1.4,s.col[2]*1.4,a], 4);
      }
      // Shell casings
      for (const s of this.shells.items) {
        if (s.age >= s.maxAge) continue;
        const a = 1 - (s.age / s.maxAge) * 0.5;
        r.drawTRS('box', [s.x,s.y,s.z], s.spin, [0.03, 0.03, 0.07], [s.col[0],s.col[1],s.col[2],a], 0);
      }
      // Melee slash ribbons — a fan of thin quads sweeping the arc
      for (const sl of this.slashes.items) {
        if (sl.age >= sl.maxAge) continue;
        const t = sl.age / sl.maxAge;
        const sweep = sl.side * (sl.arc);
        const a = (1 - t) * 0.7;
        const segs = 5;
        for (let i = 0; i < segs; i++) {
          const u = i / (segs-1);
          const ang = sl.yaw + sweep * (u - 0.5) * 0.9;
          const rad = (0.9 + 0.9*u*t) * sl.wide;
          const px = sl.x + Math.sin(ang)*rad, pz = sl.z + Math.cos(ang)*rad;
          const py = sl.y + (u-0.5)*0.45;
          const w = 0.06 + 0.05*(1-u);
          r.drawTRS('box', [px,py,pz], ang, [w, 0.52*sl.wide, 0.03], [sl.col[0]*1.3,sl.col[1]*1.3,sl.col[2]*1.3, a*(1-u*0.6)], 4);
        }
      }
    }
  }

  V.CombatVFX = CombatVFX;
  V.combatMuzzleColors = MUZZLE_COL;
})();
