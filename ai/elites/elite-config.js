// ai/elites/elite-config.js — Phase 8.2 elite creep configuration (data + tunables).
(function () {
  'use strict';
  const CA = (window.CA = window.CA || {});
  const WAVE_SCHEDULE = { 4: 'bastion', 8: 'surgeon', 12: 'reaper', 16: 'siege' };
  const ROTATION = ['bastion', 'reaper', 'surgeon', 'siege'];
  const CLASSES = {
    bastion: { label:'БАСТИОН', role:'Тяжёлая пехота', icon:'shield', hpMult:2.5, speedMult:0.65, radius:0.92,
      shieldHp:260, frontDR:0.78, protectRadius:6.5, guardStanceCd:7.0, guardDuration:2.2, guardDR:0.9,
      reward:{souls:3.0,xp:3.0}, color:{ally:[0.35,0.95,0.86], enemy:[1.0,0.36,0.28]} },
    reaper: { label:'ЖНЕЦ', role:'Роторный пулемётчик', icon:'rotary', hpMult:1.7, speedMult:1.0, radius:0.72,
      spinup:1.1, fireCdMin:0.10, fireCdMax:0.16, burst:4, heatRate:0.42, coolRate:0.55, overheatAt:1.0, overheatPenalty:1.6,
      fireSlowMult:0.5, range:16, dmgPerShot:11, reward:{souls:2.6,xp:2.6}, color:{ally:[0.30,0.9,0.82], enemy:[1.0,0.42,0.30]} },
    surgeon: { label:'ПОЛЕВОЙ ХИРУРГ', role:'Поддержка', icon:'medic', hpMult:1.1, speedMult:1.0, radius:0.66,
      healRange:9.0, healRate:26, healResource:220, healRegen:10, healCd:2.4, emergencyCd:12, emergencyHeal:140, emergencyThresh:0.35,
      safeDist:10.5, reward:{souls:2.4,xp:2.8}, color:{ally:[0.40,1.0,0.80], enemy:[1.0,0.5,0.44]} },
    siege: { label:'ОСАДНЫЙ АВТОМАТОН', role:'Артиллерия', icon:'artillery', hpMult:3.0, speedMult:0.55, radius:1.02,
      range:26, minRange:8, reload:3.4, aimTime:1.1, shellDmg:95, splash:4.2, structureMult:1.6,
      reward:{souls:4.0,xp:4.0}, color:{ally:[0.36,0.96,0.9], enemy:[1.0,0.34,0.26]} },
  };
  const REWARD_MULT = 1.0;
  CA.EliteConfig = { CLASSES, WAVE_SCHEDULE, ROTATION, REWARD_MULT,
    isEliteWave(wave) { return WAVE_SCHEDULE[wave] !== undefined || (wave > 16 && wave % 4 === 0); },
    eliteForWave(wave) {
      if (WAVE_SCHEDULE[wave]) return WAVE_SCHEDULE[wave];
      if (wave > 16 && wave % 4 === 0) { const idx = Math.floor((wave - 20) / 4); return ROTATION[((idx % ROTATION.length) + ROTATION.length) % ROTATION.length]; }
      return null;
    },
  };
})();
