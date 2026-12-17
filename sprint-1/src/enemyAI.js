/**
 * Автономный ИИ вражеского героя для Cursed Apple.
 * Чистый ES6-модуль без DOM, графики и игрового цикла.
 *
 * Ожидаемая структура gameState:
 * {
 *   player: { id, position: { x, y, z }, health, maxHealth, alive? }, // необязательно;
 *   players: [{ id, position: { x, y, z }, health, maxHealth, team?, alive? }],
 *   enemies: [{ id, position: { x, y, z }, health, maxHealth, team?, alive? }],
 *   resources: [{ id, position: { x, y, z }, available?: boolean, value?: number }],
 *   covers: [{ id, position: { x, y, z }, radius?: number, occupied?: boolean }],
 *   patrolPoints: [{ x, y, z }],
 *   obstacles?: [{ position: { x, y, z }, radius?: number }],
 *   bounds?: { minX, maxX, minZ, maxZ },
 *   time?: number
 * }
 *
 * bot:
 * {
 *   id, position: { x, y, z }, health, maxHealth,
 *   team?, attackRange?, attackCooldown?, attackReady?,
 *   abilities?: [{ id, range?, cooldown?, cooldownRemaining?, ready?, manaCost?, cost? }],
 *   mana?, maxMana?
 * }
 *
 * Необязательные config-поля:
 * {
 *   difficulty: "easy" | "normal" | "hard" | 0 | 1 | 2,
 *   detectionRange, attackRange, retreatHealthPercent,
 *   coverSearchRange, farmRange, attackCooldown,
 *   patrolRadius, stateDurations: { ... }, random
 * }
 */

class EnemyAI {
  constructor(config = {}) {
    this.config = config;
    this.difficulty = this._normalizeDifficulty(config.difficulty);
    this.detectionRange = this._number(config.detectionRange, 18);
    this.attackRange = this._number(config.attackRange, 2.5);
    this.retreatHealthPercent = this._number(config.retreatHealthPercent, 0.25);
    this.coverSearchRange = this._number(config.coverSearchRange, 14);
    this.farmRange = this._number(config.farmRange, 2.2);
    this.attackCooldown = this._number(config.attackCooldown, 1.2);
    this.state = "PATROL";
    this.stateTime = 0;
    this.attackTimer = 0;
    this.abilityTimers = Object.create(null);
    this.patrolIndex = 0;
    this.targetId = null;
    this.coverId = null;
    this.random = typeof config.random === "function" ? config.random : Math.random;
  }

  update(deltaTime, bot, gameState = {}) {
    const dt = Math.max(0, Number(deltaTime) || 0);
    if (!bot || !this._position(bot.position)) return this._result();

    this.stateTime += dt;
    this.attackTimer = Math.max(0, this.attackTimer - dt);
    this._tickAbilityTimers(dt);

    const player = this._selectTarget(bot, gameState);
    const lowHealth = this._healthRatio(bot) <= this.retreatHealthPercent;
    const cover = this._findCover(bot, gameState, player);
    const distanceToPlayer = player ? this._distance(bot.position, player.position) : Infinity;

    if (lowHealth && player) {
      this._setState(cover ? "COVER" : "RETREAT");
    } else if (this.state === "COVER" && this.stateTime < 3 && cover) {
      // Остаёмся в укрытии короткое время, затем возвращаемся в бой или фарм.
    } else if (player && distanceToPlayer <= this._effectiveDetectionRange()) {
      this._setState(distanceToPlayer <= this._effectiveAttackRange(bot) ? "ATTACK" : "CHASE");
    } else if (this._shouldFarm(bot, gameState)) {
      this._setState("FARM");
    } else {
      this._setState("PATROL");
    }

    let result;
    switch (this.state) {
      case "CHASE": result = this._chase(bot, player); break;
      case "ATTACK": result = this._attack(bot, player); break;
      case "RETREAT": result = this._retreat(bot, player, cover, gameState); break;
      case "COVER": result = this._seekCover(bot, cover, player); break;
      case "FARM": result = this._farm(bot, gameState); break;
      case "PATROL":
      default: result = this._patrol(bot, gameState);
    }

    result.state = this.state;
    result.targetId = this.targetId;
    return result;
  }

  _chase(bot, target) { return target ? this._moveToward(bot.position, target.position) : this._result(); }

  _attack(bot, target) {
    if (!target) return this._result();
    const movement = this._distance(bot.position, target.position) > this._effectiveAttackRange(bot)
      ? this._moveToward(bot.position, target.position) : { moveX: 0, moveZ: 0 };
    const attack = this.attackTimer <= 0 && (bot.attackReady !== false);
    if (attack) this.attackTimer = this._number(bot.attackCooldown, this.attackCooldown) / this._difficultySpeed();
    return { ...this._result(), ...movement, attack, ability: attack ? this._chooseAbility(bot, target) : null };
  }

  _retreat(bot, target, cover, gameState) {
    const threat = target || this._selectTarget(bot, gameState);
    const destination = cover && this._distance(bot.position, cover.position) <= this.coverSearchRange
      ? cover.position
      : threat ? this._awayPoint(bot.position, threat.position) : this._patrolPoint(gameState, bot.position);
    return this._moveToward(bot.position, destination);
  }

  _seekCover(bot, cover, target) {
    if (cover) return this._moveToward(bot.position, cover.position);
    return target ? this._moveToward(bot.position, this._awayPoint(bot.position, target.position)) : this._result();
  }

