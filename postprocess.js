// postprocess.js — Zero-Dependency Post-Processing for CursedApple3D (WebGL1)
// Fixed: scissor test, color writemask, framebuffer binding, texture unit 0/1 binding,
// current program (always restored, including null), full vertex attrib restore
// (buffer + pointer, -1 guard, no duplicates), pixel store (FLIP_Y / PREMULTIPLY_ALPHA
// / COLORSPACE), grain via gl_FragCoord, active texture forced in createTexture
// (saved/restored), program/shader cleanup in dispose, aspect preservation,
// FBO completeness check, context loss handling, resize safety (initialized flag).
//
// IMPORTANT: This class is designed for the "game renders directly to canvas" pipeline.
// It reads the canvas via texSubImage2D. If the game renders into its own offscreen FBO
// and blits to screen later, the canvas may contain stale/empty data at read time —
// the post-effect would be applied to the wrong image. In that case sample the game's
// color texture instead of the canvas (different integration).
//
// Requires preserveDrawingBuffer: true on the context created by the game.

class CursedApplePostProcess {
  constructor(sourceCanvas, gl, options = {}) {
    this.srcCanvas = sourceCanvas;
    this.gl = gl;
    if (!this.gl) throw new Error('No WebGL context');

    this.width = sourceCanvas.width;
    this.height = sourceCanvas.height;
    this._customAspect = options.aspect !== undefined;

    this.params = {
      bloomStrength: options.bloomStrength ?? 0.85,
      bloomThreshold: options.bloomThreshold ?? 0.72,
      bloomRadius: options.bloomRadius ?? 2.5,
      exposure: options.exposure ?? 1.0,
      vignette: options.vignette ?? 0.35,
      chroma: options.chroma ?? 0.0018,
      grain: options.grain ?? 0.025,
      enabled: options.enabled ?? true,
      aspect: options.aspect ?? this.width / this.height,
    };

    this.initialized = false;
    this.contextLost = false;
    this.fboA = null;
    this.fboB = null;
    this.textureSrc = null;
    this.textureA = null;
    this.textureB = null;
    this.srcUploaded = false;

    this._attribsToRestore = [];
    this._attribLocsSaved = new Set();

    this._onContextLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.initialized = false;
    };
    this._onContextRestored = () => {
      this.contextLost = false;
      this.srcUploaded = false;
      try {
        this.init();
      } catch (e) {
        this.dispose();
        throw e;
      }
    };

    this.srcCanvas.addEventListener('webglcontextlost', this._onContextLost, false);
    this.srcCanvas.addEventListener('webglcontextrestored', this._onContextRestored, false);

