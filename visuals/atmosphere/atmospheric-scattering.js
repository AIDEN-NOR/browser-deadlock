// visuals/atmosphere/atmospheric-scattering.js — Physically Based Scattering Math & GLSL Snippets
// Provides:
// - Henyey-Greenstein Phase Function (forward & back scattering anisotropy g)
// - Beer-Lambert Law transmittance helper
// - Procedural 3D Value Noise + 2-octave fBM (fast for WebGL 1 ray marching)
// - Interleaved Gradient Noise / Blue-Noise-like spatial-temporal dithering to eliminate banding
(function () {
  'use strict';

  const GLSL_SCATTERING = `
    // Henyey-Greenstein phase function (cosTheta = dot(rayDir, lightDir), g in (-1, 1))
    float henyeyGreenstein(float cosTheta, float g) {
      float g2 = g * g;
      float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.001);
      return (1.0 - g2) / (12.5663706 * denom * sqrt(denom));
    }

    // Dual-lobe HG phase for richer forward Mie glow + subtle isotropic ambient fill
    float dualLobePhase(float cosTheta, float g) {
      return mix(0.07957747, henyeyGreenstein(cosTheta, g), 0.78);
    }

    // Spatial-temporal interleaved gradient noise (blue-noise-like spectral distribution)
    float blueNoiseDither(vec2 fragCoord, float frameIndex) {
      vec2 p = fragCoord + vec2(frameIndex * 5.588238, frameIndex * 7.219412);
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    // Fast 3D hash & smooth value noise for non-uniform volumetric fog density
    float hash31(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yxz + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float noise3D(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
      float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
      float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
      float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
      float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
      float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
      float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
      float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
      float nx00 = mix(n000, n100, f.x);
      float nx10 = mix(n010, n110, f.x);
      float nx01 = mix(n001, n101, f.x);
      float nx11 = mix(n011, n111, f.x);
      float nxy0 = mix(nx00, nx10, f.y);
      float nxy1 = mix(nx01, nx11, f.y);
      return mix(nxy0, nxy1, f.z);
    }

    // 2-octave fBM tailored for real-time WebGL 1 ray marching
    float fbm3D(vec3 p) {
      float v = noise3D(p) * 0.65;
      v += noise3D(p * 2.03 + vec3(13.7, 7.1, 19.3)) * 0.35;
      return v;
    }
  `;

  window.AtmosphereScattering = {
    GLSL_SCATTERING,
  };
})();
