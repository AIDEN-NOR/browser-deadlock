// visuals/living-city/noir-audio.js
// Spatial Procedural 1949 Noir Soundscape (Web Audio API, zero external files):
// - Warm jazz bass/chord pulse near «Последний свет» & active radios
// - Deep subway train rumble near «Станция метро»
// - Distant 1949 police sirens
// - Subtle eerie occult whispers in dark side alleys
// - Door creak & mechanical switch click SFX
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  class NoirAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.jazzTimer = 0;
      this.sirenTimer = 14;
      this.whisperTimer = 9;
      this.subwayTimer = 11;
      this.jazzBoost = true;
      this.quality = 'high';
    }

    setQuality(q) { this.quality = q || 'high'; }
    setJazzBoost(on) { this.jazzBoost = !!on; }

    bind(audioEngine) {
      if (!audioEngine || !audioEngine.ctx) return;
      this.ctx = audioEngine.ctx;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
    }

    _tone(freq, dur, type, vol, slideTo) {
      if (!this.ctx || !this.master || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    }

    playDoorCreak() { this._tone(210, 0.38, 'sawtooth', 0.08, 130); }
    playClick()     { this._tone(780, 0.06, 'triangle', 0.12, 420); }

    update(dt, cam) {
      if (!this.ctx || this.ctx.state !== 'running' || !cam) return;
      const px = cam[0], pz = cam[2];

      // 1. Spatial 1949 Jazz pulse near «Последний свет» (-15, -40)
      const distBar = Math.hypot(px + 15, pz + 40);
      this.jazzTimer -= dt;
      if (this.jazzBoost && distBar < 26 && this.jazzTimer <= 0) {
        this.jazzTimer = 0.85;
        const notes = [110, 130.8, 146.8, 164.8, 196.0, 146.8];
        const note = notes[Math.floor(Math.random() * notes.length)];
        const att = Math.max(0.02, 1 - distBar / 26) * 0.14;
        this._tone(note, 0.72, 'triangle', att);
        this._tone(note * 1.5, 0.45, 'sine', att * 0.45);
      }

      // 2. Subway rumble near «Станция метро» (+15, -68)
      const distMetro = Math.hypot(px - 15, pz + 68);
      this.subwayTimer -= dt;
      if (distMetro < 34 && this.subwayTimer <= 0) {
        this.subwayTimer = 14 + Math.random() * 10;
        const att = Math.max(0.03, 1 - distMetro / 34) * 0.18;
        this._tone(48, 2.4, 'sawtooth', att, 36);
      }

      // 3. Distant 1949 police siren
      this.sirenTimer -= dt;
      if (this.quality !== 'low' && this.sirenTimer <= 0) {
        this.sirenTimer = 26 + Math.random() * 20;
        this._tone(520, 1.4, 'sine', 0.035, 740);
      }

      // 4. Eerie occult whisper in dark alleys (|x| > 11)
      this.whisperTimer -= dt;
      if (Math.abs(px) > 10.5 && this.whisperTimer <= 0) {
        this.whisperTimer = 12 + Math.random() * 10;
        this._tone(290, 0.9, 'sine', 0.03, 210);
      }
    }

    dispose() {
      if (this.master) { try { this.master.disconnect(); } catch (_) {} this.master = null; }
      this.ctx = null;
    }
  }

  LC.NoirAudio = NoirAudio;
})();
