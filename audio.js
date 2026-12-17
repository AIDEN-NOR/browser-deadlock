// Procedural Web Audio API Sound Synthesizer for Browser Deadlock
class DeadlockAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.analyser = null;
    this.ziplineOsc = null;
    this.ziplineGain = null;
    this.waveData = new Uint8Array(128);
    this.lastEventImpulse = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.42;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.master.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  triggerVisualPulse(strength = 1.0) {
    this.lastEventImpulse = Math.max(this.lastEventImpulse, strength);
  }

  noiseBuffer(duration = 0.25) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * duration);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
    }
    return buf;
  }

  playShot() {
    this.triggerVisualPulse(0.95);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Punchy revolver transient
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.65, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.17);

    // Mystic flame crack
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.18);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, t);
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.01, t + 0.18);
    src.connect(bp).connect(ng).connect(this.master);
    src.start(t);
  }

  playReload() {
    this.triggerVisualPulse(0.5);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [0.0, 0.11, 0.22, 0.38].forEach((offset, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 3 ? 620 : 920 + idx * 110, t + offset);
      osc.frequency.exponentialRampToValueAtTime(260, t + offset + 0.05);
      g.gain.setValueAtTime(0.28, t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.06);
      osc.connect(g).connect(this.master);
      osc.start(t + offset);
      osc.stop(t + offset + 0.07);
    });
  }

  playDash() {
    this.triggerVisualPulse(0.7);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.28);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.exponentialRampToValueAtTime(1600, t + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.01, t + 0.27);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t);
  }

  setZiplineActive(active) {
    if (active) this.triggerVisualPulse(0.6);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (active && !this.ziplineOsc) {
      this.ziplineOsc = this.ctx.createOscillator();
      this.ziplineGain = this.ctx.createGain();
      this.ziplineOsc.type = 'sawtooth';
      this.ziplineOsc.frequency.setValueAtTime(220, t);
      this.ziplineOsc.frequency.linearRampToValueAtTime(520, t + 0.9);
      this.ziplineGain.gain.setValueAtTime(0.01, t);
      this.ziplineGain.gain.linearRampToValueAtTime(0.18, t + 0.12);
      this.ziplineOsc.connect(this.ziplineGain).connect(this.master);
      this.ziplineOsc.start(t);
    } else if (!active && this.ziplineOsc) {
      try {
        this.ziplineGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        this.ziplineOsc.stop(t + 0.09);
      } catch (e) {}
      this.ziplineOsc = null;
      this.ziplineGain = null;
    }
  }

  playSoulSecure() {
    this.triggerVisualPulse(1.0);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Signature Deadlock bright golden chime triad
    [1046.5, 1567.98, 2093.0].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.025);
      g.gain.setValueAtTime(0.32 / (i * 0.5 + 1), t + i * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55 + i * 0.06);
      osc.connect(g).connect(this.master);
      osc.start(t + i * 0.025);
      osc.stop(t + 0.65);
    });
  }

  playSoulDeny() {
    this.triggerVisualPulse(0.75);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.linearRampToValueAtTime(145, t + 0.28);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  playAbility(kind) {
    this.triggerVisualPulse(1.0);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (kind === 'Q') {
      // Pyromancy burst
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer(0.45);
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1100, t);
      f.frequency.exponentialRampToValueAtTime(240, t + 0.42);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.65, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
      src.connect(f).connect(g).connect(this.master);
      src.start(t);
    } else if (kind === 'E') {
      // Chain lightning crack
      [980, 1480, 740, 1760].forEach((fr, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(fr, t + i * 0.045);
        osc.frequency.exponentialRampToValueAtTime(180, t + i * 0.045 + 0.07);
        g.gain.setValueAtTime(0.22, t + i * 0.045);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.08);
        osc.connect(g).connect(this.master);
        osc.start(t + i * 0.045);
        osc.stop(t + i * 0.045 + 0.09);
      });
    } else if (kind === 'R') {
      // Occult storm thunder
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.85);
      g.gain.setValueAtTime(0.75, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.92);
    }
  }

  playBuy() {
    this.triggerVisualPulse(0.6);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [587.33, 880.0].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + i * 0.07);
      g.gain.setValueAtTime(0.26, t + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.22);
      osc.connect(g).connect(this.master);
      osc.start(t + i * 0.07);
      osc.stop(t + i * 0.07 + 0.25);
    });
  }

  playGuardianExplosion() {
    this.triggerVisualPulse(1.0);
    if (!this.ctx) return;
    this.playAbility('R');
    setTimeout(() => this.playSoulSecure(), 180);
    setTimeout(() => this.playSoulSecure(), 360);
  }

  // Procedural 1949 Noir Manhattan Ambient: soft rain bed + dark minor jazz drone
  startAmbient() {
    if (!this.ctx || this.ambientStarted) return;
    this.ambientStarted = true;
    this.ambientEnabled = true;

    const ctx = this.ctx;
    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0.22;
    this.ambientGain.connect(this.master);

    // 1. Looping filtered rain noise
    const sr = ctx.sampleRate;
    const rainLen = sr * 3;
    const rainBuf = ctx.createBuffer(1, rainLen, sr);
    const data = rainBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < rainLen; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 2.2;
    }
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = rainBuf;
    rainSrc.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 0.7;
    const rg = ctx.createGain();
    rg.gain.value = 0.35;
    rainSrc.connect(bp).connect(rg).connect(this.ambientGain);
    rainSrc.start();

    // 2. Subtle nocturnal minor-9th noir pad (D2, A2, F3)
    const freqs = [73.42, 110.0, 174.61];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      g.gain.value = idx === 0 ? 0.14 : 0.06;
      osc.connect(lp).connect(g).connect(this.ambientGain);
      osc.start();
    });
  }

  toggleAmbient() {
    if (!this.ctx) this.init();
    if (!this.ambientStarted) {
      this.startAmbient();
      return true;
    }
    this.ambientEnabled = !this.ambientEnabled;
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(this.ambientEnabled ? 0.22 : 0.0, this.ctx.currentTime, 0.15);
    }
    return this.ambientEnabled;
  }
}

window.DeadlockAudio = DeadlockAudio;
