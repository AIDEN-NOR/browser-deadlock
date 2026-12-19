// visuals/living-city/config.js — Living City tuning + quality presets (Phase 9)
// Pure data. No side effects. Loaded first in the living-city module set.
// All distances are metres, times seconds, angles radians.
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  // Deterministic master seed for cosmetic placement. Independent of gameplay RNG.
  const MASTER_SEED = 0x9C1F47;

  // Quality presets. Each module reads the slice it needs from the active preset.
  const PRESETS = {
    low: {
      name: 'low',
      steam: {
        maxSources: 6, puffsPerSource: 3, maxParticles: 90,
        baseSize: 1.5, rise: 1.4, spread: 0.35, windFactor: 0.9, life: 2.6, lightResponse: 0.55,
      },
      street: { maxObjects: 14, maxPapers: 3, fanSpin: false, drawBudget: 10, drawRadius: 70 },
      windows: { activeBuildings: 4, lightsPerBuilding: 3, silhouettesPerBuilding: 1, curtainMotion: false, drawBudget: 4, drawRadius: 50, figureBudget: 0 },
      light: { nearLampBudget: 1, pool: 1, windowGlow: true },
      lightning: { maxBolts: 1, segments: 6, branchDepth: 1, skyFlash: true, groundFlash: true },
      audio: { maxSources: 4, ambientGain: 0.5, spatial: true },
      shadows: { enable: false }
    },
    medium: {
      name: 'medium',
      steam: {
        maxSources: 12, puffsPerSource: 4, maxParticles: 190,
        baseSize: 1.5, rise: 1.4, spread: 0.35, windFactor: 1.0, life: 2.9, lightResponse: 0.75
      },
      street: { maxObjects: 26, maxPapers: 6, fanSpin: true, drawBudget: 11, drawRadius: 90 },
      windows: { activeBuildings: 8, lightsPerBuilding: 5, silhouettesPerBuilding: 1, curtainMotion: true, drawBudget: 6, drawRadius: 62, figureBudget: 1 },
      light: { nearLampBudget: 2, pool: 2, windowGlow: true },
      lightning: { maxBolts: 2, segments: 8, branchDepth: 2, skyFlash: true, groundFlash: true },
      audio: { maxSources: 6, ambientGain: 0.7, spatial: true },
      shadows: { enable: false }
    },
    high: {
      name: 'high',
      steam: {
        maxSources: 20, puffsPerSource: 5, maxParticles: 340,
        baseSize: 1.5, rise: 1.4, spread: 0.38, windFactor: 1.1, life: 3.1, lightResponse: 0.9
      },
      street: { maxObjects: 40, maxPapers: 10, fanSpin: true, drawBudget: 16, drawRadius: 105 },
      windows: { activeBuildings: 14, lightsPerBuilding: 7, silhouettesPerBuilding: 2, curtainMotion: true, drawBudget: 8, drawRadius: 72, figureBudget: 2 },
      light: { nearLampPool: 3, pool: 3, windowGlow: true },
      lightning: { maxBolts: 2, segments: 11, branchDepth: 3, skyFlash: true, groundFlash: true },
      audio: { maxSources: 6, ambientGain: 0.85, spatial: true },
      shadows: { enable: false }
    }
  };

  // Ambient audio catalog: one-shot "spatial emitter" archetypes placed in the world.
  // gain is relative to the ambient bus (always well below combat).
  const AUDIO_SOURCES = [
    { kind: 'steam_hiss', distMin: 5,  distMax: 95,  gain: 0.30, minGap: 6.0,  maxGap: 16.0, pitch: [0.90, 1.10] },
    { kind: 'creak',      distMin: 6,  distMax: 100, gain: 0.28, minGap: 11.0, maxGap: 28.0, pitch: [0.80, 1.15] },
    { kind: 'drip',       distMin: 4,  distMax: 55,  gain: 0.22, minGap: 3.0,  maxGap: 9.0,  pitch: [0.95, 1.25] },
    { kind: 'buzz',       distMin: 3,  distMax: 40,  gain: 0.16, minGap: 7.0,  maxGap: 18.0, pitch: [0.97, 1.02] },
    { kind: 'whistle',    distMin: 30, distMax: 140, gain: 0.20, minGap: 40.0, maxGap: 90.0, pitch: [0.98, 1.02] },
    { kind: 'machinery',  distMin: 18, distMax: 120, gain: 0.20, minGap: 18.0, maxGap: 45.0, pitch: [0.94, 1.06] }
  ];

  LC.config = {
    MASTER_SEED: MASTER_SEED,
    PRESETS: PRESETS,
    AUDIO_SOURCES: AUDIO_SOURCES,
    // A single shared wind profile — Living City responds to the engine's AtmosphereWind.
    WIND: {
      gustResponse: { metal: 0.25, fabric: 1.0, cable: 0.7, paper: 1.6, banner: 1.15 }
    },
    // Lightning timing (spec: ~35–100 s between strikes in active storms).
    LIGHTNING: {
      stormMinGap: 35.0,
      stormMaxGap: 100.0,
      calmGap: 999.0,
      secondaryChance: 0.5,
      thunderSpeed: 343.0,
      defaultQuality: 'high'
    },
    STEAM: {
      manholeRise: 0.05,
      drainRise: 0.03,
      pipeRise: 0.55,
      streetlightWarm: [1.0, 0.72, 0.36]
    },
    // Cosmetic random seed sources per subsystem (independent generators).
    SEEDS: {
      steam: 0, sheets: 0, street: 0, windows: 0, lightning: 0, audio: 0
    }
  };
})();
