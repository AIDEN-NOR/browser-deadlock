# Phase 9 — Cinematic Ability VFX Overhaul Report

## 1. Architecture & Core Framework
Phase 9 replaces all primitive ability visuals in **Cursed Apple (`browser-deadlock`)** with a modular, allocation-free, WebGL 1 shader-based ability VFX pipeline that integrates cleanly with `engine3d.js`, `game.js`, `visuals/road-damage.js`, `visuals/combat-aftermath.js`, `visuals/destruction.js`, and `visuals/atmosphere/`.

### New & Updated Modules
- **`visuals/vfx-shaders.js`** — Shared WebGL 1 (`GLSL ES 1.00`, `precision highp float`) shader library & program cache with procedural value noise, 3-octave FBM, and four dedicated shader programs:
  - **Batched Soft Particle Shader**: Camera-facing billboards + velocity-stretched directional sparks, zero square edges, covering 11 procedural SDF/noise particle types (`smoke`, `spark`, `ember`, `note` eighth-note SDF, `vapor`, `droplet`, `bubble`, `heal_mote`, `crystal`, `flash`, `foam`).
  - **Smooth Energy Ribbon / Trail / Chain / Lightning Shader**: Tapered cross-section Gaussian falloff, animated UV flow, interlocking procedural chain-link modulation, and white-hot plasma lightning core + deep outer aura.
  - **Animated Abyssal Water Surface Shader**: Procedural vertex wave churn, Fresnel specular rim, swirling logarithmic spiral foam patterns, deep ocean blue → turquoise → white sea foam transitions, and soft edge fade.
  - **Transparent Magic & Alchemical Surface Shader**: Shockwave pressure rings, Maestro's rotating occult musical ground mandala (5-line staff, rotating notation, Art-Deco spokes), Sister Sulfur's transparent Fresnel alchemical hemisphere dome with geometric lattice and healing waves, curved golden sonic wave arcs, vertical golden light shafts, ground chemical residue pools, and translucent glass flasks with swirling interior liquid.
- **`visuals/vfx-particles.js`** — Fixed-capacity pooled particle engine (`VFXParticlePool`) with `LOW` (150), `MEDIUM` (400), and `HIGH`/`ULTRA` (900) budgets, pre-allocated `Float32Array` staging buffers (`gl.DYNAMIC_DRAW` + `gl.bufferSubData`), **at most 2 batched draw calls per frame** (1 alpha-blended pass + 1 additive pass), distance culling, wind integration, and seeded variation.
- **`visuals/vfx-ribbons.js`** — Pooled ribbon, curved Bezier life-drain stream, spiral ribbon, and catenary spectral chain renderer (`VFXRibbonPool`) rendered in **1 batched draw call per frame** with live entity endpoint tracking.
- **`visuals/vfx-lightning.js`** — Procedural branching lightning renderer (`VFXLightningPool`) rendered in **1 batched draw call per frame** with 20 Hz continuous geometry jitter, irregular branches, secondary arcs, sequential chain-order propagation, and short-lived afterglow.
- **`visuals/vfx-water.js`** — Smooth curved procedural WebGL meshes (`VFXWaterSystem`) for Cobb's ~70° crescent tidal wave, rotating abyssal whirlpool funnel, curved rising water sheets, erupting geysers, flowing spectral water shield shell, and 6 faceted salt-crystal armor plates.
- **`visuals/vfx-magic.js`** — Smooth curved procedural WebGL meshes (`VFXMagicSystem`) for shockwave rings, Maestro's curved sonic waves, musical ground circle, vertical light shafts, Sister Sulfur's rotating glass flasks, chemical residue pools, torso absorption aura, and transparent alchemical hemisphere dome.
- **`visuals/ability-vfx.js`** — `AbilityVFX` orchestrator managing all 5 subsystems, temporary auto-decaying dynamic point lights (`addDynamicLights`), wet-pavement reflection boosts, automatic Cobb shield absorption/depletion detection, quality sync, `reset()`, `dispose(gl)`, and live `getStats()`.
- **`game.js` & `index.html`** — Minimal, isolated integration in `castPyromancy()`, `castChainLightning()`, `castOccultStorm()`, `updateStormsAndEffects()`, `update()`, and `render()` passing runtime talent/item-scaled radii, ranges, durations, chain hops, and hit target lists into `AbilityVFX`.
- **`ability-showcase.html`** — Standalone interactive WebGL showcase & deterministic screenshot harness for all 9 abilities with live WebGL error, draw call, particle, ribbon, bolt, and frame-time telemetry.
- **`tests/ability-vfx.test.cjs`** — Dedicated regression test suite verifying quality budgets, all 9 abilities, batched draw calls, temporary light expiration, WebGL state restoration, `reset()`, and zero GPU resource leaks on `dispose(gl)`.

