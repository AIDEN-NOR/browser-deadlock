// ai/elites/elite-formations.js — lightweight formation/positioning helpers for elite AI.
(function () {
  'use strict';
  const CA = (window.CA = window.CA || {});
  const clamp = (x,a,b) => x<a?a:x>b?b:x;
  const Formations = {
    LANE_X: 10.5, LANE_Z_MIN: -78, LANE_Z_MAX: 74,
    standoff(cls, def) {
      switch (cls) {
        case 'bastion': return 0;
        case 'reaper': return 3.5;
        case 'surgeon': return -(def ? def.safeDist : 9);
        case 'siege': return -(def ? def.minRange : 10);
        default: return 0;
      }
    },
    teamFront(game, team) {
      let best = team === 1 ? -1e9 : 1e9;
      for (const c of game.creeps) {
        if (c.hp <= 0 || c.team !== team) continue;
        if (team === 1) { if (c.z > best) best = c.z; } else { if (c.z < best) best = c.z; }
      }
      return best;
    },
    nearestAlly(game, unit, radius, pred) {
      let best = null, bd = radius * radius;
      for (const c of game.creeps) {
        if (c === unit || c.hp <= 0 || c.team !== unit.team) continue;
        if (pred && !pred(c)) continue;
        const d = (c.x - unit.x) ** 2 + (c.z - unit.z) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      return best;
    },
    clampToLane(x, z) { return { x: clamp(x, -Formations.LANE_X, Formations.LANE_X), z: clamp(z, Formations.LANE_Z_MIN, Formations.LANE_Z_MAX) }; },
    avoidPillars(x, z, pillars, rad) {
      if (!pillars) return { x, z };
      for (const p of pillars) {
        const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), min = p.r + rad + 0.2;
        if (d > 0.001 && d < min) { const s = min / d; x = p.x + dx * s; z = p.z + dz * s; }
      }
      return { x, z };
    },
  };
  CA.EliteFormations = Formations;
})();
