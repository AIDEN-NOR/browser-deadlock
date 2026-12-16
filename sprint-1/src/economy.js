/**
 * economy.js
 * Автономный модуль игровой экономики для браузерной MOBA "Cursed Apple".
 * Чистый ES6, без DOM и без собственного игрового цикла.
 *
 * Валюта: души (souls).
 * Матч: 10–15 минут.
 *
 * Пример использования:
 *
 *   import Economy from './economy.js';
 *
 *   const economy = new Economy({
 *     passiveIncomePerSecond: 2.5,      // пассивный доход
 *     passiveIncomeInterval: 1,         // интервал начисления (сек)
 *     creepGold: { melee: 22, ranged: 18, siege: 45 },
 *     heroKillBase: 180,
 *     heroKillAssistShare: 0.35,
 *     bossKillGold: 250,
 *     maxInventorySlots: 6,
 *     sellRefundRate: 0.6
 *   });
 *
 *   const player = {
 *     id: 'p1',
 *     souls: 500,
 *     inventory: [],          // массив id предметов (или null)
 *     stats: { attack: 0, defense: 0, magic: 0, ... },
 *     flags: {}               // служебные флаги (защита от повторного начисления)
 *   };
 *
 *   economy.addSouls(player, 100);
 *   economy.buyItem(player, 'atk_blade_500');
 *   economy.update(1 / 60, player);
 *   const stats = economy.calculateStats(player);
 */

class Economy {
  /**
   * @param {Object} config
   * @param {number} [config.passiveIncomePerSecond=2.5]
   * @param {number} [config.passiveIncomeInterval=1]
   * @param {Object} [config.creepGold]
   * @param {number} [config.heroKillBase=180]
   * @param {number} [config.heroKillAssistShare=0.35]
   * @param {number} [config.bossKillGold=250]
   * @param {number} [config.maxInventorySlots=6]
   * @param {number} [config.sellRefundRate=0.6]
   */
  constructor(config = {}) {
    this.config = {
      passiveIncomePerSecond: 2.5,
      passiveIncomeInterval: 1,
      creepGold: { melee: 22, ranged: 18, siege: 45 },
      heroKillBase: 180,
      heroKillAssistShare: 0.35,
      bossKillGold: 250,
      maxInventorySlots: 6,
      sellRefundRate: 0.6,
      ...config
    };

    // Валидация конфигурации
    if (this.config.maxInventorySlots !== 6) {
      // Требование: ограничение инвентаря в 6 слотов.
      // Если передано иное значение — принудительно ставим 6.
      this.config.maxInventorySlots = 6;
    }
    if (!Number.isFinite(this.config.passiveIncomePerSecond) || this.config.passiveIncomePerSecond < 0) {
      this.config.passiveIncomePerSecond = 0;
    }
    if (!Number.isFinite(this.config.passiveIncomeInterval) || this.config.passiveIncomeInterval <= 0) {
      this.config.passiveIncomeInterval = 1;
    }
    if (!Number.isFinite(this.config.sellRefundRate) || this.config.sellRefundRate < 0 || this.config.sellRefundRate > 1) {
      this.config.sellRefundRate = 0.6;
    }

    // 15 оригинальных предметов: 5 атаки, 5 защиты, 5 магии.
    // Ценовые категории: 500, 1500, 3000.
    this.items = this._createItems();
  }

