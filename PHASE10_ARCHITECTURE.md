# PHASE 10 — ARCHITECTURE AUDIT (pre-implementation)

**Baseline:** `origin/main @ f37b8bc` ("Bring Living City to Brass Bridge and isolate storm and audio state across districts")
**Branch:** `phase10-combat-world`
Verified present before starting: Phase 9 Living City (`visuals/living-city/*`, wired in `game.js`), Brass Bridge clock (`environment.js bridgeClock`), curved lime zipline, night sky + airship (`visuals/sky/night-sky.js drawAirship`).

This audit records what already exists so Phase 10 **extends** it and never forks a second destruction engine.

## Existing systems and their role

| System | File | Already implements | Phase 10 stance |
|---|---|---|---|
| Central destruction coordinator | `visuals/destruction.js` (`DestructionManager`) | `register() / raycast() / hit() / explode() / onMelee() / onAbility() / update() / render() / addDynamicLights() / reset() / getStats() / dispose()`; material response table | **Reuse as the single damage router.** Add ONE notify line in `explode()` so Combat World pipes/windows react to every blast. |
| Destructible props | `visuals/destructible-props.js` (`DestructibleProps`) | Prop registry + spatial grid, raycast, collision resolve, wood/barrel/**streetlight** damage→debris/vfx/decals, barrel chain reactions with LOS + team rules, one-time rewards | **Reuse**; lights already flicker→destroy→(light off). Phase 10 adds lamps outside the corridor + damaged housing, does not duplicate. |
| Debris physics | `visuals/debris-physics.js` (`DebrisPhysics`) | Pooled material debris (`spawnBurst`), material physics | **Reuse** for all new debris (vehicles, cables, signs, pipes). |
| Destruction VFX | `visuals/destruction-vfx.js` (`DestructionVFX`) | Pooled `spawnSmoke / spawnDust / spawnSparks / spawnFire / spawnElectric / spawnChemicalVapor / spawnWaterSpray` | **Reuse** for every new effect. No new particle engine. |
| Impact decals | `visuals/impact-decals.js` (`ImpactDecals`) | Pooled bullet/scorch/corrosion decals, quality budgets | **Reuse** for permanent wall marks / scorch. |
| Road damage | `visuals/road-damage.js` (`RoadDamage`) | Height-field craters (`impact`), permanent `stain`/scorch, `scarred`, debris | **Reuse** for craters and persistent scorched pavement. Persists across the match, reset only on new match. |
| Combat aftermath | `visuals/combat-aftermath.js` (`CombatAftermath`) | `raycastEnvironment` (wall/curb/crate/**lamp**), `breakLamp()`, bullet marks, `disturbArea`, newspapers | **Reuse**; lamps already break here. Phase 10 keeps this for the environment-surface ray hits. |
| Destructible glass | `visuals/destructible-glass.js` (`DestructibleGlass`) | Storefront panes: `hitByBullet / hitByMelee / blastRadius`, persistent broken state | **Reuse** for Milestone E (windows) via a reaction layer. |
| Projectile/ability hit detection | `game.js` (`fire`, `castChainLightning`, `castOccultStorm`, `castPyromancy`, `onMelee`) | Authoritative ray + ability targeting, damage attribution, team rules | **Hook** Combat World as an additional raycast target + explosion/ability observers. No change to hit math/balance. |
| Collision | `game.js` + `DestructibleProps.resolvePlayerCollision` | Player cylinder vs props, immediate unblock on break | **Reuse**; vehicles register as blocking props (removed on wreck). |
| Wet reflections | `visuals/lighting/wet-reflections.js` | Samples `game.neonSigns` (live), `game.streetLamps` (skips `broken`), storefronts, abilities; `renderer.wetness` | **Reuse**: destroyed lamps/signs must drive these to zero. Puddle wetness via `renderer.wetness` local override is per-frame; Phase 10 manages a persistent wet map surfaced to reflections. |
| Street details | `visuals/street-details.js` | Lamps, poles+wires, string lights, manholes+live steam, grates | Decor already has wires; Phase 10 cables are NEW interactive cables distinct from these and from the zipline. |
| Buildings / environment | `visuals/buildings.js`, `visuals/environment.js` | Procedural facades, windows, skyline, sign atlas + `drawSign` | Read-only reference for facade/window coordinates and sign footprints. |
| Living City (Phase 9) | `visuals/living-city/*` | Wind field, steam system, window-life (windows[]/figures), lightning, ambient audio, shared particle pool | **Extend**: pipes reuse its wind+steam particle path; window-combat reacts to `game.livingCity.windows`. |
| Audio | `audio.js` (`DeadlockAudio`) | `playPropBreak`, `playThunder`, `playAbility`, spatial `_route`, music | **Reuse**; new environmental sounds go through `playPropBreak`/throttled one-shots on the existing bus. |
| Pools / LOD / quality | `debris/vfx/decals`, `lod.js`, `atmosphere` quality | Budgeted pools, distance LOD, quality presets | **Reuse** conventions; Combat World adds its own bounded budgets + spatial cells. |

## What genuinely needs building (delivered in `visuals/combat-world/`)

1. **A persistent damage ledger + spatial damage cells** (bounded, dedup, cooldowns) — the backbone for "battlefield never self-repairs."
2. **Interactive industrial pipes** (steam + water) with persistent rupture, reuse of Living City steam/wind and VFX water spray + puddle wet map.
3. **Environmental interactions** (water+electricity, fire+water, explosion+pipe, explosion+glass) with dedup, cooldown, LOS, spawn-safety, chain limits.
4. **Window-combat reactions** layered on Phase 9 window-life + destructible glass.
5. **Destructible neon signs** with per-section blackout (using the original sign footprint, never duplicating text).
6. **Decorative electrical cables** (damped swing, distinct from the zipline).
7. **Vintage vehicles** (rounded procedural geometry, 4 damage stages, single explosion, persistent wreck).
8. **Lamp coverage extension** (all lamps, damaged housing; light + reflection off) — extends existing.
9. **High-quality VFX** composed from existing pooled primitives (no new particle system).
10. **Perf/stability**: bounded arrays, spatial indexing, distance LOD, reset-on-new-match, district cleanup.

## Non-duplication rules honoured
- No second debris/vfx/decal/particle system — all effects call the existing pooled subsystems.
- No second damage router — all environmental damage goes through `DestructionManager` where object-shaped, and new objects register via the same prop registry OR the Combat World layer that *calls* those same managers for effects.
- No duplicate lights — destroyed lamps/signs drive the SAME `streetLamps`/`neonSigns` records that `game.js` and `wet-reflections.js` already read.
- Explosions: pipe/window reactions are triggered by a single observer callback from `DestructionManager.explode()`.

## Shared-file edits planned (kept minimal)
- `game.js`: construct `combatWorld`; update / render / injectLights / resetMatch / district-set; add Combat World raycast to the bullet resolve; notify on melee/ability; **~10 lines**.
- `visuals/destruction.js`: one `this.game.combatWorld?.onExplosion(...)` line inside `explode()`. **1 line**.
- `index.html`: script tags for the new modules. `.gitlab-ci.yml`: ship folder + run new test.
