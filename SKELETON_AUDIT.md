# Phase 7.1 — Skeleton Audit

Repo `AIDEN-NOR/browser-deadlock` @ `5e597bd`. Assets: `assets/heroes/{maestro,sulfur,cobb}.glb`.

## Method
Decoded GLB JSON + BIN chunks with a standalone Python decoder (no Blender). For each hero:
bone hierarchy, bind transforms, inverse-bind matrices, per-joint weighted-vertex counts,
animation channel targets, and geometry bounds were extracted and cross-checked against the
runtime pipeline (`gltf-loader.js` `SkeletonAnimator`, `skinned-hero.js` skin upload,
animation layers in `locomotion.js`/`upper-body.js`/`combat-poses.js`/`abilities.js`).

## Findings (identical structure across all three heroes)
- **48 joints, 5–6 materials, 6 clips** (`idle/run/jump/dash/shoot/melee`). All bone rotations are
  identity — the rig is **translation-only** (bind pose = sum of local translations). IBMs are pure
  inverse translations.
- **Baked animation targets only the 9 base joints** (`Root, Spine, Head, ArmL, ArmR, ThighL,
  ThighR, ShinL, ShinR`). Every other joint is a purely *procedural* helper.

### Root cause of "static shoulders / no spine articulation"
| Joint | weighted verts (before) |
|---|---|
| **Spine_01** | **0** |
| **Spine_02** | **0** |
| **Chest** | 1326–2011 |
| **Clavicle_L / Clavicle_R** | **0 / 0** |
| Neck / Head | weighted |
| Forearm/Hand/Thigh/Shin/Foot | weighted |
| UpperArmTwist / ForearmTwist / ThighTwist / Finger / Ankle / Toe(finger-level) | **0** |
| Coat_1..4 | 0 for sulfur/cobb; weighted for maestro |

`Spine_01`, `Spine_02` and both `Clavicle_*` exist in the hierarchy but receive **zero** vertex
weight. All Phase-3.3/3.5 spine + clavicle animation offsets therefore deformed **nothing** — the
single most important cause of "shoulders don't move / spine doesn't bend". Redundant twist/finger
helpers are likewise unweighted (safe to leave as sockets; not animated by any visible layer).

### Pivot defects
- `Spine_01` local y = **-0.70** (world y ≈ 0.30) — sits **below the pelvis**, its "spine" pivot
  is inside the legs.
- `Spine_02` world y ≈ 1.27, `Chest` world y = **1.18** — `Chest` is authored *below* its parent
  `Spine_02`, so the "ladder" is non-monotonic and anatomically inverted.
- `Clavicle_L/R` pivot at world y ≈ 1.36, |x| ≈ 0.18 — roughly correct shoulder root, but unweighted.

### GPU palette
48 joints ≤ 64-bone budget (`uJointRows[192]` = 64×3). Fine. No palette overflow.

## Fix delivered in Phase 7.2 (this milestone)
`scripts/rig_v2.py` (reproducible, idempotent, originals recoverable in `assets/heroes/*.glb`):
1. Repositioned `Spine_01`/`Spine_02` onto a correct vertical ladder between `Spine` (y=1.0) and
   `Neck` (y=1.6) at y≈1.20 / 1.40.
2. Redistributed existing torso/shoulder vertex weights into `Spine_01`, `Spine_02`,
   `Clavicle_L`, `Clavicle_R` (4-influence cap, renormalized to 1.0).
3. Rebuilt every inverse-bind-matrix from the new bind-world translation.

Because rotations are identity, the bind pose is **mathematically invariant**: measured
bind-pose vertex displacement = **0.000000** for all three heroes (appearance preserved exactly).

### Validation
- Weighted verts after: Spine_01 835–1738, Spine_02 113–363, Clavicle 160–621 — helpers now deform.
- Rotating `Spine_01` ±20° moves 5,637/… verts (max disp 0.28 m); `Spine_02` 4,626 (0.31 m);
  `Clavicle_L` 1,004 (0.26 m) — previously **0**.
- All weights sum to 1.0000, no negatives, all joint indices valid, 48 joints (≤64).
- Full suite: 146/146 pass.
