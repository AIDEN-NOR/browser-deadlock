// visuals/vfx-magic.js — Transparent Occult & Alchemical Energy Surfaces, Domes, Musical Circles & Flasks
// Renders smooth procedural WebGL 1 meshes driven by the magic shader:
//   - Maestro Q: Curved golden sonic wave arc + distorted pressure rings
//   - Maestro R: Intricate occult musical ground circle + vertical golden light shafts
//   - Sister Sulfur Q: Translucent rotating glass flasks with glowing emerald liquid + chemical residue pools
//   - Sister Sulfur E: Glowing alchemical marks on enemies + torso absorption aura
//   - Sister Sulfur R: Transparent Fresnel alchemical hemisphere dome with geometric lattice & healing pulses
//   - Shared: Ground-aligned shockwave rings, healing pulses, water ripples, and wet-pavement reflections
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});
  const PI = Math.PI;
  const M4 = new Float32Array(16);
  const COL_A = new Float32Array(3);
  const COL_B = new Float32Array(3);
  const PARAMS = new Float32Array(4);

  function createStaticMesh(gl, data) {
    const arr = new Float32Array(data);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    return { vbo, count: arr.length / 8 };
  }

  function pushTri(out, p0, n0, uv0, p1, n1, uv1, p2, n2, uv2) {
    out.push(
      p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], uv0[0], uv0[1],
      p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], uv1[0], uv1[1],
      p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], uv2[0], uv2[1]
    );
  }

  function pushQuad(out, p0, n0, uv0, p1, n1, uv1, p2, n2, uv2, p3, n3, uv3) {
    pushTri(out, p0, n0, uv0, p1, n1, uv1, p2, n2, uv2);
    pushTri(out, p0, n0, uv0, p2, n2, uv2, p3, n3, uv3);
  }

  // 1. Unit ground disc (radius 1.0, UV 0..1 centered at 0.5,0.5) for circles, shockwaves, residue, ripples
  function buildDiscData() {
    const out = [];
    const segs = 36;
    const n = [0, 1, 0];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * PI * 2;
      const a1 = ((i + 1) / segs) * PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      pushTri(
        out,
        [0, 0, 0], n, [0.5, 0.5],
        [c0, 0, s0], n, [0.5 + c0 * 0.5, 0.5 + s0 * 0.5],
        [c1, 0, s1], n, [0.5 + c1 * 0.5, 0.5 + s1 * 0.5]
      );
    }
    return out;
  }

  // 2. Smooth curved hemisphere dome (unit radius 1.0, height 0.82) for Sister Sulfur R
  function buildHemisphereData() {
    const out = [];
    const segsA = 32;
    const segsY = 12;
    for (let iy = 0; iy < segsY; iy++) {
      const v0 = iy / segsY, v1 = (iy + 1) / segsY;
      const el0 = v0 * PI * 0.5;
      const el1 = v1 * PI * 0.5;
      const r0 = Math.cos(el0), y0 = Math.sin(el0) * 0.78;
      const r1 = Math.cos(el1), y1 = Math.sin(el1) * 0.78;
      for (let ia = 0; ia < segsA; ia++) {
        const u0 = ia / segsA, u1 = (ia + 1) / segsA;
        const a0 = u0 * PI * 2, a1 = u1 * PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p00 = [c0 * r0, y0, s0 * r0];
        const p10 = [c1 * r0, y0, s1 * r0];
        const p11 = [c1 * r1, y1, s1 * r1];
        const p01 = [c0 * r1, y1, s0 * r1];
        pushQuad(
          out,
          p00, [c0 * r0, Math.sin(el0), s0 * r0], [u0, v0],
          p10, [c1 * r0, Math.sin(el0), s1 * r0], [u1, v0],
          p11, [c1 * r1, Math.sin(el1), s1 * r1], [u1, v1],
          p01, [c0 * r1, Math.sin(el1), s0 * r1], [u0, v1]
        );
      }
    }
    return out;
  }

  // 3. Curved expanding sonic wave crescent surface (Maestro Q)
  function buildSonicArcData() {
    const out = [];
    const segsX = 20;
    const segsY = 6;
    const span = 1.55;
    for (let ix = 0; ix < segsX; ix++) {
      const u0 = ix / segsX, u1 = (ix + 1) / segsX;
      const a0 = -span * 0.5 + u0 * span;
      const a1 = -span * 0.5 + u1 * span;
      const s0 = Math.sin(a0), c0 = Math.cos(a0);
      const s1 = Math.sin(a1), c1 = Math.cos(a1);
      const arch0 = Math.sin(u0 * PI);
      const arch1 = Math.sin(u1 * PI);
      for (let iy = 0; iy < segsY; iy++) {
        const v0 = iy / segsY, v1 = (iy + 1) / segsY;
        const r0 = 0.55 + v0 * 0.55;
        const r1 = 0.55 + v1 * 0.55;
        const h0 = (v0 - 0.5) * 1.15 * (0.35 + 0.65 * arch0);
        const h1 = (v1 - 0.5) * 1.15 * (0.35 + 0.65 * arch0);
        const h0b = (v0 - 0.5) * 1.15 * (0.35 + 0.65 * arch1);
        const h1b = (v1 - 0.5) * 1.15 * (0.35 + 0.65 * arch1);

        const p00 = [s0 * r0, h0, c0 * r0 - 0.65];
        const p10 = [s1 * r0, h0b, c1 * r0 - 0.65];
        const p11 = [s1 * r1, h1b, c1 * r1 - 0.65];
        const p01 = [s0 * r1, h1, c0 * r1 - 0.65];
        pushQuad(
          out,
          p00, [s0, 0.2, c0], [u0, v0],
          p10, [s1, 0.2, c1], [u1, v0],
          p11, [s1, 0.2, c1], [u1, v1],
          p01, [s0, 0.2, c0], [u0, v1]
        );
      }
    }
    return out;
  }

  // 4. Open vertical tapered cylinder for golden orchestral light shafts (Maestro R)
  function buildLightShaftData() {
    const out = [];
    const segs = 14;
    for (let i = 0; i < segs; i++) {
      const u0 = i / segs, u1 = (i + 1) / segs;
      const a0 = u0 * PI * 2, a1 = u1 * PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const rBot = 1.0, rTop = 0.45;
      pushQuad(
        out,
        [c0 * rBot, 0, s0 * rBot], [c0, 0, s0], [u0, 0],
        [c1 * rBot, 0, s1 * rBot], [c1, 0, s1], [u1, 0],
        [c1 * rTop, 1, s1 * rTop], [c1, 0, s1], [u1, 1],
        [c0 * rTop, 1, s0 * rTop], [c0, 0, s0], [u0, 1]
      );
    }
    return out;
  }

  // 5. Sculpted glass alchemical flask (lathe profile: rounded bulb + tapered neck + flared lip)
  function buildGlassFlaskData() {
    const out = [];
    const segs = 14;
    const prof = [
      // [r, y, v]
      [0.02, -0.26, 0.00],
      [0.18, -0.22, 0.14],
      [0.26, -0.08, 0.34],
      [0.24,  0.08, 0.54],
      [0.11,  0.20, 0.72],
      [0.08,  0.34, 0.88],
      [0.12,  0.39, 1.00],
    ];
    for (let ip = 0; ip < prof.length - 1; ip++) {
      const A = prof[ip], B = prof[ip + 1];
      for (let i = 0; i < segs; i++) {
        const u0 = i / segs, u1 = (i + 1) / segs;
        const a0 = u0 * PI * 2, a1 = u1 * PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        pushQuad(
          out,
          [c0 * A[0], A[1], s0 * A[0]], [c0, 0.25, s0], [u0, A[2]],
          [c1 * A[0], A[1], s1 * A[0]], [c1, 0.25, s1], [u1, A[2]],
          [c1 * B[0], B[1], s1 * B[0]], [c1, 0.25, s1], [u1, B[2]],
          [c0 * B[0], B[1], s0 * B[0]], [c0, 0.25, s0], [u0, B[2]]
        );
      }
    }
    return out;
  }

  class VFXMagicSystem {
    constructor(shaders) {
      this.shaders = shaders || null;
      this.quality = 'high';
      this.time = 0;
      this.drawCallsLastFrame = 0;
      this._meshes = null;

      this.rings = [];     // expanding shockwaves, pressure waves, healing pulses, ground ripples
      this.sonicArcs = []; // Maestro Q curved sonic wave crescents
      this.flasks = [];    // Sister Sulfur Q rotating glass flasks
      this.residues = [];  // ground chemical residue pools & wet reflections
      this.absorbs = [];   // Sister Sulfur E torso absorption pulses
      this.stormPulses = new Map(); // storm -> pulse intensity (0..1)
    }

    setQuality(level) {
      this.quality = String(level || 'high').toLowerCase();
    }

    reset() {
      this.rings.length = 0;
      this.sonicArcs.length = 0;
      this.flasks.length = 0;
      this.residues.length = 0;
      this.absorbs.length = 0;
      this.stormPulses.clear();
      this.drawCallsLastFrame = 0;
    }

    _ensureMeshes(gl) {
      if (this._meshes || !gl) return this._meshes;
      this._meshes = {
        disc: createStaticMesh(gl, buildDiscData()),
        dome: createStaticMesh(gl, buildHemisphereData()),
        sonicArc: createStaticMesh(gl, buildSonicArcData()),
        lightShaft: createStaticMesh(gl, buildLightShaftData()),
        flask: createStaticMesh(gl, buildGlassFlaskData()),
      };
      return this._meshes;
    }

    spawnShockwave(opts) {
      if (this.rings.length >= 24) this.rings.shift();
      this.rings.push({
        x: opts.x || 0,
        y: opts.y !== undefined ? opts.y : 0.06,
        z: opts.z || 0,
        r0: opts.r0 || 0.6,
        r1: opts.r1 || 6.0,
        colorA: opts.colorA || [1.0, 0.78, 0.28],
        colorB: opts.colorB || [0.55, 0.28, 0.92],
        alpha: opts.alpha !== undefined ? opts.alpha : 0.85,
        distort: opts.distort !== undefined ? opts.distort : 0.8,
        pitch: opts.pitch || 0,
        yaw: opts.yaw || 0,
        age: 0,
        maxAge: Math.max(0.12, opts.maxAge || 0.55),
      });
    }

    spawnSonicArc(opts) {
      if (this.sonicArcs.length >= 10) this.sonicArcs.shift();
      this.sonicArcs.push({
        x: opts.x || 0,
        y: opts.y || 1.1,
        z: opts.z || 0,
        dx: opts.dx || 0,
        dz: opts.dz || 1,
        yaw: opts.yaw || 0,
        speed: opts.speed || 28.0,
        scale0: opts.scale0 || 1.4,
        scale1: opts.scale1 || 4.8,
        height: opts.height || 1.35,
        age: 0,
        maxAge: Math.max(0.18, opts.maxAge || 0.68),
      });
    }

    spawnFlask(opts) {
      if (this.flasks.length >= 12) this.flasks.shift();
      this.flasks.push({
        x: opts.x || 0,
        y: opts.y || 1.3,
        z: opts.z || 0,
        vx: opts.vx || 0,
        vy: opts.vy || 2.8,
        vz: opts.vz || 18.0,
        yaw: opts.yaw || 0,
        spinX: 7.0 + Math.random() * 4.0,
        spinZ: 5.0 + Math.random() * 4.0,
        onImpact: opts.onImpact || null,
        impacted: false,
        age: 0,
        maxAge: Math.max(0.18, opts.maxAge || 0.58),
      });
    }

    spawnResidue(opts) {
      const cap = this.quality === 'low' ? 6 : 14;
      if (this.residues.length >= cap) this.residues.shift();
      this.residues.push({
        x: opts.x || 0,
        y: opts.y !== undefined ? opts.y : 0.04,
        z: opts.z || 0,
        radius: opts.radius || 2.2,
        colorA: opts.colorA || [0.18, 0.88, 0.54],
        colorB: opts.colorB || [0.04, 0.28, 0.18],
        alpha: opts.alpha !== undefined ? opts.alpha : 0.62,
        additive: !!opts.additive,
        age: 0,
        maxAge: Math.max(0.3, opts.maxAge || 3.4),
      });
    }

    spawnAbsorbPulse(x, y, z, colorA, colorB) {
      if (this.absorbs.length >= 6) this.absorbs.shift();
      this.absorbs.push({
        x, y, z,
        colorA: colorA || [0.42, 0.98, 0.84],
        colorB: colorB || [0.18, 0.72, 0.62],
        age: 0,
        maxAge: 0.62,
      });
    }

    triggerStormPulse(st) {
      if (st) this.stormPulses.set(st, 1.0);
    }

    update(dt, game) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      if (dt <= 0) return;
      this.time += dt;

      for (let i = this.rings.length - 1; i >= 0; i--) {
        this.rings[i].age += dt;
        if (this.rings[i].age >= this.rings[i].maxAge) this.rings.splice(i, 1);
      }
      for (let i = this.sonicArcs.length - 1; i >= 0; i--) {
        const sa = this.sonicArcs[i];
        sa.age += dt;
        sa.x += sa.dx * sa.speed * dt;
        sa.z += sa.dz * sa.speed * dt;
        if (sa.age >= sa.maxAge) this.sonicArcs.splice(i, 1);
      }
      for (let i = this.flasks.length - 1; i >= 0; i--) {
        const fl = this.flasks[i];
        fl.age += dt;
        fl.x += fl.vx * dt;
        fl.z += fl.vz * dt;
        fl.vy -= 11.5 * dt;
        fl.y += fl.vy * dt;
        if ((fl.y <= 0.16 || fl.age >= fl.maxAge) && !fl.impacted) {
          fl.impacted = true;
          fl.y = Math.max(0.14, fl.y);
          if (fl.onImpact) fl.onImpact(fl.x, fl.y, fl.z);
          this.flasks.splice(i, 1);
        }
      }
      for (let i = this.residues.length - 1; i >= 0; i--) {
        this.residues[i].age += dt;
        if (this.residues[i].age >= this.residues[i].maxAge) this.residues.splice(i, 1);
      }
      for (let i = this.absorbs.length - 1; i >= 0; i--) {
        const ab = this.absorbs[i];
        ab.age += dt;
        if (game && game.player) {
          ab.x = game.player.x;
          ab.y = game.player.y + 1.18;
          ab.z = game.player.z;
        }
        if (ab.age >= ab.maxAge) this.absorbs.splice(i, 1);
      }
      // Decay storm pulses & prune dead storms
      for (const [st, val] of this.stormPulses.entries()) {
        const next = Math.max(0, val - dt * 2.8);
        if (st.age >= st.maxAge) this.stormPulses.delete(st);
        else this.stormPulses.set(st, next);
      }
    }

    _drawMesh(gl, progInfo, mesh, modelMat, colA, colB, alpha, prog, pulse, mode) {
      if (!mesh || !mesh.vbo || alpha <= 0.008) return;
      const a = progInfo.a;
      const u = progInfo.u;
      COL_A[0] = colA[0]; COL_A[1] = colA[1]; COL_A[2] = colA[2];
      COL_B[0] = colB[0]; COL_B[1] = colB[1]; COL_B[2] = colB[2];
      PARAMS[0] = alpha;
      PARAMS[1] = prog;
      PARAMS[2] = pulse;
      PARAMS[3] = mode;

      gl.uniformMatrix4fv(u.model, false, modelMat);
      gl.uniform3fv(u.colorA, COL_A);
      gl.uniform3fv(u.colorB, COL_B);
      gl.uniform4fv(u.params, PARAMS);

      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
      gl.enableVertexAttribArray(a.pos);
      gl.vertexAttribPointer(a.pos, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(a.norm);
      gl.vertexAttribPointer(a.norm, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(a.uv);
      gl.vertexAttribPointer(a.uv, 2, gl.FLOAT, false, 32, 24);

      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      this.drawCallsLastFrame++;
    }

    render(r, game) {
      this.drawCallsLastFrame = 0;
      if (!r || !r.gl || !r.vpMat) return;
      if (!this.shaders || !this.shaders.init(r.gl)) return;

      const progInfo = this.shaders.programs.magic;
      if (!progInfo) return;
      const gl = r.gl;

      const storms = (game && game.storms) || [];
      const hasMarks = game && game.creeps && game.creeps.some(c => c.hp > 0 && c.markedTimer > 0);
      if (
        storms.length === 0 &&
        !hasMarks &&
        this.rings.length === 0 &&
        this.sonicArcs.length === 0 &&
        this.flasks.length === 0 &&
        this.residues.length === 0 &&
        this.absorbs.length === 0
      ) return;

      const meshes = this._ensureMeshes(gl);
      if (!meshes) return;

      const u = progInfo.u;
      gl.useProgram(progInfo.prog);
      gl.uniformMatrix4fv(u.vp, false, r.vpMat);
      gl.uniform3fv(u.camPos, r.camPos || [0, 4, 0]);
      gl.uniform1f(u.time, this.time);

      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);

      // 1. Alpha-blended ground chemical residue pools (Sulfur Q)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (let i = 0; i < this.residues.length; i++) {
        const res = this.residues[i];
        if (res.additive) continue;
        const t = res.age / res.maxAge;
        const fi = Math.min(1, res.age / 0.16);
        const fo = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1.0;
        const sc = res.radius * (0.72 + 0.28 * fi);
        CursedApple3D.mat4TRS(M4, [res.x, res.y, res.z], 0, i * 1.1, 0, [sc, 1, sc]);
        this._drawMesh(gl, progInfo, meshes.disc, M4, res.colorA, res.colorB, res.alpha * fi * fo, t, 0, 5.0);
      }

      // 2. Translucent Glass Flasks (Sister Sulfur Q)
      for (let i = 0; i < this.flasks.length; i++) {
        const fl = this.flasks[i];
        CursedApple3D.mat4TRS(M4, [fl.x, fl.y, fl.z], fl.age * fl.spinX, fl.yaw, fl.age * fl.spinZ, [1.25, 1.25, 1.25]);
        this._drawMesh(gl, progInfo, meshes.flask, M4, [0.24, 1.0, 0.66], [0.76, 0.94, 0.92], 0.92, 0, 0, 6.0);
      }

      // 3. Additive Energy Surfaces (Shockwaves, Sonic Waves, Wet Reflections, Storms, Marks)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      // Wet-pavement reflection glows (additive subtle pools modulated by renderer wetness)
      const wetBoost = r.wetness !== undefined ? Math.max(0.2, Math.min(1.0, r.wetness)) : 0.65;
      for (let i = 0; i < this.residues.length; i++) {
        const res = this.residues[i];
        if (!res.additive) continue;
        const t = res.age / res.maxAge;
        const env = Math.min(1, res.age / 0.1) * (1 - t * t);
        CursedApple3D.mat4TRS(M4, [res.x, res.y, res.z], 0, 0, 0, [res.radius, 1, res.radius]);
        this._drawMesh(gl, progInfo, meshes.disc, M4, res.colorA, res.colorB, res.alpha * env * wetBoost, t, 0, 5.0);
      }

      // Expanding shockwaves / pressure rings / healing pulses / water ripples
      for (let i = 0; i < this.rings.length; i++) {
        const rg = this.rings[i];
        const t = rg.age / rg.maxAge;
        const ease = 1 - (1 - t) * (1 - t);
        const rad = rg.r0 + (rg.r1 - rg.r0) * ease;
        const alpha = rg.alpha * Math.min(1, rg.age / 0.06) * (1 - t) * (1 - t * 0.4);
        CursedApple3D.mat4TRS(M4, [rg.x, rg.y, rg.z], rg.pitch, rg.yaw, 0, [rad, 1, rad]);
        this._drawMesh(gl, progInfo, meshes.disc, M4, rg.colorA, rg.colorB, alpha, t, rg.distort, 0.0);
      }

      // Maestro Q — Curved Expanding Golden Sonic Waves
      for (let i = 0; i < this.sonicArcs.length; i++) {
        const sa = this.sonicArcs[i];
        const t = sa.age / sa.maxAge;
        const ease = 1 - (1 - t) * (1 - t);
        const sc = sa.scale0 + (sa.scale1 - sa.scale0) * ease;
        const alpha = Math.min(1, sa.age / 0.05) * Math.max(0, 1 - t * t) * 0.92;
        CursedApple3D.mat4TRS(M4, [sa.x, sa.y, sa.z], 0, sa.yaw, 0, [sc, sa.height * (0.9 + 0.35 * t), sc]);
        this._drawMesh(gl, progInfo, meshes.sonicArc, M4, [1.0, 0.76, 0.24], [0.46, 0.22, 0.88], alpha, t, 0, 3.0);
      }

      // Sister Sulfur E — Torso Absorption Aura & Enemy Glowing Marks
      for (let i = 0; i < this.absorbs.length; i++) {
        const ab = this.absorbs[i];
        const t = ab.age / ab.maxAge;
        const rad = 0.75 + 0.95 * (1 - t);
        const alpha = Math.sin(t * PI) * 0.65;
        CursedApple3D.mat4TRS(M4, [ab.x, ab.y - 0.3, ab.z], 0, this.time * 2.5, 0, [rad, rad * 1.1, rad]);
        this._drawMesh(gl, progInfo, meshes.dome, M4, ab.colorA, ab.colorB, alpha, t, 0.6, 2.0);
      }

      if (hasMarks) {
        for (let i = 0; i < game.creeps.length; i++) {
          const c = game.creeps[i];
          if (c.hp <= 0 || !(c.markedTimer > 0)) continue;
          const pulse = 0.75 + 0.25 * Math.sin(this.time * 8 + c.id);
          // Subtle glowing ground seal + overhead alchemical ring
          CursedApple3D.mat4TRS(M4, [c.x, 0.06, c.z], 0, this.time * 2.2, 0, [1.05, 1, 1.05]);
          this._drawMesh(gl, progInfo, meshes.disc, M4, [0.36, 0.98, 0.82], [0.24, 0.72, 0.86], 0.58 * pulse, 0, 0.3, 0.0);
        }
      }

      // 4. Hero Ultimates (Maestro R & Sister Sulfur R)
      const shaftCount = this.quality === 'low' ? 3 : (this.quality === 'medium' ? 5 : 6);
      for (let i = 0; i < storms.length; i++) {
        const st = storms[i];
        const t = st.age / st.maxAge;
        const fadeIn = Math.min(1, st.age / 0.30);
        const fadeOut = t > 0.80 ? Math.max(0, 1 - (t - 0.80) / 0.20) : 1.0;
        const env = fadeIn * fadeOut;
        const pulse = this.stormPulses.get(st) || 0;

        if (st.kind === 'maestro_march') {
          // MAESTRO R — Large Intricate Occult Musical Circle + Vertical Golden Light Shafts
          const finalPulse = (t > 0.82 && t < 0.96) ? Math.sin(((t - 0.82) / 0.14) * PI) : 0;
          const rad = st.radius * (0.86 + 0.14 * fadeIn + 0.04 * finalPulse);
          CursedApple3D.mat4TRS(M4, [st.x, 0.05, st.z], 0, this.time * 0.22, 0, [rad, 1, rad]);
          this._drawMesh(
            gl, progInfo, meshes.disc, M4,
            [1.0, 0.78, 0.28], [0.54, 0.26, 0.94],
            env * (0.88 + 0.12 * finalPulse), t, Math.max(pulse, finalPulse), 1.0
          );

          // Golden vertical orchestral light shafts positioned around outer rim (never blocking crosshair!)
          for (let s = 0; s < shaftCount; s++) {
            const ang = (s / shaftCount) * PI * 2 + this.time * 0.26;
            const px = st.x + Math.cos(ang) * rad * 0.92;
            const pz = st.z + Math.sin(ang) * rad * 0.92;
            const shH = (6.8 + Math.sin(this.time * 4 + s * 1.7) * 1.4) * env;
            const shR = 0.42 + pulse * 0.16;
            CursedApple3D.mat4TRS(M4, [px, 0.04, pz], 0, ang, 0, [shR, shH, shR]);
            this._drawMesh(gl, progInfo, meshes.lightShaft, M4, [1.0, 0.80, 0.34], [0.58, 0.30, 0.95], env * 0.42, t, pulse, 4.0);
          }
        } else if (st.kind === 'sulfur_anesthesia') {
          // SISTER SULFUR R — Transparent Fresnel Alchemical Hemisphere Dome + Ground Boundary
          // Smooth expansion & collapse
          const collapse = t > 0.82 ? Math.max(0.15, 1 - (t - 0.82) / 0.18) : 1.0;
          const rad = st.radius * (0.35 + 0.65 * fadeIn) * collapse;
          const domeH = st.radius * (0.55 + 0.45 * fadeIn) * collapse;

          // Ground-aligned circular boundary ring
          CursedApple3D.mat4TRS(M4, [st.x, 0.05, st.z], 0, -this.time * 0.35, 0, [rad, 1, rad]);
          this._drawMesh(gl, progInfo, meshes.disc, M4, [0.30, 0.96, 0.78], [0.64, 0.46, 0.96], env * 0.82, t, pulse * 0.6, 0.0);

          // Transparent alchemical hemisphere (alpha blend so it never washes out enemies inside!)
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          CursedApple3D.mat4TRS(M4, [st.x, 0.02, st.z], 0, this.time * 0.18, 0, [rad, domeH, rad]);
          this._drawMesh(gl, progInfo, meshes.dome, M4, [0.24, 0.92, 0.78], [0.66, 0.46, 0.95], env * 0.85, t, pulse, 2.0);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        }
      }

      this.shaders.restoreState(r);
    }

    dispose(gl) {
      if (gl && this._meshes) {
        for (const k in this._meshes) {
          if (this._meshes[k] && this._meshes[k].vbo) {
            gl.deleteBuffer(this._meshes[k].vbo);
          }
        }
      }
      this._meshes = null;
    }
  }

  V.VFXMagicSystem = VFXMagicSystem;
})();
