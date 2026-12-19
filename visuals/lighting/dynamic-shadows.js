// visuals/lighting/dynamic-shadows.js — Phase 8.0A Real-Time Directional Shadow Mapping
// Drop-in upgrade for renderer.shadows supporting:
//   - GPU skeletal-skinned depth shadows for heroes & creeps (follows live animations without modifying skinned-hero.js)
//   - Buildings, avenue spawn halls, Blender landmarks, Guardian, cover, and intact destructible props
//   - Texel-snapped orthographic light frustum (eliminates shadow swimming/flickering)
//   - Quality-scaled resolution (512 / 1024 / 1536 / 2048), soft PCF radius, and distance fading
//   - Reused FBO & depth texture, zero per-frame allocations, clean GPU disposal, graceful fallback
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});

  const STATIC_VS = `
    precision highp float;
    attribute vec3 p;
    uniform mat4 vp, model;
    void main() {
      gl_Position = vp * model * vec4(p, 1.0);
    }
  `;

  const SKINNED_VS = `
    precision highp float;
    attribute vec3 aPos;
    attribute vec4 aJoints;
    attribute vec4 aWeights;
    uniform mat4 uVP;
    uniform mat4 uModel;
    uniform int uSkinned;
    uniform vec4 uJointRows[192];

    vec3 skinPoint(vec3 p, vec4 j, vec4 w) {
      int j0 = int(j.x) * 3;
      int j1 = int(j.y) * 3;
      int j2 = int(j.z) * 3;
      int j3 = int(j.w) * 3;
      vec4 p4 = vec4(p, 1.0);
      vec3 o = vec3(0.0);
      if (w.x > 0.0001) o += w.x * vec3(dot(uJointRows[j0], p4), dot(uJointRows[j0+1], p4), dot(uJointRows[j0+2], p4));
      if (w.y > 0.0001) o += w.y * vec3(dot(uJointRows[j1], p4), dot(uJointRows[j1+1], p4), dot(uJointRows[j1+2], p4));
      if (w.z > 0.0001) o += w.z * vec3(dot(uJointRows[j2], p4), dot(uJointRows[j2+1], p4), dot(uJointRows[j2+2], p4));
      if (w.w > 0.0001) o += w.w * vec3(dot(uJointRows[j3], p4), dot(uJointRows[j3+1], p4), dot(uJointRows[j3+2], p4));
      return o;
    }

    void main() {
      vec3 pos = (uSkinned > 0) ? skinPoint(aPos, aJoints, aWeights) : aPos;
      gl_Position = uVP * uModel * vec4(pos, 1.0);
    }
  `;

  const DEPTH_FS = `
    precision highp float;
    void main() {
      gl_FragColor = vec4(1.0);
    }
  `;

  function buildProgram(gl, vsSrc, fsSrc) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[DynamicShadows] Shader compile error:', gl.getShaderInfoLog(sh));
        }
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[DynamicShadows] Program link error:', gl.getProgramInfoLog(prog));
      }
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  class DynamicShadows {
    constructor(renderer, quality) {
      this.renderer = renderer;
      this.gl = renderer ? renderer.gl : null;
      this.meshes = renderer ? renderer.meshes : null;
      this.camPos = renderer ? renderer.camPos : [0, 4, 0];

      this.preset = V.resolveLightingQuality ? V.resolveLightingQuality(quality || 'high') : {
        name: 'high', shadowEnabled: true, shadowSize: 1536, shadowHalfExtent: 34,
        shadowCullDist: 68, shadowPcfRadius: 1.25, shadowSkinned: true, shadowProps: true,
        shadowLandmarks: true, shadowFadeStart: 46, shadowFadeEnd: 66, contactShadowAlpha: 0.42,
      };
      this.quality = this.preset.name;
      this.size = this.preset.shadowSize;
      this.enabled = true;
      this.available = false;

      // Pre-allocated matrices (zero per-frame heap allocations)
      this.matrix = new Float32Array(16);
      this.model = new Float32Array(16);
      this.shadowParams = new Float32Array([0, this.preset.shadowPcfRadius, this.preset.shadowFadeStart, this.preset.shadowFadeEnd]);

      this.program = null;
      this.skinProgram = null;
      this.depth = null;
      this.fb = null;
      this.drawCallsLastFrame = 0;
      this.skinnedCastersLastFrame = 0;

      if (this.gl) this._initGPU();
    }

    _initGPU() {
      const gl = this.gl;
      if (!gl || !gl.getExtension('WEBGL_depth_texture')) return;

      this.program = buildProgram(gl, STATIC_VS, DEPTH_FS);
      if (!this.program) return;
      this.pos = gl.getAttribLocation(this.program, 'p');
      this.vp = gl.getUniformLocation(this.program, 'vp');
      this.transform = gl.getUniformLocation(this.program, 'model');

      // Optional GPU-skinned shadow program (graceful fallback if unavailable)
      this.skinProgram = buildProgram(gl, SKINNED_VS, DEPTH_FS);
      if (this.skinProgram) {
        this._sa = {
          pos: gl.getAttribLocation(this.skinProgram, 'aPos'),
          joints: gl.getAttribLocation(this.skinProgram, 'aJoints'),
          weights: gl.getAttribLocation(this.skinProgram, 'aWeights'),
        };
        this._su = {
          vp: gl.getUniformLocation(this.skinProgram, 'uVP'),
          model: gl.getUniformLocation(this.skinProgram, 'uModel'),
          skinned: gl.getUniformLocation(this.skinProgram, 'uSkinned'),
          jointRows: gl.getUniformLocation(this.skinProgram, 'uJointRows'),
        };
      }

      this.depth = gl.createTexture();
      this.fb = gl.createFramebuffer();
      this._allocateDepthTexture(this.size);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
      this.available = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0);

      if (!this.available) {
        this.dispose();
      } else {
        this.shadowParams[0] = 1.0 / this.size;
      }
    }

    _allocateDepthTexture(size) {
      const gl = this.gl;
      if (!gl || !this.depth) return;
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.depth);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.activeTexture(gl.TEXTURE0);
    }

    setQuality(level) {
      const next = V.resolveLightingQuality ? V.resolveLightingQuality(level) : this.preset;
      if (next.name === this.quality) return;
      this.preset = next;
      this.quality = next.name;
      this.shadowParams[1] = next.shadowPcfRadius;
      this.shadowParams[2] = next.shadowFadeStart;
      this.shadowParams[3] = next.shadowFadeEnd;

      if (this.available && next.shadowSize !== this.size) {
        this.size = next.shadowSize;
        this._allocateDepthTexture(this.size);
        this.shadowParams[0] = 1.0 / this.size;
      } else {
        this.size = next.shadowSize;
      }
    }

    // ---- Static caster methods (compatible with MoonShadows / engine3d interface) ----
    drawBatchMesh(mesh, model) {
      if (!mesh || !mesh.vboPos || !mesh.ibo || !mesh.count) return;
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vboPos);
      gl.vertexAttribPointer(this.pos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
      gl.uniformMatrix4fv(this.transform, false, model || CursedApple3D.identity);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
      this.drawCallsLastFrame++;
    }

    drawTRS(name, pos, yaw, scale, color, type, pitch = 0, roll = 0) {
      if (type === 4 || (color && color[3] < 0.99)) return;
      const mesh = this.meshes && this.meshes[name];
      if (!mesh) return;
      CursedApple3D.mat4TRS(this.model, pos, pitch, yaw, roll, scale);
      this.drawBatchMesh(mesh, this.model);
    }

    drawShadow() {}
    drawBeam() {}

    // ---- GPU Skinned caster pass (follows live skeletal animations) ----
    _drawSkinnedEntry(entry, modelMat, jointRows) {
      if (!this.skinProgram || !entry || !entry.gpuPrims || entry.status !== 'ready') return false;
      const gl = this.gl;
      const a = this._sa;
      const u = this._su;

      gl.uniformMatrix4fv(u.model, false, modelMat);
      if (jointRows && u.jointRows) {
        gl.uniform4fv(u.jointRows, jointRows);
      }

      for (let i = 0; i < entry.gpuPrims.length; i++) {
        const gp = entry.gpuPrims[i];
        if (!gp || !gp.vboPos || !gp.drawCount) continue;
        const isSkinned = Boolean(gp.skinned && gp.vboJoints && gp.vboWeights && jointRows);
        gl.uniform1i(u.skinned, isSkinned ? 1 : 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboPos);
        gl.enableVertexAttribArray(a.pos);
        gl.vertexAttribPointer(a.pos, 3, gl.FLOAT, false, 0, 0);

        if (isSkinned && a.joints >= 0 && a.weights >= 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboJoints);
          gl.enableVertexAttribArray(a.joints);
          gl.vertexAttribPointer(a.joints, 4, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboWeights);
          gl.enableVertexAttribArray(a.weights);
          gl.vertexAttribPointer(a.weights, 4, gl.FLOAT, false, 0, 0);
        } else {
          if (a.joints >= 0) gl.disableVertexAttribArray(a.joints);
          if (a.weights >= 0) gl.disableVertexAttribArray(a.weights);
        }

        if (gp.ibo) {
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gp.ibo);
          gl.drawElements(gl.TRIANGLES, gp.drawCount, gp.idxType || gl.UNSIGNED_SHORT, 0);
        } else {
          gl.drawArrays(gl.TRIANGLES, 0, gp.drawCount);
        }
        this.drawCallsLastFrame++;
      }
      this.skinnedCastersLastFrame++;
      return true;
    }

    _buildModelForAsset(asset, x, y, z, yaw) {
      const s = asset.autoScale || 1.0;
      CursedApple3D.mat4TRS(this.model, [x, y, z], 0, yaw, 0, [s, s, s]);
      const m = this.model;
      const b = asset.bounds;
      if (b) {
        for (let k = 0; k < 3; k++) {
          m[12 + k] -= m[k] * b.centerX + m[4 + k] * b.minY + m[8 + k] * b.centerZ;
        }
      }
      return m;
    }

    _renderSkinnedCasters(game, centerZ, cullDist) {
      const sk = game.visuals && game.visuals.skinned;
      if (!sk || !this.skinProgram) return false;
      const gl = this.gl;
      const p = game.player;
      let drewHero = false;

      gl.useProgram(this.skinProgram);
      gl.uniformMatrix4fv(this._su.vp, false, this.matrix);

      // 1. Player hero skeletal shadow
      if (p && p.hp > 0) {
        const heroEntry = sk.heroes && sk.heroes[game.selectedHeroId];
        if (heroEntry && heroEntry.status === 'ready' && heroEntry.asset) {
          const jr = heroEntry.animator ? heroEntry.animator.jointRows : null;
          const m = this._buildModelForAsset(heroEntry.asset, p.x, p.y, p.z, p.yaw);
          drewHero = this._drawSkinnedEntry(heroEntry, m, jr);
        }
      }

      // 2. Live creeps skeletal shadows (distance-culled)
      if (game.creeps && sk.creeps) {
        for (let i = 0; i < game.creeps.length; i++) {
          const c = game.creeps[i];
          if (!c || c.hp <= 0) continue;
          if (Math.abs(c.z - centerZ) > cullDist) continue;
          const kind = c.kind || (c.team === 1 ? 'ally' : c.sharpshooter ? 'sniper' : 'enemy');
          const cEntry = sk.creeps[kind];
          if (!cEntry || cEntry.status !== 'ready' || !cEntry.asset) continue;
          const cyaw = c.yaw !== undefined ? c.yaw : (c.team === 1 ? 0 : Math.PI);
          const jr = cEntry.animator ? cEntry.animator.jointRows : null;
          const m = this._buildModelForAsset(cEntry.asset, c.x, c.y || 0, c.z, cyaw);
          this._drawSkinnedEntry(cEntry, m, jr);
        }
      }

      if (this._sa.joints >= 0) gl.disableVertexAttribArray(this._sa.joints);
      if (this._sa.weights >= 0) gl.disableVertexAttribArray(this._sa.weights);
      return drewHero;
    }

    _renderDestructibleProps(game, centerZ, cullDist) {
      const props = game.destruction && game.destruction.props && game.destruction.props.props;
      if (!props) return;
      for (let i = 0; i < props.length; i++) {
        const pr = props[i];
        if (!pr || pr.state === 'destroyed') continue;
        if (Math.abs(pr.z - centerZ) > cullDist) continue;
        const w = pr.w || pr.radius * 1.6 || 1.0;
        const h = pr.h || 1.1;
        const d = pr.d || pr.radius * 1.6 || 1.0;
        this.drawTRS('box', [pr.x, (pr.y || 0) + h * 0.5, pr.z], pr.yaw || 0, [w, h, d], [1, 1, 1, 1], 0);
      }
    }

    render(game) {
      this.drawCallsLastFrame = 0;
      this.skinnedCastersLastFrame = 0;
      if (!this.available || !this.enabled || !game || !game.renderer) return;

      const gl = this.gl;
      const r = game.renderer;
      const p = game.player;
      const pr = this.preset;
      this.camPos = r.camPos;

      // Sync quality automatically with atmosphere/postprocess preset
      const q = (game.atmosphere && game.atmosphere.quality) || (game.postProcess && game.postProcess.preset);
      if (q && q !== this.quality) this.setQuality(q);

      const z = p.z + Math.cos(p.yaw) * 9;
      const half = pr.shadowHalfExtent;
      const m = this.matrix;
      // Light direction matches engine3d.js Ldir = normalize(vec3(-0.31, 0.87, -0.39))
      CursedApple3D.mat4LookAt(m, [-31, 87, z - 39], [0, 0, z], [0, 1, 0]);
      for (let i = 0; i < 16; i += 4) {
        m[i]     /= half;
        m[i + 1] /= half;
        m[i + 2] /= -85;
      }
      m[14] -= Math.hypot(31, 87, 39) / 85;
      // Texel-snap light-space origin to prevent shimmering/crawling shadow edges
      for (const k of [12, 13]) {
        m[k] = Math.round(m[k] * this.size * 0.5) * 2.0 / this.size;
      }
      this.shadowParams[0] = 1.0 / this.size;

      const previous = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.viewport(0, 0, this.size, this.size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.35, 2.2);

      const cull = pr.shadowCullDist;
      try {
        // ---- Pass 1: Static geometry casters (buildings, avenue halls, landmarks, props, Guardian) ----
        gl.useProgram(this.program);
        gl.uniformMatrix4fv(this.vp, false, m);
        gl.enableVertexAttribArray(this.pos);

        const art = game.visuals;
        if (art && art.recs) {
          for (let i = 0; i < art.recs.length; i++) {
            const rec = art.recs[i];
            if (Math.abs(rec.pos[2] - z) < cull) {
              for (let j = 0; j < rec.mid.length; j++) this.drawBatchMesh(rec.mid[j]);
            }
          }
        }
        if (art && art.chunks) {
          for (let i = 0; i < art.chunks.length; i++) {
            const chunk = art.chunks[i];
            if (Math.abs(chunk.pos[2] - z) < cull + 4) {
              for (let j = 0; j < chunk.meshes.length; j++) this.drawBatchMesh(chunk.meshes[j]);
            }
          }
        }
        if (game.avenue && typeof game.avenue.render === 'function') {
          game.avenue.render(this);
        }
        if (pr.shadowLandmarks && game.landmarks && typeof game.landmarks.render === 'function') {
          game.landmarks.render(this);
        }
        if (game.coverCasters) {
          for (let i = 0; i < game.coverCasters.length; i++) {
            const obj = game.coverCasters[i];
            if (Math.abs((obj.z || 0) - z) < cull) obj.onDraw(this, obj, 'high');
          }
        }
        if (pr.shadowProps) {
          this._renderDestructibleProps(game, z, Math.min(cull, 46));
        }
        if (game.guardian && game.guardian.alive && Math.abs(game.guardian.z - z) < cull) {
          if (window.CityArt && window.CityArt.guardian) window.CityArt.guardian(this, game);
        }

        // ---- Pass 2: Animated Skeletal Heroes & Creeps ----
        let drewSkinned = false;
        if (pr.shadowSkinned && this.skinProgram) {
          drewSkinned = this._renderSkinnedCasters(game, z, Math.min(cull, 48));
        }
        // Fallback proxy shadow for Low quality or while GLB is still loading
        if (!drewSkinned && p && p.hp > 0) {
          gl.useProgram(this.program);
          gl.uniformMatrix4fv(this.vp, false, m);
          gl.enableVertexAttribArray(this.pos);
          this.drawTRS('cylinder', [p.x, p.y + 0.95, p.z], p.yaw, [0.75, 1.85, 0.75], [1, 1, 1, 1], 0);
        }
      } finally {
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.bindFramebuffer(gl.FRAMEBUFFER, previous);
        gl.viewport(0, 0, r.width, r.height);
        if (r.prog) gl.useProgram(r.prog);
        r.boundMesh = null;
      }
    }

    getStats() {
      return {
        quality: this.quality,
        available: this.available,
        enabled: this.enabled,
        size: this.size,
        drawCalls: this.drawCallsLastFrame,
        skinnedCasters: this.skinnedCastersLastFrame,
      };
    }

    dispose() {
      const gl = this.gl;
      if (!gl) return;
      if (this.depth) { gl.deleteTexture(this.depth); this.depth = null; }
      if (this.fb) { gl.deleteFramebuffer(this.fb); this.fb = null; }
      if (this.program) { gl.deleteProgram(this.program); this.program = null; }
      if (this.skinProgram) { gl.deleteProgram(this.skinProgram); this.skinProgram = null; }
      this.available = false;
    }
  }

  V.DynamicShadows = DynamicShadows;
})();
