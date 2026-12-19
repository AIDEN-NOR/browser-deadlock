// ai/elites/elite-brain.js — per-class tactical FSM AI for elite creeps (allocation-free).
(function () {
  'use strict';
  const CA = (window.CA = window.CA || {});
  const clamp = (x,a,b) => x<a?a:x>b?b:x;
  const C = () => CA.EliteConfig;
  function nearestEnemy(game, u, maxR) {
    let best = null, bd = maxR * maxR;
    for (const c of game.creeps) {
      if (c.hp <= 0 || c.team === u.team) continue;
      const d = (c.x - u.x) ** 2 + (c.z - u.z) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    if (u.team === -1 && game.player && game.player.hp > 0) {
      const dp = (game.player.x - u.x) ** 2 + (game.player.z - u.z) ** 2;
      if (dp < bd && dp < maxR * maxR) best = game.player;
    }
    return best;
  }
  function march(game, u, dt, speedMult) {
    const slow = u.slowTimer > 0 ? 0.35 : 1;
    const step = u.speed * (speedMult || 1) * slow * dt;
    const limit = (u.team === 1) ? 70 : -72;
    if ((u.team === 1 && u.z < limit) || (u.team === -1 && u.z > limit)) u.z += u.team * step;
    const targetX = u.team === 1 ? -3 : 3;
    u.x += clamp((targetX - u.x) * 0.6 * dt, -step, step);
  }
  function antiStuck(u) {
    u._stuck = u._stuck || 0;
    u._lastZ = u._lastZ === undefined ? u.z : u._lastZ;
    if (Math.abs(u.z - u._lastZ) < 0.01) u._stuck += 1; else u._stuck = Math.max(0, u._stuck - 1);
    u._lastZ = u.z;
    if (u._stuck > 90) { u._stuck = 0; u.x += (Math.random() - 0.5) * 1.2; }
  }
  const Brain = {
    step(game, u, dt) {
      const def = C().CLASSES[u.elite], st = u.eState;
      switch (u.elite) {
        case 'bastion': return stepBastion(game, u, dt, def, st);
        case 'reaper':  return stepReaper(game, u, dt, def, st);
        case 'surgeon': return stepSurgeon(game, u, dt, def, st);
        case 'siege':   return stepSiege(game, u, dt, def, st);
      }
      return false;
    }
  };
  function stepBastion(game, u, dt, def, st) {
    st.guardCd = Math.max(0, st.guardCd - dt);
    if (st.guarding > 0) st.guarding = Math.max(0, st.guarding - dt);
    const foe = nearestEnemy(game, u, 15);
    if (foe && st.guardCd <= 0 && !st.broken && (Math.hypot(foe.x-u.x, foe.z-u.z) < 11 || u.hp < u.maxHp*0.5)) {
      st.guarding = def.guardDuration; st.guardCd = def.guardStanceCd;
      game.onEliteGuard?.(u);
    }
    if (st.guarding > 0) return true;
    march(game, u, dt, 1); antiStuck(u);
    return false;
  }
  function stepReaper(game, u, dt, def, st) {
    st.barrelAngle += dt * (6 + st.spin * 40);
    const foe = nearestEnemy(game, u, def.range);
    if (!foe) { st.spin = Math.max(0, st.spin - dt * 1.2); st.heat = Math.max(0, st.heat - dt * def.coolRate); march(game, u, dt, 1); antiStuck(u); return false; }
    const d = Math.hypot(foe.x-u.x, foe.z-u.z);
    if (st.overheated > 0) {
      st.overheated = Math.max(0, st.overheated - dt);
      st.heat = Math.max(0, st.heat - dt * def.coolRate * 1.4);
      st.firing = false; march(game, u, dt, 0.8); antiStuck(u);
      if (st.overheated === 0) game.onEliteOverheatEnd?.(u);
      return true;
    }
    st.spin = Math.min(1, st.spin + dt / def.spinup);
    if (st.spin < 0.35) { march(game, u, dt, 0.6); return true; }
    st.fireCd = (st.fireCd || 0) - dt;
    if (st.fireCd <= 0 && d <= def.range) {
      st.fireCd = def.fireCdMax - (def.fireCdMax - def.fireCdMin) * st.spin;
      game.eliteReaperShot?.(u, foe, def.dmgPerShot, st);
      st.heat = Math.min(1.2, st.heat + def.heatRate * 0.5);
      st.firing = true;
    }
    if (st.heat >= def.overheatAt) { st.overheated = def.overheatPenalty; game.onEliteOverheat?.(u); }
    march(game, u, dt, st.firing ? def.fireSlowMult : 0.35);
    st.firing = false; antiStuck(u);
    return true;
  }
  function stepSurgeon(game, u, dt, def, st) {
    st.healCd = Math.max(0, st.healCd - dt);
    st.emergencyCd = Math.max(0, st.emergencyCd - dt);
    st.healRes = Math.min(def.healResource, st.healRes + def.healRegen * dt);
    let best = null, bestRatio = 0.94;
    for (const c of game.creeps) {
      if (c === u || c.hp <= 0 || c.team !== u.team) continue;
      const r = c.hp / c.maxHp, d = Math.hypot(c.x-u.x, c.z-u.z);
      if (r < bestRatio && d < def.healRange) { bestRatio = r; best = c; }
    }
    if (best && st.healRes >= 4 && st.healCd <= 0) {
      const emergency = bestRatio < def.emergencyThresh && st.emergencyCd <= 0;
      const amount = emergency ? def.emergencyHeal : def.healRate;
      const heal = Math.min(amount, st.healRes, best.maxHp - best.hp);
      if (heal > 0) {
        best.hp = Math.min(best.maxHp, best.hp + heal);
        st.healRes -= heal; st.healCd = def.healCd;
        st.linkTarget = best; st.linkAmt = heal;
        if (emergency) st.emergencyCd = def.emergencyCd;
        game.onEliteHeal?.(u, best, heal, emergency);
      }
    }
    const foe = nearestEnemy(game, u, 18);
    if (foe) {
      const d = Math.hypot(foe.x-u.x, foe.z-u.z);
      if (d < def.safeDist) { const back = (u.team === 1 ? -1 : 1); u.z += back * u.speed * dt * 0.9; antiStuck(u); }
      else march(game, u, dt, 0.8);
    } else march(game, u, dt, 1);
    return true;
  }
  function stepSiege(game, u, dt, def, st) {
    const foe = st.target && st.target.hp > 0 ? st.target : nearestEnemy(game, u, def.range + 6);
    st.target = foe;
    if (st.warning > 0) {
      st.warning = Math.max(0, st.warning - dt);
      if (st.warning === 0) { game.eliteSiegeImpact?.(u, st.warnX, st.warnZ, def); st.reload = def.reload; st.aim = 0; }
      return true;
    }
    const d = foe ? Math.hypot(foe.x-u.x, foe.z-u.z) : 1e9;
    if (foe && d < def.minRange) {
      const away = Math.atan2(u.x - foe.x, u.z - foe.z);
      u.x += Math.sin(away) * u.speed * dt; u.z += Math.cos(away) * u.speed * dt; antiStuck(u);
    } else if (!foe || d > def.range) { march(game, u, dt, 1); antiStuck(u); }
    if (foe && d <= def.range && d >= def.minRange) {
      st.aim += dt;
      if (st.aim >= def.aimTime) { st.warnX = foe.x; st.warnZ = foe.z; st.warning = 0.9; game.onEliteSiegeAim?.(u, foe.x, foe.z); }
    } else st.aim = Math.max(0, st.aim - dt);
    return true;
  }
  CA.EliteBrain = Brain;
})();
