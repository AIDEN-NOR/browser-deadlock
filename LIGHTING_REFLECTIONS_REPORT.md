# Phase 8.0A & 8.0B — Dynamic Shadows & Wet Surface Reflections Report

## 1. Architecture & Isolated Modules
Built directly on top of the custom zero-dependency WebGL 1 renderer (`engine3d.js`) without introducing Three.js or modifying character models, skeletons, animations, abilities, weapons, HUD, talent trees, shop systems, or map layout:

- **`visuals/lighting/lighting-quality.js`** — Centralized Low / Medium / High / Ultra quality presets controlling shadow map resolution, frustum extent, culling distance, PCF filter radius, skeletal shadow casting, prop shadow casting, shadow fade distances, active wet reflectors, raindrop ripple layers, storefront reflection toggle, and reflection intensity.
- **`visuals/lighting/dynamic-shadows.js`** (*Phase 8.0A*) — Real-time directional shadow mapping (`DynamicShadows`) seamlessly upgrading `renderer.shadows`:
  - **GPU Skinned Depth Shader** (`uJointRows[192]`): reads live `entry.animator.jointRows` and `entry.gpuPrims` from `game.visuals.skinned` so heroes and creeps cast real-time animated skeletal shadows without modifying `skinned-hero.js` or character assets.
  - **Complete Environment & Destructible Casters**: renders distance-culled buildings (`art.recs`, `art.chunks`), avenue spawn halls (`game.avenue`), sculpted Art-Deco landmarks (`game.landmarks`), cover, Guardian boss, and intact/damaged destructible props (`game.destruction.props`, skipping destroyed props automatically).
  - **Stability & Anti-Artifact Measures**: texel-snapped orthographic frustum (prevents shadow swimming/flickering), normal-offset + slope-scale depth bias in `engine3d.js` (`visibility(vec3 n)`), soft 3×3 PCF scaled by quality preset, smooth frustum-edge and camera-distance fade, reused FBO/depth texture, clean `dispose()`, and graceful fallback when `WEBGL_depth_texture` is unavailable.
- **`visuals/lighting/wet-reflections.js`** (*Phase 8.0B*) — Hybrid 1-draw-call WebGL 1 wet-surface reflection pass (`WetReflections`):
  - **Live Scene Reflectors** (zero per-frame allocations): collects up to 16 nearest live neon signs (`game.neonSigns` with actual world positions & colors), unbroken streetlamps (`game.streetLamps`, skipping broken lamps & honoring flicker/dim events), flanking illuminated storefronts, Guardian boss glow, and active ability storms.
  - **Physically Plausible Noir Wet Shading**: Schlick Fresnel (`F0 = 0.04`), anisotropic roughness-controlled elongated reflection tails along the camera-to-surface reflection ray, 1–2 layers of animated raindrop ripples distorting the reflection normal, preserved cobblestone micro-bevel/mortar grain beneath reflections, restrained luminance clamping (zero mirror-road or blown-out bloom), weather/wetness scaling (dry weather skips the pass with 0 draw calls), and clean `dispose()`.
- **`engine3d.js`, `game.js`, `index.html`, `ability-showcase.html`** — Minimal, isolated integration hooks.
- **`tests/lighting-reflections.test.cjs`** — Dedicated regression test suite (4 tests covering presets, GPU skinned & static shadow pass, fallback without `WEBGL_depth_texture`, wet reflector collection, dry-weather skip, WebGL state restoration, and GPU resource cleanup).

---

## 2. Quality Settings Reference

| Preset | Shadow Map | Skinned Shadows | Prop Shadows | PCF Radius | Shadow Fade | Max Reflectors | Ripple Layers | Storefront Refl |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **LOW** | 512×512 | Proxy | Off | 0.75 | 24–38 m | 4 | 1 | Off |
| **MEDIUM** | 1024×1024 | GPU Skinned | On | 1.00 | 36–54 m | 8 | 1 | On |
| **HIGH** | 1536×1536 | GPU Skinned | On | 1.25 | 46–66 m | 12 | 2 | On |
| **ULTRA** | 2048×2048 | GPU Skinned | On | 1.50 | 56–78 m | 16 | 2 | On |

---

## 3. Measured Performance & Browser Validation

### A. CPU Reflector Collection Benchmark (JavaScriptCore, 1,000 frames)
| Preset | Total (1,000 frames) | Avg CPU / Frame | Active Reflectors | Draw Calls |
| :--- | :---: | :---: | :---: | :---: |
| **LOW** | 8 ms | **0.0080 ms** | 4 / 4 | 1 |
| **MEDIUM** | 6 ms | **0.0060 ms** | 8 / 8 | 1 |
| **HIGH** | 3 ms | **0.0030 ms** | 12 / 12 | 1 |
| **ULTRA** | 3 ms | **0.0030 ms** | 16 / 16 | 1 |

### B. Live Browser Validation (`http://127.0.0.1:8767/`, 1280×720, Before vs. After)
All 5 AFTER captures (`after_menu`, `after_gameplay`, `after_avenue_high`, `after_avenue_low`, `after_avenue_ultra_combat`) rendered with **`WebGL Error: NONE (0)`** and **0 console warnings/errors**:

| View | Quality | WebGL Error | Console Errors | Render Time (Headless Software GL) | Visual Diff vs. Baseline |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `baseline_avenue_fixed` | high | `NONE (0)` | 0 | 445.90 ms *(cold shader compile)* | Contact ovals only; generic static road sheen |
| `after_avenue_high` | high | `NONE (0)` | 0 | 99.10 ms | Grounded directional shadows under hero, creeps, crates, barrels, bench & pillars; amber storefront & cyan/violet neon reflections in wet cobbles |
| `after_avenue_low` | low | `NONE (0)` | 0 | 37.60 ms | 2.6× faster software render vs. high; 512px shadows + 4 reflectors |
| `after_avenue_ultra_combat` | ultra | `NONE (0)` | 0 | 280.70 ms | Heavy combat (Cobb R ocean vortex + rain); crisp directional shadows + elongated distant amber/cyan reflections |
| `after_menu` / `after_gameplay` | high | `NONE (0)` | 0 | Live 3D | Clear soft-edged directional humanoid shadow from Maestro Noir across the yellow road stripe + vivid cyan/magenta/amber wet reflections |

---

## 4. Automated Test Results
- `tests/lighting-reflections.test.cjs`: **4 / 4 PASS**
- Existing regression suites (`ability-vfx`, `destruction`, `combat-vfx`, `combat-poses`, `creep-anim`, `footik`, `locomotion`, `upperbody`, `abilities`): **118 / 118 PASS**
- **Total:** **122 PASS / 0 FAIL**.

---

## 5. Known Limitations
1. **Headless WebGL rasterizer timings**: Browser render times above (37–280 ms) were measured on headless SwiftShader software rasterization; hardware desktop GPU FPS was not directly benchmarked in this environment.
2. **Hybrid reflections vs. full SSR**: Wet reflections use an analytic hybrid 1-draw-call reflection pass over live scene light sources (neon signs, streetlamps, storefronts, Guardian, ability storms) rather than full-screen raymarched SSR, avoiding extra full-resolution scene color/depth framebuffers and screen-edge SSR disocclusion artifacts in WebGL 1. Static building silhouettes and characters are not mirrored in puddles by design.
3. **Shadow map single cascade**: Directional shadows use a single texel-snapped orthographic map centered ahead of the player (up to 2048×2048 on Ultra) with distance fade; very distant skyline buildings outside `shadowFadeEnd` rely on ambient occlusion and fog.