  /**
   * Создаёт каталог предметов.
   * @returns {Array<Object>}
   * @private
   */
  _createItems() {
    return [
      // ===================== АТАКА (5) =====================
      {
        id: 'atk_blade_500',
        name: 'Клинок Зари',
        description: 'Простой клинок, ускоряющий первые удары.',
        price: 500,
        category: 'attack',
        stats: { attack: 12, attackSpeed: 0.08 }
      },
      {
        id: 'atk_bow_500',
        name: 'Лук Шёпота',
        description: 'Лёгкий лук для дальних героев.',
        price: 500,
        category: 'attack',
        stats: { attack: 8, attackSpeed: 0.12, range: 25 }
      },
      {
        id: 'atk_axe_1500',
        name: 'Секира Палача',
        description: 'Тяжёлое оружие, пробивающее броню.',
        price: 1500,
        category: 'attack',
        stats: { attack: 35, armorPenetration: 10, attackSpeed: 0.05 }
      },
      {
        id: 'atk_dagger_1500',
        name: 'Кинжал Тени',
        description: 'Быстрые удары и шанс критического урона.',
        price: 1500,
        category: 'attack',
        stats: { attack: 22, attackSpeed: 0.22, critChance: 0.15 }
      },
      {
        id: 'atk_reaver_3000',
        name: 'Жнец Душ',
        description: 'Легендарное оружие, высасывающее жизнь.',
        price: 3000,
        category: 'attack',
        stats: { attack: 70, attackSpeed: 0.25, lifesteal: 0.12, critChance: 0.1 }
      },

      // ===================== ЗАЩИТА (5) =====================
      {
        id: 'def_buckler_500',
        name: 'Баклер Стража',
        description: 'Небольшой щит для выживания в ранних стычках.',
        price: 500,
        category: 'defense',
        stats: { defense: 15, health: 80 }
      },
      {
        id: 'def_cloak_500',
        name: 'Плащ Туманa',
        description: 'Сопротивление магии и лёгкая защита.',
        price: 500,
        category: 'defense',
        stats: { defense: 8, magicResist: 12, health: 40 }
      },
      {
        id: 'def_plate_1500',
        name: 'Латы Костей',
        description: 'Прочная броня, замедляющая врагов.',
        price: 1500,
        category: 'defense',
        stats: { defense: 40, health: 250, slowResist: 0.1 }
      },
      {
        id: 'def_amulet_1500',
        name: 'Амулет Древа',
        description: 'Регенерация и магическая защита.',
        price: 1500,
        category: 'defense',
        stats: { defense: 20, magicResist: 30, healthRegen: 3 }
      },
      {
        id: 'def_aegis_3000',
        name: 'Эгида Проклятых',
        description: 'Мощный щит, дающий шанс блокировать удар.',
        price: 3000,
        category: 'defense',
        stats: { defense: 80, health: 500, blockChance: 0.12, magicResist: 40 }
      },

      // ===================== МАГИЯ (5) =====================
      {
        id: 'mag_orb_500',
        name: 'Сфера Искр',
        description: 'Усиливает заклинания начинающего мага.',
        price: 500,
        category: 'magic',
        stats: { magic: 14, mana: 60 }
      },
      {
        id: 'mag_wand_500',
        name: 'Жезл Росы',
        description: 'Восстановление маны и небольшой магический урон.',
        price: 500,
        category: 'magic',
        stats: { magic: 8, mana: 80, manaRegen: 2 }
      },
      {
        id: 'mag_staff_1500',
        name: 'Посох Грозы',
        description: 'Мощные чары и снижение перезарядки.',
        price: 1500,
        category: 'magic',
        stats: { magic: 40, mana: 150, cooldownReduction: 0.1 }
      },
      {
        id: 'mag_tome_1500',
        name: 'Том Проклятий',
        description: 'Усиление магии и пробивание сопротивления.',
        price: 1500,
        category: 'magic',
        stats: { magic: 30, magicPenetration: 12, mana: 100 }
      },
      {
        id: 'mag_crown_3000',
        name: 'Корона Бездны',
        description: 'Легендарный артефакт, усиливающий все чары.',
        price: 3000,
        category: 'magic',
        stats: { magic: 85, mana: 300, cooldownReduction: 0.2, magicPenetration: 20 }
      }
    ];
  }

  /**
   * Возвращает копию каталога предметов.
   * @returns {Array<Object>}
   */
  getItems() {
    return this.items.map(item => ({
      ...item,
      stats: { ...item.stats }
    }));
  }

