// visuals/combat-world/window-combat.js — MILESTONE E
// Combat reactions for Phase 9 Living City windows: gunfire nearby makes occupants hide (lights off,
// curtains closed) briefly; explosions destroy windows (persistent broken frame, no silhouette, glass
// shards), removed from window-life rendering. Lightweight + event-driven with a per-frame cap.
// Civilians remain atmospheric silhouettes only — never targetable/damageable/rewarded.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});

  class WindowCombat {
    constructor(o) { this.o = o; this._broken = []; }
    _wl() { const lc = this.o.game && this.o.game.livingCity; return lc && lc.windows; }

    build(game) { this._broken.length = 0; }

    // Gunfire near occupied windows -> short hide reaction (throttled, capped per call).
    onGunfire(x, y, z) {
      const wl = this._wl(); if (!wl || !wl.windows) return;
      const cfg = CW.config.PRESETS[this.o.quality].windows;
      const r2 = cfg.reactionRadius * cfg.reactionRadius;
      let n = 0;
      for (let i = 0; i < wl.windows.length && n < cfg.maxReactPerFrame; i++) {
        const w = wl.windows[i];
        if (w.destroyed || w.reactTimer > 0) continue;
        const dx = w.x - x, dz = w.z - z;
        if (dx * dx + dz * dz <= r2) { w.reactTimer = 2.2; if (w.figure) w.figure.active = false; n++; }
      }
    }

    onExplosion(x, y, z, radius, eventId) {
      const wl = this._wl(); if (!wl || !wl.windows) return;
      for (let i = 0; i < wl.windows.length; i++) {
        const w = wl.windows[i];
        if (w.destroyed) continue;
        if (Math.hypot(w.x - x, w.z - z) > radius + 1.2) continue;
        if (!this.o.damageState.isSpawnSafe(w.x, w.z)) continue;
        w.destroyed = true;
        w.lit = 0; w.target = 0;
        if (w.figure) w.figure.active = false;
        this._broken.push(w);
        // glass shards + removal of coherent reflection handled by skipping render
        const mgr = this.o.game && this.o.game.destruction;
        if (mgr && mgr.debris) mgr.debris.spawnBurst('glass', w.x, w.y, w.z, [Math.sign(w.side), -0.2, 0], 8, { color: [0.7, 0.85, 0.95], scale: 0.12, speed: 3.2 });
        if (mgr && mgr.vfx) mgr.vfx.spawnSparks(w.x, w.y, w.z, [Math.sign(w.side), 0, 0], 4, [0.7, 0.85, 1.0]);
      }
    }

    update(dt) { /* reactions decay via window-life reactTimer */ }

    render(r) {
      const cfg = CW.config.PRESETS[this.o.quality].windows;
      const camZ = r.camPos ? r.camPos[2] : 0;
      for (let i = 0; i < this._broken.length; i++) {
        const w = this._broken[i];
        if (Math.abs(w.z - camZ) > cfg.reactionRadius + 20) continue;
        // persistent broken window frame: dark frame + jagged glass teeth
        const s = Math.sign(w.side), xp = w.x + s * 0.01;
        r.drawTRS('box', [xp, w.y, w.z], 0, [0.02, w.sh, w.sw], [0.05, 0.04, 0.05, 1], 6);
        r.drawTRS('box', [xp, w.y + w.sh * 0.42, w.z], 0, [0.03, 0.06, w.sw * 0.95], [0.12, 0.12, 0.14, 1], 2);
        r.drawTRS('box', [xp, w.y - w.sh * 0.42, w.z], 0, [0.03, 0.10, w.sw * 0.95], [0.10, 0.10, 0.12, 1], 2);
        // jagged top shards
        for (let k = 0; k < 4; k++) {
          const zo = (k - 1.5) * (w.sw * 0.22);
          r.drawTRS('cone', [xp, w.y + w.sh * 0.34, w.z + zo], 0, [0.05, 0.16, 0.05], [0.62, 0.78, 0.9, 0.5], 5);
        }
      }
    }

    reset() {
      const wl = this._wl();
      if (wl && wl.windows) for (const w of wl.windows) { w.destroyed = false; w.reactTimer = 0; }
      this._broken.length = 0;
    }
  }

  CW.WindowCombat = WindowCombat;
})();
