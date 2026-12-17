// visuals/atmosphere/soft-particles.js — Soft Particle Depth-Fade & Point-Light Smoke Illumination Helpers
// Provides GLSL snippets consumed by AtmosphereParticleSystem when WEBGL_depth_texture is available:
// - Eliminates hard geometry intersection seams on ground, walls & pillars
// - Clips occluded particles against scene depth while rendering to colorOnlyFbo (zero feedback loop)
// - Lights alpha-blended smoke/steam/fog particles using the 8 nearest dynamic point lights
(function () {
  'use strict';

  const GLSL_SOFT_PARTICLES = `
    // Soft depth intersection fade + depth occlusion test against WEBGL_depth_texture
    float computeSoftParticleFade(
      sampler2D sceneDepthTex,
      vec2 screenUv,
      float fragDepth01,
      float nearP,
      float farP,
      float softRange
    ) {
      float sceneDepth01 = texture2D(sceneDepthTex, screenUv).r;
      float sceneLin = (2.0 * nearP * farP) / max(farP + nearP - (sceneDepth01 * 2.0 - 1.0) * (farP - nearP), 0.0001);
      float partLin  = (2.0 * nearP * farP) / max(farP + nearP - (fragDepth01  * 2.0 - 1.0) * (farP - nearP), 0.0001);
      float diff = sceneLin - partLin;
      if (diff <= -0.02) return 0.0;
      return smoothstep(0.0, max(softRange, 0.05), diff);
    }

    // Dynamic illumination of smoke/steam/fog particles by nearest point lights
    vec3 computeSmokePointLighting(vec3 worldPos, vec4 lightPos[8], vec3 lightCol[8]) {
      vec3 acc = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        float rad = lightPos[i].w;
        if (rad > 0.1) {
          vec3 d = lightPos[i].xyz - worldPos;
          float dist2 = dot(d, d);
          float r2 = rad * rad;
          if (dist2 < r2) {
            float att = 1.0 - sqrt(dist2) / rad;
            acc += lightCol[i] * (att * att) * 0.72;
          }
        }
      }
      return acc;
    }
  `;

  window.AtmosphereSoftParticles = {
    GLSL_SOFT_PARTICLES,
  };
})();
