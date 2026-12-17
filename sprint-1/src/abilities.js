/**
 * @fileoverview Независимый модуль системы магических способностей для 3D MOBA «Cursed Apple».
 * Студия: AIDEN AI STUDIO
 *
 * Архитектурные принципы:
 * - Чистый JavaScript ES6, без внешних зависимостей, без DOM и без собственного игрового цикла.
 * - Время (`deltaTime`) измеряется в секундах.
 * - Система координат 3D: `{ x, y, z }`, где `y` — вертикальная ось мира.
 * - Вся визуализация вынесена наружу: методы `cast()` и `update()` возвращают
 *   детерминированные списки визуальных событий (`events`) и изменений состояния (`stateChanges`).
 *
 * Реализованные способности:
 * - `Q` — «Адское клеймо»: огненный снаряд, накладывающий эффект горения на 4 секунды.
 * - `E` — «Грозовой контракт»: цепная молния, перескакивающая между 5 ближайшими противниками.
 * - `R` — «Полночное затмение»: магический шторм по области длительностью 5 секунд с периодическим уроном.
 */

/**
 * Максимальный уровень улучшения любой способности.
 * @constant {number}
 */
export const MAX_ABILITY_LEVEL = 4;

/**
 * Коды причин отказа при попытке применения или улучшения способности.
 * @readonly
 * @enum {string}
 */
export const CAST_ERROR = Object.freeze({
  UNKNOWN_ABILITY: 'UNKNOWN_ABILITY',
  CASTER_INVALID: 'CASTER_INVALID',
  CASTER_DEAD: 'CASTER_DEAD',
  CASTER_SILENCED: 'CASTER_SILENCED',
  ON_COOLDOWN: 'ON_COOLDOWN',
  INSUFFICIENT_MANA: 'INSUFFICIENT_MANA',
  INVALID_TARGET: 'INVALID_TARGET',
  OUT_OF_RANGE: 'OUT_OF_RANGE',
  MAX_LEVEL_REACHED: 'MAX_LEVEL_REACHED',
  INSUFFICIENT_SKILL_POINTS: 'INSUFFICIENT_SKILL_POINTS'
});

/**
 * Типы визуальных/звуковых событий, возвращаемых для графического модуля.
 * @readonly
 * @enum {string}
 */
export const VFX_EVENT = Object.freeze({
  ABILITY_CAST: 'ABILITY_CAST',
  PROJECTILE_SPAWN: 'PROJECTILE_SPAWN',
  PROJECTILE_MOVE: 'PROJECTILE_MOVE',
  PROJECTILE_HIT: 'PROJECTILE_HIT',
  PROJECTILE_EXPIRE: 'PROJECTILE_EXPIRE',
  BURN_APPLY: 'BURN_APPLY',
  BURN_TICK: 'BURN_TICK',
  BURN_EXPIRE: 'BURN_EXPIRE',
  CHAIN_LIGHTNING_ARC: 'CHAIN_LIGHTNING_ARC',
  STORM_START: 'STORM_START',
  STORM_TICK: 'STORM_TICK',
  STORM_END: 'STORM_END',
  DAMAGE_DEALT: 'DAMAGE_DEALT',
  ENTITY_KILLED: 'ENTITY_KILLED',
  ABILITY_UPGRADED: 'ABILITY_UPGRADED'
});

/**
 * Базовая конфигурация трёх способностей с 4 уровнями улучшения (индексы 0..3).
 * Все значения можно частично переопределить через `new AbilitySystem(config)`.
 *
 * @constant {Object}
 */
export const DEFAULT_ABILITIES_CONFIG = Object.freeze({
  Q: {
    key: 'Q',
    id: 'infernal_brand',
    name: 'Адское клеймо',
    description: 'Магический огненный снаряд, накладывающий эффект горения на 4 секунды.',
    targeting: 'direction_or_unit',
    levels: [
      { manaCost: 45, cooldown: 7.0, range: 28, impactDamage: 55, burnDuration: 4.0, burnTickInterval: 0.5, burnTickDamage: 12, projectileSpeed: 34, projectileRadius: 0.75 },
      { manaCost: 50, cooldown: 6.2, range: 30, impactDamage: 80, burnDuration: 4.0, burnTickInterval: 0.5, burnTickDamage: 18, projectileSpeed: 36, projectileRadius: 0.80 },
      { manaCost: 55, cooldown: 5.4, range: 32, impactDamage: 110, burnDuration: 4.0, burnTickInterval: 0.5, burnTickDamage: 25, projectileSpeed: 38, projectileRadius: 0.85 },
      { manaCost: 60, cooldown: 4.5, range: 35, impactDamage: 145, burnDuration: 4.0, burnTickInterval: 0.5, burnTickDamage: 34, projectileSpeed: 42, projectileRadius: 0.90 }
    ]
  },
  E: {
    key: 'E',
    id: 'storm_contract',
    name: 'Грозовой контракт',
    description: 'Цепная молния, перескакивающая между пятью ближайшими противниками.',
    targeting: 'enemy_unit',
    levels: [
      { manaCost: 65, cooldown: 11.0, range: 24, baseDamage: 75, maxTargets: 5, bounceRange: 10.0, damageFalloff: 0.88 },
      { manaCost: 75, cooldown: 9.8, range: 26, baseDamage: 105, maxTargets: 5, bounceRange: 11.5, damageFalloff: 0.90 },
      { manaCost: 85, cooldown: 8.6, range: 28, baseDamage: 140, maxTargets: 5, bounceRange: 13.0, damageFalloff: 0.93 },
      { manaCost: 95, cooldown: 7.2, range: 30, baseDamage: 185, maxTargets: 5, bounceRange: 15.0, damageFalloff: 0.96 }
    ]
  },
  R: {
    key: 'R',
    id: 'midnight_eclipse',
    name: 'Полночное затмение',
    description: 'Магический шторм по области длительностью 5 секунд с периодическим уроном.',
    targeting: 'ground_area',
    levels: [
      { manaCost: 110, cooldown: 42.0, range: 26, radius: 7.5, height: 10.0, duration: 5.0, tickInterval: 0.5, tickDamage: 32 },
      { manaCost: 125, cooldown: 36.0, range: 28, radius: 8.5, height: 11.0, duration: 5.0, tickInterval: 0.5, tickDamage: 46 },
      { manaCost: 140, cooldown: 30.0, range: 30, radius: 9.5, height: 12.0, duration: 5.0, tickInterval: 0.5, tickDamage: 64 },
      { manaCost: 155, cooldown: 24.0, range: 33, radius: 11.0, height: 14.0, duration: 5.0, tickInterval: 0.5, tickDamage: 88 }
    ]
  }
});

