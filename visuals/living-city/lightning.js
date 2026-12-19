// visuals/living-city/lightning.js — MILESTONE D: Cinematic thunderstorm system (Phase 9)
// Rare, powerful distant lightning (35–100 s apart in storms) with irregular branching, smooth
// tapered segments (drawBeam, HDR additive), brief cloud illumination, subtle street/building
// light, metallic highlights and wet-road reflection response, plus distance-delayed low rumble.
// Does NOT replace the existing sky/moon/clouds/airship/rain. Provides an accessibility switch
// that also suppresses the pre-existing frequent flashes (by zeroing their output each frame)
// without editing shared engine files. While active on Brass Bridge this module owns the
// strike cadence: the legacy AtmosphereLightning timer is held back so storms use ONLY the
// cinematic 35-100s strikes required by the spec.
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  class LivingCityLightning {
    constructor() {
      this.preset = null; this.quality = 'high';
      this.bolts = [];
      this.flash = 0;              // 0..1 sky flash envelope
      this.flashPos = [0, 60, 120];
      this.groundFlash = 0;
      this.groundPos = [0, 1, 100];
      this.timer = 20;
      this.secondaryTimer = 0;
      this.secondaryLeft = 0;
      this.pendingThunder = [];    // {t, pos, strength}
      this.enabled = true;         // master lightning enable (spec accessibility)
      this.flashesEnabled = true;  // flash-specific accessibility
      this._reduced = false;
      try { this._reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
    }

    setQuality(q) {
      const p = LC.config.PRESETS[String(q || 'high').toLowerCase()] || LC.config.PRESETS.high;
      this.quality = p.name; this.preset = p.lightning;
    }

    setEnabled(b) { this.enabled = !!b; }
    setFlashesEnabled(b) { this.flashesEnabled = !!b; }
    isEnabled() { return this.enabled && this.flashesEnabled; }

    // stormGust: 0..1 from weather.lightningFreq (0 => calm, no lightning)
    update(dt, camPos, stormFreq, audio, atmosphere) {
      if (!this.preset) this.setQuality(this.quality);

      // This module OWNS Brass Bridge lightning cadence (spec: 35-100s, no repetitive flashing).
      // Gate the legacy AtmosphereLightning strikes whenever we are managing the district;
      // when the accessibility switch is off, additionally neutralize any live legacy flash.
      const legacy = atmosphere && atmosphere.lightning;
      if (legacy && typeof legacy === 'object' && '_timer' in legacy) {
        if (this._legacy !== legacy || legacy._timer < 8e5) {
          this._legacy = legacy;
          this._previousTimer = legacy._timer;
        }
        legacy._timer = Math.max(legacy._timer, 9e5);   // never reaches 0 while we are active
      }
      if (!this.isEnabled()) {
        this.flash = 0; this.groundFlash = 0;
        if (legacy) {
          legacy.flashIntensity = 0;
          if (legacy.bolts) for (const b of legacy.bolts) b.active = false;
        }
        return;
      }
      // If reduced-motion is requested, damp flashes (keep subtle illumination only).
      const flashScale = this._reduced ? 0.35 : 1.0;

      const cfg = LC.config.LIGHTNING;
      const active = stormFreq > 0.05;

      // Thunder timers (distance-delayed rumble)
      for (let i = this.pendingThunder.length - 1; i >= 0; i--) {
        const pt = this.pendingThunder[i];
        pt.t -= dt;
        if (pt.t <= 0) {
          if (audio && typeof audio.playThunder === 'function') {
            try { audio.playThunder(pt.pos, pt.strength); } catch (_) {}
          }
          this.pendingThunder.splice(i, 1);
        }
      }

      // Decay flash envelopes
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4.2);
      if (this.groundFlash > 0) this.groundFlash = Math.max(0, this.groundFlash - dt * 6.5);

      // Secondary flashes
      if (this.secondaryLeft > 0) {
        this.secondaryTimer -= dt;
        if (this.secondaryTimer <= 0) {
          this.secondaryLeft--;
          this.flash = Math.max(this.flash, 0.7 * flashScale);
          this.groundFlash = Math.max(this.groundFlash, 0.5 * flashScale);
        }
      }

      // Advance bolts
      for (const b of this.bolts) {
        if (!b.active) continue;
        b.age += dt;
        if (b.age >= b.maxAge) b.active = false;
      }

      if (!active) { return; }        // calm weather => essentially no lightning

      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = cfg.stormMinGap + Math.random() * (cfg.stormMaxGap - cfg.stormMinGap);
        this._strike(camPos, flashScale);
      }
    }

    _strike(camPos, flashScale) {
      const cfg = LC.config.LIGHTNING;
      const cam = camPos || [0, 4, -68];
      const S = this.preset;

      // Position: distant, off to a side, ahead of the player
      const dist = 90 + Math.random() * 80;
      const side = (Math.random() - 0.5) * 140;
      const x = cam[0] + side;
      const z = cam[2] + dist;
      this.flashPos[0] = x; this.flashPos[1] = 60; this.flashPos[2] = z;
      this.groundPos[0] = x * 0.6; this.groundPos[1] = 1; this.groundPos[2] = z - 20;

      const brightness = 0.55 + Math.random() * 0.45;
      this.flash = brightness * flashScale;
      this.groundFlash = brightness * 0.4 * flashScale;
      if (Math.random() < cfg.secondaryChance) {
        this.secondaryLeft = 1 + (Math.random() < 0.35 ? 1 : 0);
        this.secondaryTimer = 0.09 + Math.random() * 0.10;
      }

      // Build a tapered, branching bolt into one of the pooled slots.
      let bolt = null;
      for (const b of this.bolts) { if (!b.active) { bolt = b; break; } }
      if (!bolt) { bolt = this.bolts[0] || (this.bolts[0] = this._newBolt()); }
      bolt.active = true; bolt.age = 0; bolt.maxAge = 0.20 + Math.random() * 0.16;
      this._buildBolt(bolt, x, z, S);

      // Distance-delayed thunder
      const thunderDist = Math.min(400, Math.hypot(x - cam[0], z - cam[2]));
      this.pendingThunder.push({ t: 0.6 + thunderDist / cfg.thunderSpeed, pos: [x, 32, z], strength: 0.7 + Math.random() * 0.5 });
    }

    _newBolt() { return { active: false, age: 0, maxAge: 0.3, segs: [], branches: [] }; }

    _buildBolt(bolt, x, z, S) {
      bolt.segs.length = 0; bolt.branches.length = 0;
      const segs = S.segments;
      const topY = 70 + Math.random() * 14;
      const botY = 16 + Math.random() * 12;
      let cx = x, cz = z;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const y = topY + (botY - topY) * t;
        if (i > 0 && i < segs) { cx += (Math.random() - 0.5) * 5.5; cz += (Math.random() - 0.5) * 4.5; }
        pts.push([cx, y, cz]);
      }
      // trunk segments with taper (thick at top -> thin at bottom)
      for (let i = 0; i < pts.length - 1; i++) {
        const t = i / (pts.length - 1);
        const thick = 0.5 * (1 - t * 0.82) + 0.06;
        bolt.segs.push([pts[i], pts[i + 1], thick]);
      }
      // branches
      const depth = S.branchDepth;
      for (let d = 1; d <= depth; d++) {
        const forks = 2 + Math.floor(Math.random() * 2);
        for (let f = 0; f < forks; f++) {
          const at = pts[2 + Math.floor(Math.random() * Math.max(1, pts.length - 4))];
          let bx = at[0], by = at[1], bz = at[2];
          const nb = 3 + Math.floor(Math.random() * 2);
          let px = bx, py = by, pz = bz;
          for (let j = 1; j <= nb; j++) {
            bx += (Math.random() - 0.5) * 8 + (x > 0 ? -3 : 3) * d;
            by -= (6 + Math.random() * 6);
            bz += (Math.random() - 0.5) * 5;
            const thick = (0.28 / d) * (1 - j / nb * 0.7) + 0.03;
            bolt.branches.push([[px, py, pz], [bx, by, bz], thick]);
            px = bx; py = by; pz = bz;
          }
        }
      }
    }

    // Point lights to illuminate clouds, ground, metallic surfaces; wet road reflects them.
    injectLights(r) {
      if (!this.isEnabled() || !r || !r.addPointLight) return;
      const f = this.flash;
      if (f <= 0.02 && this.groundFlash <= 0.02) return;
      if (f > 0.02) r.addPointLight(this.flashPos[0], this.flashPos[1], this.flashPos[2], 220.0, 0.55 * f, 0.7 * f, 1.05 * f);
      const g = this.groundFlash;
      if (g > 0.02) r.addPointLight(this.groundPos[0], this.groundPos[1], this.groundPos[2], 150.0, 0.5 * g, 0.6 * g, 0.9 * g);
    }

    render(r) {
      if (!this.isEnabled()) return 0;
      let draws = 0;
      const gl = r.gl;
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      for (const b of this.bolts) {
        if (!b.active) continue;
        const alpha = Math.max(0, 1 - b.age / b.maxAge);
        const flicker = 0.72 + 0.28 * Math.sin(b.age * 90.0);
        const a = alpha * flicker;
        const drawSeg = (seg, glowScale) => {
          r.drawBeam(seg[0], seg[1], seg[2] * glowScale, [0.55, 0.72, 1.5, a * 0.55], 4);
          r.drawBeam(seg[0], seg[1], seg[2] * 0.5, [1.7, 1.95, 2.6, a], 4);
        };
        for (const s of b.segs) { drawSeg(s, 1.0); draws += 2; }
        for (const s of b.branches) { drawSeg(s, 0.7); draws += 2; }
      }
      // Sky flash soft glow (not full-screen): a bright billboard high in the sky.
      if (this.flash > 0.03) {
        const f = this.flash;
        r.drawTRS('sphere', [this.flashPos[0], this.flashPos[1], this.flashPos[2]], 0, [70, 70, 70], [0.55 * f, 0.7 * f, 1.0 * f, 0.24 * f], 4);
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
      return draws;
    }

    dispose() {
      if (this._legacy && this._legacy._timer >= 8e5) this._legacy._timer = this._previousTimer;
      this._legacy = null;
      this.flash = this.groundFlash = this.secondaryLeft = 0;
      for (const b of this.bolts) b.active = false;
      this.pendingThunder.length = 0;
    }
  }

  LC.LivingCityLightning = LivingCityLightning;
})();
