# Phase 7.3 — LOCOMOTION REPORT (Milestone C)

Repo `AIDEN-NOR/browser-deadlock`, base `833afa7`. Milestones A/B (skeleton + biomechanics)
preserved; Milestone E not started.

## Initial inspection (verified against the actual GLBs)
- Rig is translation-only (identity bone rotations). Forearm/hand pivots did **not** match the
  visible mesh joints — Sulfur forearm err 0.28–0.35 m, hand err 0.54–0.69 m; Cobb 0.21–0.46 m.
  This is why arm IK was disabled and knees read mechanically.
- **Baked animation is symmetric and arm-free on Sulfur**: her clips rotate *no* arm bone at all,
  and *no* clip rotates forearm/hand on any hero. So forearm/hand pivots can be moved with zero
  appearance change while fixing the anatomical defect.

## Foundation correction (Phase 7.4 requirement, done first)
`scripts/rig_pivots.py`: relocate `Forearm_L/R` and `Hand_L/R` pivots to the measured visible
elbow/wrist centers, recompute IBMs. **Verified: bind pose and all six baked clips change by
0.00000** on all three heroes (bones have zero baked rotation), while pivot error drops to 0.00.
This makes correct arm IK possible without the historical stretched-rifle bug.

## Milestone C — professional locomotion
`visuals/locomotion.js`:
- **Heel-strike → mid-stance → toe-off foot roll**: Foot_L/R rotate through the stride
  (measured roll range e.g. Cobb −0.25..+0.20 rad), Toe_L/R curl for toe-off.
- **Anatomical stance splay** per hero (Maestro 0.055, Sulfur 0.075, Cobb 0.135 rad), scaling with
  gait speed — guarantees legs never cross from front/rear/side and gives Cobb a wide base.
  Measured: **0 crossed-leg frames** across 240-frame run for all heroes; idle stays subtle (0.034).
- **Dynamic transitions**: start push-off (forward lean + support-leg extension), stop brace
  (leading-leg plant + torso settle), direction-reversal plant (hip rotate + counter-shoulder),
  all dt-decaying.
`visuals/foot-ik.js`: stable forward+outward **knee poles** (no inversion), foot-roll pass-through,
pelvis-drop clamp (≤0.18) to stop squat sink.
`visuals/body-mechanics.js`: per-hero personality — Cobb **massive but non-bouncy** (bob 0.55×,
lat 1.30×, slow recover 0.70×), Sulfur **stabilized** (lat capped 0.06, high stab), Maestro refined.
Debug `summary` object removed from the hot path (behind `CAVisuals.__animDebug`).

## Results (measured)
- Foot-roll sweep present every hero; 0 leg-cross frames; feet lock in stance, release airborne.
- Transitions fire & decay by dt (startK/stopK/reversalK observed and cleared).
- Frame-rate independent phase at 30/60/120 FPS (Δphase < 0.15).
- Joint offsets bounded < 0.95 rad (anatomical limits).
- Full pipeline cost ≈ **75 µs/hero/frame**; body-mechanics 50k updates → heap delta negative
  (zero per-frame allocation).

## Known limitations
- No GPU/browser here → math + headless drawHero smoke validation only; visual confirmation via
  `animation-preview.html` on a local server is provided for the reviewer.
- Leg-cross prevention is stance-splay based (visually correct); full analytic foot-arc collision
  between feet is not implemented (out of scope / low value vs cost).
