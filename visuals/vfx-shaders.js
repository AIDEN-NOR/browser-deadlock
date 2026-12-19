// visuals/vfx-shaders.js — Shared WebGL 1 Shader Library & Program Cache for Phase 9 Ability VFX
// Provides procedural noise, soft radial/SDF particles, smooth energy ribbons, procedural lightning,
// animated abyssal water surfaces, and transparent occult/alchemical magic shaders.
// Strictly WebGL 1 compatible (GLSL ES 1.00), zero external dependencies, clean GPU resource disposal.
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});

  const GLSL_NOISE = `
    float vfxHash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    float vfxNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = vfxHash(i);
      float b = vfxHash(i + vec2(1.0, 0.0));
      float c = vfxHash(i + vec2(0.0, 1.0));
      float d = vfxHash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
    float vfxFbm(vec2 p) {
      float v = 0.0;
      float amp = 0.5;
      for (int i = 0; i < 3; i++) {
        v += amp * vfxNoise(p);
        p = p * 2.07 + vec2(13.1, 7.7);
        amp *= 0.5;
      }
      return v;
    }
  `;

  // 1. BATCHED SOFT PARTICLE SHADER (billboard + velocity-stretched sparks + musical note SDF)
  const PARTICLE_VS = `
    precision highp float;
    attribute vec3 aCenter;
    attribute vec2 aCorner;
    attribute float aSize;
    attribute float aRot;
    attribute vec4 aCol;
    attribute float aKind;
    attribute vec3 aVel;

    uniform mat4 uVP;
    uniform vec3 uCamRight;
    uniform vec3 uCamUp;
    uniform vec3 uCamPos;

    varying vec2 vUV;
    varying vec4 vCol;
    varying float vKind;
    varying float vSeed;

    void main() {
      vec3 wp;
      if (aKind > 0.5 && aKind < 1.5) {
        // Directional velocity-stretched spark
        float spd = length(aVel);
        vec3 dir = spd > 0.05 ? (aVel / spd) : uCamUp;
        vec3 toCam = normalize(uCamPos - aCenter);
        vec3 side = cross(dir, toCam);
        float sl = length(side);
        side = sl > 0.001 ? (side / sl) : uCamRight;
        float stretch = clamp(1.3 + spd * 0.24, 1.3, 4.6);
        wp = aCenter + side * (aCorner.x * aSize * 0.42) + dir * (aCorner.y * aSize * stretch);
      } else {
        float c = cos(aRot), s = sin(aRot);
        vec2 rc = vec2(aCorner.x * c - aCorner.y * s, aCorner.x * s + aCorner.y * c);
        wp = aCenter + (uCamRight * rc.x + uCamUp * rc.y) * aSize;
      }
      vUV = aCorner;
      vCol = aCol;
      vKind = aKind;
      vSeed = aRot;
      gl_Position = uVP * vec4(wp, 1.0);
    }
  `;

  const PARTICLE_FS = `
    precision highp float;
    varying vec2 vUV;
    varying vec4 vCol;
    varying float vKind;
    varying float vSeed;
    uniform float uTime;

    ${GLSL_NOISE}

    void main() {
      float d = length(vUV);
      if (d > 1.0) discard;
      float radial = smoothstep(1.0, 0.0, d);
      vec3 rgb = vCol.rgb;
      float alpha = radial * radial * vCol.a;

      if (vKind < 0.5) {
        // 0: Soft billowing dark supernatural smoke (organic FBM edge, never square)
        float n = vfxFbm(vUV * 2.2 + vec2(vSeed, uTime * 0.45));
        float edge = smoothstep(1.0, 0.12, d + (n - 0.5) * 0.42);
        alpha = edge * edge * vCol.a;
      } else if (vKind < 1.5) {
        // 1: Directional spark (elongated teardrop core + warm halo)
        float ex = abs(vUV.x);
        float ey = abs(vUV.y);
        float core = smoothstep(0.62, 0.0, length(vec2(ex * 1.45, ey * 0.85)));
        float halo = smoothstep(1.0, 0.0, length(vec2(ex * 1.1, ey)));
        rgb = mix(rgb, vec3(1.0, 0.97, 0.88), core * 0.82);
        alpha = (halo * 0.35 + core * 0.95) * vCol.a;
      } else if (vKind < 2.5) {
        // 2: Burning ember (warm flickering coal core)
        float flick = 0.82 + 0.18 * sin(uTime * 16.0 + vSeed * 9.0);
        float core = smoothstep(0.55, 0.0, d);
        rgb = mix(rgb, vec3(1.0, 0.92, 0.55), core * 0.78);
        alpha = (radial * 0.4 + core * 0.85) * flick * vCol.a;
      } else if (vKind < 3.5) {
        // 3: Stylized floating musical note (eighth-note SDF: angled oval head + stem + flag)
        vec2 p = vUV;
        // Tilted oval notehead at bottom-left
        vec2 hp = p - vec2(-0.18, -0.34);
        vec2 hr = vec2(hp.x * 0.86 + hp.y * 0.50, -hp.x * 0.50 + hp.y * 0.86);
        float head = smoothstep(0.28, 0.17, length(vec2(hr.x * 0.82, hr.y * 1.25)));
        // Vertical stem on right side of notehead
        float stemX = smoothstep(0.085, 0.025, abs(p.x - 0.06));
        float stemY = smoothstep(-0.34, -0.26, p.y) * smoothstep(0.58, 0.48, p.y);
        float stem = stemX * stemY;
        // Graceful curved flag sweeping from top of stem
        float fy = 0.48 - 0.55 * max(0.0, p.x - 0.05) + 0.12 * sin(p.x * 7.0);
        float flag = smoothstep(0.11, 0.02, abs(p.y - fy)) *
                     smoothstep(0.03, 0.12, p.x) * smoothstep(0.52, 0.34, p.x);
        float glyph = clamp(max(head, max(stem, flag)), 0.0, 1.0);
        float glow = smoothstep(0.95, 0.0, d) * 0.28;
        rgb = mix(rgb, vec3(1.0, 0.96, 0.78), glyph * 0.7);
        alpha = (glyph * 0.96 + glow) * vCol.a;
      } else if (vKind < 4.5) {
        // 4: Toxic chemical vapor / alchemical mist (curling noise clouds)
        float n = vfxFbm(vUV * 2.5 - vec2(uTime * 0.35, vSeed));
        float soft = smoothstep(1.0, 0.08, d + (n - 0.5) * 0.46);
        rgb *= 0.85 + 0.25 * n;
        alpha = pow(soft, 1.6) * vCol.a;
      } else if (vKind < 5.5) {
        // 5: Liquid / water droplet with specular highlight
        float drop = length(vec2(vUV.x*1.35, vUV.y*.94));
        float body = 1.0-smoothstep(.57,.86,drop);
        rgb += vec3(.24,.35,.4)*smoothstep(.38,.74,drop);
        float spec = 1.0-smoothstep(.02,.29,length(vUV-vec2(-.18,.27)));
        rgb = mix(rgb, vec3(0.94, 0.99, 1.0), spec * 0.85);
        alpha = (body * 0.72 + spec * 0.45) * vCol.a;
      } else if (vKind < 6.5) {
        // 6: Chemical bubble (iridescent translucent rim + specular glint)
        float rim = smoothstep(0.92, 0.70, d) * smoothstep(0.42, 0.72, d);
        float fill = smoothstep(0.85, 0.0, d) * 0.16;
        float glint = smoothstep(0.26, 0.0, length(vUV - vec2(-0.28, 0.28)));
        rgb = mix(rgb, vec3(0.85, 1.0, 0.95), glint * 0.9 + rim * 0.35);
        alpha = (rim * 0.85 + fill + glint * 0.7) * vCol.a;
      } else if (vKind < 7.5) {
        // 7: Soft healing mote (gentle glowing cross-star + mint halo)
        float star = smoothstep(0.18, 0.0, abs(vUV.x)) * smoothstep(0.85, 0.0, abs(vUV.y))
                   + smoothstep(0.18, 0.0, abs(vUV.y)) * smoothstep(0.85, 0.0, abs(vUV.x));
        float core = smoothstep(0.45, 0.0, d);
        rgb = mix(rgb, vec3(0.92, 1.0, 0.96), clamp(core + star * 0.5, 0.0, 1.0) * 0.75);
        alpha = clamp(radial * 0.42 + core * 0.65 + star * 0.45, 0.0, 1.0) * vCol.a;
      } else if (vKind < 8.5) {
        // 8: Faceted salt crystal glint (diamond silhouette + cyan edge)
        float dia = abs(vUV.x) + abs(vUV.y);
        if (dia > 0.95) discard;
        float body = smoothstep(0.95, 0.55, dia);
        float edge = smoothstep(0.55, 0.85, dia) * body;
        rgb = mix(rgb, vec3(0.92, 0.99, 1.0), edge * 0.75 + smoothstep(0.35, 0.0, dia) * 0.4);
        alpha = (body * 0.75 + edge * 0.4) * vCol.a;
      } else if (vKind < 9.5) {
        // 9: Soft energy burst / concentration flare (smooth exponential falloff, never harsh)
        float soft = exp(-d * d * 4.2) * (1.0 - smoothstep(0.75, 1.0, d));
        float core = exp(-d * d * 14.0);
        rgb = mix(rgb, vec3(1.0, 0.97, 0.90), core * 0.7);
        alpha = (soft * 0.75 + core * 0.55) * vCol.a;
      } else {
        // 10: Sea-foam spray (wispy irregular foam tuft)
        float n = vfxNoise(vUV * 3.4 + vec2(vSeed, -uTime * 0.8));
        float edge = smoothstep(1.0, 0.15, d + (n - 0.5) * 0.5);
        rgb = mix(rgb, vec3(0.96, 0.99, 1.0), 0.45 + 0.35 * n);
        alpha = edge * edge * vCol.a;
      }

      if (alpha < 0.008) discard;
      gl_FragColor = vec4(rgb, clamp(alpha, 0.0, 1.0));
    }
  `;

  // 2. SMOOTH ENERGY RIBBON / TRAIL / SPECTRAL CHAIN / PROCEDURAL LIGHTNING SHADER
  const RIBBON_VS = `
    precision highp float;
    attribute vec3 aPos;
    attribute vec2 aUV;
    attribute vec4 aCol;
    attribute float aStyle;

    uniform mat4 uVP;

    varying vec2 vUV;
    varying vec4 vCol;
    varying float vStyle;

    void main() {
      vUV = aUV;
      vCol = aCol;
      vStyle = aStyle;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const RIBBON_FS = `
    precision highp float;
    varying vec2 vUV;
    varying vec4 vCol;
    varying float vStyle;
    uniform float uTime;

    ${GLSL_NOISE}

    void main() {
      // vUV.x = 0..1 along ribbon length, vUV.y = 0..1 across width (0.5 = center)
      float crossDist = abs(vUV.y - 0.5) * 2.0;
      float endFade = smoothstep(0.0, 0.07, vUV.x) * smoothstep(1.0, 0.90, vUV.x);
      vec3 rgb = vCol.rgb;
      float alpha = 0.0;

      if (vStyle < 0.5) {
        // 0: Luminous energy ribbon (Maestro musical ribbons, Sulfur flask trails)
        float flow = vfxNoise(vec2(vUV.x * 7.0 - uTime * 5.0, vUV.y * 2.5));
        float core = exp(-crossDist * crossDist * 7.5);
        float aura = smoothstep(1.0, 0.0, crossDist);
        rgb = mix(rgb, vec3(1.0, 0.96, 0.84), core * 0.65);
        alpha = (aura * aura * (0.55 + 0.45 * flow) + core * 0.65) * endFade * vCol.a;
      } else if (vStyle < 1.5) {
        // 1: Golden fire streak (Maestro Q streaks)
        float turb = vfxFbm(vec2(vUV.x * 9.0 - uTime * 8.5, vUV.y * 3.0));
        float edge = smoothstep(1.0, 0.05, crossDist + (turb - 0.5) * 0.45);
        float core = smoothstep(0.45, 0.0, crossDist);
        rgb = mix(rgb, vec3(1.0, 0.93, 0.62), core * 0.8);
        alpha = (edge * 0.7 + core * 0.65) * endFade * vCol.a;
      } else if (vStyle < 2.5) {
        // 2: Life-drain siphon stream (Sister Sulfur E: directional pulses traveling enemy -> player)
        float pulse = 0.55 + 0.45 * sin(vUV.x * 22.0 - uTime * 14.0);
        float wisp = vfxNoise(vec2(vUV.x * 10.0 - uTime * 6.5, vUV.y * 3.0));
        float core = exp(-crossDist * crossDist * 9.0);
        float aura = smoothstep(1.0, 0.0, crossDist);
        rgb = mix(rgb, vec3(0.84, 1.0, 0.96), core * 0.75 * pulse);
        alpha = (aura * aura * (0.45 + 0.55 * wisp) + core * (0.55 + 0.45 * pulse)) * endFade * vCol.a;
      } else if (vStyle < 3.5) {
        // 3: Spectral chain (Cobb E & R: interlocking segmented chain links + abyssal glow)
        float linkU = fract(vUV.x * 14.0);
        float linkIdx = floor(vUV.x * 14.0);
        float odd = mod(linkIdx, 2.0);
        // Alternating flat-on and edge-on chain links
        float linkW = mix(0.68, 0.24, odd);
        float dx = abs(linkU - 0.5) * 2.0;
        float dy = crossDist;
        float ringOuter = smoothstep(1.0, 0.72, max(dx, dy / max(linkW, 0.15)));
        float ringHole = mix(smoothstep(0.45, 0.62, max(dx * 1.15, dy / max(linkW * 0.58, 0.1))), 1.0, odd);
        float link = ringOuter * ringHole;
        float sheen = 0.7 + 0.3 * sin(vUV.x * 30.0 - uTime * 7.0);
        float aura = smoothstep(1.0, 0.0, crossDist) * 0.26;
        rgb = mix(vec3(0.32, 0.26, 0.24), rgb * 1.25, 0.65 + 0.35 * sheen);
        rgb = mix(rgb, vec3(0.75, 0.98, 1.0), link * 0.45 * sheen);
        alpha = (link * 0.92 + aura) * endFade * vCol.a;
      } else {
        // 4: Procedural branching lightning (Maestro E & R: deep outer glow + white-hot core)
        float flick = 0.85 + 0.15 * sin(uTime * 48.0 + vUV.x * 19.0);
        float core = exp(-crossDist * crossDist * 16.0);
        float mid = exp(-crossDist * crossDist * 3.8);
        float outer = smoothstep(1.0, 0.0, crossDist);
        rgb = mix(rgb, vec3(0.96, 0.92, 1.0), core * 0.94);
        alpha = (outer * 0.28 + mid * 0.62 + core * 1.0) * flick * endFade * vCol.a;
      }

      if (alpha < 0.008) discard;
      gl_FragColor = vec4(rgb, clamp(alpha, 0.0, 1.0));
    }
  `;

  // 3. ANIMATED ABYSSAL WATER & OCEAN VORTEX SHADER (Cobb Q, E, R)
  const WATER_VS = `
    precision highp float;
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUV;

    uniform mat4 uVP;
    uniform mat4 uModel;
    uniform float uTime;
    uniform vec4 uParams; // x: alpha, y: flowSpeed, z: foamAmount, w: mode

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUV;

    void main() {
      vec3 pos = aPos;
      float mode = uParams.w;
      if (mode < 0.5) {
        // Mode 0: Tidal wave crest subtle animated ripple
        float lip = smoothstep(.44,1.,aUV.y);
        float swell = sin(aUV.x*21.-uTime*8.) + .48*sin(aUV.x*47.+uTime*12.);
        pos.y += swell*.118*lip;
        pos.xz *= 1. + lip*.029*swell;
        pos.z += cos(aUV.x * 12.0 + uTime * 7.0) * 0.035 * aUV.y;
      } else if (mode < 1.5) {
        // Mode 1: Whirlpool ground surface concentric churn
        float r = length(aPos.xz);
        float ang = atan(aPos.z, aPos.x);
        pos.y += sin(ang * 5.0 - r * 7.0 - uTime * 6.5) * 0.055 * smoothstep(0.05, 0.35, r) * (1.0 - smoothstep(0.82, 1.0, r));
      } else if (mode < 2.5) {
        // Mode 2: Rising water sheet / geyser ripple
        pos.x += sin(aUV.y * 10.0 - uTime * 11.0) * 0.04 * aUV.y;
        pos.z += cos(aUV.y * 10.0 - uTime * 11.0) * 0.04 * aUV.y;
      }
      vec4 wp = uModel * vec4(pos, 1.0);
      vWorldPos = wp.xyz;
      mat3 basis = mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz);
      vNorm = normalize(basis * aNorm);
      vUV = aUV;
      gl_Position = uVP * wp;
    }
  `;

  const WATER_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUV;

    uniform vec3 uCamPos;
    uniform float uTime;
    uniform vec3 uColorDeep;
    uniform vec3 uColorMid;
    uniform vec3 uColorFoam;
    uniform vec4 uParams; // x: alpha, y: flowSpeed, z: foamAmount, w: mode

    ${GLSL_NOISE}

    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorldPos);
      float fres = pow(1.0 - abs(dot(N, V)), 2.2);
      float alpha = uParams.x;
      float speed = uParams.y;
      float foamAmt = uParams.z;
      float mode = uParams.w;

      vec3 col = uColorDeep;
      float outA = alpha;

      if (mode < 0.5) {
        // Mode 0: Cobb Q Crescent Tidal Wave (deep ocean base -> turquoise body -> foaming white crest)
        float n1 = vfxFbm(vec2(vUV.x * 6.0, vUV.y * 4.0 - uTime * speed));
        float n2 = vfxNoise(vec2(vUV.x * 14.0 + n1, vUV.y * 8.0 - uTime * speed * 1.4));
        float crest = smoothstep(0.58, 0.96, vUV.y + (n1 - 0.5) * 0.22);
        float foam = smoothstep(0.68, 0.94, vUV.y + (n2 - 0.45) * 0.30) * foamAmt;
        col = mix(uColorDeep, uColorMid, smoothstep(0.05, 0.72, vUV.y) * (0.75 + 0.35 * n1));
        col = mix(col, uColorFoam, clamp(foam + crest * 0.45, 0.0, 1.0));
        col += uColorMid * fres * 0.55;
        float edgeX = smoothstep(0.0, 0.14, vUV.x) * smoothstep(1.0, 0.86, vUV.x);
        float edgeY = smoothstep(0.0, 0.12, vUV.y) * smoothstep(1.0, 0.92, vUV.y);
        outA = alpha * edgeX * (0.45 + 0.55 * edgeY) * (0.65 + 0.35 * foam + 0.25 * fres);
      } else if (mode < 1.5) {
        // Mode 1: Cobb R Abyssal Whirlpool (polar spiral arms + dark central abyss + churning foam)
        vec2 p = (vUV - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        // Logarithmic spiral coordinates
        float spiral = ang * 3.0 + r * 9.5 - uTime * speed;
        float arm = 0.5 + 0.5 * sin(spiral);
        float n = vfxFbm(vec2(ang * 2.2 + r * 4.0, r * 5.0 - uTime * speed * 0.65));
        float foamStreak = smoothstep(0.56, 0.92, arm * 0.65 + n * 0.55) * smoothstep(0.14, 0.32, r) * (1.0 - smoothstep(0.82, 1.0, r));
        float outerRing = smoothstep(0.76, 0.90, r) * (1.0 - smoothstep(0.92, 1.0, r));
        float abyssCore = smoothstep(0.32, 0.04, r);
        col = mix(uColorDeep, uColorMid, arm * 0.55 + n * 0.35);
        col = mix(col, uColorFoam, clamp((foamStreak + outerRing * 0.85) * foamAmt, 0.0, 1.0));
        // Dark supernatural central vortex
        col = mix(col, vec3(0.01, 0.04, 0.09), abyssCore * 0.88);
        float radialFade = (1.0 - smoothstep(0.82, 1.0, r));
        outA = alpha * radialFade * (0.42 + 0.45 * foamStreak + 0.48 * abyssCore + 0.4 * outerRing);
      } else if (mode < 2.5) {
        // Mode 2: Curved rising water sheet / erupting geyser column
        float n = vfxFbm(vec2(vUV.x * 5.0, vUV.y * 5.0 - uTime * speed));
        float streak = smoothstep(0.35, 0.85, n);
        float tipFoam = smoothstep(0.62, 0.96, vUV.y + (n - 0.5) * 0.25);
        col = mix(uColorDeep, uColorMid, 0.45 + 0.55 * streak);
        col = mix(col, uColorFoam, clamp(tipFoam * foamAmt + fres * 0.35, 0.0, 1.0));
        float edgeX = smoothstep(0.0, 0.16, vUV.x) * smoothstep(1.0, 0.84, vUV.x);
        float edgeY = smoothstep(0.0, 0.14, vUV.y) * smoothstep(1.0, 0.72, vUV.y);
        outA = alpha * edgeX * edgeY * (0.5 + 0.5 * streak + 0.3 * fres);
      } else {
        // Mode 3: Cobb E Spectral Salt-Water Shield Surface (flowing water + turquoise energy veins)
        float n = vfxFbm(vec2(vUV.x * 6.0 + uTime * 0.8, vUV.y * 4.0 - uTime * speed));
        float vein = smoothstep(0.68, 0.88, vfxNoise(vec2(vUV.x * 12.0 - uTime * 1.4, vUV.y * 10.0 + uTime * 1.1)));
        col = mix(uColorDeep, uColorMid, 0.4 + 0.6 * n);
        col = mix(col, uColorFoam, clamp(fres * 0.75 + vein * 0.65, 0.0, 1.0));
        float vEdge = smoothstep(0.0, 0.15, vUV.y) * smoothstep(1.0, 0.82, vUV.y);
        outA = alpha * vEdge * (0.14 + 0.58 * fres + 0.35 * vein);
      }

      if (outA < 0.008) discard;
      gl_FragColor = vec4(col, clamp(outA, 0.0, 0.95));
    }
  `;

  // 4. TRANSPARENT MAGIC / OCCULT / ALCHEMICAL SURFACE SHADER (Maestro Q/R, Sulfur Q/E/R, Shockwaves)
  const MAGIC_VS = `
    precision highp float;
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUV;

    uniform mat4 uVP;
    uniform mat4 uModel;

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUV;

    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      mat3 basis = mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz);
      vNorm = normalize(basis * aNorm);
      vUV = aUV;
      gl_Position = uVP * wp;
    }
  `;

  const MAGIC_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUV;

    uniform vec3 uCamPos;
    uniform float uTime;
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    uniform vec4 uParams; // x: alpha, y: progress (0..1), z: pulse, w: mode

    ${GLSL_NOISE}

    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorldPos);
      float fres = pow(1.0 - abs(dot(N, V)), 2.1);
      float alpha = uParams.x;
      float prog = uParams.y;
      float pulse = uParams.z;
      float mode = uParams.w;

      vec3 col = uColorA;
      float outA = 0.0;

      if (mode < 0.5) {
        // Mode 0: Expanding Shockwave / Pressure Ring / Ground Ripple
        vec2 p = (vUV - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float distort = (vfxNoise(vec2(ang * 3.0, r * 4.0 - uTime * 5.0)) - 0.5) * 0.08 * pulse;
        float rr = r + distort;
        float ring = smoothstep(0.62, 0.86, rr) * (1.0 - smoothstep(0.89, 1.0, rr));
        float inner = smoothstep(0.40, 0.72, rr) * (1.0 - smoothstep(0.75, 0.90, rr)) * 0.45;
        col = mix(uColorB, uColorA, ring);
        outA = alpha * (ring * 0.92 + inner);
      } else if (mode < 1.5) {
        // Mode 1: Maestro R Intricate Occult Musical Circle (ground mandala)
        vec2 p = (vUV - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        // Multiple counter-rotating concentric rings
        float rOuter = smoothstep(0.93, 0.96, r) * (1.0 - smoothstep(0.975, 1.0, r));
        float rMid1  = smoothstep(0.74, 0.765, r) * (1.0 - smoothstep(0.775, 0.80, r));
        float rMid2  = smoothstep(0.52, 0.54, r) * (1.0 - smoothstep(0.55, 0.57, r));
        float rInner = smoothstep(0.26, 0.28, r) * (1.0 - smoothstep(0.29, 0.31, r));
        // Musical 5-line staff band between r=0.58 and r=0.72
        float staffBand = smoothstep(0.57, 0.59, r) * (1.0 - smoothstep(0.71, 0.73, r));
        float staffLines = smoothstep(0.78, 0.96, abs(sin((r - 0.58) * 112.0))) * staffBand * 0.55;
        // Animated musical notation pulses rotating along staff
        float noteAng = ang + uTime * 0.75;
        float notes = smoothstep(0.86, 0.98, sin(noteAng * 12.0)) * staffBand * 0.85;
        // 12 Art-Deco radial spokes
        float spokeAng = ang - uTime * 0.35;
        float spokes = smoothstep(0.95, 0.995, abs(cos(spokeAng * 6.0))) * smoothstep(0.28, 0.34, r) * (1.0 - smoothstep(0.92, 0.96, r)) * 0.45;
        // Expanding storm beat pulse wave
        float waveR = fract(uTime * 0.65 + pulse * 0.25);
        float wave = smoothstep(waveR - 0.08, waveR, r) * (1.0 - smoothstep(waveR, waveR + 0.07, r)) * (1.0 - waveR) * 0.65;
        float pattern = clamp(rOuter + rMid1 * 0.9 + rMid2 * 0.75 + rInner * 0.8 + staffLines + notes + spokes + wave, 0.0, 1.0);
        // Preserve combat visibility inside circle: keep interior mostly transparent
        float subtleFill = (1.0 - smoothstep(0.25, 0.98, r)) * 0.08;
        col = mix(uColorB, uColorA, clamp(rOuter + notes + rInner + wave, 0.0, 1.0));
        col += vec3(0.45, 0.32, 0.12) * pulse * pattern;
        outA = alpha * (pattern * 0.9 + subtleFill);
      } else if (mode < 2.5) {
        // Mode 2: Sister Sulfur R Transparent Alchemical Hemisphere Dome
        // Crystal-clear visibility inside, Fresnel rim, flowing noise, geometric alchemical lattice
        float flow = vfxFbm(vec2(vUV.x * 6.0 + uTime * 0.25, vUV.y * 4.0 - uTime * 0.38));
        // Thin geometric medical/alchemical lattice (diagonal diamond grid + horizontal rings)
        float gx = abs(sin((vUV.x * 12.0 + vUV.y * 6.0) * 3.14159));
        float gy = abs(sin((vUV.x * 12.0 - vUV.y * 6.0) * 3.14159));
        float grid = (smoothstep(0.96, 0.995, gx) + smoothstep(0.96, 0.995, gy)) * 0.42;
        // Slow healing wave moving vertically across the dome
        float wave = smoothstep(0.14, 0.0, abs(vUV.y - fract(uTime * 0.32))) * 0.48;
        float healFlash = pulse * (0.28 + 0.45 * fres);
        // Base rim glow where dome meets ground
        float baseRim = smoothstep(0.20, 0.0, vUV.y) * 0.55;
        col = mix(uColorA, uColorB, clamp(vUV.y * 0.85 + flow * 0.35, 0.0, 1.0));
        col += vec3(0.35, 0.75, 0.65) * (wave + healFlash + grid * 0.5);
        // Very restrained interior opacity so enemies & allies remain completely readable
        float interior = 0.025 + 0.035 * flow;
        outA = alpha * clamp(interior + fres * 0.32 + grid * (0.23 + 0.32 * fres) + wave * 0.2 + baseRim * 0.58 + healFlash * 0.18, 0.0, 0.48);
      } else if (mode < 3.5) {
        // Mode 3: Maestro Q Expanding Curved Sonic Wave Arc
        float edgeX = smoothstep(0.0, 0.18, vUV.x) * smoothstep(1.0, 0.82, vUV.x);
        float edgeY = smoothstep(0.0, 0.20, vUV.y) * smoothstep(1.0, 0.78, vUV.y);
        float harm = 0.5 + 0.5 * sin(vUV.x * 26.0 + uTime * 16.0);
        float n = vfxNoise(vec2(vUV.x * 8.0, vUV.y * 5.0 - uTime * 7.0));
        float leading = smoothstep(0.38, 0.88, vUV.y);
        col = mix(uColorB, uColorA, leading * 0.75 + 0.25 * harm);
        col = mix(col, vec3(1.0, 0.96, 0.82), leading * smoothstep(0.65, 0.95, vUV.y) * 0.7);
        outA = alpha * edgeX * edgeY * (0.42 + 0.42 * leading + 0.25 * n);
      } else if (mode < 4.5) {
        // Mode 4: Vertical Golden Light Shaft (Maestro R)
        float vFade = smoothstep(0.0, 0.14, vUV.y) * smoothstep(1.0, 0.12, vUV.y);
        float shimmer = 0.78 + 0.22 * sin(vUV.x * 18.0 + uTime * 4.5);
        float edge = pow(abs(dot(N, V)), 1.25);
        col = mix(uColorB, uColorA, 0.65 + 0.35 * shimmer);
        outA = alpha * vFade * edge * shimmer * (0.55 + 0.45 * pulse);
      } else if (mode < 5.5) {
        // Mode 5: Ground Chemical Residue / Wet Reflection Pool (Sulfur Q, wet pavement glow)
        vec2 p = (vUV - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float n = vfxFbm(p * 3.0 + vec2(uTime * 0.35, -uTime * 0.25));
        float caustic = smoothstep(0.52, 0.86, vfxNoise(p * 7.0 + vec2(uTime * 0.9, uTime * 0.6)));
        float edge = smoothstep(1.0, 0.18, r + (n - 0.5) * 0.38);
        col = mix(uColorB, uColorA, 0.45 + 0.55 * caustic);
        outA = alpha * edge * (0.48 + 0.35 * caustic);
      } else {
        // Mode 6: Translucent Glass Flask with Luminous Swirling Liquid Inside (Sulfur Q)
        float liquid = smoothstep(0.62, 0.48, vUV.y + sin(vUV.x * 12.0 + uTime * 10.0) * 0.05);
        col = mix(uColorB, uColorA, liquid);
        col += vec3(0.85, 0.98, 0.94) * fres * 0.85;
        outA = alpha * clamp(0.28 + liquid * 0.62 + fres * 0.55, 0.0, 0.95);
      }

      if (outA < 0.008) discard;
      gl_FragColor = vec4(col, clamp(outA, 0.0, 0.96));
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[VFXShaders] Compile error:', gl.getShaderInfoLog(sh));
      }
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function linkProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[VFXShaders] Link error:', gl.getProgramInfoLog(prog));
      }
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  class VFXShaderLibrary {
    constructor(gl) {
      this.gl = gl || null;
      this.programs = {};
      this.ready = false;
      this.error = null;
      if (gl) this.init(gl);
    }

    init(gl) {
      if (this.ready || !gl) return this.ready;
      this.gl = gl;

      const pProg = linkProgram(gl, PARTICLE_VS, PARTICLE_FS);
      const rProg = linkProgram(gl, RIBBON_VS, RIBBON_FS);
      const wProg = linkProgram(gl, WATER_VS, WATER_FS);
      const mProg = linkProgram(gl, MAGIC_VS, MAGIC_FS);

      if (!pProg || !rProg || !wProg || !mProg) {
        this.error = 'Failed to compile one or more VFX shaders';
        this.dispose(gl);
        return false;
      }

      this.programs.particle = {
        prog: pProg,
        a: {
          center: gl.getAttribLocation(pProg, 'aCenter'),
          corner: gl.getAttribLocation(pProg, 'aCorner'),
          size: gl.getAttribLocation(pProg, 'aSize'),
          rot: gl.getAttribLocation(pProg, 'aRot'),
          col: gl.getAttribLocation(pProg, 'aCol'),
          kind: gl.getAttribLocation(pProg, 'aKind'),
          vel: gl.getAttribLocation(pProg, 'aVel'),
        },
        u: {
          vp: gl.getUniformLocation(pProg, 'uVP'),
          right: gl.getUniformLocation(pProg, 'uCamRight'),
          up: gl.getUniformLocation(pProg, 'uCamUp'),
          camPos: gl.getUniformLocation(pProg, 'uCamPos'),
          time: gl.getUniformLocation(pProg, 'uTime'),
        },
      };

      this.programs.ribbon = {
        prog: rProg,
        a: {
          pos: gl.getAttribLocation(rProg, 'aPos'),
          uv: gl.getAttribLocation(rProg, 'aUV'),
          col: gl.getAttribLocation(rProg, 'aCol'),
          style: gl.getAttribLocation(rProg, 'aStyle'),
        },
        u: {
          vp: gl.getUniformLocation(rProg, 'uVP'),
          time: gl.getUniformLocation(rProg, 'uTime'),
        },
      };

      this.programs.water = {
        prog: wProg,
        a: {
          pos: gl.getAttribLocation(wProg, 'aPos'),
          norm: gl.getAttribLocation(wProg, 'aNorm'),
          uv: gl.getAttribLocation(wProg, 'aUV'),
        },
        u: {
          vp: gl.getUniformLocation(wProg, 'uVP'),
          model: gl.getUniformLocation(wProg, 'uModel'),
          camPos: gl.getUniformLocation(wProg, 'uCamPos'),
          time: gl.getUniformLocation(wProg, 'uTime'),
          colorDeep: gl.getUniformLocation(wProg, 'uColorDeep'),
          colorMid: gl.getUniformLocation(wProg, 'uColorMid'),
          colorFoam: gl.getUniformLocation(wProg, 'uColorFoam'),
          params: gl.getUniformLocation(wProg, 'uParams'),
        },
      };

      this.programs.magic = {
        prog: mProg,
        a: {
          pos: gl.getAttribLocation(mProg, 'aPos'),
          norm: gl.getAttribLocation(mProg, 'aNorm'),
          uv: gl.getAttribLocation(mProg, 'aUV'),
        },
        u: {
          vp: gl.getUniformLocation(mProg, 'uVP'),
          model: gl.getUniformLocation(mProg, 'uModel'),
          camPos: gl.getUniformLocation(mProg, 'uCamPos'),
          time: gl.getUniformLocation(mProg, 'uTime'),
          colorA: gl.getUniformLocation(mProg, 'uColorA'),
          colorB: gl.getUniformLocation(mProg, 'uColorB'),
          params: gl.getUniformLocation(mProg, 'uParams'),
        },
      };

      this.ready = true;
      return true;
    }

    // Restore engine3d.js WebGL state cleanly after any custom VFX pass
    restoreState(r) {
      const gl = r && r.gl;
      if (!gl) return;
      // Disable extra attrib arrays above index 3 (engine3d uses 0..3)
      for (let i = 4; i < 8; i++) {
        gl.disableVertexAttribArray(i);
      }
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (r.prog) gl.useProgram(r.prog);
      r.boundMesh = null;
    }

    dispose(gl) {
      const g = gl || this.gl;
      if (g) {
        for (const k in this.programs) {
          if (this.programs[k] && this.programs[k].prog) {
            g.deleteProgram(this.programs[k].prog);
          }
        }
      }
      this.programs = {};
      this.ready = false;
    }
  }

  V.VFXShaderLibrary = VFXShaderLibrary;
  V.VFX_SHADER_SOURCES = {
    PARTICLE_VS, PARTICLE_FS,
    RIBBON_VS, RIBBON_FS,
    WATER_VS, WATER_FS,
    MAGIC_VS, MAGIC_FS,
  };
})();
