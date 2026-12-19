// ai/elites/elite-manager.js — spawns, tracks and rewards elite creeps.
(function () {
  'use strict';
  const CA = (window.CA = window.CA || {});
  const cfg = () => CA.EliteConfig;
  class EliteManager {
    constructor(game) { this.game = game; this.pool = []; this.waveCount = 0; this.devMode = false; this.lastElite = null; }
    reset() { this.waveCount = 0; this.lastElite = null; this.pool.length = 0; }
    onWave(wave, { allySpawnZ, enemySpawnZ, allyOk, enemyOk }) {
      this.waveCount = wave;
      const C = cfg(); if (!C || !C.isEliteWave(wave)) return null;
      const cls = C.eliteForWave(wave); if (!cls) return null;
      const born = [];
      if (enemyOk) born.push(this.spawn(cls, -1, enemySpawnZ));
      if (allyOk) born.push(this.spawn(cls, 1, allySpawnZ));
      if (born.length) {
        this.game.announceEliteWave?.(cls, born);
        this.game.audio?.playEliteSpawn?.(born[0] ? [born[0].x, born[0].y, born[0].z] : null);
      }
      return born;
    }
    spawn(cls, team, spawnZ, opts) {
      const g = this.game, C = cfg(), def = C.CLASSES[cls], o = opts || {};
      const baseHp = team === 1 ? 230 : 210;
      const hp = Math.round(baseHp * def.hpMult * (o.hpMult || 1));
      const id = g.nextId++;
      const laneX = (o.x !== undefined) ? o.x : (team === 1 ? -3.0 : 3.0);
      const creep = {
        id, team, elite: cls,
        x: laneX, y: 0, z: spawnZ + (team === 1 ? 1 : -1) * (o.zOff || 0),
        hp, maxHp: hp, shootCd: 0.6 + Math.random() * 0.6, burnTimer: 0, burnTick: 0,
        animPhase: Math.random() * Math.PI * 2, sharpshooter: false,
        speed: 4.4 * def.speedMult, radius: def.radius,
        eState: this._initState(cls, def), level: 1,
      };
      g.progress.scale(creep);
      g.creeps.push(creep); this.lastElite = creep; return creep;
    }
    _initState(cls, def) {
      switch (cls) {
        case 'bastion': return { shield: def.shieldHp, shieldMax: def.shieldHp, guarding: 0, guardCd: 0, broken: false };
        case 'reaper': return { spin: 0, heat: 0, overheated: 0, firing: false, burstLeft: 0, barrelAngle: 0 };
        case 'surgeon': return { healRes: def.healResource, healCd: 0, emergencyCd: 0, linkTarget: null, linkAmt: 0 };
        case 'siege': return { reload: def.reload, aim: 0, target: null, warnX: 0, warnZ: 0, warning: 0 };
        default: return {};
      }
    }
    update(creep, dt) {
      if (!creep.elite || creep.hp <= 0) return false;
      const B = CA.EliteBrain; if (B && B.step) return B.step(this.game, creep, dt);
      return false;
    }
    mitigation(creep, dmg, fromX, fromZ) {
      if (!creep.elite) return dmg;
      const def = cfg().CLASSES[creep.elite], st = creep.eState;
      if (creep.elite === 'bastion' && st && !st.broken && st.shield > 0) {
        const faceZ = creep.team === 1 ? 1 : -1;
        const dz = fromZ - creep.z, dx = fromX - creep.x;
        const facing = (dz * faceZ) / (Math.hypot(dx, dz) || 1);
        if (facing > 0.25) {
          const dr = st.guarding > 0 ? def.guardDR : def.frontDR;
          st.shield = Math.max(0, st.shield - dmg * dr);
          if (st.shield <= 0) { st.broken = true; this.game.onEliteShieldBreak?.(creep); }
          return dmg * (1 - dr);
        }
      }
      return dmg;
    }
    rewardFor(creep) {
      const def = cfg().CLASSES[creep.elite];
      const m = cfg().REWARD_MULT * (def ? def.reward.souls : 1);
      return { souls: m, xp: cfg().REWARD_MULT * (def ? def.reward.xp : 1) };
    }
    devSpawn(cls, team) {
      this.devMode = true; const g = this.game;
      const z = team === -1 ? (g.player.z + 14) : (g.player.z - 14);
      return this.spawn(cls, team || -1, z, { x: 0 });
    }
    toggleDev(on) { this.devMode = on !== false; return this.devMode; }
  }
  CA.EliteManager = EliteManager;
})();
