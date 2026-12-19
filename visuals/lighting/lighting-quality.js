// visuals/lighting/lighting-quality.js — Unified Quality Presets for Phase 8.0A Dynamic Shadows
// & Phase 8.0B Wet Surface Reflections (Low / Medium / High / Ultra).
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});

  const LIGHTING_PRESETS = {
    low: {
      name: 'low',
      // Phase 8.0A — Dynamic Shadows
      shadowEnabled: true,
      shadowSize: 512,
      shadowHalfExtent: 26,
      shadowCullDist: 42,
      shadowPcfRadius: 0.75,
      shadowSkinned: false,      // lightweight proxy shadow on low
      shadowProps: false,
      shadowLandmarks: true,
      shadowFadeStart: 24,
      shadowFadeEnd: 38,
      contactShadowAlpha: 0.52,
      // Phase 8.0B — Wet Surface Reflections
      reflEnabled: true,
      reflMaxLights: 4,
      reflRippleLayers: 1,
      reflStorefronts: false,
      reflIntensity: 0.58,
      reflMaxDist: 46,
    },
    medium: {
      name: 'medium',
      shadowEnabled: true,
      shadowSize: 1024,
      shadowHalfExtent: 30,
      shadowCullDist: 56,
      shadowPcfRadius: 1.0,
      shadowSkinned: true,
      shadowProps: true,
      shadowLandmarks: true,
      shadowFadeStart: 36,
      shadowFadeEnd: 54,
      contactShadowAlpha: 0.46,
      reflEnabled: true,
      reflMaxLights: 8,
      reflRippleLayers: 1,
      reflStorefronts: true,
      reflIntensity: 0.80,
      reflMaxDist: 64,
    },
    high: {
      name: 'high',
      shadowEnabled: true,
      shadowSize: 1536,
      shadowHalfExtent: 34,
      shadowCullDist: 68,
      shadowPcfRadius: 1.25,
      shadowSkinned: true,
      shadowProps: true,
      shadowLandmarks: true,
      shadowFadeStart: 46,
      shadowFadeEnd: 66,
      contactShadowAlpha: 0.42,
      reflEnabled: true,
      reflMaxLights: 12,
      reflRippleLayers: 2,
      reflStorefronts: true,
      reflIntensity: 1.0,
      reflMaxDist: 80,
    },
    ultra: {
      name: 'ultra',
      shadowEnabled: true,
      shadowSize: 2048,
      shadowHalfExtent: 38,
      shadowCullDist: 78,
      shadowPcfRadius: 1.5,
      shadowSkinned: true,
      shadowProps: true,
      shadowLandmarks: true,
      shadowFadeStart: 56,
      shadowFadeEnd: 78,
      contactShadowAlpha: 0.40,
      reflEnabled: true,
      reflMaxLights: 16,
      reflRippleLayers: 2,
      reflStorefronts: true,
      reflIntensity: 1.12,
      reflMaxDist: 92,
    },
  };

  function resolveLightingQuality(level) {
    const key = String(level || 'high').toLowerCase();
    return LIGHTING_PRESETS[key] || LIGHTING_PRESETS.high;
  }

  V.LIGHTING_PRESETS = LIGHTING_PRESETS;
  V.resolveLightingQuality = resolveLightingQuality;
})();