/* ============================================================================
 * Вспомогательные математические и валидационные функции (вертикальная ось Y)
 * ========================================================================== */

/**
 * Проверяет, является ли объект валидным 3D-вектором `{ x, y, z }`.
 * @param {*} v
 * @returns {boolean}
 */
function isVec3(v) {
  return Boolean(
    v &&
    typeof v === 'object' &&
    Number.isFinite(v.x) &&
    Number.isFinite(v.y) &&
    Number.isFinite(v.z)
  );
}

/**
 * Копирует 3D-вектор.
 * @param {{ x: number, y: number, z: number }} v
 * @returns {{ x: number, y: number, z: number }}
 */
function cloneVec3(v) {
  return { x: v.x, y: v.y, z: v.z };
}

/**
 * Вычисляет 3D-расстояние между двумя точками (ось Y — вертикальная).
 * @param {{ x: number, y: number, z: number }} a
 * @param {{ x: number, y: number, z: number }} b
 * @returns {number}
 */
function distance3D(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  return Math.hypot(dx, dy, dz);
}

/**
 * Вычисляет горизонтальное расстояние в плоскости XZ (для цилиндрических AoE-зон).
 * @param {{ x: number, y: number, z: number }} a
 * @param {{ x: number, y: number, z: number }} b
 * @returns {number}
 */
