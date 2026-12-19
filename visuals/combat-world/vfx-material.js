// visuals/combat-world/vfx-material.js — MILESTONE I
// Canonical material-aware destruction VFX. Composes DISTINCT responses for concrete / glass / metal /
// brass / wood / asphalt / electrical using ONLY the existing pooled DestructionVFX + DebrisPhysics
// managers (no new particle engine). Quality-scaled via PRESETS[quality].vfxExtra. Soft shapes,
// tapered sparks, procedural smoke and short-lived dust come from those existing systems.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});

  // Per-material visual recipe (colours chosen for the dark 1949 noir palette).
  const PROFILE = {
    concrete:  { debrisMat: 'concrete', debrisCol: [0.44, 0.43, 0.42], chips: 6, sparks: 0,  sparkCol: null, dust: [0.52, 0.50, 0.48], dustN: 5, decal: 'concrete', scorch: true },
    glass:     { debrisMat: 'glass',    debrisCol: [0.68, 0.90, 0.98], chips: 8, sparks: 0,  sparkCol: null, dust: [0.76, 0.92, 0.98], dustN: 2, decal: 'crack',    scorch: false },
    metal:     { debrisMat: 'metal',    debrisCol: [0.55, 0.58, 0.64], chips: 4, sparks: 9,  sparkCol: [1.0, 0.82, 0.38], dust: [0.35, 0.36, 0.40], dustN: 3, decal: 'metal', scorch: false },
    brass:     { debrisMat: 'metal',    debrisCol: [0.62, 0.46, 0.16], chips: 4, sparks: 8,  sparkCol: [1.0, 0.78, 0.28], dust: [0.45, 0.36, 0.18], dustN: 3, decal: 'metal', scorch: false },
    wood:      { debrisMat: 'wood',     debrisCol: [0.42, 0.27, 0.15], chips: 5, sparks: 0,  sparkCol: null, dust: [0.48, 0.38, 0.26], dustN: 3, decal: 'wood',   scorch: false },
    asphalt:   { debrisMat: 'concrete', debrisCol: [0.18, 0.18, 0.20], chips: 6, sparks: 0,  sparkCol: null, dust: [0.22, 0.22, 0.24], dustN: 6, decal: 'concrete', scorch: true },
    electrical:{ debrisMat: 'metal',    debrisCol: [0.35, 0.42, 0.50], chips: 3, sparks: 12, sparkCol: [0.6, 0.9, 1.6],  dust: [0.45, 0.55, 0.65], dustN: 2, decal: 'electrical', scorch: false },
  };

  function mgrOf(o) { return o.game && o.game.destruction; }
  function extra(o) { const p = CW.config.PRESETS[o.quality] || CW.config.PRESETS.high; return p.vfxExtra || 1; }

  // A material-specific burst at a point. `opts`: { scale, speed, spread, count(optional override) }
  function burst(o, material, x, y, z, dir, opts) {
    const m = mgrOf(o); if (!m) return 0;
    const prof = PROFILE[material] || PROFILE.concrete;
    const oo = opts || {}; const ex = extra(o);
    const chips = Math.max(1, Math.round((oo.count != null ? oo.count : prof.chips) * ex));
    const d = dir || [0, 0.6, 0];
    let did = 0;
    if (m.debris && m.debris.spawnBurst) {
      m.debris.spawnBurst(prof.debrisMat, x, y, z, d, chips, {
        color: prof.debrisCol, scale: oo.scale || 0.16, speed: oo.speed || 4.0, spread: oo.spread || 2.6,
      }); did++;
    }
    if (m.vfx) {
      if (prof.sparks > 0 && m.vfx.spawnSparks) { m.vfx.spawnSparks(x, y, z, d, Math.round(prof.sparks * ex), prof.sparkCol); did++; }
      if (prof.dustN > 0 && m.vfx.spawnDust) { m.vfx.spawnDust(x, y, z, [0, 1, 0], Math.round(prof.dustN * ex), prof.dust); did++; }
      if (material === 'electrical' && m.vfx.spawnElectric) { m.vfx.spawnElectric(x, y, z, 8); did++; }
    }
    if (prof.decal && m.decals && m.decals.add) { try { m.decals.add([x, y, z], [-d[0], -d[1], -d[2]], prof.decal, { radius: (oo.scale || 0.16) * 2 }); } catch (e) {} }
    if (prof.scorch && m.decals && m.decals.addScorch && (oo.scorch !== false)) { try { m.decals.addScorch(x, 0.02, z, (oo.scale || 0.16) * 5); } catch (e) {} }
    return did;
  }

  CW.VFXMaterial = { PROFILE, burst };
})();
