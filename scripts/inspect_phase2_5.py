#!/usr/bin/env python3
"""Developer-only Phase 2.5 report viewer."""
import json
from pathlib import Path
p=Path(__file__).with_name('phase2_5-validation.json')
data=json.loads(p.read_text())
for h in data['heroes']:
 print(f"{h['character']}: {h['jointCount']} total / {h['meaningfullyWeightedJointCount']} weighted; "
       f"{h['triangles']} tris; {h['glbBytes']} bytes; bind error {h['maxBindPoseReconstructionError']:.3g}")
 for name,t in h['deformationTests'].items():
  print(f"  {name}: {t.get('movedVertices',0)} moved, max {t.get('maxDisplacement',0):.4f}")
