// Procedural Web Audio API Sound Synthesizer, 3D Spatial Audio (PannerNode) & Adaptive 1930s Noir Jazz Engine
class DeadlockAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.analyser = null;
    this.railSound = null;
    this.waveData = new Uint8Array(128);
    this.lastEventImpulse = 0;

    // Adaptive Noir Soundtrack state
    this.ambientStarted = false;
    this.ambientEnabled = false;
    this.ambientGain = null;
    this.rainGain = null;
    this.rainFilter = null;
    this.padGain = null;
    this.musicIntensity = 0.15;   // 0..1 smoothly interpolated
    this.targetIntensity = 0.15;
    this._rainRate = 0.65;

    // 112 BPM swing jazz sequencer (driven safely from game update loop)
    this._stepAccum = 0;
    this._stepIndex = 0;
    this._noiseShortBuf = null;
    this._noiseBrushBuf = null;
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
    this.master.gain.value = 0.44;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.master.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    // Pre-build reusable short noise buffers for drums & gunshots (zero GC spikes)
    this._noiseShortBuf = this.noiseBuffer(0.22);
    this._noiseBrushBuf = this.noiseBuffer(0.14);
  }

  triggerVisualPulse(strength = 1.0) {
    this.lastEventImpulse = Math.max(this.lastEventImpulse, strength);
  }

  noiseBuffer(duration = 0.25) {
    const sr = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * duration));
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
    }
    return buf;
  }

  // ---- 3D Spatial Audio (AudioListener + PannerNode) ----
  updateListener(pos, fwd) {
    if (!this.ctx || !pos || !fwd) return;
    const L = this.ctx.listener;
    if (!L) return;
    const t = this.ctx.currentTime;
    try {
      if (L.positionX) {
        L.positionX.setValueAtTime(pos[0], t);
        L.positionY.setValueAtTime(pos[1], t);
        L.positionZ.setValueAtTime(pos[2], t);
        L.forwardX.setValueAtTime(fwd[0], t);
        L.forwardY.setValueAtTime(fwd[1], t);
        L.forwardZ.setValueAtTime(fwd[2], t);
        L.upX.setValueAtTime(0, t);
        L.upY.setValueAtTime(1, t);
        L.upZ.setValueAtTime(0, t);
      } else if (L.setPosition) {
        L.setPosition(pos[0], pos[1], pos[2]);
        L.setOrientation(fwd[0], fwd[1], fwd[2], 0, 1, 0);
      }
    } catch (_) {}
  }

  _route(pos, refDist = 9, maxDist = 95) {
    if (!pos || !this.ctx || typeof this.ctx.createPanner !== 'function') {
      return this.master;
    }
    try {
      const p = this.ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = refDist;
      p.maxDistance = maxDist;
      p.rolloffFactor = 1.1;
      const t = this.ctx.currentTime;
      if (p.positionX) {
        p.positionX.setValueAtTime(pos[0], t);
        p.positionY.setValueAtTime(pos[1], t);
        p.positionZ.setValueAtTime(pos[2], t);
      } else if (p.setPosition) {
        p.setPosition(pos[0], pos[1], pos[2]);
      }
      p.connect(this.master);
      return p;
    } catch (_) {
      return this.master;
    }
  }

  playShot(pos = null) {
    this.triggerVisualPulse(0.95);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 10, 85);

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.65, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + 0.17);

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseShortBuf || this.noiseBuffer(0.18);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, t);
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.01, t + 0.18);
    src.connect(bp).connect(ng).connect(dest);
    src.start(t);
  }

  // Softer spatialized gunshot for allied & enemy creeps so battles sound alive left/right
  playCreepShot(pos, isAlly = false) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 6, 55);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isAlly ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(isAlly ? 340 : 250, t);
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.08);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + 0.1);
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
    if (!this.ctx || active === !!this.railSound) return;
    const ctx=this.ctx, t=ctx.currentTime;
    if (!active) {
      const {bus,noise,roller,rattle}=this.railSound;
      this.railSound=null;
      bus.gain.cancelScheduledValues(t);
      bus.gain.setTargetAtTime(0,t,.025);
      for (const src of [noise,roller,rattle]) src.stop(t+.15);
      noise.onended=()=>bus.disconnect();
      return;
    }
    this.triggerVisualPulse(.45);
    const bus=ctx.createGain();
    bus.connect(this.master);
    bus.gain.setValueAtTime(0,t);
    bus.gain.linearRampToValueAtTime(.32,t+.12);
    // Continuous wind and narrow resonant wheel noise share a single loop.
    if (!this.railNoise) {
      this.railNoise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
      const data=this.railNoise.getChannelData(0);
      for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
    }
    const noise=ctx.createBufferSource();
    noise.buffer=this.railNoise;
    noise.loop=true;
    const wind=ctx.createBiquadFilter(), wheel=ctx.createBiquadFilter();
    wind.type=wheel.type='bandpass';
    wind.frequency.value=560; wind.Q.value=.7;
    wheel.frequency.value=1100; wheel.Q.value=5;
    const ticks=ctx.createGain();
    ticks.gain.value=.63;
    noise.connect(wind).connect(bus);
    noise.connect(wheel).connect(ticks).connect(bus);
    const rattle=ctx.createOscillator(), depth=ctx.createGain();
    rattle.frequency.value=19; depth.gain.value=.46;
    rattle.connect(depth).connect(ticks.gain);
    const roller=ctx.createOscillator(), hum=ctx.createGain();
    roller.type='triangle'; roller.frequency.value=78; hum.gain.value=.095;
    roller.connect(hum).connect(bus);
    for (const src of [noise,roller,rattle]) src.start(t);
    this.railSound={bus,noise,roller,rattle,wind,wheel};
  }

  updateRailSound(speed, bend) {
    const s=this.railSound;
    if (!s) return;
    const t=this.ctx.currentTime, v=speed/28.5;
    s.roller.frequency.setTargetAtTime(114*v+12*bend,t,.065);
    s.rattle.frequency.setTargetAtTime(31*v,t,.065);
    s.wind.frequency.setTargetAtTime(940*v,t,.09);
    s.wheel.frequency.setTargetAtTime(1570*v+380*bend,t,.07);
  }

  playLaneBell(team) {
    if (!this.ctx) return;
    const dest = this._route(null, 12, 90);
    // Two strikes, rising for allies and falling for enemies.
    const notes = team === 1 ? [294, 440] : [294, 196];
    const start = this.ctx.currentTime + 0.12;
    notes.forEach((note, i) => {
      const t = start + i * .29;
      [1, 2.01, 2.71, 4.12].forEach((ratio, j) => {
        const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
        const end = t + 1.65 / (1 + .4*j);
        osc.frequency.value = note * ratio;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(.17 / (1+j), t+.006);
        gain.gain.exponentialRampToValueAtTime(.0001, end);
        osc.connect(gain).connect(dest);
        osc.start(t);
        osc.stop(end);
      });
    });
  }

  playSoulSecure(pos = null) {
    this.triggerVisualPulse(1.0);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 12, 90);
    [1046.5, 1567.98, 2093.0].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.025);
      g.gain.setValueAtTime(0.32 / (i * 0.5 + 1), t + i * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55 + i * 0.06);
      osc.connect(g).connect(dest);
      osc.start(t + i * 0.025);
      osc.stop(t + 0.65);
    });
  }

  playSoulDeny(pos = null) {
    this.triggerVisualPulse(0.75);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 12, 90);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.linearRampToValueAtTime(145, t + 0.28);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  playAbility(kind, pos = null) {
    this.triggerVisualPulse(1.0);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 14, 100);
    if (kind === 'Q') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer(0.45);
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1100, t);
      f.frequency.exponentialRampToValueAtTime(240, t + 0.42);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.65, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
      src.connect(f).connect(g).connect(dest);
      src.start(t);
    } else if (kind === 'E') {
      [980, 1480, 740, 1760].forEach((fr, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(fr, t + i * 0.045);
        osc.frequency.exponentialRampToValueAtTime(180, t + i * 0.045 + 0.07);
        g.gain.setValueAtTime(0.22, t + i * 0.045);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.08);
        osc.connect(g).connect(dest);
        osc.start(t + i * 0.045);
        osc.stop(t + i * 0.045 + 0.09);
      });
    } else if (kind === 'R') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.85);
      g.gain.setValueAtTime(0.75, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + 0.92);
    }
  }

  // Spatialized rolling thunder in 3D sky space (called by AtmosphereLightning)
  playThunder(pos = null, strength = 1.0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    try {
      const ctx = this.ctx;
      const delay = 0.22 + Math.random() * 0.45;
      const t = ctx.currentTime + delay;
      const dur = 1.85;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const data = buf.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < data.length; i++) {
        const env = Math.exp(-i / (data.length * 0.36)) * Math.min(1, i / (ctx.sampleRate * 0.05));
        lp = lp * 0.935 + (Math.random() * 2 - 1) * 0.065;
        data[i] = lp * env * 3.5;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 195;
      const g = ctx.createGain();
      g.gain.value = 0.36 * Math.min(1.4, strength);
      const dest = this._route(pos, 26, 220);
      src.connect(filt).connect(g).connect(dest);
      src.start(t);
    } catch (_) {}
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

  playGuardianExplosion(pos = null) {
    this.triggerVisualPulse(1.0);
    if (!this.ctx) return;
    this.playAbility('R', pos);
    setTimeout(() => this.playSoulSecure(pos), 180);
    setTimeout(() => this.playSoulSecure(pos), 360);
  }

  // ---- Adaptive 1930s Noir Jazz Soundtrack & Dynamic Weather Rain Bed ----
  startAmbient() {
    if (!this.ctx || this.ambientStarted) return;
    this.ambientStarted = true;
    this.ambientEnabled = true;

    const ctx = this.ctx;
    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0.26;
    this.ambientGain.connect(this.master);

    // 1. Dynamic weather-modulated rain bed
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
    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 950;
    this.rainFilter.Q.value = 0.7;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.34;
    rainSrc.connect(this.rainFilter).connect(this.rainGain).connect(this.ambientGain);
    rainSrc.start();

    // 2. Dark D-minor-9th nocturnal pad (D2, A2, F3)
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0.85;
    this.padGain.connect(this.ambientGain);
    [73.42, 110.0, 174.61].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      g.gain.value = idx === 0 ? 0.12 : 0.05;
      osc.connect(lp).connect(g).connect(this.padGain);
      osc.start();
    });
  }

  setMusicIntensity(target) {
    this.targetIntensity = Math.max(0, Math.min(1, Number.isFinite(target) ? target : 0.15));
  }

  // Called every frame from game.update(dt)
  updateMusic(dt, targetIntensity = null, rainRate = 0.65) {
    if (targetIntensity !== null) this.setMusicIntensity(targetIntensity);
    if (!this.ctx || !this.ambientStarted || !this.ambientEnabled || this.ctx.state !== 'running') return;

    dt = Math.min(dt, 0.05);
    // Smooth intensity ramp (rises faster into combat, cools down gently)
    const rate = this.targetIntensity > this.musicIntensity ? 1.4 : 0.45;
    this.musicIntensity += (this.targetIntensity - this.musicIntensity) * Math.min(1, rate * dt);

    // Modulate rain bed by live weather rainRate
    this._rainRate += (rainRate - this._rainRate) * Math.min(1, dt * 1.5);
    const now = this.ctx.currentTime;
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(0.08 + this._rainRate * 0.36, now, 0.2);
    }
    if (this.rainFilter) {
      this.rainFilter.frequency.setTargetAtTime(680 + this._rainRate * 580, now, 0.25);
    }

    // 112 BPM swing 8th-note sequencer (even steps longer = 62% swing, odd steps = 38%)
    const beatDur = 60 / (110 + this.musicIntensity * 14); // 110..124 BPM
    const stepDur = (this._stepIndex % 2 === 0) ? beatDur * 0.62 : beatDur * 0.38;
    this._stepAccum += dt;
    if (this._stepAccum >= stepDur) {
      this._stepAccum -= stepDur;
      this._playNoirStep(this._stepIndex, now, this.musicIntensity);
      this._stepIndex = (this._stepIndex + 1) % 32;
    }
  }

  _playNoirStep(step, t, inten) {
    const dest = this.ambientGain;
    if (!dest) return;

    // D-minor noir walking bass line (16 eighth-note slots, 2 bars)
    // Frequencies: D2=73.42, F2=87.31, G2=98.00, Ab2=103.83, A2=110.00, Bb2=116.54, C3=130.81
    const bassLine = [
      73.42, 0, 87.31, 0, 98.00, 0, 103.83, 0,
      110.00, 0, 98.00, 0, 87.31, 0, 110.00, 103.83,
      73.42, 0, 110.00, 0, 116.54, 0, 110.00, 0,
      98.00, 0, 87.31, 0, 73.42, 0, 65.41, 0,
    ];
    const note = bassLine[step];

    // Layer 0 (Calm & always): Sparse upright double bass (on calm, plays beat 1 & 3; in combat plays full walking line)
    if (note > 0 && (inten > 0.32 || step % 8 === 0 || step % 16 === 4)) {
      this._triggerDoubleBass(t, note, 0.24 + inten * 0.16, inten > 0.6 ? 0.32 : 0.48, dest);
    }

    // Layer 1 (Skirmish / Combat >= 0.35): Swing jazz ride cymbal & brushed snare
    if (inten >= 0.32) {
      const l1 = Math.min(1, (inten - 0.32) / 0.35);
      // Classic jazz ride pattern: ding - ding-a - ding - ding-a
      if (step % 4 === 0 || step % 4 === 2 || step % 4 === 3) {
        this._triggerRide(t, 0.08 * l1 * (step % 4 === 0 ? 1.3 : 0.75), dest);
      }
      // Brushed snare on beats 2 & 4 (steps 2, 6, 10, 14...)
      if (step % 4 === 2) {
        this._triggerBrushSnare(t, 0.14 * l1, dest);
      }
      // Occasional muted noir minor-7th chord stab on bar 1 & bar 3
      if (step === 0 || step === 16) {
        const chord = step === 0 ? [293.66, 349.23, 440.0, 523.25] : [196.0, 233.08, 293.66, 349.23];
        this._triggerNoirChord(t, chord, 0.075 * l1, dest);
      }
    }

    // Layer 2 (Boss Phase II-III Tension >= 0.68): Tight jazz kick + urgent muted brass tritone pulse
    if (inten >= 0.66) {
      const l2 = Math.min(1, (inten - 0.66) / 0.34);
      if (step % 4 === 0 || (step % 8 === 5)) {
        this._triggerKick(t, 0.28 * l2, dest);
      }
      if (step % 8 === 0 || step % 8 === 3 || step % 8 === 6) {
        const brassFreq = step % 16 < 8 ? 293.66 : (step % 8 === 3 ? 311.13 : 220.0); // D4 / Eb4 / A3 tension
        this._triggerMutedBrass(t, brassFreq, 0.11 * l2, dest);
      }
    }
  }

  _triggerDoubleBass(t, freq, gain, dur, dest) {
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.015, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.03);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(lp).connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _triggerRide(t, gain, dest) {
    if (!this._noiseBrushBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBrushBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(hp).connect(g).connect(dest);
    src.start(t);
  }

  _triggerBrushSnare(t, gain, dest) {
    if (!this._noiseBrushBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBrushBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2100;
    bp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(bp).connect(g).connect(dest);
    src.start(t);
  }

  _triggerKick(t, gain, dest) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  _triggerNoirChord(t, freqs, gain, dest) {
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freqs[i];
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(lp).connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + 0.68);
    }
  }

  _triggerMutedBrass(t, freq, gain, dest) {
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150, t);
    bp.Q.value = 2.4;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(bp).connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  playPropBreak(kind = 'wood', pos = null) {
    if (!this.ctx || !this.master) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;
    const out = this._route(pos, 7, 62);
    this.lastEventImpulse = Math.max(this.lastEventImpulse, 0.55);

    if (kind === 'glass') {
      // Shattering lantern glass + high-voltage arc snap
      const freqs = [2400, 3150, 4280, 5600];
      for (let i = 0; i < freqs.length; i++) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freqs[i] + Math.random() * 450, t + i * 0.018);
        osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.45, t + 0.14 + i * 0.02);
        g.gain.setValueAtTime(0.09, t + i * 0.018);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.17 + i * 0.02);
        osc.connect(g).connect(out);
        osc.start(t + i * 0.018);
        osc.stop(t + 0.2 + i * 0.02);
      }
      const zap = this.ctx.createOscillator();
      const zg = this.ctx.createGain();
      zap.type = 'sawtooth';
      zap.frequency.setValueAtTime(620, t + 0.03);
      zap.frequency.exponentialRampToValueAtTime(95, t + 0.24);
      zg.gain.setValueAtTime(0.16, t + 0.03);
      zg.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      zap.connect(zg).connect(out);
      zap.start(t + 0.03);
      zap.stop(t + 0.28);
    } else if (kind === 'wood') {
      // Hollow wooden crate splinter burst
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseShortBuf || this.noiseBuffer(0.24);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(720, t);
      bp.frequency.exponentialRampToValueAtTime(220, t + 0.22);
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.42, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      src.connect(bp).connect(g).connect(out);
      src.start(t);
      src.stop(t + 0.26);

      const thud = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(175, t);
      thud.frequency.exponentialRampToValueAtTime(52, t + 0.14);
      tg.gain.setValueAtTime(0.28, t);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      thud.connect(tg).connect(out);
      thud.start(t);
      thud.stop(t + 0.18);
    } else {
      // Stone/concrete ricochet impact
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980 + Math.random() * 420, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.08);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  // ---------------- Phase 8.2 elite procedural audio ----------------
  playEliteSpawn(pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 10, 90);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(88, t);
    osc.frequency.exponentialRampToValueAtTime(66, t + 0.5);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.24, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    osc.connect(g).connect(dest); osc.start(t); osc.stop(t + 0.9);
    for (let i = 0; i < 3; i++) {
      const c = this.ctx.createOscillator(); const cg = this.ctx.createGain();
      c.type = 'square'; c.frequency.setValueAtTime(210 + i * 60, t + 0.1 + i * 0.09);
      cg.gain.setValueAtTime(0.12, t + 0.1 + i * 0.09);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.16 + i * 0.09);
      c.connect(cg).connect(dest); c.start(t + 0.1 + i * 0.09); c.stop(t + 0.18 + i * 0.09);
    }
  }
  playEliteStep(pos, heavy) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 7, 50);
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseShortBuf || this.noiseBuffer(0.16);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(heavy ? 190 : 330, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.30 : 0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.13 : 0.09));
    src.connect(lp).connect(g).connect(dest); src.start(t);
    const o = this.ctx.createOscillator(); const og = this.ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(heavy ? 62 : 96, t);
    og.gain.setValueAtTime(heavy ? 0.28 : 0.14, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    o.connect(og).connect(dest); o.start(t); o.stop(t + 0.12);
  }
  playEliteShieldImpact(pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 9, 70);
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(520, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.08);
    g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 0.11);
  }
  playEliteSpinup(pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 8, 60);
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(70, t);
    o.frequency.linearRampToValueAtTime(240, t + 1.0);
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.14, t + 0.9);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 1.2);
  }
  playEliteOverheat(pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 8, 60);
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBrushBuf || this.noiseBuffer(0.3);
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.setValueAtTime(2400, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.26, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    src.connect(hp).connect(g).connect(dest); src.start(t);
  }
  playEliteHeal(pos, emergency) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 8, 60);
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(emergency ? 520 : 380, t);
    o.frequency.exponentialRampToValueAtTime(emergency ? 980 : 700, t + 0.28);
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 0.32);
  }
  playEliteArtilleryCharge(pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 12, 110);
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.9);
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.2, t + 0.75);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 1.05);
  }
  playEliteArtilleryImpact(pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 14, 130);
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 0.32);
    g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 0.42);
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseShortBuf || this.noiseBuffer(0.35);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(600, t);
    const ng = this.ctx.createGain(); ng.gain.setValueAtTime(0.34, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    src.connect(lp).connect(ng).connect(dest); src.start(t);
  }
  playEliteDeath(pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const dest = this._route(pos, 10, 90);
    for (let i = 0; i < 3; i++) {
      const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
      o.type = 'square'; o.frequency.setValueAtTime(300 - i * 70, t + i * 0.07);
      o.frequency.exponentialRampToValueAtTime(60, t + i * 0.07 + 0.24);
      g.gain.setValueAtTime(0.18, t + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.26);
      o.connect(g).connect(dest); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.28);
    }
  }

  toggleAmbient() {
    if (!this.ctx) this.init();
    if (!this.ambientStarted) {
      this.startAmbient();
      return true;
    }
    this.ambientEnabled = !this.ambientEnabled;
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(this.ambientEnabled ? 0.26 : 0.0, this.ctx.currentTime, 0.15);
    }
    return this.ambientEnabled;
  }
}

window.DeadlockAudio = DeadlockAudio;