  _farm(bot, gameState) {
    const resource = this._nearestResource(bot, gameState);
    if (!resource) return this._patrol(bot, gameState);
    const close = this._distance(bot.position, resource.position) <= this.farmRange;
    return { ...this._moveToward(bot.position, resource.position), ability: close ? "gather" : null };
  }

  _patrol(bot, gameState) {
    const point = this._patrolPoint(gameState, bot.position);
    if (!point) return this._result();
    if (this._distance(bot.position, point) < 1.2) this.patrolIndex += 1;
    return this._moveToward(bot.position, point);
  }

  _selectTarget(bot, state) {
    const candidates = [];
    if (state.player) candidates.push(state.player);
    if (Array.isArray(state.players)) candidates.push(...state.players);
    const valid = candidates.filter((p, i, a) => p && p.id !== bot.id && this._position(p.position) && this._alive(p) && a.findIndex(x => x.id === p.id) === i && (!bot.team || !p.team || bot.team !== p.team));
    valid.sort((a, b) => this._targetScore(bot, b) - this._targetScore(bot, a));
    const target = valid[0] || null;
    this.targetId = target ? target.id : null;
    return target;
  }

  _targetScore(bot, target) {
    const distance = this._distance(bot.position, target.position);
    const health = this._healthRatio(target);
    const rangeBonus = distance <= this._effectiveDetectionRange() ? 100 : 0;
    return rangeBonus - distance * (this.difficulty === "hard" ? 1 : 1.4) + (1 - health) * (this.difficulty === "hard" ? 4 : 1);
  }

  _findCover(bot, state, target) {
    const covers = Array.isArray(state.covers) ? state.covers : [];
    return covers.filter(c => c && this._position(c.position) && !c.occupied && this._distance(bot.position, c.position) <= this.coverSearchRange)
      .sort((a, b) => this._coverScore(bot, b, target) - this._coverScore(bot, a, target))[0] || null;
  }

  _coverScore(bot, cover, target) {
    const threatDistance = target ? this._distance(target.position, cover.position) : 0;
    return this._distance(bot.position, cover.position) * -1 + threatDistance * 1.5;
  }

  _shouldFarm(bot, state) { return !this._nearestResource(bot, state) || this._healthRatio(bot) > this.retreatHealthPercent * 1.5; }
  _nearestResource(bot, state) {
    const resources = (Array.isArray(state.resources) ? state.resources : []).filter(r => r && r.available !== false && this._position(r.position));
    return resources.sort((a, b) => this._distance(bot.position, a.position) - this._distance(bot.position, b.position))[0] || null;
  }

  _chooseAbility(bot, target) {
    const abilities = Array.isArray(bot.abilities) ? bot.abilities : [];
    const ability = abilities.find(a => a && (a.ready !== false) && (this.abilityTimers[a.id] || 0) <= 0 && this._distance(bot.position, target.position) <= this._number(a.range, this._effectiveAttackRange(bot) * 2) && (a.manaCost == null || (bot.mana || 0) >= a.manaCost));
    if (!ability) return null;
    this.abilityTimers[ability.id] = this._number(ability.cooldown, 5) / this._difficultySpeed();
    return ability.id;
  }

  _tickAbilityTimers(dt) { Object.keys(this.abilityTimers).forEach(id => { this.abilityTimers[id] = Math.max(0, this.abilityTimers[id] - dt); }); }
  _setState(next) { if (this.state !== next) { this.state = next; this.stateTime = 0; } }
  _effectiveDetectionRange() { return this.detectionRange * (this.difficulty === "easy" ? 0.8 : this.difficulty === "hard" ? 1.2 : 1); }
  _effectiveAttackRange(bot) { return this._number(bot.attackRange, this.attackRange); }
  _difficultySpeed() { return this.difficulty === "easy" ? 0.85 : this.difficulty === "hard" ? 1.15 : 1; }
  _normalizeDifficulty(value) { return value === 0 || value === "easy" ? "easy" : value === 2 || value === "hard" ? "hard" : "normal"; }
  _healthRatio(entity) { const max = this._number(entity.maxHealth, 100); return Math.max(0, Math.min(1, this._number(entity.health, max) / Math.max(1, max))); }
  _alive(entity) { return entity.alive !== false && this._number(entity.health, 1) > 0; }
  _position(p) { return p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) && Number.isFinite(Number(p.z)); }
  _number(value, fallback) { return Number.isFinite(Number(value)) ? Number(value) : fallback; }
  _distance(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  _moveToward(from, to) { const dx = to.x - from.x; const dz = to.z - from.z; const length = Math.hypot(dx, dz); return length < 0.001 ? this._result() : { moveX: dx / length, moveZ: dz / length, attack: false, ability: null }; }
  _awayPoint(from, threat) { const dx = from.x - threat.x; const dz = from.z - threat.z; const length = Math.hypot(dx, dz) || 1; return { x: from.x + dx / length * 8, y: from.y, z: from.z + dz / length * 8 }; }
  _patrolPoint(state, fallback) { const points = Array.isArray(state.patrolPoints) ? state.patrolPoints.filter(p => this._position(p)) : []; return points.length ? points[this.patrolIndex % points.length] : fallback; }
  _result() { return { moveX: 0, moveZ: 0, targetId: this.targetId, attack: false, ability: null, state: this.state }; }
}

export { EnemyAI };
export default EnemyAI;
