// visuals/atmosphere/volumetric-fog.js — True Ray-Marched Volumetric Fog & Single-Scattering (WebGL 1)
// Features:
// - Reconstructs 3D world position from WEBGL_depth_texture via inverse View-Projection matrix
// - True Ray Marching along camera rays (6 / 12 / 24 steps compiled as specialized shaders)
// - Beer-Lambert Law optical depth & exponential transmittance integration
// - Height-based fog pooling in low Manhattan streets & under bridges
// - Wind-animated 3D procedural fBM density variation
// - Samples MoonShadows depth map for real 3D building/bridge shadow occlusion in fog
// - Single scattering from Moon (Henyey-Greenstein phase) + up to 8 dynamic point lights
// - Local Fog Volumes (up to 16 spherical & box volumes with smooth edge falloff)
// - Blue-Noise-like spatial-temporal dithering + Depth-Aware Bilateral Upsample
// - Linear HDR output (rgb = inScattering, a = transmittance) composited with (ONE, SRC_ALPHA)
(function () {
  'use strict';

  const STEP_COUNTS = [6, 12, 24];

  class AtmosphereVolumetricFog {
    constructor(renderer) {
      this.renderer = renderer;
      this.gl = renderer.gl;
      this.invVP = new Float32Array(16);
      this.frameIndex = 0;
      this.lastDrawCalls = 0;

      // Offscreen fog FBO (reused across frames, resized only when viewport or scale changes)
      this.fbo = null;
      this.tex = null;
      this.fboW = 0;
      this.fboH = 0;
      this.useHalfFloat = false;
      this.available = false;

      this._initGL();
    }

    _initGL() {
      const gl = this.gl;
      const DU = window.AtmosphereDepthUtils;
      const SC = window.AtmosphereScattering;
      if (!DU || !SC) return;

      const hf = gl.getExtension('OES_texture_half_float');
      const hfLin = gl.getExtension('OES_texture_half_float_linear');
      gl.getExtension('EXT_color_buffer_half_float');
      this.halfType = hf ? hf.HALF_FLOAT_OES : null;
      this.halfLinear = Boolean(hfLin);

      this.vbo = DU.createFullscreenQuad(gl);
      this.marchProgs = {};

      for (const steps of STEP_COUNTS) {
        const fs = `
          #ifdef GL_FRAGMENT_PRECISION_HIGH
          precision highp float;
          #else
          precision mediump float;
          #endif
          varying vec2 vUv;

          uniform sampler2D uSceneDepth;
          uniform sampler2D uMoonDepth;
          uniform mat4 uInvVP;
          uniform mat4 uLightVP;
          uniform float uHasMoonShadow;

          uniform vec3 uCamPos;
          uniform float uTime;
          uniform float uFrameIndex;
          uniform vec2 uWind;
          uniform vec2 uResolution;

          // Global fog parameters
          uniform float uBaseDensity;
          uniform float uHeightBase;
          uniform float uHeightFalloff;
          uniform float uNoiseScale;
          uniform float uNoiseStrength;
          uniform float uMaxRayDist;
          uniform float uAnisotropy;
          uniform float uScatterMult;
          uniform vec3 uFogAlbedo;
          uniform vec3 uMoonDir;
          uniform vec3 uMoonColor;
          uniform vec3 uAmbientFogCol;

          // Dynamic point lights (streetlamps, muzzle, abilities, boss, lightning)
          uniform vec4 uLightPos[8];
          uniform vec3 uLightCol[8];

          // Local Fog Volumes (up to 16: spheres & boxes)
          uniform int uVolCount;
          uniform vec4 uVolPosRad[16];
          uniform vec4 uVolColDens[16];
          uniform vec4 uVolBoxExt[16];

          ${DU.GLSL_DEPTH_UTILS}
          ${SC.GLSL_SCATTERING}

          float sampleMoonShadow(vec3 wp) {
            if (uHasMoonShadow < 0.5) return 1.0;
            vec3 q = (uLightVP * vec4(wp, 1.0)).xyz * 0.5 + 0.5;
            float edge = max(abs(q.x - 0.5), abs(q.y - 0.5));
            if (edge >= 0.49 || q.z <= 0.0 || q.z >= 1.0) return 1.0;
            float d = texture2D(uMoonDepth, q.xy).r;
            return mix(step(q.z - 0.0012, d), 1.0, smoothstep(0.40, 0.49, edge));
          }

          void main() {
            float depth01 = texture2D(uSceneDepth, vUv).r;
            vec3 worldPos = reconstructWorldPos(vUv, depth01, uInvVP);
            vec3 toWorld = worldPos - uCamPos;
            float sceneDist = length(toWorld);
            vec3 rayDir = toWorld / max(sceneDist, 0.0001);

            // Clamp ray distance & keep a clear near-camera zone so hero & close combat stay razor-sharp
            float startDist = 5.5;
            float marchDist = min(sceneDist, uMaxRayDist);
            if (marchDist <= startDist) {
              gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
              return;
            }
            float span = marchDist - startDist;
            float stepLen = span / float(${steps});
            float dither = blueNoiseDither(gl_FragCoord.xy, uFrameIndex);

            float moonCos = dot(rayDir, uMoonDir);
            float moonPhase = dualLobePhase(moonCos, uAnisotropy) * 4.2;

            vec3 inScatter = vec3(0.0);
            float transmittance = 1.0;
            vec3 windShift = vec3(uWind.x, 0.0, uWind.y) * uTime * 0.22;

            for (int i = 0; i < ${steps}; i++) {
              float tDist = startDist + (float(i) + dither) * stepLen;
              vec3 p = uCamPos + rayDir * tDist;

              // 1. Height-based exponential fog pooling in low street & under bridges
              float hAbove = max(0.0, p.y - uHeightBase);
              float heightFactor = exp(-hAbove * uHeightFalloff);

              // 2. Non-uniform 3D procedural noise animated by wind
              float n = fbm3D(p * uNoiseScale - windShift);
              float noiseMod = mix(1.0, 0.35 + n * 1.35, uNoiseStrength);
              float density = uBaseDensity * heightFactor * noiseMod;
              vec3 localAlbedo = uFogAlbedo;

              // 3. Local Fog Volumes (spherical & box SDFs with smooth borders)
              if (uVolCount > 0) {
                for (int v = 0; v < 16; v++) {
                  if (v >= uVolCount) break;
                  float vDens = uVolColDens[v].w;
                  if (vDens <= 0.001) continue;
                  vec3 dPos = p - uVolPosRad[v].xyz;
                  float rad = uVolPosRad[v].w;
                  float falloff = 0.0;
                  if (rad > 0.0) {
                    // Spherical volume
                    float rNorm = length(dPos) / rad;
                    falloff = 1.0 - smoothstep(0.35, 1.0, rNorm);
                  } else {
                    // Box volume
                    vec3 q = abs(dPos) / max(uVolBoxExt[v].xyz, vec3(0.1));
                    float boxDist = max(q.x, max(q.y, q.z));
                    falloff = 1.0 - smoothstep(0.45, 1.0, boxDist);
                  }
                  if (falloff > 0.001) {
                    float vNoise = 0.6 + 0.8 * noise3D(p * uVolBoxExt[v].w - windShift * 0.8);
                    float addD = vDens * falloff * vNoise;
                    localAlbedo = mix(localAlbedo, uVolColDens[v].rgb, clamp(addD / max(density + addD, 0.001), 0.0, 1.0));
                    density += addD;
                  }
                }
              }

              if (density > 0.0004) {
                // 4. Single-scattering lighting: shadow-occluded Moonlight + Ambient + Point Lights
                float moonVis = sampleMoonShadow(p);
                vec3 lightIn = uAmbientFogCol + uMoonColor * moonPhase * moonVis;

                for (int l = 0; l < 8; l++) {
                  float lRad = uLightPos[l].w;
                  if (lRad > 0.1) {
                    vec3 toL = uLightPos[l].xyz - p;
                    float d2 = dot(toL, toL);
                    float r2 = lRad * lRad;
                    if (d2 < r2) {
                      float d = sqrt(d2);
                      float att = 1.0 - d / lRad;
                      att = att * att;
                      float pCos = dot(rayDir, toL / max(d, 0.001));
                      float pPhase = dualLobePhase(pCos, 0.42) * 3.8;
                      lightIn += uLightCol[l] * att * pPhase;
                    }
                  }
                }

                // 5. Beer-Lambert analytical step integration (calibrated for linear HDR noir contrast)
                float sigma = density * 0.032;
                float stepT = exp(-sigma * stepLen);
                vec3 stepScatter = localAlbedo * lightIn * uScatterMult * 0.24 * (1.0 - stepT);
                inScatter += transmittance * stepScatter;
                transmittance *= stepT;
                if (transmittance < 0.45) break;
              }
            }

            // Preserve gameplay readability of enemies, buildings & silhouette
            transmittance = clamp(transmittance, 0.58, 1.0);
            gl_FragColor = vec4(inScatter, transmittance);
          }
        `;
        this.marchProgs[steps] = this._compile(DU.GLSL_FS_TRI_VS, fs);
      }

      // Depth-Aware Bilateral Upsample & Composite shader (blends onto linear HDR scene FBO)
      const upsampleFS = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        varying vec2 vUv;
        uniform sampler2D uFogTex;
        uniform sampler2D uSceneDepth;
        uniform vec2 uFogTexel;
        uniform float uNear;
        uniform float uFar;
        uniform bool uLinearScene;

        ${DU.GLSL_DEPTH_UTILS}

        void main() {
          float centerD = linearizeDepth(texture2D(uSceneDepth, vUv).r, uNear, uFar);
          vec4 acc = vec4(0.0);
          float wSum = 0.0;

          // 4-tap depth-aware bilateral upsample to eliminate halos around building silhouettes
          vec2 offs[4];
          offs[0] = vec2(-0.5, -0.5) * uFogTexel;
          offs[1] = vec2( 0.5, -0.5) * uFogTexel;
          offs[2] = vec2(-0.5,  0.5) * uFogTexel;
          offs[3] = vec2( 0.5,  0.5) * uFogTexel;

          for (int i = 0; i < 4; i++) {
            vec2 suv = clamp(vUv + offs[i], vec2(0.001), vec2(0.999));
            float sd = linearizeDepth(texture2D(uSceneDepth, suv).r, uNear, uFar);
            float w = exp(-abs(centerD - sd) * 0.22);
            acc += texture2D(uFogTex, suv) * w;
            wSum += w;
          }
          vec4 fog = wSum > 0.001 ? acc / wSum : texture2D(uFogTex, vUv);
          vec3 col = max(fog.rgb, vec3(0.0));
          if (!uLinearScene) col = pow(col, vec3(1.0 / 2.2));
          gl_FragColor = vec4(col, clamp(fog.a, 0.0, 1.0));
        }
      `;
      this.upsampleProg = this._compile(DU.GLSL_FS_TRI_VS, upsampleFS);
      this.available = Boolean(this.upsampleProg && this.marchProgs[12]);
    }

    _compile(vsSrc, fsSrc) {
      const gl = this.gl;
      const comp = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('VolumetricFog shader error:', gl.getShaderInfoLog(s));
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
        console.error('VolumetricFog link error:', gl.getProgramInfoLog(p));
        gl.deleteProgram(p);
        return null;
      }
      const u = {};
      const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(p, i);
        if (info) {
          const baseName = info.name.replace(/\[0\]$/, '');
          u[baseName] = gl.getUniformLocation(p, info.name);
        }
      }
      return { p, u };
    }

    _ensureFBO(w, h) {
      if (this.fbo && this.fboW === w && this.fboH === h) return true;
      const gl = this.gl;
      if (this.fbo) gl.deleteFramebuffer(this.fbo);
      if (this.tex) gl.deleteTexture(this.tex);
      this.fbo = null;
      this.tex = null;

      const tryAlloc = (type) => {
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
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          return { fbo, tex };
        }
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(tex);
        return null;
      };

      const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      let res = this.halfType ? tryAlloc(this.halfType) : null;
      if (res) {
        this.useHalfFloat = true;
      } else {
        res = tryAlloc(gl.UNSIGNED_BYTE);
        this.useHalfFloat = false;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
      if (!res) return false;
      this.fbo = res.fbo;
      this.tex = res.tex;
      this.fboW = w;
      this.fboH = h;
      return true;
    }

    // Step 1: Ray-march volumetric fog into offscreen half/quarter-res texture.
    // Returns the resulting texture handle (or null if skipped/unavailable).
    renderOffscreen(renderer, depthTex, opts) {
      this.lastDrawCalls = 0;
      if (!this.available || !depthTex || opts.steps <= 0) return null;

      const prog = this.marchProgs[opts.steps] || this.marchProgs[12];
      if (!prog) return null;

      const scale = opts.resScale || 0.5;
      const fw = Math.max(64, Math.floor(renderer.width * scale));
      const fh = Math.max(64, Math.floor(renderer.height * scale));
      if (!this._ensureFBO(fw, fh)) return null;

      if (!window.AtmosphereDepthUtils.mat4Invert(this.invVP, renderer.vpMat)) return null;

      const gl = this.gl;
      this.frameIndex = (this.frameIndex + 1) % 64;

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.viewport(0, 0, fw, fh);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);

      gl.useProgram(prog.p);
      const u = prog.u;

      // Bind scene depth on unit 0, moon shadow map on unit 1
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, depthTex);
      gl.uniform1i(u.uSceneDepth, 0);

      const shadows = renderer.shadows;
      const hasShadow = Boolean(shadows && shadows.available && shadows.enabled && shadows.depth);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, hasShadow ? shadows.depth : depthTex);
      gl.uniform1i(u.uMoonDepth, 1);
      gl.uniform1f(u.uHasMoonShadow, hasShadow ? 1.0 : 0.0);
      if (u.uLightVP && shadows) gl.uniformMatrix4fv(u.uLightVP, false, shadows.matrix);

      gl.uniformMatrix4fv(u.uInvVP, false, this.invVP);
      gl.uniform3fv(u.uCamPos, renderer.camPos);
      gl.uniform1f(u.uTime, opts.time);
      gl.uniform1f(u.uFrameIndex, this.frameIndex);
      gl.uniform2f(u.uWind, opts.windX, opts.windZ);
      gl.uniform2f(u.uResolution, fw, fh);

      gl.uniform1f(u.uBaseDensity, opts.baseDensity);
      gl.uniform1f(u.uHeightBase, opts.heightBase);
      gl.uniform1f(u.uHeightFalloff, opts.heightFalloff);
      gl.uniform1f(u.uNoiseScale, opts.noiseScale);
      gl.uniform1f(u.uNoiseStrength, opts.noiseStrength);
      gl.uniform1f(u.uMaxRayDist, opts.maxRayDist);
      gl.uniform1f(u.uAnisotropy, opts.anisotropy);
      gl.uniform1f(u.uScatterMult, opts.scatterMult);
      gl.uniform3fv(u.uFogAlbedo, opts.fogAlbedo);
      gl.uniform3fv(u.uMoonDir, opts.moonDir);
      gl.uniform3fv(u.uMoonColor, opts.moonColor);
      gl.uniform3fv(u.uAmbientFogCol, opts.ambientFogCol);

      gl.uniform4fv(u.uLightPos, renderer.pointLightsPos);
      gl.uniform3fv(u.uLightCol, renderer.pointLightsCol);

      const fv = opts.fogVolumes;
      const volCount = fv ? fv.activeUploadCount : 0;
      gl.uniform1i(u.uVolCount, volCount);
      if (volCount > 0) {
        gl.uniform4fv(u.uVolPosRad, fv.uPosRad);
        gl.uniform4fv(u.uVolColDens, fv.uColDens);
        gl.uniform4fv(u.uVolBoxExt, fv.uBoxExt);
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.lastDrawCalls++;

      return this.tex;
    }

    // Step 2: Depth-aware bilateral upsample & Beer-Lambert composite onto active color-only scene FBO
    compositeToScene(renderer, fogTex, depthTex, linearScene) {
      if (!this.upsampleProg || !fogTex || !depthTex) return;
      const gl = this.gl;
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      // C_out = inScattering * 1.0 + C_scene * transmittance (alpha channel)
      gl.blendFunc(gl.ONE, gl.SRC_ALPHA);

      gl.useProgram(this.upsampleProg.p);
      const u = this.upsampleProg.u;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fogTex);
      gl.uniform1i(u.uFogTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, depthTex);
      gl.uniform1i(u.uSceneDepth, 1);
      gl.uniform2f(u.uFogTexel, 1.0 / Math.max(1, this.fboW), 1.0 / Math.max(1, this.fboH));
      gl.uniform1f(u.uNear, 0.25);
      gl.uniform1f(u.uFar, 360.0);
      gl.uniform1i(u.uLinearScene, linearScene ? 1 : 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.lastDrawCalls++;

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    dispose() {
      const gl = this.gl;
      if (this.fbo) gl.deleteFramebuffer(this.fbo);
      if (this.tex) gl.deleteTexture(this.tex);
      if (this.vbo) gl.deleteBuffer(this.vbo);
      for (const k of Object.keys(this.marchProgs || {})) {
        if (this.marchProgs[k]) gl.deleteProgram(this.marchProgs[k].p);
      }
      if (this.upsampleProg) gl.deleteProgram(this.upsampleProg.p);
      this.fbo = this.tex = this.vbo = null;
      this.available = false;
    }
  }

  window.AtmosphereVolumetricFog = AtmosphereVolumetricFog;
})();
