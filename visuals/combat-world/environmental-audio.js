// visuals/combat-world/environmental-audio.js — performance-safe environmental audio (Milestone J)
// A thin, throttled layer that routes combat-world events to the EXISTING DeadlockAudio bus. It never
// builds long-lived node graphs (which risk unreleased nodes) — it only rate-limits calls to the
// existing playPropBreak / playThunder one-shots, with a global + per-kind minimum gap and a bounded
// burst allowance. This keeps environmental audio well under combat and avoids GC/audio-node spikes.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});
  const MIN = { explosion: 0.45, glass: 0.12, impact: 0.10, wood: 0.15, metal: 0.12 };
  const GLOBAL_GAP = 0.075;

  class EnvironmentalAudio {
    constructor(o) { this.o = o; this._last = {}; this._lastGlobal = -9; this._dropped = 0; this._played = 0; }
    build(game) { this._last = {}; this._lastGlobal = -9; }
    tryOneShot(kind, pos) {
      const t = this.o.time;
      if (t - this._lastGlobal < GLOBAL_GAP) { this._dropped++; return; }
      const min = MIN[kind] || 0.14;
      if (t - (this._last[kind] || -9) < min) { this._dropped++; return; }
      const a = this.o.game && this.o.game.audio;
      if (!a) return;
      this._last[kind] = t; this._lastGlobal = t; this._played++;
      try {
        if (kind === 'explosion' && typeof a.playThunder === 'function') a.playThunder(pos, 0.8);
        else if (typeof a.playPropBreak === 'function') a.playPropBreak(kind, pos);
      } catch (e) {}
    }
    update(dt) { /* no per-frame node churn */ }
    reset() { this._last = {}; this._lastGlobal = -9; }
    stats() { return { played: this._played, dropped: this._dropped }; }
  }

  CW.EnvironmentalAudio = EnvironmentalAudio;
})();
