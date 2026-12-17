// visuals/atmosphere/temporal-filter.js — Temporal Reprojection & History Clamping for Volumetric Fog
// Eliminates ray-marching dither noise by reprojecting previous-frame volumetric fog via prevVP
// with out-of-bounds rejection and 4-neighbor variance/min-max clamping to prevent ghosting.
(function () {
  'use strict';

  class AtmosphereTemporalFilter {
    constructor(renderer) {
      this.renderer = renderer;
      this.gl = renderer.gl;
      this.prevVP = new Float32Array(16);
      this.hasHistory = false;
      this.ping = 0;
      this.w = 0;
      this.h = 0;
      this.targets = [null, null];
      this.lastDrawCalls = 0;
      this.available = false;

      this._initGL();
    }

    _initGL() {
      const gl = this.gl;
      const DU = window.AtmosphereDepthUtils;
      if (!DU) return;

      const hf = gl.getExtension('OES_texture_half_float');
      const hfLin = gl.getExtension('OES_texture_half_float_linear');
      gl.getExtension('EXT_color_buffer_half_float');
      this.halfType = hf ? hf.HALF_FLOAT_OES : null;
      this.halfLinear = Boolean(hfLin);

      this.vbo = DU.createFullscreenQuad(gl);

      const fs = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        varying vec2 vUv;

        uniform sampler2D uCurrent;
        uniform sampler2D uHistory;
        uniform sampler2D uSceneDepth;
        uniform mat4 uInvVP;
        uniform mat4 uPrevVP;
        uniform vec2 uTexel;
        uniform float uBlendAlpha;
        uniform float uHasHistory;

        ${DU.GLSL_DEPTH_UTILS}

        void main() {
          vec4 curr = texture2D(uCurrent, vUv);
          if (uHasHistory < 0.5) {
            gl_FragColor = curr;
            return;
          }

          float depth01 = texture2D(uSceneDepth, vUv).r;
          vec3 wp = reconstructWorldPos(vUv, depth01, uInvVP);
          vec4 prevClip = uPrevVP * vec4(wp, 1.0);
          vec2 prevUv = (prevClip.xy / max(abs(prevClip.w), 0.0001)) * 0.5 + 0.5;

          // Reject history if outside screen or behind previous camera
          if (prevClip.w <= 0.05 || prevUv.x < 0.002 || prevUv.x > 0.998 || prevUv.y < 0.002 || prevUv.y > 0.998) {
            gl_FragColor = curr;
            return;
          }

          vec4 hist = texture2D(uHistory, prevUv);

          // 4-neighbor AABB clamping in current frame to suppress disocclusion ghosting
          vec4 n0 = texture2D(uCurrent, clamp(vUv + vec2( uTexel.x, 0.0), vec2(0.001), vec2(0.999)));
          vec4 n1 = texture2D(uCurrent, clamp(vUv + vec2(-uTexel.x, 0.0), vec2(0.001), vec2(0.999)));
          vec4 n2 = texture2D(uCurrent, clamp(vUv + vec2(0.0,  uTexel.y), vec2(0.001), vec2(0.999)));
          vec4 n3 = texture2D(uCurrent, clamp(vUv + vec2(0.0, -uTexel.y), vec2(0.001), vec2(0.999)));

          vec4 cMin = min(curr, min(min(n0, n1), min(n2, n3)));
          vec4 cMax = max(curr, max(max(n0, n1), max(n2, n3)));
          vec4 clampedHist = clamp(hist, cMin, cMax);

          gl_FragColor = mix(clampedHist, curr, uBlendAlpha);
        }
      `;

      const comp = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('TemporalFilter shader error:', gl.getShaderInfoLog(s));
          gl.deleteShader(s);
          return null;
        }
        return s;
      };
      const vs = comp(gl.VERTEX_SHADER, DU.GLSL_FS_TRI_VS);
      const fsh = comp(gl.FRAGMENT_SHADER, fs);
      if (!vs || !fsh) return;
      const p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, fsh);
      gl.bindAttribLocation(p, 0, 'aPos');
      gl.linkProgram(p);
      gl.deleteShader(vs);
      gl.deleteShader(fsh);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        gl.deleteProgram(p);
        return;
      }
      this.prog = p;
      this.u = {
        uCurrent: gl.getUniformLocation(p, 'uCurrent'),
        uHistory: gl.getUniformLocation(p, 'uHistory'),
        uSceneDepth: gl.getUniformLocation(p, 'uSceneDepth'),
        uInvVP: gl.getUniformLocation(p, 'uInvVP'),
        uPrevVP: gl.getUniformLocation(p, 'uPrevVP'),
        uTexel: gl.getUniformLocation(p, 'uTexel'),
        uBlendAlpha: gl.getUniformLocation(p, 'uBlendAlpha'),
        uHasHistory: gl.getUniformLocation(p, 'uHasHistory'),
      };
      this.available = true;
    }

    _freeTargets() {
      const gl = this.gl;
      for (let i = 0; i < 2; i++) {
        if (this.targets[i]) {
          gl.deleteFramebuffer(this.targets[i].fbo);
          gl.deleteTexture(this.targets[i].tex);
          this.targets[i] = null;
        }
      }
      this.hasHistory = false;
    }

    _ensureTargets(w, h) {
      if (this.targets[0] && this.w === w && this.h === h) return true;
      this._freeTargets();
      const gl = this.gl;
      const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);

      const allocPair = (type) => {
        const pair = [];
        for (let i = 0; i < 2; i++) {
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          const filt = (type === gl.UNSIGNED_BYTE || this.halfLinear) ? gl.LINEAR : gl.NEAREST;
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, type, null);
          const fbo = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            gl.deleteFramebuffer(fbo);
            gl.deleteTexture(tex);
            for (const x of pair) { gl.deleteFramebuffer(x.fbo); gl.deleteTexture(x.tex); }
            return null;
          }
          pair.push({ fbo, tex });
        }
        return pair;
      };

      const pair = (this.halfType ? allocPair(this.halfType) : null) || allocPair(gl.UNSIGNED_BYTE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
      if (!pair) return false;
      this.targets[0] = pair[0];
      this.targets[1] = pair[1];
      this.w = w;
      this.h = h;
      this.hasHistory = false;
      return true;
    }

    resetHistory() {
      this.hasHistory = false;
    }

    // Filter `currentTex` against previous history and return the stabilized texture
    filter(renderer, currentTex, depthTex, invVP, w, h, blendAlpha = 0.2) {
      this.lastDrawCalls = 0;
      if (!this.available || !currentTex || !depthTex) return currentTex;
      if (!this._ensureTargets(w, h)) return currentTex;

      const gl = this.gl;
      const writeIdx = this.ping;
      const readIdx = 1 - this.ping;
      const dst = this.targets[writeIdx];
      const hist = this.targets[readIdx];

      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);

      gl.useProgram(this.prog);
      const u = this.u;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, currentTex);
      gl.uniform1i(u.uCurrent, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, hist.tex);
      gl.uniform1i(u.uHistory, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, depthTex);
      gl.uniform1i(u.uSceneDepth, 2);

      gl.uniformMatrix4fv(u.uInvVP, false, invVP);
      gl.uniformMatrix4fv(u.uPrevVP, false, this.prevVP);
      gl.uniform2f(u.uTexel, 1.0 / Math.max(1, w), 1.0 / Math.max(1, h));
      gl.uniform1f(u.uBlendAlpha, blendAlpha);
      gl.uniform1f(u.uHasHistory, this.hasHistory ? 1.0 : 0.0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.lastDrawCalls = 1;

      // Save current VP as prevVP for next frame and flip ping-pong
      this.prevVP.set(renderer.vpMat);
      this.hasHistory = true;
      this.ping = readIdx;
      return dst.tex;
    }

    dispose() {
      const gl = this.gl;
      this._freeTargets();
      if (this.vbo) gl.deleteBuffer(this.vbo);
      if (this.prog) gl.deleteProgram(this.prog);
      this.vbo = this.prog = null;
      this.available = false;
    }
  }

  window.AtmosphereTemporalFilter = AtmosphereTemporalFilter;
})();
