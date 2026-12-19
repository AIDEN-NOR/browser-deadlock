# Phase 7.4 — WEAPON HANDLING REPORT (Milestone D)

Base `833afa7`. All work is cosmetic; damage, fire rate, cooldowns, projectile aim, melee mechanics
unchanged. Ability rework (Milestone E) intentionally not started.

## Root cause fixed (Sister Sulfur)
Her visible arms are baked in a raised two-handed aim pose; the skeleton had *vertically resting*
arm bones whose forearm/hand pivots sat inside the torso. Any forearm rotation pivoted around the
wrong center → the historical "stretched rifle". **Milestone A did not fix this.** Milestone D adds
`scripts/rig_pivots.py` which relocates forearm/hand pivots to the real elbow/wrist (zero pose
change, proven) enabling correct two-bone arm IK.

## Weapon attachment
- Rigid canonical weapon frame (grip at origin, barrel +Z), mounted to the animated hand and
  oriented to the live aim vector — weapon geometry is never skinned/deformed.
- Per-weapon data in `visuals/weapons.js` `CANON`: muzzle tip, foregrip socket, reach.
- Muzzle stays rigidly aligned with aim (test: cos(aim,muzzle) > 0.999, distance exact).

## Maestro Noir — one-handed revolver
Arm IK drives Hand_R to full measured reach (0.90× arm length) along the aim vector; elbow bends
naturally (lower bone 0.298 m preserved). Firing recoil via combat layer; free (left) hand relaxed.

## Sister Sulfur — two-handed rifle
Both hands solved by IK against the **actual weapon frame**: trigger hand on the grip, support hand
on the measured foregrip socket (never assumed). Measured over ±0.6 rad yaw × ±0.3 rad pitch:
- max trigger-hand→grip error **0.000 m**
- max support-hand→foregrip error **0.128 m** (reach-clamped at extreme angles; forearm length
  preserved to <1e-3 — **no stretch**).
Weapon never floats/stretches; barrel follows aim.

## Cobb — heavy melee
No firearm. Anchor-axe. Two-hand IK pulls both hands onto the shaft only during a melee swing
(weight feel); free guard otherwise. Uses existing combo/melee events; damage/range untouched.

## Dynamic aiming & blending
Independent torso/chest aim via upper-body layer; arm IK weight scales down during abilities and
combat actions (armIKScale) and on death, restoring smoothly. Recoil timings follow fire rate via
the combat layer (impulse→peak→recovery), no gameplay coupling.

## Performance
Full per-frame pipeline (locomotion + biomechanics + evaluate + layered apply + rebuild + arm IK):
**≈75 µs/hero/frame**, zero per-frame heap growth in body-mechanics. GPU skinning preserved, 48
joints ≤ 64 budget, reuses typed buffers.

## Known limitations
- Visual GPU confirmation not captured here (headless env); `animation-preview.html` provided.
- Support-hand foregrip is reach-clamped at extreme aim angles (expected — arm finite length).
- Cobb melee weapon is the existing anchor prop; no new weapon models (that is Milestone E+).