  /**
   * Находит предмет по id.
   * @param {string} itemId
   * @returns {Object|null}
   * @private
   */
  _findItem(itemId) {
    if (typeof itemId !== 'string') return null;
    return this.items.find(item => item.id === itemId) || null;
  }

  /**
   * Валидирует игрока и при необходимости инициализирует поля.
   * @param {Object} player
   * @returns {boolean}
   * @private
   */
  _ensurePlayer(player) {
    if (!player || typeof player !== 'object') return false;

    if (!Number.isFinite(player.souls) || player.souls < 0) {
      player.souls = 0;
    }
    if (!Array.isArray(player.inventory)) {
      player.inventory = [];
    }
    // Инвентарь всегда ограничен 6 слотами
    while (player.inventory.length < this.config.maxInventorySlots) {
      player.inventory.push(null);
    }
    if (player.inventory.length > this.config.maxInventorySlots) {
      player.inventory.length = this.config.maxInventorySlots;
    }
    if (!player.flags || typeof player.flags !== 'object') {
      player.flags = {};
    }
    if (!player.stats || typeof player.stats !== 'object') {
      player.stats = {};
    }
    return true;
  }

  /**
   * Добавляет души игроку. Защита от отрицательных и некорректных значений.
   * @param {Object} player
   * @param {number} amount
   * @returns {number} новый баланс
   */
  addSouls(player, amount) {
    if (!this._ensurePlayer(player)) return 0;
    if (!Number.isFinite(amount) || amount <= 0) {
      return player.souls;
    }
    player.souls += Math.floor(amount);
    if (player.souls < 0) player.souls = 0; // защита от отрицательного баланса
    return player.souls;
  }

  /**
   * Награда за уничтожение крипа.
   * @param {Object} player
   * @param {'melee'|'ranged'|'siege'} creepType
   * @returns {number} начисленная награда
   */
  rewardCreepKill(player, creepType = 'melee') {
    if (!this._ensurePlayer(player)) return 0;
    const gold = this.config.creepGold[creepType];
    if (!Number.isFinite(gold) || gold <= 0) return 0;
    this.addSouls(player, gold);
    return gold;
  }

  /**
   * Награда за победу над вражеским героем.
   * @param {Object} player
   * @param {string} victimId
   * @param {number} [assistCount=0]
   * @returns {number} начисленная награда
   */
  rewardHeroKill(player, victimId, assistCount = 0) {
    if (!this._ensurePlayer(player)) return 0;
    if (typeof victimId !== 'string' || victimId.length === 0) return 0;

    // Защита от повторного начисления за одного и того же убитого героя
    const flagKey = `heroKill:${victimId}`;
    if (player.flags[flagKey]) {
      return 0;
    }
    player.flags[flagKey] = true;

    const base = this.config.heroKillBase;
    if (!Number.isFinite(base) || base <= 0) return 0;

    const assists = Number.isFinite(assistCount) && assistCount > 0 ? Math.floor(assistCount) : 0;
    // Доля ассистентов вычитается из базовой награды, чтобы не инфлировать экономику
    const assistPenalty = Math.min(assists * this.config.heroKillAssistShare, 0.75);
    const reward = Math.max(0, Math.floor(base * (1 - assistPenalty)));

    this.addSouls(player, reward);
    return reward;
  }

  /**
   * Награда за уничтожение босса.
   * @param {Object} player
   * @param {string} bossId
   * @returns {number} начисленная награда
   */
  rewardBossKill(player, bossId) {
    if (!this._ensurePlayer(player)) return 0;
    if (typeof bossId !== 'string' || bossId.length === 0) return 0;

    const flagKey = `bossKill:${bossId}`;
    if (player.flags[flagKey]) {
      return 0; // защита от повторного начисления
    }
    player.flags[flagKey] = true;

    const reward = this.config.bossKillGold;
    if (!Number.isFinite(reward) || reward <= 0) return 0;

    this.addSouls(player, reward);
    return reward;
  }

