// visuals/atmosphere/god-rays.js — Depth-Occluded Screen-Space Crepuscular God Rays (WebGL 1)
// Features:
// - Radial crepuscular ray marching against WEBGL_depth_texture so buildings, bridges & metal
//   gantries accurately block light shafts!
// - Supports primary emitter (Moon / Storm Flash) + secondary mystic emitter (Boss Core)
// - Blue Noise spatial-temporal dithering to eliminate radial stepping artifacts
// - Two compiled quality modes: simple (16 taps, Medium) and full (32 taps, High/Ultra)
// - Linear HDR additive composite onto sceneColorOnly (1 Draw Call, feeds HDR Bloom!)
(function () {
  'use strict';

  class AtmosphereGodRays {
    constructor(renderer) {
      this.renderer = renderer;
      this.gl = renderer.gl;
      this.frameIndex = 0;
      this.lastDrawCalls = 0;
      this.available = false;

      this._initGL();
    }

    _initGL() {
      const gl = this.gl;
      const DU = window.AtmosphereDepthUtils;
      const SC = window.AtmosphereScattering;
      if (!DU || !SC) return;

      this.vbo = DU.createFullscreenQuad(gl);
      this.progs = {};

      for (const taps of [16, 32]) {
        const fs = `
          #ifdef GL_FRAGMENT_PRECISION_HIGH
          precision highp float;
          #else
          precision mediump float;
          #endif
          varying vec2 vUv;

          uniform sampler2D uSceneDepth;
          uniform vec2 uMoonUv;
          uniform float uMoonWeight;
          uniform vec3 uMoonRayColor;

          uniform vec2 uMysticUv;
          uniform float uMysticWeight;
          uniform vec3 uMysticRayColor;

          uniform float uDensity;
          uniform float uDecay;
          uniform float uFrameIndex;
          uniform bool uLinearScene;

          ${SC.GLSL_SCATTERING}

          float traceRadial(vec2 uv, vec2 lightUv, float density, float decay, float dither, float depthThreshold) {
            vec2 delta = (uv - lightUv) * (density / float(${taps}));
            // Clamp max step so rays stay coherent when light is far off-screen
            float maxStep = 0.032;
            float dLen = length(delta);
            if (dLen > maxStep) delta *= (maxStep / dLen);

            vec2 sampleUv = uv - delta * dither;
            float illum = 1.0;
            float acc = 0.0;
            for (int i = 0; i < ${taps}; i++) {
              sampleUv -= delta;
              if (sampleUv.x >= 0.0 && sampleUv.x <= 1.0 && sampleUv.y >= 0.0 && sampleUv.y <= 1.0) {
                float d = texture2D(uSceneDepth, sampleUv).r;
                float openSky = step(depthThreshold, d);
                acc += openSky * illum;
              }
              illum *= decay;
            }
            return acc / float(${taps});
          }

          void main() {
            float dither = blueNoiseDither(gl_FragCoord.xy, uFrameIndex);
            vec3 rays = vec3(0.0);

            if (uMoonWeight > 0.005) {
              float distToMoon = length((vUv - uMoonUv) * vec2(1.6, 1.0));
              float radialMask = exp(-distToMoon * 1.45);
              if (radialMask > 0.01) {
                float r = traceRadial(vUv, uMoonUv, uDensity, uDecay, dither, 0.9965);
                rays += uMoonRayColor * r * radialMask * uMoonWeight;
              }
            }

            if (uMysticWeight > 0.005) {
              float distToM = length((vUv - uMysticUv) * vec2(1.6, 1.0));
              float mMask = exp(-distToM * 2.4);
              if (mMask > 0.01) {
                float r2 = traceRadial(vUv, uMysticUv, uDensity * 0.75, 0.94, dither, 0.985);
                rays += uMysticRayColor * r2 * mMask * uMysticWeight;
              }
            }

            if (max(rays.r, max(rays.g, rays.b)) < 0.002) discard;
            if (!uLinearScene) rays = pow(max(rays, vec3(0.0)), vec3(1.0 / 2.2));
            gl_FragColor = vec4(rays, 1.0);
          }
        `;
        this.progs[taps] = this._compile(DU.GLSL_FS_TRI_VS, fs);
      }
      this.available = Boolean(this.progs[16] && this.progs[32]);
    }

    _compile(vsSrc, fsSrc) {
      const gl = this.gl;
      const comp = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('GodRays shader error:', gl.getShaderInfoLog(s));
          gl.deleteShader(s);
          return null;
        }
        return s;
      };
      const vs = comp(gl.VERTEX_SHADER, vsSrc);
      const fs = comp(gl.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) return null;
      const p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.bindAttribLocation(p, 0, 'aPos');
      gl.linkProgram(p);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        gl.deleteProgram(p);
        return null;
      }
      const u = {};
      const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(p, i);
        if (info) u[info.name] = gl.getUniformLocation(p, info.name);
      }
      return { p, u };
    }

    _projectToUv(renderer, wx, wy, wz) {
      const m = renderer.vpMat;
      const cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
      const cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
      const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
      if (cw <= 0.2) return null;
      const u = (cx / cw) * 0.5 + 0.5;
      const v = (cy / cw) * 0.5 + 0.5;
      if (u < -0.6 || u > 1.6 || v < -0.6 || v > 1.6) return null;
      return [u, v];
    }

    // Render directly onto active color-only scene FBO with additive blending (1 Draw Call)
    render(renderer, depthTex, opts, linearScene) {
      this.lastDrawCalls = 0;
      if (!this.available || !depthTex || opts.mode === 'off') return;

      const taps = opts.mode === 'full' ? 32 : 16;
      const prog = this.progs[taps];
      if (!prog) return;

      const moonPos = opts.moonWorldPos || [-28, 52, 145];
      const moonUv = this._projectToUv(renderer, moonPos[0], moonPos[1], moonPos[2]);
      const moonWeight = moonUv ? opts.moonWeight : 0;

      let mysticUv = null;
      let mysticWeight = 0;
      if (opts.mysticWorldPos && opts.mysticWeight > 0.01) {
        mysticUv = this._projectToUv(renderer, opts.mysticWorldPos[0], opts.mysticWorldPos[1], opts.mysticWorldPos[2]);
        if (mysticUv) mysticWeight = opts.mysticWeight;
      }

      if (moonWeight <= 0.005 && mysticWeight <= 0.005) return;

      const gl = this.gl;
      this.frameIndex = (this.frameIndex + 1) % 64;

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      gl.useProgram(prog.p);
      const u = prog.u;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, depthTex);
      gl.uniform1i(u.uSceneDepth, 0);

      gl.uniform2f(u.uMoonUv, moonUv ? moonUv[0] : 0.5, moonUv ? moonUv[1] : 0.5);
      gl.uniform1f(u.uMoonWeight, moonWeight);
      gl.uniform3fv(u.uMoonRayColor, opts.moonRayColor);

      gl.uniform2f(u.uMysticUv, mysticUv ? mysticUv[0] : 0.5, mysticUv ? mysticUv[1] : 0.5);
      gl.uniform1f(u.uMysticWeight, mysticWeight);
      gl.uniform3fv(u.uMysticRayColor, opts.mysticRayColor);

      gl.uniform1f(u.uDensity, opts.density || 0.88);
      gl.uniform1f(u.uDecay, opts.decay || 0.955);
      gl.uniform1f(u.uFrameIndex, this.frameIndex);
      gl.uniform1i(u.uLinearScene, linearScene ? 1 : 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.lastDrawCalls = 1;

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    dispose() {
      const gl = this.gl;
      if (this.vbo) gl.deleteBuffer(this.vbo);
      for (const k of Object.keys(this.progs || {})) {
        if (this.progs[k]) gl.deleteProgram(this.progs[k].p);
      }
      this.vbo = null;
      this.available = false;
    }
  }

  window.AtmosphereGodRays = AtmosphereGodRays;
})();
