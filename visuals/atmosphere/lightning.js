// visuals/atmosphere/lightning.js — Storm Lightning Flashes, Branching HDR Sky Bolts & Distant Thunder
// Uses a single batched GL_LINES / ribbon draw or engine3d's drawBeam for HDR Bloom-ready sky bolts.
(function () {
  'use strict';

  class AtmosphereLightning {
    constructor(game) {
      this.game = game;
      this.flashIntensity = 0; // 0..1 HDR sky flash envelope
      this.flashX = 0;
      this.flashZ = 40;
      this._timer = 3.0;
      this._subFlashTimer = 0;
      this._subFlashesLeft = 0;

      // Active 3D jagged lightning bolt segments (pre-allocated pool of 2 bolts)
      this.bolts = [];
      for (let i = 0; i < 2; i++) {
        this.bolts.push({
          active: false,
          age: 0,
          maxAge: 0.28,
          pts: [],
          branch: [],
        });
      }
    }

    reset() {
      this.flashIntensity = 0;
      this._timer = 3.5;
      this._subFlashesLeft = 0;
      for (const b of this.bolts) b.active = false;
    }

    triggerStrike(camPos, camFwd) {
      const dist = 45 + Math.random() * 85;
      const spread = (Math.random() - 0.5) * 65;
      this.flashX = camPos[0] + camFwd[0] * dist + spread;
      this.flashZ = camPos[2] + camFwd[2] * dist;
      this.flashIntensity = 1.0;
      this._subFlashesLeft = Math.random() < 0.65 ? 1 : 0;
      this._subFlashTimer = 0.11 + Math.random() * 0.08;

      // Build jagged sky bolt in an available slot
      let bolt = this.bolts[0].active ? this.bolts[1] : this.bolts[0];
      bolt.active = true;
      bolt.age = 0;
      bolt.maxAge = 0.26 + Math.random() * 0.12;
      bolt.pts.length = 0;
      bolt.branch.length = 0;

      const topY = 64 + Math.random() * 14;
      const botY = 14 + Math.random() * 10;
      const steps = 7;
      let cx = this.flashX;
      let cz = this.flashZ;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = topY + (botY - topY) * t;
        if (i > 0 && i < steps) {
          cx += (Math.random() - 0.5) * 6.5;
          cz += (Math.random() - 0.5) * 5.0;
        }
        bolt.pts.push([cx, y, cz]);
        // Fork branch midway down
        if (i === 3) {
          let bx = cx, by = y, bz = cz;
          bolt.branch.push([bx, by, bz]);
          for (let j = 1; j <= 3; j++) {
            bx += (Math.random() - 0.5) * 7.0 + (cx > 0 ? -2.2 : 2.2);
            by -= 6.5;
            bz += (Math.random() - 0.5) * 4.0;
            bolt.branch.push([bx, by, bz]);
          }
        }
      }

      this._playDistantThunder();
    }

    _playDistantThunder() {
      const a = this.game && this.game.audio;
      if (!a) return;
      if (typeof a.playThunder === 'function') {
        a.playThunder([this.flashX, 34, this.flashZ], 1.0);
        return;
      }
      const dest = a.master || a.masterGain;
      if (!a.ctx || !dest || a.ctx.state !== 'running') return;
      try {
        const ctx = a.ctx;
        const delay = 0.25 + Math.random() * 0.55;
        const t = ctx.currentTime + delay;
        const dur = 1.6;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buf.getChannelData(0);
        let lp = 0;
        for (let i = 0; i < data.length; i++) {
          const env = Math.exp(-i / (data.length * 0.35)) * Math.min(1, i / (ctx.sampleRate * 0.06));
          lp = lp * 0.94 + (Math.random() * 2 - 1) * 0.06;
          data[i] = lp * env * 3.2;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 180;
        const g = ctx.createGain();
        g.gain.value = 0.28;
        src.connect(filt).connect(g).connect(dest);
        src.start(t);
      } catch (_) {}
    }

    update(dt, camPos, camFwd, weatherState, intensity) {
      const freq = weatherState.lightningFreq * intensity;

      // Decay flash envelope rapidly for realistic electric snap
      if (this.flashIntensity > 0) {
        this.flashIntensity = Math.max(0, this.flashIntensity - dt * 5.8);
      }

      if (this._subFlashesLeft > 0) {
        this._subFlashTimer -= dt;
        if (this._subFlashTimer <= 0) {
          this._subFlashesLeft--;
          this.flashIntensity = 0.72;
        }
      }

      for (const b of this.bolts) {
        if (!b.active) continue;
        b.age += dt;
        if (b.age >= b.maxAge) b.active = false;
      }

      if (freq <= 0.01) return;

      this._timer -= dt * freq;
      if (this._timer <= 0) {
        this._timer = 4.5 + Math.random() * 7.5;
        this.triggerStrike(camPos, camFwd);
      }
    }

    // Apply sky flash light to renderer (call before beginFrame or during render)
    injectLight(renderer) {
      if (this.flashIntensity <= 0.02) return;
      const f = this.flashIntensity;
      renderer.addPointLight(this.flashX, 34, this.flashZ, 130.0, 0.85 * f, 0.95 * f, 1.35 * f);
    }

    render(renderer) {
      if (!this.bolts.some(b => b.active)) return 0;
      // Volumetric cones leave their own shader and vertex bindings active.
      // drawBeam uses the main renderer's uniforms and mesh cache.
      renderer.gl.useProgram(renderer.prog);
      renderer.boundMesh = null;
      let drawCalls = 0;
      const gl = renderer.gl;
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      for (const b of this.bolts) {
        if (!b.active) continue;
        const alpha = Math.max(0, 1.0 - b.age / b.maxAge);
        const flicker = 0.7 + 0.3 * Math.sin(b.age * 95.0);
        const a = alpha * flicker;
        // Outer HDR blue-violet glow + inner white-hot core
        for (let i = 0; i < b.pts.length - 1; i++) {
          renderer.drawBeam(b.pts[i], b.pts[i + 1], 0.55, [0.55, 0.75, 1.55, a * 0.65], 4);
          renderer.drawBeam(b.pts[i], b.pts[i + 1], 0.18, [1.8, 2.0, 2.6, a], 4);
          drawCalls += 2;
        }
        for (let i = 0; i < b.branch.length - 1; i++) {
          renderer.drawBeam(b.branch[i], b.branch[i + 1], 0.24, [0.65, 0.85, 1.5, a * 0.55], 4);
          drawCalls++;
        }
      }

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
      return drawCalls;
    }
  }

  window.AtmosphereLightning = AtmosphereLightning;
})();