  /**
   * Пассивный доход. Вызывается извне с deltaTime (сек).
   * Не запускает собственный игровой цикл.
   * @param {number} deltaTime
   * @param {Object} player
   * @returns {number} начисленная сумма
   */
  update(deltaTime, player) {
    if (!this._ensurePlayer(player)) return 0;
    if (!Number.isFinite(deltaTime) || deltaTime <= 0) return 0;

    const rate = this.config.passiveIncomePerSecond;
    if (rate <= 0) return 0;

    // Накапливаем дробную часть, чтобы не терять доход при маленьких deltaTime
    const interval = this.config.passiveIncomeInterval;
    const accumulated = (player.flags._passiveAccumulator || 0) + deltaTime * rate;

    const payout = Math.floor(accumulated / interval) * interval;
    if (payout <= 0) {
      player.flags._passiveAccumulator = accumulated;
      return 0;
    }

    player.flags._passiveAccumulator = accumulated - payout;
    this.addSouls(player, payout);
    return payout;
  }

  /**
   * Проверяет достаточность ресурсов.
   * @param {Object} player
   * @param {number} cost
   * @returns {boolean}
   */
  canAfford(player, cost) {
    if (!this._ensurePlayer(player)) return false;
    if (!Number.isFinite(cost) || cost < 0) return false;
    return player.souls >= cost;
  }

  /**
   * Покупка предмета.
   * @param {Object} player
   * @param {string} itemId
   * @returns {boolean} успех операции
   */
  buyItem(player, itemId) {
    if (!this._ensurePlayer(player)) return false;

    const item = this._findItem(itemId);
    if (!item) return false;

    // Проверка достаточности ресурсов
    if (!this.canAfford(player, item.price)) return false;

    // Поиск свободного слота
    const freeSlot = player.inventory.findIndex(slot => slot === null);
    if (freeSlot === -1) return false; // инвентарь заполнен

    player.souls -= item.price;
    if (player.souls < 0) player.souls = 0; // защита от отрицательного баланса
    player.inventory[freeSlot] = item.id;
    return true;
  }

  /**
   * Продажа предмета из указанного слота.
   * @param {Object} player
   * @param {number} slotIndex
   * @returns {number} сумма возврата (0 при ошибке)
   */
  sellItem(player, slotIndex) {
    if (!this._ensurePlayer(player)) return 0;
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= player.inventory.length) {
      return 0;
    }

    const itemId = player.inventory[slotIndex];
    if (!itemId) return 0;

    const item = this._findItem(itemId);
    if (!item) {
      // Неизвестный предмет — очищаем слот без начисления
      player.inventory[slotIndex] = null;
      return 0;
    }

    const refund = Math.floor(item.price * this.config.sellRefundRate);
    player.inventory[slotIndex] = null;
    this.addSouls(player, refund);
    return refund;
  }

  /**
   * Рассчитывает суммарные характеристики игрока с учётом предметов.
   * Не изменяет player.stats напрямую — возвращает новый объект.
   * @param {Object} player
   * @returns {Object}
   */
  calculateStats(player) {
    if (!this._ensurePlayer(player)) {
      return {};
    }

    const totals = {};

    // Базовые характеристики игрока (если заданы)
    if (player.stats && typeof player.stats === 'object') {
      for (const key of Object.keys(player.stats)) {
        const value = player.stats[key];
        if (Number.isFinite(value)) {
          totals[key] = value;
        }
      }
    }

    // Суммируем характеристики предметов
    for (const itemId of player.inventory) {
      if (!itemId) continue;
      const item = this._findItem(itemId);
      if (!item) continue;
      for (const [stat, value] of Object.entries(item.stats)) {
        if (!Number.isFinite(value)) continue;
        if (!Number.isFinite(totals[stat])) {
          totals[stat] = 0;
        }
        totals[stat] += value;
      }
    }

    // Округление плавающих значений для стабильности
    for (const key of Object.keys(totals)) {
      totals[key] = Math.round(totals[key] * 1000) / 1000;
    }

    return totals;
  }
}

export default Economy;