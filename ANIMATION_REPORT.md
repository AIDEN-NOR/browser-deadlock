# Phase 7 — ANIMATION REPORT (Milestones A & B)

Repo `AIDEN-NOR/browser-deadlock` @ `5e597bd`. Scope this session: **Milestone A** (skeleton audit
+ rig correction) and **Milestone B** (pelvis/spine/shoulder biomechanics). Milestones C–F not started.

## Root problem (from SKELETON_AUDIT.md)
`Spine_01`, `Spine_02`, `Clavicle_L`, `Clavicle_R` carried **zero weighted vertices**, and the spine
helper pivots were anatomically inverted (`Spine_01` below pelvis; `Chest` below `Spine_02`). All
prior spine/clavicle procedural animation therefore deformed nothing — the actual cause of "static
shoulders / no spine articulation / disconnected upper-lower body".

## Milestone A — Rig + skinning correction (`scripts/rig_v2.py`)
- Repositioned `Spine_01`→y≈1.20, `Spine_02`→y≈1.40 on a monotonic ladder between `Spine` (1.0)
  and `Neck` (1.6).
- Redistributed existing torso/shoulder vertex weights into `Spine_01`, `Spine_02`, `Clavicle_L`,
  `Clavicle_R` (4-influence cap, renormalized).
- Rebuilt all inverse-bind matrices from new bind-world translations (rig is translation-only, so
  the bind pose is invariant).

Measured (per hero):
| | Spine_01 wverts | Spine_02 | Clavicle_L | Clavicle_R | bind-pose vertex error |
|---|---|---|---|---|---|
| Maestro | 1738 | 363 | 437 | 621 | 0.000000 |
| Sulfur  | 835  | 244 | 241  | 160 | 0.000000 |
| Cobb    | 910  | 113 | 353  | 337 | 0.000000 |

Deformation proof: rotating `Spine_01` ±20° now moves 5,637 verts (max 0.28 m), `Spine_02` 4,626
(0.31 m), `Clavicle_L` 1,004 (0.26 m) — all previously **0**.

## Milestone B — Pelvis / spine / shoulder biomechanics (`visuals/body-mechanics.js`)
New procedural layer feeding the now-weighted helpers. Consumed additively after the base clip
(`applyJointOffsets` + new `applyJointTranslations` for real root translation), before aim/combat.
- **Pelvis**: vertical double-bounce synced to gait, landing compression, lateral weight transfer
  over the stance leg, forward/back displacement under accel/brake, aim stabilization.
- **Spine**: distributed bend across Spine_01/Spine_02/Chest with pelvis counter-rotation,
  forward-lean on accel, counter-bend on braking, lateral lean on turns, breathing.
- **Shoulders**: alternating scapular elevation (clavicles) opposite the swing leg, landing
  depression, jump elevation, aim participation.
- **Neck/Head**: counter the spine bend and pelvis counter-rotation for gaze stabilization.
Per-hero anatomy scaling (Maestro refined, Sulfur agile, Cobb heavy/high-inertia).

Visible-deformation check (running input, model-space node displacement): Spine_01 ~0.05–0.06 m,
Spine_02 ~0.08–0.09 m, Clavicle_L/R ~0.11–0.16 m, Head ~0.13–0.18 m — all helpers now move.

## Layer architecture (as integrated in skinned-hero.js)
1 base clip → 2 locomotion offsets → 3 **body mechanics (rot+translation)** → 4 aiming (upper-body)
→ 5 combat → 6 ability → 7 arm IK → 8 foot IK → 9 skin palette rebuild. Each frame rebuilt from the
base pose; no cross-frame accumulation. Reduced-motion during aim via aimWeight scaling.

## Compatibility / guardrails
- Maestro coat spring stays DISABLED (Phase 7.5 requirement) — verified by test.
- Cobb firearm never added; melee kit untouched. Sulfur duplicate-rifle removal preserved.
- Gameplay, HUD, menu, creeps, VFX, cooldowns, damage all untouched (160/160 tests pass).
- 48 joints ≤ 64 GPU budget; weights normalized to 1.0; no negative weights; valid indices.

## Performance (measured)
Locomotion + body-mechanics + evaluate + apply(base+bm rot/trans) + skin rebuild: **≈ 94 µs/hero/frame**
single-threaded Node. Reuses preallocated typed arrays; body-mechanics allocates no per-frame objects.
Full 3-hero `drawHero` pipeline smoke-runs without errors; full gameplay loop 120 frames clean.

## Tests
`tests/rig.test.cjs` (new, 14 tests): helper weighting, ladder ordering, weight normalization +
bind reconstruction (<1e-3), body-mechanics finite deformation, landing compression, braking
counter-bend, frame-rate independence, reset, Maestro coat disabled.
Full suite: **160/160 pass**.

## Known limitations (A & B only)
- No browser renderer in this environment → validation is numerical + headless pipeline smoke; no
  screenshots/video. Visual confirmation must be done on a real GPU by the reviewer.
- Finger/twist helper bones remain unweighted (used as sockets); not animated by visible layers.
- Weight redistribution is conservative (fraction of existing weights), chosen to guarantee zero
  bind-pose drift; further per-vertex refinement belongs to later milestones.
- Milestones C–F (per-hero locomotion rework, weapon/arm-IK refinement, ability rework, integration)
  intentionally not started per instruction.
