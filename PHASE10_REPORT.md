# PHASE 10 — DYNAMIC COMBAT WORLD · Report

**Baseline:** `origin/main @ f37b8bc` · **Branch:** `phase10-combat-world` (not pushed) · Blender: not used.
**Verified before start:** Phase 9 Living City present & wired, Brass Bridge clock, curved lime zipline, night sky + airship.

## Completed features (evidence = automated tests in tests/combat-world.test.cjs, 16 pass)
- **Milestone A — Destructible street lighting (extension):** corridor lamps were already destructible; Phase 10 extends coverage to ALL remaining lamps, adds 4 states (intact/flickering/destroyed + damaged housing), impact sparks/glass/electric via shared managers, and disables the lamp's real light + wet-road reflection (drives `sl.broken` consumed by game.js & wet-reflections.js). Persists until match reset. Test: lights coverage/outside-corridor/broken stops illumination; spawn-protected lamps immune.
- **Milestone B — Destructible neon signs:** staged failure (disturbed→flickering→partial→failed→dark) on the ORIGINAL sign geometry; brightness drives scene drawSign AND wet-road reflections; arcs/sparks/glass/smoke via shared VFX/debris; typography untouched. Test: staged damage + reflections zero on failure.
- **Milestone C — Industrial pipes (steam+water):** facade-mounted; damage→visible rupture persists; steam burst gives ~3–6 s concealment then permanent smaller leak (reuses Living City shared particle pool + wind); water → directional spray + growing puddles + ripples. Tests: state transitions, persistent rupture, puddle creation, explosion rupture, pool reuse.
- **Milestone D — Environmental interactions:** WATER+electricity (puddle required, cyan arcs, periodic enemy-only damage, auto-discharge ≤6 zones, event dedup, no spawn damage); FIRE+water (suppresses barrel fires → steam + scorch); EXPLOSION+glass/pipe/window. Elements derived ONLY from existing hero themes; no invented abilities. Tests: puddle-mandatory electrify, tick damage near/far, discharge, fire suppression.
- **Milestone E — Window destruction & civilian reactions:** gunfire near occupied windows → occupants hide (lights out, figures suppressed); explosions destroy windows (persistent broken frame drawn, glass shards, no silhouette). Extends Phase 9 `window-life.js` with 3 small hooks. Tests: gunfire reaction, destruction, reset.
- **Milestone F — Electrical cables:** 4 decorative dark-rubber/copper cables (distinct from lime zipline — untouched); snap → persistent hanging cable with damped pendulum + decaying sparks. Tests: snap/persist/decay/reset.
- **Milestone G — Vehicles:** 5 original 1940s vehicles (sedan/van/truck) baked as ONE MeshBatch each (rounded ball-fenders, tube tyres, ring rims, chrome, glass); 4 damage stages; stage 4 = exactly ONE explosion (radial damage w/ LOS + team rules + spawn safety) then persistent blackened wreck (walk-through); thin collision while intact; edge-of-lane placement (center lane verified clear). Tests: staged damage, single explosion, wreck persistence, collision, placement safety.
- **Milestone H — Battle history:** bounded spatial damage cells (≤512) merge bullet/scorch/crack records (≤12/cell); wired to bullet hits + explosion scorch; NOTHING self-repairs; only `reset()` on new match clears. Tests: bounds, aggregation, persistence, reset.
- **Milestone I — Material VFX canon:** `vfx-material.js` gives distinct concrete/glass/metal/brass/wood/asphalt/electrical responses (debris+tapered sparks+dust+decal+scorch) composed ONLY from existing pooled systems; quality-scaled; pipe ruptures + vehicle explosions routed through it. Test: per-material distinct outputs.
- **Milestone J — Perf/stability:** everything pooled/bounded (particles shared pool, debris/vfx/decals pools, dedup map pruning, cell caps, zone/puddle caps); throttled environmental audio (no node churn); district switch resets; quality presets synced. Test: 6-minute heavy stress keeps cells=250≤512, eventSeen=55, zones≤1, puddles≤3, 5/5 vehicles exploded exactly once; audio throttle drops excess.
- **Milestone K — Validation:** 16 combat-world tests; FULL repo suite 24 files green (238+ baseline assertions intact). Quality parity test (identical damage results low vs high). Lane/spawn safety test.

## Partially completed / documented limits
- **Browser visuals UNVERIFIED** (no browser/GPU in this environment): sign flicker, steam plume shape, vehicle look, silhouette readability need an in-browser pass. All logic is headless-tested; visual composition follows existing engine conventions.
- Development-only elemental demo: interaction API is exercised by tests via `cw.onAbilityElement('electric', …)`; in-game it fires from real Maestro E / pyromancy / Cobb water themes. No hero abilities were changed.

