// visuals/combat-world/config.js — Phase 10 Combat World tuning + quality presets (pure data)
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});
  const MASTER_SEED = 0xC0D3FA1;

  const PRESETS = {
    low: {
      name: 'low',
      debris: { maxActive: 40 },
      vfxExtra: 0.5,           // multiplier hint for extra composed effects
      lights: { drawRadius: 70 },
      signs: { drawRadius: 80 },
      pipes: { drawRadius: 70 },
      cables: { maxActive: 10, drawRadius: 70 },
      vehicles: { detail: 0, drawRadius: 90 },
      windows: { reactionRadius: 26, maxReactPerFrame: 3 },
      interactions: { waterElec: true, fireWater: true, maxChains: 3 },
      puddles: { max: 14 },
    },
    medium: {
      name: 'medium',
      debris: { maxActive: 80 },
      vfxExtra: 0.8,
      lights: { drawRadius: 100 },
      signs: { drawRadius: 110 },
      pipes: { drawRadius: 95 },
      cables: { maxActive: 16, drawRadius: 95 },
      vehicles: { detail: 1, drawRadius: 120 },
      windows: { reactionRadius: 34, maxReactPerFrame: 5 },
      interactions: { waterElec: true, fireWater: true, maxChains: 4 },
      puddles: { max: 20 },
    },
    high: {
      name: 'high',
      debris: { maxActive: 130 },
      vfxExtra: 1.0,
      lights: { drawRadius: 130 },
      signs: { drawRadius: 140 },
      pipes: { drawRadius: 120 },
      cables: { maxActive: 22, drawRadius: 120 },
      vehicles: { detail: 2, drawRadius: 150 },
      windows: { reactionRadius: 42, maxReactPerFrame: 7 },
      interactions: { waterElec: true, fireWater: true, maxChains: 5 },
      puddles: { max: 28 },
    },
  };

  // Material -> visual response for debris/decals/sparks. Reuses existing DestructionManager materials.
  const MATERIAL = {
    concrete: { debris: 'concrete', sparks: false, decal: 'concrete' },
    glass:    { debris: 'glass',    sparks: false, decal: 'crack' },
    metal:    { debris: 'metal',    sparks: true,  decal: 'metal' },
    brass:    { debris: 'metal',    sparks: true,  decal: 'metal' },
    wood:     { debris: 'wood',     sparks: false, decal: 'wood' },
    asphalt:  { debris: 'concrete', sparks: false, decal: 'concrete' },
    electrical: { debris: 'metal',  sparks: true,  decal: 'electrical' },
  };

  // Vehicles: limited set at suitable street edges; NEVER on the primary route (|x|<=10.5 kept clear).
  const VEHICLES = [
    { kind: 'sedan', x: -10.6, z: -20, rotY: 0.06,  stage: 30 },
    { kind: 'van',   x:  10.7, z:  10, rotY: Math.PI - 0.05, stage: 40 },
    { kind: 'truck', x: -10.5, z:  34, rotY: 0.03, stage: 52 },
    { kind: 'sedan', x:  10.6, z:  54, rotY: Math.PI + 0.04, stage: 30 },
    { kind: 'van',   x: -10.5, z: -44, rotY: 0.02, stage: 40 },
  ];

  // Industrial pipes: mounted on building facades at street level. steam|water.
  const PIPES = [
    { kind: 'steam', side: -1, z: -26, y: 3.0, len: 3.2, hp: 34 },
    { kind: 'steam', side:  1, z:   6, y: 3.4, len: 3.0, hp: 34 },
    { kind: 'steam', side: -1, z:  40, y: 3.1, len: 3.0, hp: 34 },
    { kind: 'water', side:  1, z: -32, y: 2.6, len: 3.0, hp: 28 },
    { kind: 'water', side: -1, z:  16, y: 2.7, len: 3.0, hp: 28 },
    { kind: 'water', side:  1, z:  46, y: 2.6, len: 3.0, hp: 28 },
  ];

  // Decorative electrical cables strung between poles — distinct dark rubber/copper, NOT the lime zipline.
  const CABLES = [
    { side: -1, z: -30, y: 8.4 },
    { side:  1, z:  -6, y: 8.6 },
    { side: -1, z:  22, y: 8.3 },
    { side:  1, z:  46, y: 8.7 },
  ];

  CW.config = {
    MASTER_SEED,
    PRESETS,
    MATERIAL,
    VEHICLES,
    PIPES,
    CABLES,
    // Interaction tunables (conservative; gameplay-preserving).
    INTERACTION: {
      waterElec: { radius: 4.5, duration: 4.0, dps: 9, tick: 0.5, cooldown: 6.0, team: 'enemy' },
      fireWater: { radius: 4.0 },
      explosionPipe: { radius: 5.5 },
      explosionGlass: { radius: 7.0, scale: 1.3 },
      damageDedupWindow: 0.12,   // seconds: same event id ignored
      objectCooldown: 0.25,      // min seconds between hits on same object from env system
    },
    // Steam burst concealment window (Milestone C).
    STEAM_BURST: { duration: 4.5, plumePuffs: 10, leakInterval: 1.6 },
    WATER: { sprayPerBurst: 10, puddleGrow: 1.6, puddleMax: 2.6, dripInterval: 0.9 },
    // Spawn protection: no environmental damage within this radius of either spawn.
    SPAWN_SAFE: { allyZ: -74, enemyZ: 78, radius: 12 },
    QUALITY_DEFAULT: 'high',
  };
})();