    try {
      this.init();
    } catch (e) {
      this.dispose();
      throw e;
    }
  }

  init() {
    const gl = this.gl;
    const prevActiveTex = gl.getParameter(gl.ACTIVE_TEXTURE);
    const prevArrayBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);

    gl.activeTexture(gl.TEXTURE0);
    this.quadVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1, -1,  1, -1, -1,  1,
        -1,  1,  1, -1,  1,  1,
      ]),
      gl.STATIC_DRAW
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, prevArrayBuffer);

    const bw = Math.max(1, Math.floor(this.width / 2));
    const bh = Math.max(1, Math.floor(this.height / 2));
    this.textureSrc = this.createTexture(this.width, this.height);
    this.textureA = this.createTexture(bw, bh);
    this.textureB = this.createTexture(bw, bh);
    this.fboA = this.createFBO(this.textureA);
    this.fboB = this.createFBO(this.textureB);

    this.progBright = this.createProgram(this.vertexShader(), this.fragmentBrightPass());
    this.progBlur = this.createProgram(this.vertexShader(), this.fragmentBlur());
    this.progComposite = this.createProgram(this.vertexShader(), this.fragmentComposite());

    this.locsBright = {
      aPos: gl.getAttribLocation(this.progBright, 'aPos'),
      uSrc: gl.getUniformLocation(this.progBright, 'uSrc'),
      uThreshold: gl.getUniformLocation(this.progBright, 'uThreshold'),
    };
    this.locsBlur = {
      aPos: gl.getAttribLocation(this.progBlur, 'aPos'),
      uSrc: gl.getUniformLocation(this.progBlur, 'uSrc'),
      uDir: gl.getUniformLocation(this.progBlur, 'uDir'),
      uRadius: gl.getUniformLocation(this.progBlur, 'uRadius'),
      uTexel: gl.getUniformLocation(this.progBlur, 'uTexel'),
    };
    this.locsComposite = {
      aPos: gl.getAttribLocation(this.progComposite, 'aPos'),
      uScene: gl.getUniformLocation(this.progComposite, 'uScene'),
      uBloom: gl.getUniformLocation(this.progComposite, 'uBloom'),
      uBloomStrength: gl.getUniformLocation(this.progComposite, 'uBloomStrength'),
      uExposure: gl.getUniformLocation(this.progComposite, 'uExposure'),
      uVignette: gl.getUniformLocation(this.progComposite, 'uVignette'),
      uChroma: gl.getUniformLocation(this.progComposite, 'uChroma'),
      uGrain: gl.getUniformLocation(this.progComposite, 'uGrain'),
      uTime: gl.getUniformLocation(this.progComposite, 'uTime'),
      uAspect: gl.getUniformLocation(this.progComposite, 'uAspect'),
    };

    this.initialized = true;
    gl.activeTexture(prevActiveTex);
  }

  vertexShader() {
    return `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;
  }

  fragmentBrightPass() {
    return `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      varying vec2 vUv;
      uniform sampler2D uSrc;
      uniform float uThreshold;
      void main() {
        vec3 c = texture2D(uSrc, vUv).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float w = smoothstep(uThreshold, uThreshold + 0.25, lum);
        gl_FragColor = vec4(c * w, 1.0);
      }
    `;
  }

  fragmentBlur() {
    return `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      varying vec2 vUv;
      uniform sampler2D uSrc;
      uniform vec2 uDir;
      uniform float uRadius;
      uniform vec2 uTexel;
      void main() {
        vec3 sum = texture2D(uSrc, vUv).rgb * 0.227027;
        sum += texture2D(uSrc, vUv + uDir * uTexel * uRadius * 1.384615).rgb * 0.316216;
        sum += texture2D(uSrc, vUv - uDir * uTexel * uRadius * 1.384615).rgb * 0.316216;
        sum += texture2D(uSrc, vUv + uDir * uTexel * uRadius * 3.230769).rgb * 0.070270;
        sum += texture2D(uSrc, vUv - uDir * uTexel * uRadius * 3.230769).rgb * 0.070270;
        gl_FragColor = vec4(sum, 1.0);
      }
    `;
  }

  fragmentComposite() {
    return `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      varying vec2 vUv;
      uniform sampler2D uScene;
      uniform sampler2D uBloom;
      uniform float uBloomStrength;
      uniform float uExposure;
      uniform float uVignette;
      uniform float uChroma;
      uniform float uGrain;
      uniform float uTime;
      uniform float uAspect;

      vec3 acesToneMapping(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec2 uv = vUv;
        vec2 dir = uv - 0.5;
        dir.x *= uAspect;
        float dist = length(dir);
        vec2 ca = dir * uChroma * dist;

        float r = texture2D(uScene, uv + ca).r;
        float g = texture2D(uScene, uv).g;
        float b = texture2D(uScene, uv - ca).b;
        vec3 sceneCol = vec3(r, g, b);
        vec3 bloomCol = texture2D(uBloom, uv).rgb;

        vec3 col = sceneCol + bloomCol * uBloomStrength;
        col *= uExposure;
        col = acesToneMapping(col);

        float vig = 1.0 - smoothstep(0.25, 1.0, dist * 1.6);
        col *= mix(1.0, vig, uVignette);

        // Pixel-space grain: stable, mediump-safe, resolution-independent scale
        float t = mod(uTime, 100.0);
        float n = hash(gl_FragCoord.xy + t * 1.7) - 0.5;
        col += n * uGrain;

        gl_FragColor = vec4(col, 1.0);
      }
    `;
  }

  createTexture(w, h) {
    const gl = this.gl;
    const prevActive = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    const prevBinding = gl.getParameter(gl.TEXTURE_BINDING_2D);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindTexture(gl.TEXTURE_2D, prevBinding);
    gl.activeTexture(prevActive);
    return tex;
  }

  createFBO(tex) {
    const gl = this.gl;
    const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      console.warn('PostProcess FBO incomplete:', status);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
    return fbo;
  }

  createProgram(vsSrc, fsSrc) {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('PostProcess shader error:', gl.getShaderInfoLog(s));
      }
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('PostProcess link error:', gl.getProgramInfoLog(prog));
    }
    return prog;
  }

  resize(w, h) {
    if (!this.initialized || this.contextLost) return;
    if (this.width === w && this.height === h) return;

    this.initialized = false;
    this.width = w;
    this.height = h;
    if (!this._customAspect) this.params.aspect = w / h;

    const gl = this.gl;
    gl.deleteTexture(this.textureSrc);
    gl.deleteTexture(this.textureA);
    gl.deleteTexture(this.textureB);
    gl.deleteFramebuffer(this.fboA);
    gl.deleteFramebuffer(this.fboB);

    const bw = Math.max(1, Math.floor(w / 2));
    const bh = Math.max(1, Math.floor(h / 2));
    this.textureSrc = this.createTexture(w, h);
    this.textureA = this.createTexture(bw, bh);
    this.textureB = this.createTexture(bw, bh);
    this.fboA = this.createFBO(this.textureA);
    this.fboB = this.createFBO(this.textureB);
    this.srcUploaded = false;
    this.initialized = true;
  }

  render(timeSec = 0) {
    if (!this.initialized || this.contextLost || !this.params.enabled) return;
    const gl = this.gl;

    // Resize guard before saving state.
    if (this.srcCanvas.width !== this.width || this.srcCanvas.height !== this.height) {
      this.resize(this.srcCanvas.width, this.srcCanvas.height);
      if (!this.initialized) return;
    }

    try {
      // Save state
      const prevDepth = gl.isEnabled(gl.DEPTH_TEST);
      const prevBlend = gl.isEnabled(gl.BLEND);
      const prevCull = gl.isEnabled(gl.CULL_FACE);
      const prevStencil = gl.isEnabled(gl.STENCIL_TEST);
      const prevScissor = gl.isEnabled(gl.SCISSOR_TEST);
      const prevScissorBox = gl.getParameter(gl.SCISSOR_BOX);
      const prevColorMask = gl.getParameter(gl.COLOR_WRITEMASK);
      const prevViewport = gl.getParameter(gl.VIEWPORT);
      const prevActiveTex = gl.getParameter(gl.ACTIVE_TEXTURE);
      const prevArrayBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      const prevFramebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      const prevProgram = gl.getParameter(gl.CURRENT_PROGRAM);
      const prevFlipY = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
      const prevPremultiply = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
      const prevColorspace = gl.getParameter(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL);

      // Snapshot per-unit texture bindings (units 0 and 1)
      gl.activeTexture(gl.TEXTURE0);
      const prevTexUnit0 = gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.activeTexture(gl.TEXTURE1);
      const prevTexUnit1 = gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.activeTexture(prevActiveTex);

      // Reset state
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.SCISSOR_TEST);

      // 1. Upload source canvas into textureSrc (flip Y to match quad UV)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textureSrc);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      if (!this.srcUploaded) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.srcCanvas);
        this.srcUploaded = true;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.srcCanvas);
      }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, prevFlipY);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, prevPremultiply);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, prevColorspace);

      const bw = Math.max(1, Math.floor(this.width / 2));
      const bh = Math.max(1, Math.floor(this.height / 2));

      // 2. Bright pass -> textureA
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA);
      gl.viewport(0, 0, bw, bh);
      gl.useProgram(this.progBright);
      this.bindQuad(this.locsBright.aPos);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textureSrc);
      gl.uniform1i(this.locsBright.uSrc, 0);
      gl.uniform1f(this.locsBright.uThreshold, this.params.bloomThreshold);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // 3. Blur horizontal: textureA -> textureB
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB);
      gl.useProgram(this.progBlur);
      this.bindQuad(this.locsBlur.aPos);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textureA);
      gl.uniform1i(this.locsBlur.uSrc, 0);
      gl.uniform2f(this.locsBlur.uDir, 1, 0);
      gl.uniform1f(this.locsBlur.uRadius, this.params.bloomRadius);
      gl.uniform2f(this.locsBlur.uTexel, 1.0 / bw, 1.0 / bh);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // 4. Blur vertical: textureB -> textureA
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA);
      gl.useProgram(this.progBlur);
      this.bindQuad(this.locsBlur.aPos);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textureB);
      gl.uniform1i(this.locsBlur.uSrc, 0);
      gl.uniform2f(this.locsBlur.uDir, 0, 1);
      gl.uniform1f(this.locsBlur.uRadius, this.params.bloomRadius);
      gl.uniform2f(this.locsBlur.uTexel, 1.0 / bw, 1.0 / bh);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // 5. Composite -> current framebuffer (usually null = screen)
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFramebuffer);
      gl.viewport(0, 0, this.width, this.height);
      gl.useProgram(this.progComposite);
      this.bindQuad(this.locsComposite.aPos);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textureSrc);
      gl.uniform1i(this.locsComposite.uScene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.textureA);
      gl.uniform1i(this.locsComposite.uBloom, 1);
      gl.uniform1f(this.locsComposite.uBloomStrength, this.params.bloomStrength);
      gl.uniform1f(this.locsComposite.uExposure, this.params.exposure);
      gl.uniform1f(this.locsComposite.uVignette, this.params.vignette);
      gl.uniform1f(this.locsComposite.uChroma, this.params.chroma);
      gl.uniform1f(this.locsComposite.uGrain, this.params.grain);
      gl.uniform1f(this.locsComposite.uTime, timeSec);
      gl.uniform1f(this.locsComposite.uAspect, this.params.aspect);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Restore texture units
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, prevTexUnit0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, prevTexUnit1);
      gl.activeTexture(prevActiveTex);

      // Restore misc state
      gl.useProgram(prevProgram); // null is valid and detaches the program
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFramebuffer);
      gl.viewport(prevViewport[0], prevViewport[1], prevViewport[2], prevViewport[3]);
      gl.bindBuffer(gl.ARRAY_BUFFER, prevArrayBuffer);
      if (prevDepth) gl.enable(gl.DEPTH_TEST);
      if (prevBlend) gl.enable(gl.BLEND);
      if (prevCull) gl.enable(gl.CULL_FACE);
      if (prevStencil) gl.enable(gl.STENCIL_TEST);
      if (prevScissor) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(prevScissorBox[0], prevScissorBox[1], prevScissorBox[2], prevScissorBox[3]);
      }
      gl.colorMask(prevColorMask[0], prevColorMask[1], prevColorMask[2], prevColorMask[3]);

      // Restore vertex attribs we enabled (buffer binding + pointer + enabled flag)
      for (const rec of this._attribsToRestore) {
        if (rec.prevBuffer !== null) {
          gl.bindBuffer(gl.ARRAY_BUFFER, rec.prevBuffer);
          gl.vertexAttribPointer(
            rec.loc,
            rec.prevSize,
            rec.prevType,
            rec.prevNormalized,
            rec.prevStride,
            rec.prevOffset
          );
        }
        if (!rec.prevEnabled) gl.disableVertexAttribArray(rec.loc);
        else gl.enableVertexAttribArray(rec.loc);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, prevArrayBuffer);
    } finally {
      // Always clear per-frame tracking, even if an exception was thrown
      this._attribsToRestore.length = 0;
      this._attribLocsSaved.clear();
    }
  }

  bindQuad(aPosLoc) {
    const gl = this.gl;
    if (aPosLoc === -1) return; // program not linked — nothing to bind

    // Save attribute state only once per loc per frame
    if (!this._attribLocsSaved.has(aPosLoc)) {
      this._attribLocsSaved.add(aPosLoc);
      const enabled = gl.getVertexAttrib(aPosLoc, gl.VERTEX_ATTRIB_ARRAY_ENABLED);
      if (enabled) {
        this._attribsToRestore.push({
          loc: aPosLoc,
          prevEnabled: true,
          prevBuffer: gl.getVertexAttrib(aPosLoc, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING),
          prevSize: gl.getVertexAttrib(aPosLoc, gl.VERTEX_ATTRIB_ARRAY_SIZE),
          prevType: gl.getVertexAttrib(aPosLoc, gl.VERTEX_ATTRIB_ARRAY_TYPE),
          prevNormalized: gl.getVertexAttrib(aPosLoc, gl.VERTEX_ATTRIB_ARRAY_NORMALIZED),
          prevStride: gl.getVertexAttrib(aPosLoc, gl.VERTEX_ATTRIB_ARRAY_STRIDE),
          prevOffset: gl.getVertexAttribOffset(aPosLoc, gl.VERTEX_ATTRIB_ARRAY_POINTER),
        });
      } else {
        this._attribsToRestore.push({
          loc: aPosLoc,
          prevEnabled: false,
          prevBuffer: null,
          prevSize: 4,
          prevType: gl.FLOAT,
          prevNormalized: false,
          prevStride: 0,
          prevOffset: 0,
        });
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.enableVertexAttribArray(aPosLoc);
    gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);
  }

  dispose() {
    this.srcCanvas.removeEventListener('webglcontextlost', this._onContextLost);
    this.srcCanvas.removeEventListener('webglcontextrestored', this._onContextRestored);
    const gl = this.gl;
    if (this.quadVBO) gl.deleteBuffer(this.quadVBO);
    if (this.textureSrc) gl.deleteTexture(this.textureSrc);
    if (this.textureA) gl.deleteTexture(this.textureA);
    if (this.textureB) gl.deleteTexture(this.textureB);
    if (this.fboA) gl.deleteFramebuffer(this.fboA);
    if (this.fboB) gl.deleteFramebuffer(this.fboB);

    const deleteProgram = (p) => {
      if (!p) return;
      const shaders = gl.getAttachedShaders(p);
      if (shaders) {
        for (const s of shaders) gl.deleteShader(s);
      }
      gl.deleteProgram(p);
    };
    deleteProgram(this.progBright);
    deleteProgram(this.progBlur);
    deleteProgram(this.progComposite);
    this.progBright = this.progBlur = this.progComposite = null;
    this._attribsToRestore.length = 0;
    this._attribLocsSaved.clear();
    this.initialized = false;
  }
}

window.CursedApplePostProcess = CursedApplePostProcess;