## Changed files (exact)
**Added (12):** `visuals/combat-world/{config,damage-state,vfx-material,destructible-lights,destructible-signs,industrial-pipes,interaction-system,window-combat,electrical-cables,vehicles,persistent-damage,environmental-audio,combat-world}.js` (13), `tests/combat-world.test.cjs`, `PHASE10_ARCHITECTURE.md`, `PHASE10_REPORT.md`, `RECOVERY.md`, `.gitignore` (append).
**Modified (6 shared, minimal):** `game.js` (+13 lines: ctor/gunfire/update/injectLights/render/reset/setDistrict/raycast+hitbranch/collision/QER hooks), `visuals/destruction.js` (+5: explode event id + combatWorld observer), `visuals/destructible-props.js` (+4: barrel blast → combatWorld), `visuals/environment.js` (+10: per-sign brightness in drawSign loop), `visuals/lighting/wet-reflections.js` (+8: sign brightness in reflections), `visuals/living-city/window-life.js` (+11: destroyed/reactTimer), `index.html` (+16 script tags), `.gitlab-ci.yml` (+2: ship folder + run tests).

## Performance measurements (honest)
- **CPU (update+render+injectLights, HIGH, mock raster harness):** ≈0.058 ms/frame ≈ **0.35 %** of a 16.67 ms frame budget.
- **Added draw calls (immediate-mode drawTRS/batch):** LOW 34 · MEDIUM 47 · HIGH 47 per frame (baked vehicle/cable meshes = 1 batched call each).
- **GPU frame-time: UNVERIFIED** (no browser). The <8 % target must be confirmed with a real profiling pass.
- Stress (6 min heavy simulated combat): all pools/records bounded — cells 250/512, eventSeen pruned to 55, zones ≤1, puddles ≤3, 0 repeated explosions.

## Test results
`node --test tests/combat-world.test.cjs` → **16 pass / 0 fail** (covers: dedup/cooldown/spawn-safety/spatial query; lamp destroy stops illumination; district gating; reset restores; sign staged damage; pipe transitions/persistence/puddle/explosion; electrify + enemy tick damage + auto-discharge + fire suppression; gunfire reaction + window destruction + reset; cable snap/decay; vehicle stages/single-explosion/collision; VFX material distinctness; quality parity; lane/spawn safety; 6-min stress; audio throttle).
Full repository suite → **24 files PASS / 0 fail** (all pre-existing tests unchanged and green).

## Known limitations
- Browser-only validations outstanding (visuals, GPU perf, 15-min live soak, screenshots).
- Steam concealment strength depends on the shared particle budget at player distance (design: never fully opaque, per spec readability).
- Legacy corridor lamps (z∈[-48,58]) keep their original damage visuals from Phase 8; Phase 10 added coverage, not a replacement.

## Configuration options (`visuals/combat-world/config.js`)
`PRESETS[low|medium|high]` per-system budgets & radii · `VEHICLES` placement list · `PIPES` (kind/side/z/y/hp) · `CABLES` · `INTERACTION.waterElec{radius,duration,dps,tick,cooldown}` · `STEAM_BURST{duration=4.5}` · `WATER` · `SPAWN_SAFE{allyZ=-74,enemyZ=78,radius=12}` · `INTERACTION.damageDedupWindow/objectCooldown`.

## How to test each interaction in-game (Brass Bridge)
1. **Lamps:** shoot a lamp outside the mid corridor (z<-48 or z>58) → flicker → shatter → street goes dark & reflection gone; persists.
2. **Signs:** shoot a neon sign → flicker → sections darken → dead; reflections disappear; no duplicated text.
3. **Steam pipe:** shoot the facade pipe (e.g. left side z≈-26) → burst plume (~4–5 s concealment) → permanent small leak.
4. **Water pipe:** rupture (right side z≈-32) → spray + growing puddle; then cast Maestro E near it → electrified cyan zone ticks enemy damage, auto-discharges.
5. **Fire+water:** explode a barrel → cast Cobb E/water near the fire → suppressed to steam + scorch.
6. **Windows:** fire near lit windows → occupants hide; blast a window → permanent broken frame, no silhouette.
7. **Cables:** shoot a dark cable → snap → hanging cable swings, sparks decay.
8. **Vehicles:** shoot a parked sedan/van/truck through stages → at stage 4 ONE explosion → blackened wreck remains; player/creeps blocked while intact, walk through wreck.
9. **Persistence:** leave the area & return — all damage remains; restart the match → city restored.

## Remaining integration requirements
1. `git apply phase10.patch` on `f37b8bc` (or newer if main moved — rebase may be needed).
2. Serve over HTTP; play Brass Bridge; optionally run the in-game test list above.
3. Run `python3 sprint-1/build.py` (CI build stage) if bundling the sprint variant.
4. Optional browser pass: 15-min soak, before/after screenshots, GPU profiling vs the <8 % budget.

## Integration follow-up on main

The sections above describe the original export. Integration on top of 63e06fd retained the four updated heroes and added visual changes to all twelve casts. Combat World now observes successful casts directly. Vehicle buffers are released on rebuild and disposal. Ultra graphics uses the high world preset.

Local validation passed 260 Node tests. Headless Chrome exercised Q/E/R for each hero in separate matches, a gunshot rupturing a water pipe, an electrical interaction and vehicle destruction. No JavaScript or WebGL errors were observed in the final run. This was a smoke test. Long-session GPU performance and the GitLab pipeline remain unverified.