function distanceXZ(a, b) {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/**
 * Нормализует 3D-вектор направления от `from` к `to`.
 * @param {{ x: number, y: number, z: number }} from
 * @param {{ x: number, y: number, z: number }} to
 * @returns {{ x: number, y: number, z: number } | null}
 */
function direction3D(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  if (len <= 1e-6) return null;
  return { x: dx / len, y: dy / len, z: dz / len };
}

/**
 * Возвращает 3D-позицию сущности или точки.
 * Поддерживает `entity.position` и прямые координаты `{ x, y, z }`.
 * @param {*} obj
 * @returns {{ x: number, y: number, z: number } | null}
 */
function extractPosition(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (isVec3(obj.position)) return obj.position;
  if (isVec3(obj)) return obj;
  return null;
}

/**
 * Проверяет, жива ли игровая сущность.
 * @param {Object} entity
 * @returns {boolean}
 */
function isEntityAlive(entity) {
  if (!entity || typeof entity !== 'object') return false;
  if (entity.isDead === true || entity.alive === false) return false;
  if (typeof entity.hp === 'number' && entity.hp <= 0) return false;
  return true;
}

/**
 * Проверяет, является ли сущность допустимой враждебной целью для `caster`.
 * @param {Object} caster
 * @param {Object} entity
 * @returns {boolean}
 */
function isValidEnemyTarget(caster, entity) {
  if (!entity || typeof entity !== 'object') return false;
  if (entity === caster || (caster.id !== undefined && entity.id === caster.id)) return false;
  if (!isEntityAlive(entity)) return false;
  if (entity.invulnerable === true || entity.untargetable === true) return false;
  if (caster.team !== undefined && entity.team !== undefined && caster.team === entity.team) {
    return false;
  }
  return extractPosition(entity) !== null;
}

/**
 * Извлекает список всех сущностей из `gameState`.
 * Поддерживает массивы `gameState.entities`, `gameState.units` или `gameState.enemies`.
 * @param {Object} gameState
 * @returns {Array<Object>}
 */
function getStateEntities(gameState) {
  if (!gameState || typeof gameState !== 'object') return [];
  if (Array.isArray(gameState.entities)) return gameState.entities;
  if (Array.isArray(gameState.units)) return gameState.units;
  if (Array.isArray(gameState.enemies)) return gameState.enemies;
  return [];
}

/**
 * Находит сущность по её идентификатору в `gameState`.
 * @param {Object} gameState
 * @param {string|number} id
 * @returns {Object|null}
 */
function findEntityById(gameState, id) {
  const entities = getStateEntities(gameState);
  for (let i = 0; i < entities.length; i++) {
    if (entities[i] && entities[i].id === id) return entities[i];
  }
  return null;
}

/**
 * Глубоко объединяет базовую конфигурацию способности с пользовательской.
 * @param {Object} base
 * @param {Object} [override]
 * @returns {Object}
 */
function mergeAbilityConfig(base, override) {
  if (!override || typeof override !== 'object') {
    return {
      ...base,
      levels: base.levels.map(lvl => ({ ...lvl }))
    };
  }
  const mergedLevels = base.levels.map((lvl, idx) => ({
    ...lvl,
    ...(Array.isArray(override.levels) && override.levels[idx] ? override.levels[idx] : {})
  }));
  return {
    ...base,
    ...override,
    levels: mergedLevels
  };
}

/* ============================================================================
 * Основной класс системы способностей
 * ========================================================================== */

/**
 * Система магических способностей персонажа для 3D MOBA «Cursed Apple».
 *
 * Управляет перезарядками, уровнями улучшений (1..4), расходом маны,
 * валидацией целей и дальности, полётом магических снарядов, цепными молниями
 * и периодическими эффектами (горение и шторм по области).
 */
export class AbilitySystem {
  /**
   * @param {Object} [config={}] - Необязательная конфигурация системы способностей.
   * @param {Object} [config.abilities] - Переопределение параметров способностей `Q`, `E`, `R`.
   * @param {Object} [config.initialLevels] - Начальные уровни способностей, напр. `{ Q: 1, E: 1, R: 1 }`.
   * @param {number} [config.cooldownReduction=0] - Снижение перезарядки в долях `0..0.8` (напр. `0.2` = -20%).
   * @param {number} [config.spellPowerMultiplier=1] - Множитель магического урона (по умолчанию `1`).
   * @param {boolean} [config.mutateGameState=true] - Применять ли изменения (мана, HP) напрямую к объектам.
   * @param {number} [config.castHeightOffset=1.2] - Смещение точки вылета снаряда по вертикальной оси `Y`.
   */
  constructor(config = {}) {
    const safeConfig = config && typeof config === 'object' ? config : {};

    this.cooldownReduction = Math.min(0.8, Math.max(0, Number(safeConfig.cooldownReduction) || 0));
    this.spellPowerMultiplier = Math.max(0, safeConfig.spellPowerMultiplier ?? 1);
    this.mutateGameState = safeConfig.mutateGameState !== false;
    this.castHeightOffset = Number.isFinite(safeConfig.castHeightOffset) ? safeConfig.castHeightOffset : 1.2;

    /** @type {Object<string, Object>} Конфигурации способностей Q, E, R */
    this.abilities = {
      Q: mergeAbilityConfig(DEFAULT_ABILITIES_CONFIG.Q, safeConfig.abilities?.Q),
      E: mergeAbilityConfig(DEFAULT_ABILITIES_CONFIG.E, safeConfig.abilities?.E),
      R: mergeAbilityConfig(DEFAULT_ABILITIES_CONFIG.R, safeConfig.abilities?.R)
    };

    const initLvls = safeConfig.initialLevels || {};

    /**
     * Текущее состояние слотов способностей (уровень 1..4 и таймер перезарядки).
     * @type {Object<string, { level: number, remaining: number, total: number }>}
     */
    this.slots = {};
    for (const key of ['Q', 'E', 'R']) {
      const rawLvl = Number(initLvls[key]);
      const level = Number.isInteger(rawLvl)
        ? Math.min(MAX_ABILITY_LEVEL, Math.max(1, rawLvl))
        : 1;
      this.slots[key] = {
        level,
        remaining: 0,
        total: this._computeCooldown(key, level)
      };
    }

    /** @type {number} Счётчик уникальных ID для снарядов, эффектов и зон */
    this._nextEffectId = 1;

    /** @type {Array<Object>} Активные магические снаряды (Адское клеймо) */
    this._projectiles = [];

    /** @type {Array<Object>} Активные периодические эффекты горения (DoT) */
    this._burns = [];

    /** @type {Array<Object>} Активные магические штормы по области (Полночное затмение) */
    this._storms = [];
  }

  /* --------------------------------------------------------------------------
   * Публичный API
   * ------------------------------------------------------------------------ */

  /**
   * Применяет способность `Q`, `E` или `R`.
   *
   * Выполняет проверки:
   * - существование способности;
   * - валидность и состояние `caster` (жив, не в немоте/оглушении);
   * - готовность перезарядки;
   * - достаточность маны;
   * - допустимость цели и дальность применения (в 3D с вертикальной осью Y).
   *
   * @param {'Q'|'E'|'R'|string} key - Клавиша способности.
   * @param {Object} caster - Сущность-заклинатель `{ id, team, position, mana, hp, ... }`.
   * @param {Object} target - Цель: враждебная сущность (для `E`, опционально `Q`) или 3D-точка `{ x, y, z }` (для `R`, `Q`).
   * @param {Object} [gameState={}] - Текущее игровое состояние (`{ entities, ... }`).
   * @returns {{
   *   ok: boolean,
   *   reason: string|null,
   *   key: string,
   *   abilityId: string|null,
   *   events: Array<Object>,
   *   stateChanges: Array<Object>
   * }}
   */
  cast(key, caster, target, gameState = {}) {
    const k = this._normalizeKey(key);
    if (!k) {
      return this._fail(CAST_ERROR.UNKNOWN_ABILITY, String(key));
    }

    const ability = this.abilities[k];
    const slot = this.slots[k];
    const stats = this._getStats(k);

    // 1. Валидация заклинателя
    const casterPos = extractPosition(caster);
    if (!caster || typeof caster !== 'object' || !casterPos) {
      return this._fail(CAST_ERROR.CASTER_INVALID, k, ability.id);
    }
    if (!isEntityAlive(caster)) {
      return this._fail(CAST_ERROR.CASTER_DEAD, k, ability.id);
    }
    if (caster.silenced === true || caster.stunned === true) {
      return this._fail(CAST_ERROR.CASTER_SILENCED, k, ability.id);
    }

    // 2. Проверка перезарядки
    if (slot.remaining > 0) {
      return this._fail(CAST_ERROR.ON_COOLDOWN, k, ability.id);
    }

    // 3. Проверка маны
    const currentMana = typeof caster.mana === 'number' ? caster.mana : 0;
    if (currentMana < stats.manaCost) {
      return this._fail(CAST_ERROR.INSUFFICIENT_MANA, k, ability.id);
    }

    // 4. Специфическая валидация цели и дальности + исполнение способности
    const events = [];
    const stateChanges = [];

    if (k === 'Q') {
      const res = this._castInfernalBrand(caster, casterPos, target, stats, events, stateChanges);
      if (!res.ok) return this._fail(res.reason, k, ability.id);
    } else if (k === 'E') {
      const res = this._castStormContract(caster, casterPos, target, gameState, stats, events, stateChanges);
      if (!res.ok) return this._fail(res.reason, k, ability.id);
    } else if (k === 'R') {
      const res = this._castMidnightEclipse(caster, casterPos, target, stats, events, stateChanges);
      if (!res.ok) return this._fail(res.reason, k, ability.id);
    }

    // 5. Списание маны и запуск перезарядки после успешной валидации
    const newMana = Math.max(0, currentMana - stats.manaCost);
    if (this.mutateGameState) {
      caster.mana = newMana;
    }
    stateChanges.push({
      type: 'MANA_SPENT',
      entityId: caster.id ?? null,
      amount: stats.manaCost,
      manaAfter: newMana
    });

    const cd = this._computeCooldown(k, slot.level);
    slot.remaining = cd;
    slot.total = cd;

    events.unshift({
      type: VFX_EVENT.ABILITY_CAST,
      key: k,
      abilityId: ability.id,
      abilityName: ability.name,
      level: slot.level,
      casterId: caster.id ?? null,
      position: cloneVec3(casterPos),
      cooldown: cd,
      manaCost: stats.manaCost
    });

    return {
      ok: true,
      reason: null,
      key: k,
      abilityId: ability.id,
      events,
      stateChanges
    };
  }

  /**
   * Обновляет таймеры перезарядок, полёт снарядов и все активные периодические эффекты.
   * Должен вызываться из внешнего игрового цикла на каждом кадре.
   *
   * @param {number} deltaTime - Прошедшее время с прошлого кадра в секундах (> 0).
   * @param {Object} [gameState={}] - Текущее игровое состояние (`{ entities, ... }`).
   * @returns {{ events: Array<Object>, stateChanges: Array<Object> }}
   */
  update(deltaTime, gameState = {}) {
    const events = [];
    const stateChanges = [];

    if (!Number.isFinite(deltaTime) || deltaTime <= 0) {
      return { events, stateChanges };
    }

    // 1. Обновление перезарядок
    for (const key of ['Q', 'E', 'R']) {
      const slot = this.slots[key];
      if (slot.remaining > 0) {
        slot.remaining = Math.max(0, slot.remaining - deltaTime);
      }
    }

    // 2. Обновление снарядов «Адского клейма» (Q)
    this._updateProjectiles(deltaTime, gameState, events, stateChanges);

    // 3. Обновление периодических эффектов горения (Q)
    this._updateBurns(deltaTime, gameState, events, stateChanges);

    // 4. Обновление активных штормов «Полночного затмения» (R)
    this._updateStorms(deltaTime, gameState, events, stateChanges);

    return { events, stateChanges };
  }

  /**
   * Улучшает способность на 1 уровень (максимум — 4 уровень).
   *
   * @param {'Q'|'E'|'R'|string} key - Клавиша способности.
   * @returns {{
   *   ok: boolean,
   *   reason: string|null,
   *   key: string,
   *   level: number|null,
   *   maxLevel: number,
   *   stats: Object|null,
   *   events: Array<Object>
   * }}
   */
  upgrade(key) {
    const k = this._normalizeKey(key);
    if (!k) {
      return {
        ok: false,
        reason: CAST_ERROR.UNKNOWN_ABILITY,
        key: String(key),
        level: null,
        maxLevel: MAX_ABILITY_LEVEL,
        stats: null,
        events: []
      };
    }

    const slot = this.slots[k];
    if (slot.level >= MAX_ABILITY_LEVEL) {
      return {
        ok: false,
        reason: CAST_ERROR.MAX_LEVEL_REACHED,
        key: k,
        level: slot.level,
        maxLevel: MAX_ABILITY_LEVEL,
        stats: { ...this._getStats(k) },
        events: []
      };
    }

    slot.level += 1;
    const newTotalCd = this._computeCooldown(k, slot.level);
    slot.total = newTotalCd;
    if (slot.remaining > newTotalCd) {
      slot.remaining = newTotalCd;
    }

    const stats = { ...this._getStats(k) };
    return {
      ok: true,
      reason: null,
      key: k,
      level: slot.level,
      maxLevel: MAX_ABILITY_LEVEL,
      stats,
      events: [{
        type: VFX_EVENT.ABILITY_UPGRADED,
        key: k,
        abilityId: this.abilities[k].id,
        abilityName: this.abilities[k].name,
        level: slot.level
      }]
    };
  }

  /**
   * Возвращает состояние перезарядок всех трёх способностей для HUD и игровой логики.
   *
   * @returns {Object<'Q'|'E'|'R', {
   *   id: string,
   *   name: string,
   *   level: number,
   *   maxLevel: number,
   *   remaining: number,
   *   total: number,
   *   progress: number,
   *   ready: boolean,
   *   manaCost: number
   * }>}
   */
  getCooldowns() {
    const result = {};
    for (const key of ['Q', 'E', 'R']) {
      const slot = this.slots[key];
      const ability = this.abilities[key];
      const stats = this._getStats(key);
      const remaining = Number(slot.remaining.toFixed(3));
      const total = Number(slot.total.toFixed(3));
      const progress = total > 0 ? Math.min(1, Math.max(0, 1 - slot.remaining / slot.total)) : 1;

      result[key] = {
        id: ability.id,
        name: ability.name,
        level: slot.level,
        maxLevel: MAX_ABILITY_LEVEL,
        remaining,
        total,
        progress: Number(progress.toFixed(4)),
        ready: slot.remaining <= 0,
        manaCost: stats.manaCost
      };
    }
    return result;
  }

  /* --------------------------------------------------------------------------
   * Реализация способностей
   * ------------------------------------------------------------------------ */

  /**
   * Q — «Адское клеймо».
   * Запускает огненный снаряд по направлению к указанной точке или врагу.
   * При попадании наносит урон и накладывает горение на 4 секунды.
   * @private
   */
  _castInfernalBrand(caster, casterPos, target, stats, events, stateChanges) {
    const isTargetEntity = Boolean(target && typeof target === 'object' && ('hp' in target || 'team' in target || 'id' in target));
    if (isTargetEntity && !isValidEnemyTarget(caster, target)) {
      return { ok: false, reason: CAST_ERROR.INVALID_TARGET };
    }

    const targetPos = extractPosition(target);
    if (!targetPos) {
      return { ok: false, reason: CAST_ERROR.INVALID_TARGET };
    }

    const origin = {
      x: casterPos.x,
      y: casterPos.y + this.castHeightOffset,
      z: casterPos.z
    };

    const dist = distance3D(casterPos, targetPos);
    if (dist > stats.range) {
      return { ok: false, reason: CAST_ERROR.OUT_OF_RANGE };
    }

    const aimPoint = isTargetEntity
      ? { x: targetPos.x, y: targetPos.y + (target.hitHeightOffset ?? 1.0), z: targetPos.z }
      : cloneVec3(targetPos);

    const dir = direction3D(origin, aimPoint);
    if (!dir) {
      return { ok: false, reason: CAST_ERROR.INVALID_TARGET };
    }

    const projectileId = `proj_${this._nextEffectId++}`;
    const projectile = {
      id: projectileId,
      abilityKey: 'Q',
      abilityId: this.abilities.Q.id,
      caster,
      casterId: caster.id ?? null,
      casterTeam: caster.team,
      position: cloneVec3(origin),
      direction: dir,
      speed: stats.projectileSpeed,
      radius: stats.projectileRadius,
      traveled: 0,
      maxRange: stats.range,
      impactDamage: this._scaleDamage(stats.impactDamage, caster),
      burnDuration: stats.burnDuration,
      burnTickInterval: stats.burnTickInterval,
      burnTickDamage: this._scaleDamage(stats.burnTickDamage, caster)
    };

    this._projectiles.push(projectile);

    events.push({
      type: VFX_EVENT.PROJECTILE_SPAWN,
      projectileId,
      abilityKey: 'Q',
      abilityId: this.abilities.Q.id,
      casterId: projectile.casterId,
      position: cloneVec3(origin),
      direction: cloneVec3(dir),
      speed: projectile.speed,
      radius: projectile.radius
    });

    stateChanges.push({
      type: 'PROJECTILE_CREATED',
      projectileId,
      abilityKey: 'Q',
      casterId: projectile.casterId
    });

    return { ok: true };
  }

  /**
   * E — «Грозовой контракт».
   * Мгновенная цепная молния: поражает выбранного противника и перескакивает
   * между 5 ближайшими врагами (включая первую цель) без повторов.
   * @private
   */
  _castStormContract(caster, casterPos, target, gameState, stats, events, stateChanges) {
    if (!isValidEnemyTarget(caster, target)) {
      return { ok: false, reason: CAST_ERROR.INVALID_TARGET };
    }

    const firstPos = extractPosition(target);
    if (distance3D(casterPos, firstPos) > stats.range) {
      return { ok: false, reason: CAST_ERROR.OUT_OF_RANGE };
    }

    const entities = getStateEntities(gameState);
    const hitSet = new Set([target]);
    const chain = [target];

    // Ищем до (maxTargets - 1) следующих ближайших допустимых противников
    let current = target;
    while (chain.length < stats.maxTargets) {
      const curPos = extractPosition(current);
      let nextEnemy = null;
      let bestDist = Infinity;

      for (let i = 0; i < entities.length; i++) {
        const candidate = entities[i];
        if (hitSet.has(candidate)) continue;
        if (!isValidEnemyTarget(caster, candidate)) continue;

        const d = distance3D(curPos, extractPosition(candidate));
        if (d <= stats.bounceRange && d < bestDist) {
          bestDist = d;
          nextEnemy = candidate;
        }
      }

      if (!nextEnemy) break;
      hitSet.add(nextEnemy);
      chain.push(nextEnemy);
      current = nextEnemy;
    }

    // Применяем урон по цепочке и формируем события дуг молнии для рендера
    let prevPos = {
      x: casterPos.x,
      y: casterPos.y + this.castHeightOffset,
      z: casterPos.z
    };
    let prevId = caster.id ?? null;

    for (let i = 0; i < chain.length; i++) {
      const victim = chain[i];
      const victimPos = extractPosition(victim);
      const strikePos = {
        x: victimPos.x,
        y: victimPos.y + (victim.hitHeightOffset ?? 1.0),
        z: victimPos.z
      };

      const falloff = Math.pow(stats.damageFalloff, i);
      const dmg = this._scaleDamage(stats.baseDamage * falloff, caster);

      events.push({
        type: VFX_EVENT.CHAIN_LIGHTNING_ARC,
        abilityKey: 'E',
        abilityId: this.abilities.E.id,
        bounceIndex: i,
        fromEntityId: prevId,
        toEntityId: victim.id ?? null,
        from: cloneVec3(prevPos),
        to: cloneVec3(strikePos)
      });

      this._applyDamage(caster, victim, dmg, 'E', 'lightning', events, stateChanges);

      prevPos = strikePos;
      prevId = victim.id ?? null;
    }

    return { ok: true };
  }

  /**
   * R — «Полночное затмение».
   * Создаёт магический шторм в заданной 3D-области длительностью 5 секунд
   * с периодическим уроном по всем допустимым противникам внутри цилиндра (XZ + Y).
   * @private
   */
  _castMidnightEclipse(caster, casterPos, target, stats, events, stateChanges) {
    const center = extractPosition(target);
    if (!center) {
      return { ok: false, reason: CAST_ERROR.INVALID_TARGET };
    }

    if (distance3D(casterPos, center) > stats.range) {
      return { ok: false, reason: CAST_ERROR.OUT_OF_RANGE };
    }

    const stormId = `storm_${this._nextEffectId++}`;
    const storm = {
      id: stormId,
      abilityKey: 'R',
      abilityId: this.abilities.R.id,
      caster,
      casterId: caster.id ?? null,
      center: cloneVec3(center),
      radius: stats.radius,
      height: stats.height,
      remaining: stats.duration,
      duration: stats.duration,
      tickInterval: stats.tickInterval,
      tickTimer: 0, // Первый тик произойдёт через tickInterval или на старте — здесь накапливаем от 0
      tickDamage: this._scaleDamage(stats.tickDamage, caster),
      ticksDone: 0
    };

    this._storms.push(storm);

    events.push({
      type: VFX_EVENT.STORM_START,
      stormId,
      abilityKey: 'R',
      abilityId: this.abilities.R.id,
      casterId: storm.casterId,
      center: cloneVec3(center),
      radius: storm.radius,
      height: storm.height,
      duration: storm.duration
    });

    stateChanges.push({
      type: 'ZONE_CREATED',
      zoneId: stormId,
      abilityKey: 'R',
      center: cloneVec3(center),
      radius: storm.radius,
      duration: storm.duration
    });

    return { ok: true };
  }

  /* --------------------------------------------------------------------------
   * Обновление активных снарядов и периодических эффектов
   * ------------------------------------------------------------------------ */

  /**
   * Двигает снаряды и проверяет столкновение с допустимыми противниками в 3D.
   * @private
   */
  _updateProjectiles(deltaTime, gameState, events, stateChanges) {
    const entities = getStateEntities(gameState);

    for (let i = this._projectiles.length - 1; i >= 0; i--) {
      const proj = this._projectiles[i];
      const stepDist = proj.speed * deltaTime;
      const nextPos = {
        x: proj.position.x + proj.direction.x * stepDist,
        y: proj.position.y + proj.direction.y * stepDist,
        z: proj.position.z + proj.direction.z * stepDist
      };

      // Проверка столкновения с ближайшим врагом на отрезке полёта
      let hitTarget = null;
      let closestDist = Infinity;

      for (let j = 0; j < entities.length; j++) {
        const entity = entities[j];
        if (!isValidEnemyTarget(proj.caster, entity)) continue;

        const ePos = extractPosition(entity);
        const eCenter = {
          x: ePos.x,
          y: ePos.y + (entity.hitHeightOffset ?? 1.0),
          z: ePos.z
        };
        const hitRadius = proj.radius + (typeof entity.radius === 'number' ? entity.radius : 0.7);
        const d = this._pointToSegmentDistance3D(eCenter, proj.position, nextPos);

        if (d <= hitRadius) {
          const distFromStart = distance3D(proj.position, eCenter);
          if (distFromStart < closestDist) {
            closestDist = distFromStart;
            hitTarget = entity;
          }
        }
      }

      if (hitTarget) {
        const hitPos = cloneVec3(extractPosition(hitTarget));
        events.push({
          type: VFX_EVENT.PROJECTILE_HIT,
          projectileId: proj.id,
          abilityKey: proj.abilityKey,
          abilityId: proj.abilityId,
          targetId: hitTarget.id ?? null,
          position: hitPos
        });

        this._applyDamage(proj.caster, hitTarget, proj.impactDamage, 'Q', 'fire', events, stateChanges);
        this._applyBurnEffect(proj, hitTarget, events, stateChanges);

        this._projectiles.splice(i, 1);
        continue;
      }

      proj.position = nextPos;
      proj.traveled += stepDist;

      if (proj.traveled >= proj.maxRange) {
        events.push({
          type: VFX_EVENT.PROJECTILE_EXPIRE,
          projectileId: proj.id,
          abilityKey: proj.abilityKey,
          position: cloneVec3(proj.position)
        });
        this._projectiles.splice(i, 1);
      } else {
        events.push({
          type: VFX_EVENT.PROJECTILE_MOVE,
          projectileId: proj.id,
          abilityKey: proj.abilityKey,
          position: cloneVec3(proj.position),
          direction: cloneVec3(proj.direction)
        });
      }
    }
  }

  /**
   * Накладывает (или обновляет) эффект горения на 4 секунды от «Адского клейма».
   * @private
   */
  _applyBurnEffect(proj, target, events, stateChanges) {
    if (!isEntityAlive(target)) return;

    const existing = this._burns.find(
      b => (b.target === target || (target.id !== undefined && b.targetId === target.id)) && b.casterId === proj.casterId
    );

    if (existing) {
      existing.remaining = proj.burnDuration;
      existing.tickDamage = Math.max(existing.tickDamage, proj.burnTickDamage);
      existing.tickInterval = proj.burnTickInterval;
    } else {
      const burnId = `burn_${this._nextEffectId++}`;
      this._burns.push({
        id: burnId,
        abilityKey: 'Q',
        caster: proj.caster,
        casterId: proj.casterId,
        target,
        targetId: target.id ?? null,
        remaining: proj.burnDuration,
        tickInterval: proj.burnTickInterval,
        tickTimer: 0,
        tickDamage: proj.burnTickDamage
      });
    }

    const pos = extractPosition(target);
    events.push({
      type: VFX_EVENT.BURN_APPLY,
      abilityKey: 'Q',
      casterId: proj.casterId,
      targetId: target.id ?? null,
      duration: proj.burnDuration,
      position: pos ? cloneVec3(pos) : null
    });

    stateChanges.push({
      type: 'STATUS_APPLIED',
      status: 'burn',
      targetId: target.id ?? null,
      duration: proj.burnDuration
    });
  }

  /**
   * Обрабатывает тики горения и снимает завершившиеся эффекты.
   * @private
   */
  _updateBurns(deltaTime, gameState, events, stateChanges) {
    for (let i = this._burns.length - 1; i >= 0; i--) {
      const burn = this._burns[i];
      const target = burn.targetId !== null
        ? (findEntityById(gameState, burn.targetId) || burn.target)
        : burn.target;

      if (!target || !isEntityAlive(target)) {
        events.push({
          type: VFX_EVENT.BURN_EXPIRE,
          burnId: burn.id,
          targetId: burn.targetId
        });
        this._burns.splice(i, 1);
        continue;
      }

      const step = Math.min(deltaTime, burn.remaining);
      burn.remaining -= step;
      burn.tickTimer += step;

      while (burn.tickTimer >= burn.tickInterval - 1e-6 && isEntityAlive(target)) {
        burn.tickTimer -= burn.tickInterval;
        const pos = extractPosition(target);

        events.push({
          type: VFX_EVENT.BURN_TICK,
          burnId: burn.id,
          abilityKey: 'Q',
          targetId: burn.targetId,
          damage: burn.tickDamage,
          position: pos ? cloneVec3(pos) : null
        });

        this._applyDamage(burn.caster, target, burn.tickDamage, 'Q', 'fire_dot', events, stateChanges);
      }

      if (burn.remaining <= 1e-6 || !isEntityAlive(target)) {
        events.push({
          type: VFX_EVENT.BURN_EXPIRE,
          burnId: burn.id,
          targetId: burn.targetId
        });
        stateChanges.push({
          type: 'STATUS_EXPIRED',
          status: 'burn',
          targetId: burn.targetId
        });
        this._burns.splice(i, 1);
      }
    }
  }

  /**
   * Обрабатывает активные зоны «Полночного затмения» (R) и наносит периодический урон.
   * @private
   */
  _updateStorms(deltaTime, gameState, events, stateChanges) {
    const entities = getStateEntities(gameState);

    for (let i = this._storms.length - 1; i >= 0; i--) {
      const storm = this._storms[i];
      const step = Math.min(deltaTime, storm.remaining);
      storm.remaining -= step;
      storm.tickTimer += step;

      while (storm.tickTimer >= storm.tickInterval - 1e-6) {
        storm.tickTimer -= storm.tickInterval;
        storm.ticksDone += 1;

        const affectedIds = [];
        for (let j = 0; j < entities.length; j++) {
          const entity = entities[j];
          if (!isValidEnemyTarget(storm.caster, entity)) continue;

          const ePos = extractPosition(entity);
          const inHorizontal = distanceXZ(storm.center, ePos) <= storm.radius;
          const inVertical = ePos.y >= storm.center.y - 1.5 && ePos.y <= storm.center.y + storm.height;

          if (inHorizontal && inVertical) {
            affectedIds.push(entity.id ?? null);
            this._applyDamage(storm.caster, entity, storm.tickDamage, 'R', 'eclipse', events, stateChanges);
          }
        }

        events.push({
          type: VFX_EVENT.STORM_TICK,
          stormId: storm.id,
          abilityKey: 'R',
          tickIndex: storm.ticksDone,
          center: cloneVec3(storm.center),
          radius: storm.radius,
          affectedTargetIds: affectedIds
        });
      }

      if (storm.remaining <= 1e-6) {
        events.push({
          type: VFX_EVENT.STORM_END,
          stormId: storm.id,
          abilityKey: 'R',
          center: cloneVec3(storm.center)
        });
        stateChanges.push({
          type: 'ZONE_EXPIRED',
          zoneId: storm.id,
          abilityKey: 'R'
        });
        this._storms.splice(i, 1);
      }
    }
  }

  /* --------------------------------------------------------------------------
   * Внутренние утилиты
   * ------------------------------------------------------------------------ */

  /**
   * Применяет магический урон с учётом сопротивления цели (если задано `magicResist` в 0..1)
   * и записывает события + изменения состояния.
   * @private
   */
  _applyDamage(caster, target, rawDamage, abilityKey, damageType, events, stateChanges) {
    if (!isEntityAlive(target)) return;

    const resist = typeof target.magicResist === 'number'
      ? Math.min(0.9, Math.max(0, target.magicResist))
      : 0;
    const finalDamage = Math.max(1, Math.round(rawDamage * (1 - resist)));

    const hpBefore = typeof target.hp === 'number' ? target.hp : finalDamage;
    const hpAfter = Math.max(0, hpBefore - finalDamage);
    const killed = hpBefore > 0 && hpAfter <= 0;

    if (this.mutateGameState && typeof target.hp === 'number') {
      target.hp = hpAfter;
      if (killed) {
        target.isDead = true;
      }
    }

    const pos = extractPosition(target);
    events.push({
      type: VFX_EVENT.DAMAGE_DEALT,
      abilityKey,
      damageType,
      casterId: caster?.id ?? null,
      targetId: target.id ?? null,
      amount: finalDamage,
      hpAfter,
      position: pos ? cloneVec3(pos) : null
    });

    stateChanges.push({
      type: 'DAMAGE',
      abilityKey,
      damageType,
      casterId: caster?.id ?? null,
      targetId: target.id ?? null,
      amount: finalDamage,
      hpBefore,
      hpAfter,
      killed
    });

    if (killed) {
      events.push({
        type: VFX_EVENT.ENTITY_KILLED,
        abilityKey,
        killerId: caster?.id ?? null,
        targetId: target.id ?? null,
        position: pos ? cloneVec3(pos) : null
      });
    }
  }

  /**
   * Кратчайшее расстояние от 3D-точки `p` до отрезка `[a, b]`.
   * @private
   */
  _pointToSegmentDistance3D(p, a, b) {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const abLenSq = abx * abx + aby * aby + abz * abz;
    if (abLenSq <= 1e-8) return distance3D(p, a);

    const apx = p.x - a.x;
    const apy = p.y - a.y;
    const apz = p.z - a.z;
    const t = Math.min(1, Math.max(0, (apx * abx + apy * aby + apz * abz) / abLenSq));

    const cx = a.x + abx * t;
    const cy = a.y + aby * t;
    const cz = a.z + abz * t;
    return Math.hypot(p.x - cx, p.y - cy, p.z - cz);
  }

  /**
   * Масштабирует урон с учётом модификаторов системы и силы магии заклинателя.
   * @private
   */
  _scaleDamage(base, caster) {
    const casterMult = typeof caster?.spellPowerMultiplier === 'number'
      ? Math.max(0, caster.spellPowerMultiplier)
      : 1;
    const bonus = typeof caster?.spiritPower === 'number' ? Math.max(0, caster.spiritPower) * 0.5 : 0;
    return (base + bonus) * this.spellPowerMultiplier * casterMult;
  }

  /**
   * Вычисляет итоговую перезарядку способности с учётом `cooldownReduction`.
   * @private
   */
  _computeCooldown(key, level) {
    const baseCd = this.abilities[key].levels[level - 1].cooldown;
    return Math.max(0.5, Number((baseCd * (1 - this.cooldownReduction)).toFixed(3)));
  }

  /**
   * Возвращает таблицу параметров способности на её текущем уровне.
   * @private
   */
  _getStats(key) {
    return this.abilities[key].levels[this.slots[key].level - 1];
  }

  /**
   * Нормализует ключ способности (`'q'` -> `'Q'`).
   * @private
   */
  _normalizeKey(key) {
    if (typeof key !== 'string') return null;
    const up = key.trim().toUpperCase();
    return up === 'Q' || up === 'E' || up === 'R' ? up : null;
  }

  /**
   * Формирует стандартизированный ответ об отказе в применении способности.
   * @private
   */
  _fail(reason, key, abilityId = null) {
    return {
      ok: false,
      reason,
      key,
      abilityId,
      events: [],
      stateChanges: []
    };
  }
}

export default AbilitySystem;