### Strict Parallel-Development Isolation
No forbidden files were modified: character GLBs, skeletons, `skinned-hero.js`, `gltf-loader.js`, `body-mechanics.js`, `locomotion.js`, `foot-ik.js`, `arm-ik.js`, `upper-body.js`, `combat-poses.js`, `abilities.js`, `weapons.js`, `foot-trails.js`, `progression.js`, `hud.js`, `menu.js`, `talent-tree.js`, and existing destruction/road-damage modules remain untouched.

---

## 2. Hero Ability Overhaul Summary

| Hero | Key | Ability | Key Visual Elements Implemented |
| :--- | :---: | :--- | :--- |
| **Maestro Noir** | **Q** | Аккорд разрыва | Golden cast concentration flare, 2 curved expanding sonic arcs, distorted pressure rings, 5 golden fire streaks & luminous ribbons, floating musical note SDFs, enemy impact sparks/embers, dark dissipating smoke, wet pavement gold reflection |
| **Maestro Noir** | **E** | Тень запонки | Deep violet outer glow + bright white-violet core branching chain lightning respecting exact target chain order, secondary arcs, 20 Hz jitter, afterglow, impact sparks & violet illumination |
| **Maestro Noir** | **R** | Триумфальный марш | Expanding golden pressure wave, intricate rotating occult musical circle (concentric rings, 5-line staff, animated notation), 6 rim-mounted golden vertical light shafts (clear crosshair visibility), spiraling ribbons, synced sky-bolts & pulses, rising embers/notes, dark outer boundary smoke, final pulse |
| **Sister Sulfur** | **Q** | Пепельный паллиатив | 3 rotating translucent glass flasks with glowing emerald liquid & curved trails, glass crystal fragmentation + liquid splash + toxic vapor + dark green chemical residue + bubbles on impact; distinct soft mint illumination, upward heal motes & gentle pulses for healed allies vs. toxic emerald vapor/residue/bubbles for poisoned enemies |
| **Sister Sulfur** | **E** | Ревизия | Curved Bezier enemy → Sister Sulfur life-drain streams with intertwining helix strands, traveling luminous siphon particles, enemy ground marks, torso absorption aura & healing pulse |
| **Sister Sulfur** | **R** | Анестезия | Transparent Fresnel alchemical hemisphere dome (clear interior visibility), animated flowing noise, thin geometric alchemical lattice, turquoise & violet gradients, rising healing motes & bubbles, ground circular boundary, synced heal pulses, smooth collapse |
| **Cobb the Drowning** | **Q** | Прилив долга | Curved crescent tidal wave mesh matching ~70° melee cleave arc & runtime `cleaveR`, animated water surface + white foam crest, directional ballistic water droplets & mist, ground ripples, heavy enemy impact splashes |
| **Cobb the Drowning** | **E** | Соляная броня | Flowing spectral water shield shell + 6 rotating translucent salt-crystal armor plates + orbiting crystal highlights, curved segmented spectral chains to pulled enemies with pull tension, water burst on shield absorb, crystal fragmentation shockwave on shield depletion |
| **Cobb the Drowning** | **R** | Похороны на пирсе | Massive rotating ground-level abyssal whirlpool with dark central vortex & swirling foam, 4 curved rising water sheets, erupting water geysers synced to ticks, spectral chains emerging from abyss, mist & ballistic droplets, powerful final eruption & gradual drainage; preserves existing permanent road destruction |

