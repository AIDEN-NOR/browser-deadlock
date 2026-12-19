// visuals/living-city/ambient-audio.js — MILESTONE E: Ambient city soundscape (Phase 9)
// Spatial one-shot ambient emitters: steam hiss, distant machinery, metallic creaks, wind through
// streets, neon buzz near signs, gutter drips, distant thunder rumble, rare factory whistles.
// Uses the existing DeadlockAudio context/master bus with its `_route` panner for HRTF spatial
// attenuation. Strict budgeting: max concurrent sources, min gaps, randomized intervals, pitch
// variation, smooth fades, and full cleanup on district change. Quieter than combat.
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  class LivingCityAudio {
    constructor() {
      this._playing = new Set();
      this.preset = LC.config.PRESETS.high.audio; this.quality = 'high';
      this._audio = null; this._ctx = null; this._master = null;
      this._emitters = [];
      this._live = 0;
      this._camPos = [0, 4, -68];
      this.enabled = true;
      this._game = null;
    }

    setQuality(q) {
      const p = LC.config.PRESETS[String(q || 'high').toLowerCase()] || LC.config.PRESETS.high;
      this.quality = p.name; this.preset = p.audio;
      if (this._master && this._ctx) {
        try { this._master.gain.setTargetAtTime(0.55 * this.preset.ambientGain, this._ctx.currentTime, 0.2); } catch (_) {}
      }
    }
    setEnabled(b) { this.enabled = !!b; if (!this.enabled) this.stopAll(); }

    // Bind the game's audio; create a dedicated ambient bus once, kept well below master.
    bind(audio) {
      this._audio = audio;
      this._ctx = audio && audio.ctx;
      if (!this._ctx) return false;
      if (!this._master) {
        try {
          this._master = this._ctx.createGain();
          this._master.gain.value = 0.55 * (this.preset ? this.preset.ambientGain : 0.85);
          this._master.connect(audio.master || audio.masterGain);
        } catch (_) { this._master = null; }
      }
      return true;
    }

    // Deterministic placement of spatial one-shot emitters around the world.
    build(game) {
      this._game = game;
      this._emitters.length = 0;
      if (!window.CAVisuals || !window.CAVisuals.rng) return 0;
      const rnd = window.CAVisuals.rng((LC.config.MASTER_SEED ^ 0xA0D10) >>> 0);
      const buildings = (game && game.buildings) ? game.buildings : [];
      const neon = (game && game.neonSigns) ? game.neonSigns : [];
      const counts = { steam_hiss: 6, creak: 5, drip: 4, buzz: Math.max(1, neon.length), whistle: 2, machinery: 3 };

      for (const src of LC.config.AUDIO_SOURCES) {
        const count = counts[src.kind] || 3;
        for (let n = 0; n < count; n++) {
          let x, y = 1.0, z;
          if (src.kind === 'steam_hiss' || src.kind === 'drip') {
            x = (rnd() - 0.5) * 20; z = -90 + rnd() * 180; y = 0.2;
          } else if (src.kind === 'creak' || src.kind === 'machinery') {
            const bd = buildings.length ? buildings[Math.floor(rnd() * buildings.length)] : null;
            x = bd ? bd.x * 0.9 : (rnd() - 0.5) * 20;
            z = bd ? bd.z + (rnd() - 0.5) * 8 : -80 + rnd() * 160;
            y = 5 + rnd() * 6;
          } else if (src.kind === 'buzz') {
            if (n < neon.length) { const ns = neon[n]; x = ns.x; z = ns.z; y = ns.y; }
            else { x = (rnd() - 0.5) * 20; z = -80 + rnd() * 160; y = 7; }
          } else { // whistle — distant, far up the street
            x = (rnd() - 0.5) * 90; z = 100 + rnd() * 60; y = 12;
          }
          this._emitters.push({ cfg: src, x: x, y: y, z: z, timer: src.minGap + rnd() * (src.maxGap - src.minGap) });
        }
      }
      return this._emitters.length;
    }

    update(dt, camPos) {
      if (!this.enabled || !this._ctx || this._ctx.state !== 'running') return;
      if (camPos) { this._camPos[0] = camPos[0]; this._camPos[1] = camPos[1]; this._camPos[2] = camPos[2]; }
      const S = this.preset || LC.config.PRESETS.high.audio;
      const cam = this._camPos;
      const emitters = this._emitters;
      for (let i = 0; i < emitters.length; i++) {
        const em = emitters[i];
        em.timer -= dt;
        if (em.timer > 0) continue;
        em.timer = em.cfg.minGap + Math.random() * (em.cfg.maxGap - em.cfg.minGap);
        if (this._live >= S.maxSources) continue;
        const dist = Math.hypot(em.x - cam[0], em.y - cam[1], em.z - cam[2]);
        if (dist > em.cfg.distMax || dist < em.cfg.distMin) continue;
        this._playOne(em, dist);
      }
    }

    _playOne(em, dist) {
      const ctx = this._ctx, cfg = em.cfg, a = this._audio;
      if (!ctx || !ctx.createGain) return;
      const t = ctx.currentTime + 0.03;
      const vol = cfg.gain * this.preset.ambientGain;
      const att = Math.max(0.15, 1 - dist / cfg.distMax);
      const pitch = cfg.pitch[0] + Math.random() * (cfg.pitch[1] - cfg.pitch[0]);
      const route = (a && typeof a._route === 'function') ? a._route([em.x, em.y, em.z], cfg.distMin * 1.5, cfg.distMax) : (this._master || (a && (a.master || a.masterGain)));
      let g, nodes = [], done = false;
      try { g = ctx.createGain(); } catch (_) { return; }
      const cleanup = () => {
        if (done) return; done = true;
        this._playing.delete(cleanup);
        try { g.disconnect(); } catch (_) {}
        for (const nd of nodes) { try { nd.disconnect(); } catch (_) {} }
        if (route && route !== (a && (a.master || a.masterGain)) && route !== this._master) { try { route.disconnect(); } catch (_) {} }
        this._live = Math.max(0, this._live - 1);
      };
      g.connect(route);
      this._playing.add(cleanup);
      this._live++;

      const noiseBuf = (a && (a._noiseShortBuf || a._noiseBrushBuf)) || null;

      try {
        if (cfg.kind === 'steam_hiss') {
          const dur = 2.0 + Math.random() * 0.8;
          const n = ctx.createBufferSource();
          n.buffer = noiseBuf || (a && a.noiseBuffer ? a.noiseBuffer(0.4) : null);
          if (!n.buffer) { cleanup(); return; }
          n.loop = true; n.playbackRate.value = pitch;
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.7;
          const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
          n.connect(bp); bp.connect(hp); hp.connect(g);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(vol * att, t + 0.25);
          g.gain.linearRampToValueAtTime(0, t + dur);
          n.start(t); n.stop(t + dur + 0.05);
          n.onended = cleanup;
          nodes.push(bp, hp, n);
        } else if (cfg.kind === 'creak') {
          const dur = 1.1 + Math.random() * 0.7;
          const o = ctx.createOscillator(); o.type = 'sawtooth';
          o.frequency.setValueAtTime(58 * pitch, t);
          o.frequency.linearRampToValueAtTime(74 * pitch, t + dur * 0.5);
          o.frequency.linearRampToValueAtTime(52 * pitch, t + dur);
          const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 5;
          o.connect(lp); lp.connect(g);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(vol * att, t + 0.3);
          g.gain.linearRampToValueAtTime(vol * att * 0.3, t + dur * 0.7);
          g.gain.linearRampToValueAtTime(0, t + dur);
          o.start(t); o.stop(t + dur + 0.05);
          o.onended = cleanup; nodes.push(o, lp);
        } else if (cfg.kind === 'drip') {
          const dur = 0.22;
          const o = ctx.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(900 * pitch, t);
          o.frequency.exponentialRampToValueAtTime(300 * pitch, t + 0.16);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(vol * att, t + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.connect(g); o.start(t); o.stop(t + dur + 0.02);
          o.onended = cleanup; nodes.push(o);
        } else if (cfg.kind === 'buzz') {
          const dur = 1.4 + Math.random() * 0.6;
          const o1 = ctx.createOscillator(); o1.type = 'square'; o1.frequency.value = 118 * pitch;
          const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 236 * pitch;
          const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480;
          o1.connect(lp); o2.connect(lp); lp.connect(g);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(vol * att, t + 0.2);
          g.gain.linearRampToValueAtTime(0, t + dur);
          o1.start(t); o1.stop(t + dur); o2.start(t); o2.stop(t + dur);
          o1.onended = cleanup; nodes.push(o1, o2, lp);
        } else if (cfg.kind === 'machinery') {
          const dur = 3.0 + Math.random() * 1.5;
          const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 46 * pitch;
          const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 69 * pitch;
          const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
          o1.connect(lp); o2.connect(lp); lp.connect(g);
          const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.7;
          const lfoG = ctx.createGain(); lfoG.gain.value = 0.5;
          lfo.connect(lfoG); lfoG.connect(g.gain);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(vol * att * 0.8, t + 0.6);
          g.gain.linearRampToValueAtTime(0, t + dur);
          o1.start(t); o1.stop(t + dur); o2.start(t); o2.stop(t + dur); lfo.start(t); lfo.stop(t + dur);
          o1.onended = cleanup; nodes.push(o1, o2, lp, lfo, lfoG);
        } else if (cfg.kind === 'whistle') {
          const dur = 0.9;
          const o = ctx.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(700 * pitch, t);
          o.frequency.linearRampToValueAtTime(760 * pitch, t + 0.3);
          const vib = ctx.createOscillator(); vib.type = 'sine'; vib.frequency.value = 5.5;
          const vibG = ctx.createGain(); vibG.gain.value = 14;
          vib.connect(vibG); vibG.connect(o.frequency);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(vol * att, t + 0.12);
          g.gain.linearRampToValueAtTime(0, t + dur);
          o.connect(g); o.start(t); o.stop(t + dur + 0.05); vib.start(t); vib.stop(t + dur);
          o.onended = cleanup; nodes.push(o, vib, vibG);
        } else {
          cleanup();
        }
      } catch (_) { cleanup(); }
    }

    // On district change: stop all, rebuild placement for the new district.
    setDistrict(game) {
      this.stopAll();
      this.build(game || this._game);
    }

    stopAll() {
      for (const cleanup of this._playing) cleanup();
      for (const em of this._emitters) em.timer = 1e9;
      this._live = 0;
    }

    dispose() {
      this.stopAll();
      try { if (this._master) this._master.disconnect(); } catch (_) {}
      this._master = null; this._audio = null; this._ctx = null;
      this._emitters.length = 0;
    }
  }

  LC.LivingCityAudio = LivingCityAudio;
})();
