# Phase 8 — Advanced Destruction & Interactive Environment Report

## 1. Overview & Architecture
Phase 8 adds a modular, allocation-free interactive destruction and environment reaction pipeline to **Cursed Apple (`browser-deadlock`)**, built cleanly on top of the existing WebGL 1 engine (`engine3d.js`), storefront interiors (`visuals/interiors.js`, `visuals/destructible-glass.js`), and road deformation (`visuals/road-damage.js`) without modifying any character rigs, skeleton/animation modules, HUD, or main menu UI.

### New & Modified Modules
- **`visuals/debris-physics.js`** — Pooled rigid-body-inspired debris physics (`DebrisPhysics`) with 6 irregular 3D tetrahedral fragment shapes (`glass_shard`, `wood_splinter`, `concrete_chunk`, `brick_chip`, `metal_plate`, `ceramic_shard`), gravity, angular velocity, ground/facade/pillar collisions, material restitution/friction, sleeping optimization, distance cleanup, and **single-draw-call batched WebGL 1 rendering** (`gl.DYNAMIC_DRAW` + `gl.bufferSubData`).
- **`visuals/destruction-vfx.js`** — Shader-based noir billboard particle system (`DestructionVFX`) rendered in **1 batched WebGL 1 draw call** with smooth radial falloff (`smoothstep`), curved smoke/vapor turbulence, pinpoint+halo sparks, burning barrel fire wisps, electrical discharges, Sister Sulfur emerald vapor, and Cobb water spray.
- **`visuals/impact-decals.js`** — Bounded normal-aligned impact decals (`ImpactDecals`) rendered in **1 batched WebGL 1 draw call** with `POLYGON_OFFSET_FILL` + surface normal bias (concrete/brick bullet holes with cracks, metal scratches, wood punctures, blast scorch marks, and Sister Sulfur chemical corrosion stains).
- **`visuals/destructible-props.js`** — Spatial-grid-indexed street props (`DestructibleProps`):
  - **Wooden props:** supply crates (4 designated crates with one-time soul/heal rewards and anti-farming `rewardClaimed` guard), shipping pallets, Art-Deco benches, tactical wooden barricades, and cafe furniture.
  - **Explosive industrial barrels:** 8 strategically placed barrels (all >15m away from player spawn at `z = -58`), visible damage states (`intact` → `damaged` with smoke/sparks → `burning` fuse → `destroyed`), radial damage with distance falloff, pillar line-of-sight (LOS) checks, controlled delayed chain reactions, knockback, scorch marks, and temporary burning fire patches with dynamic point light.
  - **Destructible street lights:** corridor lamps react to gunfire with a `0.85s` flicker-before-failure state, glass bulb shatter, electrical discharge sparks, tilted damaged housing, and real light/volumetric cone deactivation (`sl.broken = true`) without affecting unrelated city lighting.
- **`visuals/destruction.js`** — Centralized `DestructionManager` exposing `register()`, `raycast()`, `hit()`, `explode()`, `onMelee()`, `onAbility()`, `resolvePlayerCollision()`, `setQuality()`, `update()`, `render()`, `addDynamicLights()`, `reset()`, and `getStats()`.
- **`visuals/destructible-glass.js`** — Enhanced with `hitByMelee()`, procedural multi-ring spiderweb fracture lines, and routing of irregular triangular shards + fine secondary glass chips into `DebrisPhysics` and `DestructionVFX` while preserving existing interiors.
- **`game.js`**, **`combat_feel.js`**, **`index.html`** — Minimal integration hooks (bullet raycast, static wall/pillar decals, melee smashing, Maestro/Sulfur/Cobb ability reactions, player prop collision removal on break, barrel fire lights, lamp flicker, and automatic quality preset sync).
- **`tests/destruction.test.cjs`** — Dedicated regression test suite (9 tests).

## 2. Quality Budgets & Measured CPU Performance
Benchmarked in JavaScriptCore (`jsc`) over **300 sustained combat frames** with fully saturated debris, VFX, and decal pools plus periodic gunfire impacts:

| Preset | Debris Budget | VFX Budget | Decal Budget | Total (300 frames) | Avg CPU / Frame | Sleeping Debris at Frame 300 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **LOW** | 40 | 80 | 48 | 6 ms | **0.020 ms** | 20 / 33 |
| **MEDIUM** | 100 | 220 | 96 | 3 ms | **0.010 ms** | 58 / 73 |
| **HIGH** | 200 | 500 | 160 | 7 ms | **0.023 ms** | 158 / 173 |

All three GPU subsystems (`DebrisPhysics`, `DestructionVFX`, `ImpactDecals`) upload pre-allocated `Float32Array` staging buffers via `gl.bufferSubData` and render in **1 draw call each** (3 batched draw calls total regardless of fragment/particle count), avoiding per-particle draw calls and per-frame GC allocations.

## 3. Automated Test Results
Executed across all 10 test suites (23 JS files syntax-checked):
- `tests/destruction.test.cjs`: **9 / 9 PASS**
- `tests/abilities.test.cjs`: **19 / 19 PASS**
- `tests/combat-poses.test.cjs`: **13 / 13 PASS**
- `tests/combat-vfx.test.cjs`: **11 / 11 PASS**
- `tests/creep-anim.test.cjs`: **12 / 12 PASS**
- `tests/upperbody.test.cjs`: **19 / 19 PASS**
- `tests/footik.test.cjs`: **12 / 12 PASS**
- `tests/locomotion.test.cjs`: **14 / 14 PASS**
- `tests/models.test.cjs`: **8 / 8 PASS**
- `tests/core.test.cjs`: **29 / 29 JS tests PASS** *(2 pre-existing WASM targeting tests require Node.js WebAssembly loader; untouched by Phase 8)*
- **Total:** **146 PASS / 0 regressions**.

## 4. Browser Validation & Known Limitations
- **Live browser smoke test (`http://127.0.0.1:8765`):** Main menu loaded (HTTP 200), WebGL scene initialized with **0 console errors**, and clicking `#playBtn` entered live 3D gameplay cleanly with **0 console errors**.
- **Known Limitations:**
  1. The sandboxed webview browser used for validation does not support guest-JS `page.evaluate`, so live browser `gl.getError()` and `requestAnimationFrame` GPU FPS could not be read programmatically in-page (all GLSL shaders were verified against WebGL 1 `precision mediump float` rules and `engine3d.js` state restoration).
  2. Static building facades remain structurally non-destructible by design (receiving persistent bounded bullet holes, brick/concrete chips, and dust instead).
  3. Existing `combat-aftermath.js` crates remain intact alongside Phase 8 props for backward compatibility with older tests; both systems reset cleanly on match restart.