---

## 3. Measured Performance Comparison

### A. CPU Update Benchmark (JavaScriptCore, 300 sustained frames with simultaneous abilities + 2 active ultimates)

| Quality Preset | Particle Budget | Total CPU (300 frames) | Avg CPU / Frame | Peak Particles | Peak Ribbons | Peak Bolts |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **LOW** | 150 | 10 ms | **0.033 ms** | 139 / 150 | 25 | 6 |
| **MEDIUM** | 400 | 7 ms | **0.023 ms** | 332 / 400 | 39 | 10 |
| **HIGH** | 900 | 9 ms | **0.030 ms** | 542 / 900 | 37 | 10 |

### B. Live Browser WebGL Validation (`http://127.0.0.1:8766/ability-showcase.html`, 1280×720)

| Capture | Quality | WebGL Error | Console Errors | Particles | Ribbons | Bolts | VFX Draw Calls | Temp Lights |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Maestro Q | high | `NONE (0)` | 0 | 70 / 900 | 5 | 0 | 7 | 5 |
| Maestro E | high | `NONE (0)` | 0 | 44 / 900 | 0 | 8 | 10 | 3 |
| Maestro R | high | `NONE (0)` | 0 | 31 / 900 | 4 | 1 | 12 | 0 |
| Sister Sulfur Q | high | `NONE (0)` | 0 | 48 / 900 | 3 | 0 | 12 | 1 |
| Sister Sulfur E | high | `NONE (0)` | 0 | 20 / 900 | 8 | 0 | 12 | 1 |
| Sister Sulfur R | high | `NONE (0)` | 0 | 14 / 900 | 0 | 0 | 4 | 0 |
| Cobb Q | high | `NONE (0)` | 0 | 50 / 900 | 0 | 0 | 4 | 1 |
| Cobb E | high | `NONE (0)` | 0 | 47 / 900 | 3 | 0 | 6 | 1 |
| Cobb R | high | `NONE (0)` | 0 | 22 / 900 | 9 | 0 | 9 | 1 |
| Cobb R (LOW) | low | `NONE (0)` | 0 | 9 / 150 | 5 | 0 | 7 | 1 |

Main game (`index.html`) also loaded cleanly at HTTP 200 with **0 console errors**.

---

## 4. Automated Test Results
Executed across 9 test suites in JavaScriptCore (`jsc`):
- `tests/ability-vfx.test.cjs`: **6 / 6 PASS**
- `tests/destruction.test.cjs`: **9 / 9 PASS**
- `tests/combat-vfx.test.cjs`: **11 / 11 PASS**
- `tests/combat-poses.test.cjs`: **13 / 13 PASS**
- `tests/creep-anim.test.cjs`: **12 / 12 PASS**
- `tests/footik.test.cjs`: **12 / 12 PASS**
- `tests/locomotion.test.cjs`: **14 / 14 PASS**
- `tests/upperbody.test.cjs`: **19 / 19 PASS**
- `tests/abilities.test.cjs`: **19 / 19 PASS**
- **Total:** **115 PASS / 0 FAIL**.

---

## 5. Known Limitations
1. `engine3d.js` supports up to 8 simultaneous dynamic point lights (`maxPointLights = 8`); during extreme overlapping multi-ability scenarios, temporary VFX lights share the remaining light slots after muzzle/storm lights and decay cleanly so no permanent lights remain.
2. Live browser validation was performed via deterministic freeze-frame renders in headless Chromium (`ability-showcase.html?freeze=...`), where single-frame software/SwiftShader WebGL render times (18–47 ms) reflect headless rasterization rather than hardware-accelerated GPU FPS.
3. Video previews (MP4/WebM) were not recorded in the headless webview; `ability-showcase.html` provides live real-time interactive playback and looping recasts for all 9 abilities.
