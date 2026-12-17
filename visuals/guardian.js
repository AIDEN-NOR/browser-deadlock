(() => {
  const art = window.CityArt || (window.CityArt = {});
  const brass = [0.86, 0.62, 0.24];
  const bronze = [0.41, 0.26, 0.13];
  const ceramic = [0.22, 0.20, 0.26];
  const filament = [1, 0.78, 0.32];
  const ember = [1, 0.32, 0.16];
  const seal = [0.78, 0.95, 1];
  const meshes = ['disc', 'cylinder', 'cone', 'box', 'torus', 'sphere'];

  art.guardian = function (r, state) {
    const g = state && state.guardian;
    if (!g || g.alive !== true || typeof g.shielded !== 'boolean' || ![1, 2, 3].includes(g.phase)) return false;
    const { x, y, z, phase, ringAngle, laserTarget } = g;
    const { time } = state;
    if (![x, y, z, time, ringAngle].every(Number.isFinite)) return false;
    if (laserTarget != null && (!laserTarget.pos || ![0, 1, 2].every(i => Number.isFinite(laserTarget.pos[i])))) return false;
    if (!r || !['drawTRS', 'drawBeam', 'drawShadow'].every(name => typeof r[name] === 'function')) return false;
    if (r.meshes && !meshes.every(name => r.meshes[name])) return false;

    const at = (dx, dy, dz) => [x + dx, y + dy, z + dz];
    r.drawShadow(x, z, 3.8, 0.62);
    r.drawTRS('cylinder', at(0, 0.85, 0), 0, [3.5, 2, 3.5], ceramic, 3);
    const width = phase === 1 ? 2.1 : 0.9;
    r.drawTRS('cylinder', at(0, 3.25, 0), ringAngle * 0.2, [width, 4.4, width], phase === 1 ? brass : bronze, 7);
    r.drawTRS('cone', at(0, 6.1, 0), 0, [1.8, 1.7, 1.8], brass, 7);
    if (phase < 3) {
      const open = phase === 2;
      for (const side of [-1, 1]) {
        r.drawTRS('box', at(side * (open ? 1.43 : 0.55), 3.55, -0.63), side * (open ? 0.75 : 0.18), [1.12, 3.55, 0.48], brass, 7, 0, side * (open ? -0.32 : 0));
      }
      if (open) {
        for (let i = 0; i < 4; i++) {
          r.drawTRS('torus', at(0, 2.3 + i * 0.75, 0), ringAngle, [1.9, 0.9, 1.9], filament, 4, 0, 0.16);
        }
      }
    }
    for (let arm = 0; arm < 4; arm++) {
      const side = arm < 2 ? -1 : 1;
      const tier = arm % 2 === 0 ? 3.8 : 2.5;
      const sway = Math.sin(time * 2.2 + arm * 1.5) * 0.25;
      const hand = at(side * (2.65 + sway * 0.4), tier + 0.4 + sway, -1.35);
      r.drawBeam(at(side * 1.15, tier, -0.1), hand, 0.26, brass, 7);
      r.drawTRS('sphere', hand, 0, [0.46, 0.46, 0.46], phase === 3 ? ember : filament, 4);
    }
    const eye = at(0, 3.65, -1.15);
    const pulse = 1.35 + Math.sin(time * (6 + phase * 3)) * 0.16;
    r.drawTRS('sphere', eye, 0, [pulse, pulse, pulse], ember, 4);
    if (g.shielded) {
      r.drawTRS('torus', at(0, 3, 0), 0, [8.8, 0.95, 8.4], seal, 4, Math.PI / 2);
      r.drawTRS('sphere', at(0, 3, 0), time * 0.6, [8.8, 8.4, 8.8], [0.26, 0.85, 1, 0.18], 4);
    } else {
      for (const side of [-1, 1]) {
        let tip = at(side * 3.1, 1.7, -0.4);
        for (let i = 1; i <= 3; i++) {
          const next = at(side * (3.1 + i * 0.44), 1.7 + i * (1.55 - i * 0.19), -0.4);
          r.drawBeam(tip, next, 0.13, seal, 4);
          tip = next;
        }
      }
    }
    if (laserTarget) {
      r.drawBeam(eye, laserTarget.pos, 0.34, [1, 0.24, 0.14, 0.85], 4);
      r.drawBeam(eye, laserTarget.pos, 0.14, [1, 0.92, 0.55, 0.98], 4);
    }
    return true;
  };
})();
