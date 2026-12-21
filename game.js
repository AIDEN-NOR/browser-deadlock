// Browser Deadlock — Core 3D Gameplay, World, AI, Combat & Canvas HUD
class DeadlockGame {
  constructor(glCanvas, hudCanvas, audio) {
    this.glCanvas = glCanvas;
    this.hudCanvas = hudCanvas;
    this.ctx = hudCanvas.getContext('2d');
    this.audio = audio;
    this.renderer = new CursedApple3D(glCanvas);
    this.lod = typeof CursedAppleLOD === 'function'
      ? new CursedAppleLOD({ defaultDistances: [45, 95], frustumCull: true, lodEnabled: true, hysteresis: 0.1 })
      : null;
    this.postProcess = typeof CursedApplePostProcess === 'function'
      ? new CursedApplePostProcess(glCanvas, this.renderer.gl, {
          bloomStrength: 0.65,
          bloomThreshold: 1.0,
          bloomRadius: 2.2,
          exposure: 1.0,
          vignette: 0.28,
          chroma: 0.0014,
          grain: 0.018,
          enabled: true,
        })
      : null;

    this.width = glCanvas.width;
    this.height = glCanvas.height;

    this.lore = window.CURSED_APPLE_LORE || null;
    this.selectedHeroId = this.lore ? this.lore.heroes[0].id : 'maestro_noir';
    this.selectedDistrictId = 'brass_bridge';

    this.shopCatalog = this.lore ? this.lore.shopCatalog : [
      // Weapon (Orange)
      { id: 'w1', branch: 'weapon', name: 'Скоростной барабан', cost: 250, desc: '+40% скорострельности' },
      { id: 'w2', branch: 'weapon', name: 'Рунические пули', cost: 400, desc: '+55% урона револьвера' },
      { id: 'w3', branch: 'weapon', name: 'Титановый цилиндр', cost: 550, desc: '+8 патронов и быстрая перезарядка' },
      // Vitality (Green)
      { id: 'v1', branch: 'vitality', name: 'Оккультная броня', cost: 250, desc: '+320 макс. здоровья и защита' },
      { id: 'v2', branch: 'vitality', name: 'Похищение душ', cost: 450, desc: '28% вампиризм от пуль и магии' },
      { id: 'v3', branch: 'vitality', name: 'Кинетические сапоги', cost: 500, desc: '+1 полоска выносливости и спринт' },
      // Spirit (Purple)
      { id: 's1', branch: 'spirit', name: 'Печать пироманта', cost: 300, desc: '+50% урона огня и горения' },
      { id: 's2', branch: 'spirit', name: 'Катушка Теслы', cost: 450, desc: '+3 отскока цепной молнии' },
      { id: 's3', branch: 'spirit', name: 'Чары Хроноса', cost: 600, desc: '-35% перезарядка способностей' },
    ];

    this.shopCatalog = this.shopCatalog.concat([
      {id:'w4', branch:'weapon', name:'Последний аккорд', cost:850, desc:'+20 урона за выстрел', upgrade:true},
      {id:'v4', branch:'vitality', name:'Второе дыхание', cost:750, desc:'+50% восстановления сил', upgrade:true},
      {id:'s4', branch:'spirit', name:'Око урагана', cost:900, desc:'+3 м к радиусу бури', upgrade:true}
    ]);
    this.sensitivity = 1;
    this.showMap = true;
    // Main-menu showcase mode: when true, render() uses a cinematic camera and update() is
    // cosmetic-only (no combat/creeps/damage). Managed by menu.js.
    this.menuMode = false;
    this.menuCam = { yaw: 0.62, yawTarget: 0.62, distance: 4.6, height: 1.42, drift: Math.random()*6.28 };
    this.visuals = window.CAVisuals?.Manager ? new window.CAVisuals.Manager(this) : null;
    this.footTrails = window.CAVisuals?.FootTrails ? new window.CAVisuals.FootTrails() : null;
    this.buildWorldGeometry();
    this.applyDistrictAtmosphere();
    this.resetMatch();
    this.combatFeel = typeof CursedAppleCombatFeel === 'function'
      ? new CursedAppleCombatFeel(this)
      : null;
    this.combatVfx = (typeof window !== 'undefined' && window.CAVisuals && window.CAVisuals.CombatVFX)
      ? new window.CAVisuals.CombatVFX() : null;
    // ---- Phase 8.2 elite creep systems ----
    this.eliteManager = (window.CA && window.CA.EliteManager) ? new window.CA.EliteManager(this) : null;
    this.eliteEffects = (window.CAVisuals && window.CAVisuals.EliteEffects) ? new window.CAVisuals.EliteEffects() : null;
    this.eliteAnim = (window.CAVisuals && window.CAVisuals.EliteAnimator) ? new window.CAVisuals.EliteAnimator() : null;
    this.aftermath = typeof CombatAftermath === 'function'
      ? new CombatAftermath(this)
      : null;
    this.destruction = (typeof window !== 'undefined' && window.CAVisuals && window.CAVisuals.DestructionManager)
      ? new window.CAVisuals.DestructionManager(this)
      : null;
    this.landmarks = (typeof window !== 'undefined' && window.CAVisuals && window.CAVisuals.CityLandmarks)
      ? new window.CAVisuals.CityLandmarks(this.renderer)
      : null;
    this.wetReflections = (typeof window !== 'undefined' && window.CAVisuals && window.CAVisuals.WetReflections)
      ? new window.CAVisuals.WetReflections(this.renderer)
      : null;
    this.interiors = typeof InteriorsSystem === 'function'
      ? new InteriorsSystem(this)
      : null;
    this.cover = typeof CoverSystem === 'function'
      ? new CoverSystem(this)
      : null;
    this.abilityVfx = typeof AbilityVFX === 'function'
      ? new AbilityVFX(this)
      : null;
    this.talentTree = typeof TalentTreeUI === 'function'
      ? new TalentTreeUI(this)
      : null;
    this.atmosphere = typeof AtmosphereManager === 'function'
      ? new AtmosphereManager(this)
      : null;
    // Phase: Living Night Skyline (clouds / moon halo / brass airship). Cosmetic only.
    this.nightSky = (window.CAVisuals && window.CAVisuals.NightSky) ? new window.CAVisuals.NightSky() : null;
    // Phase 9: Living City environmental animation (isolated module; Brass Bridge only).
    this.livingCity = (window.CALivingCity && window.CALivingCity.LivingCity) ? new window.CALivingCity.LivingCity(this) : null;
    // Phase 10: persistent reactive Combat World (isolated module; Brass Bridge only).
    this.combatWorld = (window.CACombatWorld && window.CACombatWorld.CombatWorld) ? new window.CACombatWorld.CombatWorld(this) : null;
    this.bindInputs();
  }

  resize(w, h) {
    this.width = w;
    this.height = h;
    this.glCanvas.width = w;
    this.glCanvas.height = h;
    this.hudCanvas.width = w;
    this.hudCanvas.height = h;
    this.renderer.resize(w, h);
    if (this.postProcess) this.postProcess.resize(w, h);
  }

  buildWorldGeometry() {
    this.buildings = [];
    this.pillars = [];
    this.arches = [];
    this.streetLamps = [];
    this.neonSigns = [];

    // Deterministic pseudo-random for rich NY 1940s architecture
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const brickColors = [
      [0.34, 0.20, 0.17],
      [0.27, 0.22, 0.24],
      [0.38, 0.24, 0.18],
      [0.23, 0.20, 0.26],
      [0.31, 0.18, 0.16],
    ];

    const recessedSlots = typeof InteriorsSystem === 'function' ? InteriorsSystem.getRecessedSlots() : [];
    for (let z = -96; z <= 96; z += 14) {
      for (const side of [-1, 1]) {
        const w = 10 + rand() * 3;
        const d = 12.8 + rand() * 1.2;
        const h = 18 + Math.floor(rand() * 5) * 4.2;
        const isRecessed = recessedSlots.some(s => s.side === side && s.z === z);
        const court = !!window.CAVisuals?.Avenue?.openings.some(c => c.z === z && c.side === side);
        const quarter = window.CAVisuals?.Quarters?.blocks.find(c=>c.side===side && c.z===z);
        const x = side * ((quarter ? (window.CAVisuals.Cellars?.end ?? window.CAVisuals.Quarters.back) : court ? 23.8 : isRecessed ? 19.6 : 13.8) + w * 0.5);
        const col = brickColors[Math.floor(rand() * brickColors.length)];
        const roofTower = rand() > 0.55;
        if(z===window.CAVisuals?.Lifts?.z)continue;
        this.buildings.push({ court, quarter, x, y: h * 0.5, z, w, h, d, col, side, roofTower });
      }
    }

    // Neon signs along the Cursed Apple street (including channel easter egg HOTEL EIDEN NOR!)
    this.neonSigns = [
      { x: -13.6, y: 7.4, z: -42, side: -1, text: 'CURSED APPLE', col: [1.0, 0.58, 0.18] },
      { x: 13.6,  y: 8.2, z: -24, side: 1,  text: 'HOTEL EIDEN NOR', col: [0.28, 0.92, 0.85] },
      { x: -13.6, y: 7.8, z: -4,  side: -1, text: 'CURIOSITY SHOP', col: [0.75, 0.42, 1.0] },
      { x: 13.6,  y: 7.5, z: 18,  side: 1,  text: 'OCCULT TRANSIT', col: [1.0, 0.76, 0.24] },
      { x: -13.6, y: 8.4, z: 44,  side: -1, text: 'SANCTUM WARD', col: [1.0, 0.34, 0.28] },
      { x: 13.6,  y: 8.0, z: 62,  side: 1,  text: 'THE PATRON', col: [0.95, 0.42, 0.25] },
    ];

    // Leave the avenue open. Only the guardian arena needs hard cover.
    for(const side of [-1,1])this.pillars.push({x:side*8.9,z:65,r:.79,h:3.6});

    // Overhead stone bridge arches & brass zipline gantries
    [-60, -30, 0, 30, 58].forEach(z => {
      this.arches.push({ z, isBridge: z === 0 });
    });

    for (let z = -76; z <= 68; z += 18) {
      for (const side of [-1,1]) {
        const court = window.CAVisuals?.Avenue?.openings.find(c => c.side === side && Math.abs(z-c.z)<5.5);
        this.streetLamps.push({x:side*11.4, z:court ? court.z+5.9 : z,
          flickerPhase:side<0 ? (z+76)*.13 : (z+90)*.19});
      }
    }

    // Floating paper receipts (квитанции) drifting in the wind near the boss arena
    this.floatingReceipts = [];
    for (let i = 0; i < 22; i++) {
      this.floatingReceipts.push({
        x: (rand() - 0.5) * 20,
        y: 1.2 + rand() * 7.5,
        z: 18 + rand() * 68,
        phase: rand() * Math.PI * 2,
        speed: 0.6 + rand() * 0.9,
      });
    }

    if (!this.visuals) this.registerWorldLOD();
  }

  getHeroData() {
    if (!this.lore) return null;
    return this.lore.heroes.find(h => h.id === this.selectedHeroId) || this.lore.heroes[0];
  }

  getDistrictData() {
    if (!this.lore) return null;
    return this.lore.districts[0];
  }

  setHero(heroId) {
    this.selectedHeroId = heroId;
    this.resetMatch();
  }

  setDistrict() {
    // Older launchers can still request a retired district.
    this.selectedDistrictId = 'brass_bridge';
    this.applyDistrictAtmosphere();
    this.resetMatch();
  }

  applyDistrictAtmosphere() {
    const dist = this.getDistrictData();
    if (!dist) return;
    this.renderer.fogNearCol = dist.fogNear.slice();
    this.renderer.fogFarCol = dist.fogFar.slice();
    this.renderer.skyTopCol = dist.skyTop.slice();
    this.renderer.skyHorizonCol = dist.skyHorizon.slice();
    if (dist.signs && this.neonSigns) {
      for (let i = 0; i < this.neonSigns.length && i < dist.signs.length; i++) {
        this.neonSigns[i].text = dist.signs[i];
      }
    }
    if (this.visuals) {
      this.visuals.setDistrict(dist);
      this.registerWorldLOD();
    }
    if (this.atmosphere) {
      this.atmosphere.setDistrict(dist.id);
    }
    if (this.livingCity) this.livingCity.setDistrict(dist.id);
    if (this.combatWorld) this.combatWorld.setDistrict(dist.id);
  }

  pushNarrative(speaker, text, color = '#e8c478', duration = 4.8) {
    if (this.directorActive) return;
    this.activeNarrative = { speaker, text, color, age: 0, maxAge: duration };
  }

  speakHeroQuote(chance = 1.0) {
    const hero = this.getHeroData();
    if (!hero || !hero.quotes || !hero.quotes.length) return;
    if (Math.random() > chance) return;
    if (this.activeNarrative && this.activeNarrative.age < 1.6) return;
    const q = hero.quotes[Math.floor(Math.random() * hero.quotes.length)];
    const fac = this.lore.factions[hero.faction];
    this.pushNarrative(`${hero.name} · ${fac.name}`, `«${q}»`, fac.accent, 3.8);
  }

  registerWorldLOD() {
    this.coverCasters = [];
    if (!this.lod) return;
    this.lod.clear();
    this.visuals?.registerLOD(this.lod);
    const dummyLevels = { high: 'box', mid: 'box', low: 'box' };

    // 1940s NY Brick Tenements (high: body + cornice + roof tower, mid: body + cornice, low: body)
    for (const b of (this.visuals?.ready ? [] : this.buildings)) {
      this.lod.register({
        position: [b.x, b.y, b.z],
        radius: Math.hypot(b.w * 0.5, b.h * 0.5, b.d * 0.5) + 2.5,
        levels: dummyLevels,
        distances: [55, 115],
        onDraw: (r, _obj, level) => {
          r.drawTRS('box', [b.x, b.y, b.z], 0, [b.w, b.h, b.d], b.col, 1);
          if (level !== 'low') {
            r.drawTRS('box', [b.x, b.h + 0.25, b.z], 0, [b.w + 0.5, 0.5, b.d + 0.4], [0.22, 0.20, 0.22], 3);
          }
          if (level === 'high' && b.roofTower) {
            r.drawTRS('cylinder', [b.x - b.side * 1.8, b.h + 2.2, b.z], 0, [2.2, 2.8, 2.2], [0.24, 0.16, 0.13], 0);
          }
        },
      });
    }

    // Neon Sign Boards (high/mid: backing + glowing sign, low: glowing sign only)
    for (const ns of (this.visuals?.ready ? [] : this.neonSigns)) {
      this.lod.register({
        position: [ns.x, ns.y, ns.z],
        radius: 3.4,
        levels: dummyLevels,
        distances: [48, 100],
        onDraw: (r, _obj, level) => {
          if (level !== 'low') {
            r.drawTRS('box', [ns.x, ns.y, ns.z], 0, [0.45, 1.45, 5.4], [0.08, 0.08, 0.12], 0);
          }
          r.drawTRS('box', [ns.x - ns.side * 0.26, ns.y, ns.z], 0, [0.14, 1.15, 5.0], ns.col, 4);
        },
      });
    }

    // Stone Cover Pillars (high/mid: column + cap, low: column only)
    for (const pil of this.pillars) {
      this.coverCasters.push({
        position: [pil.x, pil.h * 0.5, pil.z],
        radius: Math.hypot(pil.r * 1.2, pil.h * 0.5) + 0.6,
        levels: dummyLevels,
        distances: [45, 95],
        onDraw: (r, _obj, level) => {
          r.drawTRS('cylinder', [pil.x, pil.h * 0.5, pil.z], 0, [pil.r * 1.85, pil.h, pil.r * 1.85], [0.30, 0.28, 0.31], 3);
          if (level !== 'low') {
            r.drawTRS('cylinder', [pil.x, pil.h + 0.25, pil.z], 0, [pil.r * 2.3, 0.5, pil.r * 2.3], [0.34, 0.31, 0.34], 3);
          }
        },
      });
    }

    // Overhead Transit Gantries & Mid-Lane Stone Arch Bridge
    for (const ar of this.arches) {
      this.coverCasters.push({
        position: [0, 5.4, ar.z],
        radius: 14.5,
        levels: dummyLevels,
        distances: [55, 115],
        onDraw: (r, _obj, level) => {
          this.drawPier(r,-11.5,ar.z);
          this.drawPier(r,11.5,ar.z);
          r.drawTRS('box', [0, 10.1, ar.z], 0, [24.5, 1.1, ar.isBridge ? 5.2 : 1.4], [0.28, 0.25, 0.29], 3);
          if (level !== 'low') {
            r.drawTRS('cylinder', [this.railX(ar.z), 9.35, ar.z], 0, [0.35, 1.4, 0.35], [0.72, 0.55, 0.24], 0);
          }
        },
      });
    }

    for (const obj of this.coverCasters) this.lod.register(obj);
    // Vintage Streetlamps (high/mid: pole + bulb, low: glowing bulb only)
    for (const sl of (this.visuals?.ready ? [] : this.streetLamps)) {
      this.lod.register({
        position: [sl.x, 2.8, sl.z],
        radius: 3.2,
        levels: dummyLevels,
        distances: [40, 88],
        onDraw: (r, _obj, level) => {
          if (level !== 'low') {
            r.drawTRS('cylinder', [sl.x, 2.5, sl.z], 0, [0.22, 5.0, 0.22], [0.14, 0.15, 0.18], 0);
          }
          r.drawTRS('sphere', [sl.x, 5.15, sl.z], 0, [0.68, 0.68, 0.68], [1.0, 0.76, 0.38], 4);
        },
      });
    }
  }

  resetMatch() {
    if (this.player?.onZipline) this.audio?.setZiplineActive?.(false);
    if (this.combatVfx) this.combatVfx.reset();
    if (this.combatFeel) this.combatFeel.reset();
    this._muzzleLight = null;

    this.footTrails?.reset();
    this.visuals?.chars?.reset();
    this.time = 0;
    this.matchTime = 0;
    this.victory = false;
    this.front = 0;
    this.bell = { ally:0, enemy:0, goal:4, owner:0, remaining:0, duration:15 };
    this.outposts = [
      { name: 'Фонарная площадь', x: -2, z: -16, duration: 14, reward: 300 },
      { name: 'Таможня', x: 2, z: 37, duration: 20, reward: 500 },
    ].map(site => ({ ...site, radius: 6, held: 0, started: false, counter: false }));
    this.frontSpawn = -74;
    this.victoryTime = 0;
    this.paused = false;
    this.shopOpen = false;
    if (this.road?.pos) this.visuals?.refreshMarkings?.(null);
    this.road?.dispose(this.renderer);
    this.road = new RoadDamage(this.selectedDistrictId === 'brass_bridge');
    if (this.road.flooded) this.visuals?.refreshMarkings?.(this.road);
    this.progress = new Progression(this);
    this.highlightedShopId = null;

    const heroData = this.getHeroData();
    const hStats = heroData ? heroData.stats : {};

    this.player = {
      x: 0,
      y: 0,
      z: -68,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0, // 0 faces +Z toward enemy Guardian
      pitch: -0.06,
      hp: hStats.maxHp || 750,
      maxHp: hStats.maxHp || 750,
      souls: 300,
      totalSoulsEarned: 300,
      orbsSecured: 0,
      orbsDenied: 0,
      creepsKilled: 0,

      ammo: 12,
      maxAmmo: 12,
      reloadTimer: 0,
      fireCooldown: 0,
      recoil: 0,

      stamina: 3.0,
      maxStamina: 3,
      dashTimer: 0,
      dashDir: [0, 0],
      slideTimer: 0,
      onZipline: false,
      ziplineDir: 1,

      qCd: 0,
      eCd: 0,
      rCd: 0,
      level: 1, xp: 0, points: 0,
      unlockedAbilities: { Q: true, E: false, R: false },

      // Stats modified by Hero & Curiosity Shop
      fireRateMult: hStats.fireRateMult || 1.0,
      bulletDmg: hStats.bulletDmg || 46,
      reloadDuration: 1.25,
      armor: hStats.armor || 0.0,
      lifesteal: hStats.lifesteal || 0.0,
      moveSpeed: hStats.moveSpeed || 9.2,
      spiritMult: 1.0,
      chainBounces: this.selectedHeroId === 'maestro_noir' ? 5 : 3,
      ward: 0, wardTime: 0,
      tempoTimer: 0,
      cdMult: 1.0,
      ownedItems: new Set(),
    };

    this.guardian = {
      x: 0,
      y: 1.8,
      z: 81,
      hp: 3600,
      maxHp: 3600,
      alive: true,
      shielded: true,
      laserTarget: null,
      laserCharge: 0,
      ringAngle: 0,
      phase: 1,
      auditTimer: 4.0,
    };

    this.activeNarrative = null;
    this.lanternEventTimer = 24.0;
    this.lanternDimTimer = 0;

    const dist = this.getDistrictData();
    if (heroData && dist && !this.directorActive) {
      const fac = this.lore.factions[heroData.faction];
      this.pushNarrative(
        `${dist.name.toUpperCase()} · 1949`,
        `${dist.description} (${heroData.name} — ${fac.name})`,
        fac.accent,
        6.2
      );
    }

    this.teleportPads = [
      { id: 'base',  label: 'БАЗА',        x: -8.4, z: -68, destX:  8.4, destZ:  16, destLabel: 'ФЛАНГ ЛИНИИ' },
      { id: 'flank', label: 'ФЛАНГ ЛИНИИ', x:  8.4, z:  16, destX: -8.4, destZ: -68, destLabel: 'БАЗА' },
    ];
    this.teleport = {
      active: false,
      mode: null, // 'pad' | 'recall'
      timer: 0,
      duration: 2.0,
      destX: 0,
      destZ: -70,
      destLabel: 'БАЗА',
      cd: 0,
      fxAcc: 0,
    };
    this.inBaseSanctuary = false;

    this.creeps = [];
    this.eliteManager?.reset();
    this.eliteEffects?.reset();
    this.eliteAnim?.reset();
    window.CAVisuals?.EliteHUD?.reset();
    this.soulOrbs = [];
    this.bullets = [];
    this.particles = [];
    this.afterimages = [];
    this.lightningBolts = [];
    this.storms = [];
    this.tidalWaves = [];
    this.floatingTexts = [];

    this.hitmarkerTimer = 0;
    this.hitmarkerCrit = false;
    this.waveTimer = 1.0;
    this.eliteWaves = 0;
    this.nextId = 1;

    // Cinematic / Overlay controls driven by Director
    this.cameraOverride = null;
    this.overlayState = {
      chapterTag: '',
      chapterTitle: '',
      chapterAlpha: 0,
      codeBoxVisible: false,
      codeTitle: '',
      codeText: '',
      audioScopeVisible: false,
      outroCardAlpha: 0,
      featureLabel: '',
    };

    // Spawn initial mid-lane clash immediately so the lane feels alive from frame 1
    this.keys={};
    this.mouseDown=false;
    this.chapter=this.storyMode ? new window.FirstDistrict(this) : null;
    if(!this.chapter){
      this.spawnCreepWave(-34, 1);
      this.spawnCreepWave(28, -1);
    }
    if (this.combatFeel) this.combatFeel.reset();
    if (this.aftermath) this.aftermath.reset();
    if (this.destruction) this.destruction.reset();
    if (this.combatWorld) this.combatWorld.reset();
    window.CAVisuals?.Lifts?.reset();
    window.CAVisuals?.Rooftops?.reset();
    if (this.interiors) this.interiors.reset();
    if (this.cover) this.cover.reset();
    if (this.abilityVfx) this.abilityVfx.reset();
  }

  // Standardized obstacle geometry interface for future AI/WASM bot navigation
  getNavigationObstacles() {
    const base = this.interiors ? this.interiors.getNavigationObstacles() : { walls: [], furniture: [], portals: [], platforms: [], ladders: [], coverObjects: [] };
    base.pillars = this.pillars ? this.pillars.map(pil => ({ ...pil })) : [];
    return base;
  }

  bindInputs() {
    this.keys = {};
    this.mouseDown = false;

    window.addEventListener('blur', () => {
      this.keys = {};
      this.mouseDown = false;
    });
    window.addEventListener('keydown', e => {
      if (this.paused || e.repeat) return;
      this.keys[e.code] = true;
      if (this.directorActive) return;
      if (e.code === 'KeyY') {
        window.CAVisuals?.HeroGestures?.start(this);
        return;
      }
      if (this.player?.gesture && /^(Key[WASDQERXVCFGZBT]|Digit[123]|Space|ShiftLeft|ControlLeft)$/.test(e.code)) this.player.gesture=null;
      if (e.code === 'KeyB' || e.code === 'KeyT' || (e.code === 'Escape' && this.shopOpen)) {
        const tree = e.code === 'KeyT';
        this.shopOpen = e.code !== 'Escape' && (!this.shopOpen || tree !== this.progress.open);
        this.progress.open = this.shopOpen && tree;
        this.progress.hover=null;
        this.mouseDown = false;
        this.keys = {};
        if (this.shopOpen && document.pointerLockElement) document.exitPointerLock();
        return;
      }
      if (this.shopOpen) { this.keys = {}; return; }
      if(this.chapter && (e.code==='KeyH'||e.code==='KeyJ')){this.chapter.use(e.code);return;}
      if(e.code==='KeyG' && !e.repeat && this.livingCity && this.livingCity.handleInteract()){return;}
      if (e.altKey && ['KeyQ','KeyE','KeyR'].includes(e.code)) {
        this.progress.learn('QER'.indexOf(e.code.slice(-1)));
        return;
      }
      if (e.code === 'KeyM' && this.audio && typeof this.audio.toggleAmbient === 'function') {
        const on = this.audio.toggleAmbient();
        this.pushNarrative('РАДИО МАНХЭТА', on ? 'Ночной эфир и шум дождя включены.' : 'Эфир приглушён.', '#d9b872', 2.4);
      }
      if (e.code === 'Enter' && this.victory && !this.directorActive) {
        this.resetMatch();
        return;
      }
      if (e.code === 'KeyR' && !e.shiftKey && this.player.ammo < this.player.maxAmmo && (this.player.rCd > 0.1 || !this.isAbilityUnlocked('R'))) {
        this.startReload();
      }
      if (e.code === 'Digit1' || e.code === 'KeyQ') {
        if (this.castPyromancy()) {
          if (this.visuals) this.visuals.notifyAbility('Q');
        }
      }
      if (e.code === 'Digit2' || e.code === 'KeyE') {
        if (this.isAbilityUnlocked('E')) {
          if (this.castChainLightning()) {
            if (this.visuals) this.visuals.notifyAbility('E');
          }
        } else {
          this.addFloatingText(this.player.x, this.player.y + 2.5, this.player.z, '🔒 [E]: НУЖЕН 2 УРОВЕНЬ', '#ffd166', 1.15);
        }
      }
      if (e.code === 'Digit3' || e.code === 'KeyR') {
        if (this.isAbilityUnlocked('R')) {
          if (this.castOccultStorm()) {
            if (this.visuals) this.visuals.notifyAbility('R');
          }
        } else {
          this.addFloatingText(this.player.x, this.player.y + 2.5, this.player.z, '🔒 [R]: НУЖЕН 5 УРОВЕНЬ', '#ffd166', 1.15);
        }
      }
      if (e.code === 'KeyV') this.startReload();
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.triggerDash();
      if (e.code === 'ControlLeft' || e.code === 'KeyC') this.triggerSlide();
      if (e.code === 'KeyF' && !e.repeat && !window.CAVisuals?.Lifts?.use(this.player,this.audio) && !window.CAVisuals?.Rooftops?.useZipline(this.player,this.audio)) this.handleJumpOrZipline();
      if (e.code === 'KeyZ' && !e.repeat) this.triggerTeleport();
      if (e.code === 'KeyG' && this.cover) {
        this.cover.toggleCover();
      }
      if (e.code === 'Space') {
        const p = this.player;
        if (p.onZipline) this.detachZipline(true);
        else if (this.cover && this.cover.tryVault()) {
          // Vaulted over low cover!
        } else {
          const gY = this.interiors ? this.interiors.getGroundHeight(p.x, p.z, p.y) : 0;
          if (p.y <= gY + 0.05 && !p.vy) {
            p.slideTimer = 0;
            p.vy = 7.5;
          }
        }
      }
      if (e.code === 'KeyX' && this.combatFeel) this.combatFeel.triggerMelee();
    });

    window.addEventListener('keyup', e => {
      this.keys[e.code] = false;
    });

    window.addEventListener('mousemove', e => {
      if (this.progress.open) {
        const rect=this.glCanvas.getBoundingClientRect();
        this.progress.hover=this.progress.target((e.clientX-rect.left)*this.width/rect.width,(e.clientY-rect.top)*this.height/rect.height);
        return;
      }
      if (this.shopOpen && this.talentTree) {
        this.talentTree.onMouseMove(e.clientX, e.clientY);
        return;
      }
      if (this.directorActive || this.shopOpen) return;
      if (document.pointerLockElement === this.glCanvas) {
        this.player.yaw -= e.movementX * 0.0024 * this.sensitivity;
        this.player.pitch = Math.max(this.player.y>15 ? -1.32 : -0.65, Math.min(0.72, this.player.pitch - e.movementY * 0.0022 * this.sensitivity));
      }
    });

    this.glCanvas.addEventListener('mousedown', e => {
      if (this.directorActive) return;
      this.audio.init();
      if (this.shopOpen) {
        this.handleShopClick(e.clientX, e.clientY);
        return;
      }
      if (document.pointerLockElement !== this.glCanvas) {
        Promise.resolve(this.glCanvas.requestPointerLock?.()).catch(() => {});
      }
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2 && this.combatFeel) this.combatFeel.triggerMelee();
    });

    this.glCanvas.addEventListener('contextmenu', e => e.preventDefault());

    window.addEventListener('mouseup', e => {
      if (e.button === 0) this.mouseDown = false;
    });
  }

  handleShopClick(mx, my) {
    if (!this.shopHitboxes && !this.progress.open) return;
    const rect = this.glCanvas.getBoundingClientRect();
    const sx = ((mx - rect.left) / rect.width) * this.width;
    const sy = ((my - rect.top) / rect.height) * this.height;
    if (this.progress.open) return this.progress.click(sx,sy);
    for (const hb of this.shopHitboxes) {
      if (sx >= hb.x && sx <= hb.x + hb.w && sy >= hb.y && sy <= hb.y + hb.h) {
        this.buyItem(hb.id);
        break;
      }
    }
  }

  isAbilityUnlocked(key) {
    if (key === 'Q' || this.directorActive) return true;
    const p = this.player;
    if (!p) return false;
    if (p.unlockedAbilities && p.unlockedAbilities[key]) return true;
    return p.level >= (key === 'E' ? 2 : 5);
  }

  checkAbilityUnlocks() {
    const p = this.player;
    if (this.directorActive || !p || !p.unlockedAbilities) return;
    const keys = ['E','R'].filter(k => !p.unlockedAbilities[k] && this.isAbilityUnlocked(k));
    if (!keys.length) return;
    const hero = this.getHeroData();
    for (const k of keys) p.unlockedAbilities[k] = true;
    const names = keys.map(k => '['+k+'] '+hero.abilities[k].name).join('   ·   ');
    this.pushNarrative('НОВЫЕ УМЕНИЯ', names, '#ffd166', 4.2);
  }

  locked(item) {
    return item.upgrade && this.shopCatalog.filter(other =>
      other.branch === item.branch && !other.upgrade && this.player.ownedItems.has(other.id)
    ).length < 2;
  }

  buyItem(itemId, forceFree = false) {
    const item = this.shopCatalog.find(it => it.id === itemId);
    if (!item || this.player.ownedItems.has(itemId)) return false;
    if (!forceFree && (this.locked(item) || this.player.souls < item.cost)) return false;
    if (!forceFree) this.player.souls -= item.cost;
    this.player.ownedItems.add(itemId);
    this.audio.playBuy();

    const p = this.player;
    if (itemId === 'w4') p.bulletDmg += 20;
    if (itemId === 'w1') p.fireRateMult += 0.42;
    if (itemId === 'w2') p.bulletDmg = Math.round(p.bulletDmg * 1.55);
    if (itemId === 'w3') { p.maxAmmo += 8; p.ammo = p.maxAmmo; p.reloadDuration = 0.78; }
    if (itemId === 'v1') { p.maxHp += 320; p.hp = Math.min(p.maxHp, p.hp + 320); p.armor += 0.25; }
    if (itemId === 'v2') p.lifesteal += 0.28;
    if (itemId === 'v3') { p.maxStamina = 4; p.stamina = 4; p.moveSpeed += 2.0; }
    if (itemId === 's1') p.spiritMult += 0.55;
    if (itemId === 's2') p.chainBounces += 3;
    if (itemId === 's3') p.cdMult = 0.65;

    this.addFloatingText(p.x, p.y + 2.6, p.z, `+ ${item.name.toUpperCase()}`, '#ffe082', 1.25);
    this.checkAbilityUnlocks();
    this.speakHeroQuote(0.65);
    return true;
  }

  spawnCreepWave(spawnZ, team, count = 4) {
    // team: 1 = ally (+Z march), -1 = enemy (-Z march)
    const offsets = [-3.4, -1.2, 1.2, 3.4];
    for (let i = 0; i < count; i++) {
      this.creeps.push({
        id: this.nextId++,
        team,
        x: offsets[i % offsets.length] + (Math.random() - 0.5) * 0.5,
        y: 0,
        z: spawnZ + (i >= 2 ? -team * 2.2 : 0),
        hp: team === 1 ? 230 : 210,
        maxHp: team === 1 ? 230 : 210,
        shootCd: 0.4 + Math.random() * 0.7,
        burnTimer: 0,
        burnTick: 0,
        animPhase: Math.random() * Math.PI * 2,
        sharpshooter: team === -1 && i === 0,
      });
      this.progress.scale(this.creeps[this.creeps.length-1]);
    }
  }

  // Only resolved lane orbs count. Rewards and XP remain independent of the bell.
  chargeBell(side) {
    const b = this.bell;
    if (!b || b.owner || this.directorActive || this.victory || this.menuMode) return;
    const key = side === 1 ? 'ally' : 'enemy';
    if (++b[key] < b.goal) return;
    b.owner = side;
    b.remaining = b.duration;
    this.audio?.playLaneBell?.(side);
    this.pushNarrative(side === 1 ? 'КОЛОКОЛ ДУШ · НАШ НАТИСК' : 'КОЛОКОЛ ДУШ · ВРАЖЕСКИЙ НАТИСК',
      (side === 1 ? 'Союзные' : 'Вражеские') + ' крипы идут и стреляют на 30% быстрее · 15 с',
      side === 1 ? '#66ffd4' : '#ff8966', 3);
  }

  updateBell(dt) {
    const b = this.bell;
    if (!b?.owner || this.directorActive || this.victory || this.menuMode) return;
    b.remaining = Math.max(0, b.remaining - dt);
    if (!b.remaining) b.owner = b.ally = b.enemy = 0;
  }

  drawBell(ctx) {
    const b = this.bell;
    if (!b || this.directorActive || this.victory) return;
    const teal = '#60ffda', coral = '#ff8069';
    const tint = b.owner === 1 ? teal : b.owner ? coral : '#ffda87';
    ctx.save();
    ctx.translate(36, 90);
    ctx.beginPath();
    ctx.moveTo(0,0); ctx.lineTo(298,0); ctx.lineTo(314,16);
    ctx.lineTo(314,73); ctx.lineTo(0,73); ctx.closePath();
    ctx.fillStyle = '#09111de0'; ctx.fill();
    ctx.fillStyle = tint; ctx.fillRect(0,0,3,73);
    ctx.strokeStyle = tint; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(15,41); ctx.bezierCurveTo(23,35,15,21,29,21);
    ctx.bezierCurveTo(43,21,35,35,43,41); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(29,46,3,0,Math.PI*2); ctx.fill();
    ctx.textAlign = 'left'; ctx.font = '800 18px "Segoe UI", sans-serif';
    ctx.fillText(!b.owner ? 'КОЛОКОЛ ДУШ' : b.owner === 1 ? 'НАШ НАТИСК' : 'ВРАЖЕСКИЙ НАТИСК',55,25);
    if (b.owner) {
      ctx.textAlign = 'right'; ctx.fillText(Math.ceil(b.remaining)+' с',297,25);
      ctx.fillStyle = '#39404e'; ctx.fillRect(56,35,240,5);
      ctx.fillStyle = tint; ctx.fillRect(56,35,240*b.remaining/b.duration,5);
    } else {
      for (let i=0; i<b.goal; i++) {
        for (const side of [1,-1]) {
          const lit = i < (side === 1 ? b.ally : b.enemy);
          ctx.strokeStyle = ctx.fillStyle = side === 1 ? teal : coral;
          ctx.globalAlpha = lit ? 1 : .55;
          ctx.beginPath(); ctx.arc(side === 1 ? 62+i*24 : 289-i*24,40,5,0,Math.PI*2);
          if (lit) ctx.fill(); else ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.fillStyle = '#fff2d6';
    ctx.font = '600 15px "Segoe UI", sans-serif';
    ctx.fillText(b.owner ? 'Крипы · +30% к ходу и стрельбе' : '4 души для натиска · бей по сферам', 14,64);
    ctx.restore();
  }

  spawnSoulOrb(x, y, z, value = 75, allowEnemyDeny = true, denyDelay = 1.65) {
    const orb = {
      id: this.nextId++,
      x,
      y: y + 1.4,
      z,
      vx: (Math.random() - 0.5) * 0.7,
      vy: 1.55 + Math.random() * 0.35,
      vz: (Math.random() - 0.5) * 0.7,
      value,
      age: 0,
      maxAge: 4.4,
      allowEnemyDeny,
      denyDelay,
      alive: true,
    };
    this.soulOrbs.push(orb);
    return orb;
  }

  addFloatingText(x, y, z, text, color = '#ffb84d', scale = 1.0) {
    this.floatingTexts.push({ x, y, z, text, color, scale, age: 0, maxAge: 1.15 });
  }

  spawnBurstParticles(x, y, z, color, count = 14, speed = 6.5, size = 0.22, effect = '') {
    const pool=this.abilityVfx?.particles;
    const water=effect==='water';
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.3) * Math.PI;
      const sp = speed * (0.4 + Math.random() * 0.8);
      if (effect && pool?.spawn && pool.maxActive>0) {
        const foam=water && i%4===0;
        pool.spawn({x,y,z,kind:foam?'foam':water?'droplet':'smoke',additive:false,
          vx:Math.cos(a)*Math.cos(el)*sp,vy:Math.sin(el)*sp+1.8,vz:Math.sin(a)*Math.cos(el)*sp,
          color,grav:water?15:11,drag:1.2,alpha:.86,size0:size*(foam?1.5:.66),
          size1:foam||!water ? size*2 : .009,maxAge:.43+Math.random()*.37});
        continue;
      }
      this.particles.push({
        x, y, z,
        vx: Math.cos(a) * Math.cos(el) * sp,
        vy: Math.sin(el) * sp + 1.8,
        vz: Math.sin(a) * Math.cos(el) * sp,
        color,
        size: size * (0.7 + Math.random() * 0.7),
        age: 0,
        maxAge: 0.45 + Math.random() * 0.4,
      });
    }
  }

  getAimRay() {
    // Ray starts from camera and aims through center crosshair
    const cam = this.getCameraPose();
    const dx = cam.target[0] - cam.eye[0];
    const dy = cam.target[1] - cam.eye[1];
    const dz = cam.target[2] - cam.eye[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    return {
      ox: cam.eye[0],
      oy: cam.eye[1],
      oz: cam.eye[2],
      dx: dx / len,
      dy: dy / len,
      dz: dz / len,
    };
  }

  getMuzzlePos() {
    const m = this.visuals?.getMuzzleWorld ? this.visuals.getMuzzleWorld(0.25) : null;
    if (m && m.every(Number.isFinite)) return m;
    const p = this.player;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const crouchOffset = p.slideTimer > 0 ? -0.55 : 0;
    return [
      p.x + rx * 0.42 + fx * 0.95,
      p.y + 1.48 + crouchOffset,
      p.z + rz * 0.42 + fz * 0.95,
    ];
  }

  // Central hitmarker dispatcher: 'normal' | 'crit' | 'kill' | 'melee' | 'empowered'
  notifyHit(type) {
    if (this.combatFeel && this.combatFeel.notifyHit) { this.combatFeel.notifyHit(type); return; }
    this.hitmarkerTimer = type === 'kill' ? 0.26 : type === 'crit' ? 0.2 : 0.14;
    this.hitmarkerCrit = type !== 'normal';
  }

  isMeleeHero() {
    return this.selectedHeroId === 'cobb_the_drowning' || this.selectedHeroId === 'ren';
  }

  getCreepMuzzlePos(c, target = null) {
    if (c && c._muzzleWorld && c._muzzleWorld.every(Number.isFinite)) {
      return c._muzzleWorld;
    }
    const baseYaw = c.team === 1 ? 0 : Math.PI;
    let fx = Math.sin(baseYaw), fz = Math.cos(baseYaw);
    if (target) {
      const dx = target.x - c.x, dz = target.z - c.z;
      const dl = Math.hypot(dx, dz);
      if (dl > 0.1) { fx = dx / dl; fz = dz / dl; }
    }
    const rx = fz, rz = -fx;
    return [
      c.x + rx * 0.28 + fx * 0.85,
      (c.y || 0) + 1.32,
      c.z + rz * 0.28 + fz * 0.85,
    ];
  }

  startReload() {
    if (this.isMeleeHero()) return;
    const p = this.player;
    if (p.reloadTimer > 0 || p.ammo >= p.maxAmmo) return;
    p.reloadTimer = p.reloadDuration;
    this.audio.playReload();
  }

  swingMeleeWeapon(aimPointOverride = null) {
    const p = this.player;
    if (p.fireCooldown > 0) return false;
    const tempoMult = p.tempoTimer > 0 ? 1.28 : 1.0;
    p.fireCooldown = 0.46 / (p.fireRateMult * tempoMult);
    p.recoil = 0;

    const empowered = (p.meleeEmpower || 0) > 0;
    const empowerMult = empowered ? 1.7 : 1.0;
    if (empowered) p.meleeEmpower = 0;

    if (this.combatFeel) {
      this.combatFeel.meleeSwing = 0.26;
      this.combatFeel.comboStep = (this.combatFeel.comboTimer > 0) ? (this.combatFeel.comboStep % 3) + 1 : 1;
      this.combatFeel.comboTimer = this.combatFeel.comboWindow || 1.1;
      if (this.combatFeel.playMeleeSfx) this.combatFeel.playMeleeSfx();
      if (empowered && this.combatFeel.addShake) this.combatFeel.addShake(0.10);
    }
    if (empowered && this.visuals?.notifyHeavyMelee) this.visuals.notifyHeavyMelee();
    else if (this.visuals?.notifyMelee) this.visuals.notifyMelee();

    let fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let swingYaw = p.yaw;
    if (aimPointOverride) {
      const dx = aimPointOverride[0] - p.x, dz = aimPointOverride[2] - p.z;
      const dl = Math.hypot(dx, dz);
      if (dl > 0.05) { fx = dx / dl; fz = dz / dl; swingYaw = Math.atan2(fx, fz); }
    }

    const range = empowered ? 5.6 : 4.5;
    const arcCos = empowered ? 0.05 : 0.18;
    const baseDmg = p.bulletDmg * 1.45 * (p.ownedItems.has('w1') ? 1.20 : 1.0) * (p.ownedItems.has('w3') ? 1.15 : 1.0);
    const dmg = Math.round(baseDmg * empowerMult);

    if (this.selectedHeroId!=='ren') this.spawnBurstParticles(p.x + fx * 1.8, p.y + 1.25, p.z + fz * 1.8, empowered ? [0.35, 1.0, 0.95] : [0.55, 0.88, 0.95], empowered ? 22 : 12, empowered ? 8.5 : 5.5, 0.22, 'water');
    if (this.selectedHeroId==='ren') window.Ren.effect(this,'A');
    else if (this.abilityVfx?.spawnCobbCleave) {
      this.abilityVfx.spawnCobbCleave(p.x, p.y, p.z, swingYaw, range * (empowered ? 0.95 : 0.72));
    }
    if (this.combatVfx && this.selectedHeroId!=='ren') {
      this.combatVfx.slash(p.x + fx * 1.6, p.y + 1.0, p.z + fz * 1.6, swingYaw, this.selectedHeroId, empowered);
    }

    let hitCount = 0;
    // 1. Secure / deny Soul Orbs within melee weapon reach
    for (const orb of this.soulOrbs) {
      if (!orb.alive) continue;
      const vx = orb.x - p.x, vz = orb.z - p.z;
      const dist = Math.hypot(vx, vz, (orb.y||0)-p.y);
      if (dist <= range + 1.8) {
        this.secureSoulOrb(orb);
        hitCount++;
      }
    }

    // 2. Cleave enemy creeps in the front melee arc
    for (const c of this.creeps) {
      if (c.team !== -1 || c.hp <= 0) continue;
      const vx = c.x - p.x, vz = c.z - p.z;
      const dist = Math.hypot(vx, vz, (c.y||0)-p.y) || 1;
      const dot = (vx * fx + vz * fz) / dist;
      if (dist <= range && (dist < 1.8 || dot > arcCos)) {
        hitCount++;
        this.damageCreep(c, dmg, true, this.selectedHeroId==='ren' ? '⚔ ' : empowered ? '⚓⚡ ' : '⚓ ', p.x, p.z);
        const kbVel = empowered ? 14.5 : 8.5;
        c.kbVx = (c.kbVx || 0) + (vx / dist) * kbVel;
        c.kbVz = (c.kbVz || 0) + (vz / dist) * kbVel;
        c.staggerTimer = Math.max(c.staggerTimer || 0, empowered ? 0.42 : 0.28);
        if (empowered) {
          c.slowTimer = Math.max(c.slowTimer || 0, 1.5);
          if (!c.trip) this.tripCreep(c, true);
        }
        this.spawnBurstParticles(c.x, c.y + 1.15, c.z, this.selectedHeroId==='ren' ? [1.0, 0.35, 0.28] : [0.35, 0.96, 0.92], empowered ? 14 : 9, 6.5, 0.2, this.selectedHeroId==='ren' ? 'spark' : 'water');
      }
    }

    // 3. Hit Guardian Boss in melee reach
    if (this.guardian.alive) {
      const g = this.guardian;
      const gDist = Math.hypot(g.x - p.x, g.z - p.z);
      if (gDist <= range + (g.shielded ? 4.4 : 2.9)) {
        hitCount++;
        this.damageGuardian(dmg * 1.1);
        this.spawnBurstParticles(g.x - fx * 1.5, g.y + 2.0, g.z - fz * 1.5, [0.4, 0.95, 1.0], 14, 7.0, 0.22, 'water');
      }
    }

    if (hitCount > 0) {
      this.notifyHit(empowered ? 'empowered' : 'melee');
      this.hitstopTimer = Math.max(this.hitstopTimer || 0, empowered ? 0.052 : 0.036);
      if (this.combatVfx) this.combatVfx.spark(p.x + fx * 2.2, p.y + 1.1, p.z + fz * 2.2, empowered ? [0.35, 1.0, 0.92] : [0.45, 0.9, 0.95], empowered ? 12 : 7);
    }
    if (hitCount > 0 && p.lifesteal > 0) {
      p.hp = Math.min(p.maxHp, p.hp + Math.round(dmg * hitCount * p.lifesteal));
    }
    if (this.aftermath && hitCount > 0) {
      this.aftermath.disturbArea(p.x + fx * 2.0, p.z + fz * 2.0, range * 0.85, empowered ? 5.0 : 2.5);
    }
    if (this.destruction) {
      this.destruction.onMelee(p.x, p.y, p.z, swingYaw, range, dmg, this.selectedHeroId);
    }
    return true;
  }

  fireRevolver(aimPointOverride = null) {
    if (this.isMeleeHero()) return this.swingMeleeWeapon(aimPointOverride);
    const p = this.player;
    if (p.reloadTimer > 0 || p.fireCooldown > 0) return false;
    if (p.ammo <= 0) {
      this.startReload();
      return false;
    }

    p.ammo--;
    const tempoMult = p.tempoTimer > 0 ? 1.28 : 1.0;
    p.fireCooldown = 0.23 / (p.fireRateMult * tempoMult);
    p.recoil = 1.0;

    const muzzle = this.getMuzzlePos();
    this.audio.playShot(muzzle);
    if (this.combatWorld) this.combatWorld.onGunfire(muzzle[0], muzzle[1], muzzle[2]);
    let ray;
    if (aimPointOverride) {
      const dx = aimPointOverride[0] - muzzle[0];
      const dy = aimPointOverride[1] - muzzle[1];
      const dz = aimPointOverride[2] - muzzle[2];
      const l = Math.hypot(dx, dy, dz) || 1;
      ray = { ox: muzzle[0], oy: muzzle[1], oz: muzzle[2], dx: dx / l, dy: dy / l, dz: dz / l };
    } else {
      ray = this.getAimRay();
    }

    let bestT = 130;
    let hitKind = null;
    let hitObj = null;

    // 1. Check Soul Orbs FIRST (generous hitbox so sniping rising souls feels crisp!)
    for (const orb of this.soulOrbs) {
      if (!orb.alive) continue;
      const t = DeadlockGame.raySphere(ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz, orb.x, orb.y, orb.z, 0.92);
      if (t !== null && t < bestT) {
        bestT = t;
        hitKind = 'orb';
        hitObj = orb;
      }
    }

    // 2. Check Enemy Creeps
    for (const c of this.creeps) {
      if (c.team !== -1 || c.hp <= 0) continue;
      const angle = (c.fall || 0)*1.45;
      const t = DeadlockGame.raySphere(ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz,
        c.x, c.y + 1.15*Math.cos(angle) + .24*Math.abs(c.fall || 0), c.z-.3*c.team*Math.sin(angle), 1.05);
      if (t !== null && t < bestT) {
        bestT = t;
        hitKind = 'creep';
        hitObj = c;
      }
    }

    // 3. Check Guardian Boss
    if (this.guardian.alive) {
      const g = this.guardian;
      const rad = g.shielded ? 4.4 : 2.9;
      const t = DeadlockGame.raySphere(ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz, g.x, g.y + 2.8, g.z, rad);
      if (t !== null && t < bestT) {
        bestT = t;
        hitKind = 'guardian';
        hitObj = g;
      }
    }

    // 4. Check Destructible Storefront Glass, Crates, Streetlamps & World Surfaces
    let glassHit = null;
    if (this.interiors) {
      glassHit = this.interiors.raycastBullet(ray, bestT);
      if (glassHit) {
        bestT = glassHit.t;
        hitKind = 'glass';
        hitObj = glassHit;
      }
    }
    let destHit = null;
    if (this.destruction) {
      destHit = this.destruction.raycast(ray, bestT);
      if (destHit) {
        bestT = destHit.t;
        hitKind = 'destructible';
        hitObj = destHit;
      }
    }
    let envHit = null;
    if (this.aftermath) {
      envHit = this.aftermath.raycastEnvironment(ray, bestT);
      if (envHit) {
        bestT = envHit.t;
        hitKind = 'env';
        hitObj = envHit;
      }
    }

    // Combat World destructibles (lights, signs, pipes, vehicles, cables) — nearest wins.
    let cwHit = null;
    if (this.combatWorld) {
      const h = this.combatWorld.raycast(ray, bestT);
      if (h && h.t < bestT) { bestT = h.t; hitKind = 'combatworld'; hitObj = h; cwHit = h; }
    }

    const hitPoint = [
      ray.ox + ray.dx * bestT,
      ray.oy + ray.dy * bestT,
      ray.oz + ray.dz * bestT,
    ];

    if (this.combatVfx) {
      const heroId = this.selectedHeroId;
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      this.combatVfx.fire(heroId, muzzle, hitPoint, { right: [rx, 0, rz], thickness: 0.029, flash: 0.32 });
    } else {
      this.bullets.push({
        p1: muzzle,
        p2: hitPoint,
        color: [1.0, 0.66, 0.22],
        age: 0,
        maxAge: 0.11,
        thickness: 0.09,
      });
    }
    if (!this.footTrails || this.footTrails.failed) this.spawnBurstParticles(muzzle[0], muzzle[1], muzzle[2], [1.0, 0.68, 0.25], 5, 3.5, 0.12);
    const MUZ = { maestro_noir: [1.0,0.78,0.30], sister_sulfur:[0.35,1.0,0.65], cobb_the_drowning:[0.30,0.92,0.96] }[this.selectedHeroId] || [1.0,0.7,0.25];
    this.footTrails?.shot(muzzle,this.time,MUZ);
    this._muzzleLight = { x: muzzle[0], y: muzzle[1], z: muzzle[2], col: MUZ, age: 0.09 };

    if (hitKind === 'orb') {
      this.secureSoulOrb(hitObj);
      this.hitmarkerTimer = 0.18;
      this.hitmarkerCrit = true;
      this.notifyHit('crit');
    } else if (hitKind === 'creep') {
      const isHeadshot = this.combatFeel ? this.combatFeel.checkHeadshot(ray, 'creep', hitObj) : false;
      const w4Boost = (p.ownedItems.has('w4') && this.storms.length > 0) ? 1.25 : 1.0;
      const dmg = Math.round(p.bulletDmg * w4Boost * (isHeadshot ? 1.75 : 1.0));
      this.damageCreep(hitObj, dmg, true, isHeadshot ? '🎯' : '');
      this.spawnBurstParticles(hitPoint[0], hitPoint[1], hitPoint[2], isHeadshot ? [1.0, 0.85, 0.28] : [1.0, 0.55, 0.2], isHeadshot ? 14 : 8, 5.5, 0.15);
      this.hitmarkerTimer = isHeadshot ? 0.2 : 0.14;
      this.hitmarkerCrit = isHeadshot;
      this.notifyHit(isHeadshot ? 'crit' : 'normal');
      if (this.combatVfx) this.combatVfx.spark(hitPoint[0], hitPoint[1], hitPoint[2], isHeadshot ? [1.0,0.85,0.28] : [1.0,0.55,0.2], isHeadshot ? 12 : 7);
      if (isHeadshot && this.combatFeel) this.combatFeel.onCritHit(hitPoint[0], hitPoint[1], hitPoint[2]);
    } else if (hitKind === 'guardian') {
      const isHeadshot = this.combatFeel ? this.combatFeel.checkHeadshot(ray, 'guardian', hitObj) : false;
      const w4Boost = (p.ownedItems.has('w4') && this.storms.length > 0) ? 1.25 : 1.0;
      const dmg = Math.round(p.bulletDmg * w4Boost * (isHeadshot ? 1.75 : 1.0));
      this.damageGuardian(dmg);
      this.spawnBurstParticles(hitPoint[0], hitPoint[1], hitPoint[2],
        this.guardian.shielded ? [0.35, 0.9, 1.0] : (isHeadshot ? [1.0, 0.88, 0.3] : [1.0, 0.68, 0.22]), isHeadshot ? 16 : 10, 6.0, 0.18);
      this.hitmarkerTimer = isHeadshot ? 0.2 : 0.14;
      this.hitmarkerCrit = !this.guardian.shielded;
      this.notifyHit(isHeadshot ? 'crit' : 'normal');
      if (this.combatVfx) this.combatVfx.spark(hitPoint[0], hitPoint[1], hitPoint[2], this.guardian.shielded ? [0.35,0.9,1.0] : [1.0,0.85,0.3], isHeadshot ? 14 : 8);
      if (isHeadshot && this.combatFeel) this.combatFeel.onCritHit(hitPoint[0], hitPoint[1], hitPoint[2]);
    } else if (hitKind === 'glass' && glassHit && this.interiors && this.interiors.glass) {
      const shattered = this.interiors.glass.hitByBullet(glassHit.pane, glassHit.point, [ray.dx, ray.dy, ray.dz]);
      this.hitmarkerTimer = shattered ? 0.16 : 0.11;
      this.hitmarkerCrit = shattered;
    } else if (hitKind === 'combatworld' && cwHit && this.combatWorld) {
      const broken = this.combatWorld.applyHit(cwHit, p.bulletDmg, [ray.dx, ray.dy, ray.dz], 'bullet');
      this.hitmarkerTimer = broken ? 0.16 : 0.10;
      this.hitmarkerCrit = broken;
      this.notifyHit(broken ? 'crit' : 'normal');
    } else if (hitKind === 'destructible' && destHit && this.destruction) {
      const broken = this.destruction.hit({
        prop: destHit.prop,
        point: destHit.point,
        normal: destHit.normal,
        dir: [ray.dx, ray.dy, ray.dz],
        damage: p.bulletDmg,
        source: 'bullet',
      });
      this.hitmarkerTimer = broken ? 0.16 : 0.11;
      this.hitmarkerCrit = broken;
      this.notifyHit(broken ? 'crit' : 'normal');
    } else if (hitKind === 'env' && envHit && this.aftermath) {
      if (envHit.kind === 'crate') {
        this.aftermath.damageCrate(envHit.obj, p.bulletDmg);
        this.hitmarkerTimer = 0.11;
        this.hitmarkerCrit = false;
      } else if (envHit.kind === 'lamp') {
        this.aftermath.breakLamp(envHit.obj);
        this.hitmarkerTimer = 0.15;
        this.hitmarkerCrit = true;
      } else {
        this.aftermath.addBulletMark(envHit.point, envHit.normal, envHit.kind);
        if (this.destruction) {
          this.destruction.hit({
            material: envHit.kind === 'wall' ? 'brick' : 'concrete',
            point: envHit.point,
            normal: envHit.normal,
            dir: [ray.dx, ray.dy, ray.dz],
          });
        }
        if (this.audio && typeof this.audio.playPropBreak === 'function') {
          this.audio.playPropBreak('impact', envHit.point);
        }
      }
      this.aftermath.disturbArea(hitPoint[0], hitPoint[2], 3.2, 3.0);
    }
    if (this.combatFeel) this.combatFeel.addShake(0.055);

    if (p.ammo === 0) this.startReload();
    return true;
  }

  secureSoulOrb(orb, automatic = false) {
    if (!orb.alive) return;
    orb.alive = false;
    if (orb.side) this.chargeBell(1);
    if (orb.side) this.progress.gain(automatic ? 5 : orb.side === -1 ? 20 : 15);
    if (!automatic && orb.gift === 'heal') {
      this.player.hp = Math.min(this.player.maxHp,this.player.hp + 80);
    }
    if (!automatic && orb.gift === 'haste') {
      for (const k of ['qCd','eCd','rCd']) this.player[k] = Math.max(0,this.player[k]-2);
    }
    this.player.souls += orb.value;
    this.player.totalSoulsEarned += orb.value;
    if (!automatic) this.player.orbsSecured++;
    this.audio.playSoulSecure([orb.x, orb.y, orb.z]);
    if (this.footTrails && !this.footTrails.failed) this.footTrails.absorb(orb,this.time,false);
    else this.spawnBurstParticles(orb.x, orb.y, orb.z, [1.0, 0.82, 0.26], 20, 8.0, 0.24);
    if (this.aftermath) this.aftermath.addBloodGoldSplash(orb.x, orb.z, true, 1.15);
    this.addFloatingText(orb.x, orb.y + 0.5, orb.z, `+${orb.value} ДУШ!`, '#ffd56b', 1.35);
  }

  denySoulOrb(orb, shooterPos = null) {
    if (!orb.alive) return;
    orb.alive = false;
    this.progress.train(-1,20);
    if (orb.side) this.chargeBell(-1);
    this.player.orbsDenied++;
    this.audio.playSoulDeny([orb.x, orb.y, orb.z]);
    if (shooterPos) {
      this.bullets.push({
        p1: shooterPos,
        p2: [orb.x, orb.y, orb.z],
        color: [1.0, 0.24, 0.22],
        age: 0,
        maxAge: 0.22,
        thickness: 0.11,
      });
    }
    if (this.footTrails && !this.footTrails.failed) this.footTrails.absorb(orb,this.time,true);
    else this.spawnBurstParticles(orb.x, orb.y, orb.z, [1.0, 0.24, 0.22], 18, 7.2, 0.22);
    if (this.aftermath) this.aftermath.addBloodGoldSplash(orb.x, orb.z, false, 1.0);
    this.addFloatingText(orb.x, orb.y + 0.5, orb.z, 'ЗАДЕНАЕНО!', '#ff5252', 1.35);
    this.speakHeroQuote(0.4);
  }

  damageCreep(creep, dmg, fromPlayer = false, labelPrefix = '', fromX, fromZ) {
    if (creep.hp <= 0) return;
    const markMult = creep.markedTimer > 0 ? 1.30 : 1.0;
    let actual = Math.round(dmg * markMult);
    // Phase 8.2: elite directional mitigation (Bastion shield) before HP loss.
    if (creep.elite && this.eliteManager) {
      const sx = fromX !== undefined ? fromX : this.player.x;
      const sz = fromZ !== undefined ? fromZ : this.player.z;
      actual = this.eliteManager.mitigation(creep, actual, sx, sz);
      if (creep.elite === 'bastion' && creep.eState && creep.eState.shield > 0) this.audio?.playEliteShieldImpact?.([creep.x, creep.y+1.2, creep.z]);
      this.eliteAnim?.flinch?.(creep, actual);
      this.eliteEffects?.damageSparks?.(creep.x, creep.y+1.1, creep.z, creep.team===-1?[1.0,0.5,0.3]:[0.35,0.95,0.85]);
    }
    creep.hp -= actual;
    // Visceral physical hit-reaction: directional knockback velocity, skeletal flinch, hit-flash & brief stagger!
    const sx = fromX !== undefined ? fromX : (fromPlayer ? this.player.x : creep.x);
    const sz = fromZ !== undefined ? fromZ : (fromPlayer ? this.player.z : creep.z - creep.team);
    const dx = creep.x - sx, dz = creep.z - sz;
    const dLen = Math.hypot(dx, dz) || 1;
    const nx = dx / dLen, nz = dz / dLen;
    const isCrit = labelPrefix && labelPrefix.includes('🎯');
    const isMelee = labelPrefix && (labelPrefix.includes('⚔') || labelPrefix.includes('⚓'));
    const isDot = labelPrefix && (labelPrefix.includes('☠') || labelPrefix.includes('🔥'));
    if (!isDot) {
      const power = Math.max(0.32, Math.min(1.25, actual / 85));
      creep.hurtPower = Math.min(1.0, Math.max(creep.hurtPower || 0, isCrit || isMelee ? 1.0 : 0.45 + power * 0.55));
      creep.hurtTimer = Math.max(creep.hurtTimer || 0, isCrit || isMelee ? 0.34 : 0.24);
      creep.hurtSide = (nx * creep.team) >= 0 ? 1 : -1;
      // Smooth physical knockback impulse (heavier on melee & crits, lighter on rapid gunfire & elites)
      const kbScale = creep.elite ? 0.32 : 1.0;
      const kbPush = (fromPlayer ? (isMelee ? 4.2 : isCrit ? 6.4 : 3.2) : 1.6) * power * kbScale;
      creep.kbVx = (creep.kbVx || 0) + nx * kbPush;
      creep.kbVz = (creep.kbVz || 0) + nz * kbPush;
      // Brief combat stagger interrupts march & slightly delays return fire so hits feel weighty
      if (fromPlayer && (isMelee || isCrit || actual >= 45)) {
        const stag = (isMelee ? 0.26 : isCrit ? 0.24 : 0.14) * (creep.elite ? 0.4 : 1.0);
        creep.staggerTimer = Math.max(creep.staggerTimer || 0, stag);
        creep.shootCd = Math.max(creep.shootCd || 0, 0.22);
      }
      if (fromPlayer && (isCrit || creep.hp <= 0)) {
        this.hitstopTimer = Math.max(this.hitstopTimer || 0, creep.hp <= 0 ? 0.044 : 0.032);
      }
    }
    if (fromPlayer) {
      if (this.player.lifesteal > 0) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + actual * this.player.lifesteal);
      }
      this.addFloatingText(creep.x, creep.y + 2.3, creep.z, `${labelPrefix}-${actual}`, labelPrefix ? '#ff944d' : '#fff0c2', 0.95);
    }
    if (creep.hp <= 0) {
      const isElite = !!creep.elite;
      this.spawnBurstParticles(creep.x, creep.y + 1.1, creep.z,
        creep.team === -1 ? [1.0, 0.42, 0.22] : [0.28, 0.92, 0.82], isElite ? 26 : 16, isElite ? 9.0 : 7.0, 0.22);
      if (isElite && !creep._eliteRewarded) {
        creep._eliteRewarded = true;
        this.eliteEffects?.eliteDeath?.(creep.x, creep.y, creep.z, creep.team===-1?[1.0,0.45,0.3]:[0.4,1.0,0.9]);
        this.audio?.playEliteDeath?.([creep.x, creep.y+1, creep.z]);
        this.eliteAnim?.drop?.(creep);
        if (this.eliteManager) {
          const rw = this.eliteManager.rewardFor(creep);
          if (creep.team === -1) {
            // Extra souls + XP + a distinct, larger soul orb (configurable, no double-count).
            const bonusSouls = Math.round(35 * rw.souls);
            this.player.souls += bonusSouls; this.player.totalSoulsEarned += bonusSouls;
            this.progress.gain(Math.round(20 * rw.xp));
            if (!this.directorActive) {
              const orb = this.spawnSoulOrb(creep.x, creep.y + 0.9, creep.z, 75 + bonusSouls, true);
              orb.side = 1; orb.elite = true; orb.maxAge = 3.0;
            }
            this.addFloatingText(creep.x, creep.y + 2.6, creep.z, `ЭЛИТА ПАЛА · +${bonusSouls} ДУШ`, '#ffe066', 1.3);
          } else {
            this.progress.gain(Math.round(20 * rw.xp));
          }
        }
      }
      if (this.aftermath) this.aftermath.addBloodGoldSplash(creep.x, creep.z, creep.team === -1, 1.1);
      const near = Math.hypot(creep.x-this.player.x,creep.z-this.player.z) <= 26;
      this.progress.train(-creep.team,20);
      if (creep.team === -1 && !fromPlayer && near) this.progress.gain(10);
      if ((near || fromPlayer) && !this.directorActive) {
        const orb = this.spawnSoulOrb(creep.x,creep.y+.6,creep.z,creep.team===1 ? 40 : 75,creep.team===-1);
        orb.side = -creep.team;
        if (fromPlayer) orb.gift = ['','', 'heal', '', 'haste'][this.player.creepsKilled % 5];
        orb.maxAge = 2.5;
      }
      if (creep.team === -1 && fromPlayer) {
        this.notifyHit('kill');
        this.progress.gain(creep.sharpshooter ? 25 : 20);
        this.player.creepsKilled++;
        this.player.souls += 35;
        this.player.totalSoulsEarned += 35;
        if (this.directorActive) this.spawnSoulOrb(creep.x, creep.y + 0.6, creep.z, 75, true);
        if (this.player.creepsKilled % 4 === 1) this.speakHeroQuote(0.7);
      }
    }
  }

  damageGuardian(dmg) {
    const g = this.guardian;
    if (!g.alive) return;
    if(this.chapter && !this.chapter.boss)return;
    if (g.shielded || this.objective) {
      this.addFloatingText(g.x, g.y + 4.5, g.z - 2.5, this.objective ? 'ЗАХВАТИ РУБЕЖИ' : 'ЩИТ АКТИВЕН (НУЖНЫ КРИПЫ)', '#67e8ff', 1.05);
      return;
    }
    const actual = Math.round(dmg);
    g.hp = Math.max(0, g.hp - actual);
    if (this.player.lifesteal > 0) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + actual * this.player.lifesteal * 0.65);
    }
    this.addFloatingText(
      g.x + (Math.random() - 0.5) * 1.8,
      g.y + 3.6 + Math.random() * 1.2,
      g.z - 2.2,
      `-${actual}`,
      '#ffcc5c',
      1.2
    );

    // 3-Phase Boss "Счётчик" (The Meter) transitions
    const hpRatio = g.hp / g.maxHp;
    if (g.phase === 1 && hpRatio <= 0.66 && g.alive) {
      g.phase = 2;
      this.audio.playAbility('R', [g.x, g.y + 3.5, g.z]);
      this.spawnBurstParticles(g.x, g.y + 3.5, g.z, [1.0, 0.78, 0.28], 36, 11.0, 0.3);
      this.addFloatingText(g.x, g.y + 5.4, g.z - 2, 'ФАЗА II: КВАРТАЛЬНЫЙ ОТЧЁТ', '#ffd166', 1.45);
      if(!this.chapter)this.spawnCreepWave(66, -1, 3);
      else if(g.hp>0){
        this.spawnCreepWave(66,-1,2);
        for(const c of this.creeps.slice(-2))c.sentry=true;
      }
      if (this.lore) {
        this.pushNarrative('СЧЁТЧИК · ФАЗА II', this.lore.boss.phases[1].quote, '#ff8e5c', 5.2);
      }
    } else if (g.phase === 2 && hpRatio <= 0.33 && g.alive) {
      g.phase = 3;
      this.audio.playAbility('R', [g.x, g.y + 3.8, g.z]);
      this.spawnBurstParticles(g.x, g.y + 3.8, g.z, [1.0, 0.28, 0.22], 48, 13.0, 0.34);
      this.addFloatingText(g.x, g.y + 5.6, g.z - 2, 'ФАЗА III: ПОЛНАЯ ВЫПЛАТА!', '#ff5c4d', 1.55);
      if (this.lore) {
        this.pushNarrative('СЧЁТЧИК · ФАЗА III', this.lore.boss.phases[2].quote, '#ff5c4d', 5.5);
      }
    }

    if (g.hp <= 0 && g.alive) {
      this.triggerGuardianDestruction();
    }
  }

  triggerGuardianDestruction() {
    const g = this.guardian;
    if (!g.alive) return;
    g.alive = false;
    g.hp = 0;
    this.progress.gain(600);
    this.victory = true;
    this.victoryTime = this.matchTime;
    this.audio.playGuardianExplosion([g.x, g.y + 3.2, g.z]);

    this.spawnBurstParticles(g.x, g.y + 3.2, g.z, [1.0, 0.78, 0.25], 65, 14.0, 0.42);
    this.spawnBurstParticles(g.x, g.y + 4.5, g.z, [0.75, 0.42, 1.0], 40, 12.0, 0.36);
    if (this.aftermath) {
      this.aftermath.addPyroScorch(g.x, g.z, 5.5);
      this.aftermath.triggerBlast(g.x, g.z, 18.0, 100);
    }

    // Cascade of 20 golden Soul Orbs!
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const r = 1.5 + (i % 4) * 1.1;
      const orb = this.spawnSoulOrb(
        g.x + Math.cos(ang) * r,
        g.y + 1.2 + (i % 3) * 0.8,
        g.z + Math.sin(ang) * r - 1.5,
        100,
        false,
        99
      );
      orb.vy = 2.0 + Math.random() * 1.6;
      orb.maxAge = 8.0;
    }
    this.addFloatingText(g.x, g.y + 5.5, g.z, 'СЧЁТЧИК ПОВЕРЖЕН!', '#ffe066', 1.7);
    const hero = this.getHeroData();
    if (hero && this.lore) {
      const fac = this.lore.factions[hero.faction];
      this.pushNarrative(fac.endingTitle, fac.endingText, fac.accent, 10.0);
    }
  }

  triggerDash(dirOverride = null) {
    const p = this.player;
    if (p.onZipline || p.stamina < 1.0 || p.dashTimer > 0) return false;
    p.stamina -= 1.0;
    p.slideTimer = p.vx = p.vz = 0;
    p.dashTimer = 0.26;

    let dx = 0, dz = 0;
    if (dirOverride) {
      dx = dirOverride[0];
      dz = dirOverride[1];
    } else {
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const rx = -Math.cos(p.yaw), rz = Math.sin(p.yaw);
      if (this.keys['KeyA']) { dx -= rx; dz -= rz; }
      else if (this.keys['KeyD']) { dx += rx; dz += rz; }
      else if (this.keys['KeyS']) { dx -= fx; dz -= fz; }
      else { dx += fx; dz += fz; }
    }
    const len = Math.hypot(dx, dz) || 1;
    p.dashDir = [dx / len, dz / len];
    this.audio.playDash();
    if (this.combatFeel) this.combatFeel.addShake(0.024);
    // Physical launch puff of wet-street mist / boot dust at ground level
    const ps = this.atmosphere?.particles;
    if (ps && typeof ps.spawn === 'function') {
      const hd = this.getHeroData();
      const ac = hd ? hd.accentColor : [0.85, 0.72, 0.48];
      for (let i = 0; i < 4; i++) {
        ps.spawn(
          p.x + (Math.random() - 0.5) * 0.45,
          p.y + 0.22 + Math.random() * 0.25,
          p.z + (Math.random() - 0.5) * 0.45,
          -p.dashDir[0] * (2.5 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.1,
          0.6 + Math.random() * 0.7,
          -p.dashDir[1] * (2.5 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.1,
          0.42 + Math.random() * 0.22,
          0.26, 0.95,
          0.65 * 0.6 + ac[0] * 0.4, 0.70 * 0.6 + ac[1] * 0.4, 0.78 * 0.6 + ac[2] * 0.4,
          0.26, 0, 0.4
        );
      }
    }
    return true;
  }

  triggerSlide() {
    const p = this.player;
    if (p.onZipline || p.slideTimer > 0 || p.dashTimer > 0 || p.y > 0 || p.vy) return false;
    p.vx = p.vz = 0;
    p.slideYaw = p.yaw;
    p.slideTimer = 0.68;
    this.audio.playDash();
    return true;
  }

  // Cable centreline in world metres. Keep the rider, grips and visual mesh together.
  railX(z) { return 3.25 * Math.sin(z * Math.PI / 30); }
  railY(z) { return 8.65 - .56 * Math.sin(z * Math.PI / 30) ** 2; }
  railSlope(z) { return 3.25 * Math.PI / 30 * Math.cos(z * Math.PI / 30); }

  canGrabRail(p) {
    return p.y < 12 && p.z >= -85 && p.z <= 65 && Math.abs(p.x-this.railX(p.z)) < 4.5;
  }

  drawRail(r) {
    // One static tube, shared across matches and drawn in a single call.
    if (!r.meshes.skyRail) {
      const pos=[], normals=[], indices=[], sides=8;
      for (let i=0;i<=304;i++) {
        const z=-86+i*.5;
        for (let j=0;j<sides;j++) {
          const a=j*2*Math.PI/sides, x=Math.cos(a), y=Math.sin(a);
          pos.push(this.railX(z)+x*.078,this.railY(z)+y*.078,z);
          normals.push(x,y,0);
          if (!i) continue;
          const k=i*sides+j, next=i*sides+(j+1)%sides;
          indices.push(k-sides,next-sides,k,k,next-sides,next);
        }
      }
      r.meshes.skyRail=r.createMesh(pos,normals,indices);
    }
    r.drawTRS('skyRail',[0,0,0],0,[1,1,1],[.48,1,.065],4);
    for(let i=0;i<5;i++){
      const z=-86+((this.time*32+i*30.4)%152);
      r.drawTRS('sphere',[this.railX(z),this.railY(z),z],Math.atan(this.railSlope(z)),
        [.3,.3,1.14],[.77,1,.28],4);
    }
  }

  handleJumpOrZipline(forceAttach = false) {
    const p = this.player;
    if (p.onZipline) {
      this.detachZipline(true);
      return;
    }
    if (forceAttach || this.canGrabRail(p)) {
      p.dashTimer = p.slideTimer = p.vx = p.vy = p.vz = 0;
      p.onZipline = true;
      p.ziplineDir = Math.cos(p.yaw) >= -0.2 ? 1 : -1;
      p.x = this.railX(p.z);
      p.y = this.railY(p.z)-2.55;
      p.railSpeed = 18;
      this.audio.setZiplineActive(true);
      this.spawnBurstParticles(p.x, p.y+2.5, p.z, [.62,1,.13], 6, 3, .15);

    }
  }

  detachZipline(slam = true) {
    const p = this.player;
    if (window.CAVisuals?.Rooftops?.detachZipline(p, slam, this.audio)) return;
    if (!p.onZipline) return;
    p.onZipline = false;
    this.audio.setZiplineActive(false);
    p.vy = slam ? -12.0 : -2.0;
    p.pendingSlam = slam;
  }

  getNearestTeleportPad() {
    const p = this.player;
    if (!p || !this.teleportPads) return null;
    for (const pad of this.teleportPads) {
      if (Math.hypot(p.x - pad.x, p.z - pad.z) <= 2.35 && p.y < 1.2) return pad;
    }
    return null;
  }

  triggerTeleport() {
    const p = this.player;
    const tp = this.teleport;
    if (!p || !tp || p.hp <= 0 || p.onZipline || p.onLadder) return false;
    if (tp.active) {
      tp.active = false;
      this.addFloatingText(p.x, p.y + 2.4, p.z, 'ТЕЛЕПОРТ ОТМЕНЁН', '#d8b468', 1.0);
      return false;
    }
    if (tp.cd > 0) {
      this.addFloatingText(p.x, p.y + 2.4, p.z, `⏳ ТЕЛЕПОРТ ${tp.cd.toFixed(1)} с`, '#82d4ff', 0.95);
      return false;
    }
    const pad = this.getNearestTeleportPad();
    tp.active = true;
    tp.timer = 0;
    tp.fxAcc = 0;
    if (pad) {
      tp.mode = 'pad';
      tp.duration = 1.15;
      tp.destX = pad.destX;
      tp.destZ = pad.destZ;
      tp.destLabel = pad.destLabel;
    } else {
      tp.mode = 'recall';
      tp.duration = 2.2;
      tp.destX = 0;
      tp.destZ = -70;
      tp.destLabel = 'ЗОЛОТАЯ БАЗА';
    }
    p.vx = p.vz = p.dashTimer = p.slideTimer = 0;
    this.audio.playAbility('R', [p.x, p.y + 1.2, p.z]);
    if (this.abilityVfx && this.abilityVfx.magic) {
      this.abilityVfx.magic.spawnShockwave({
        x: p.x, y: 0.08, z: p.z, r0: 0.4, r1: 3.2,
        colorA: [0.30, 0.96, 1.0], colorB: [0.68, 0.36, 1.0],
        alpha: 0.88, distort: 0.5, maxAge: 0.55,
      });
      this.abilityVfx.addTempLight(p.x, p.y + 1.5, p.z, 13.0, [0.32, 0.92, 1.0], 0.45);
    }
    return true;
  }

  updateTeleportAndBase(dt) {
    const p = this.player;
    const tp = this.teleport;
    if (!p || p.hp <= 0) return;

    // 1. Player Base Golden Sanctuary healing fountain (z <= -66, |x| <= 8.0)
    const inBase = p.y < 3 && p.z <= -66 && Math.abs(p.x) <= 8.0 && !p.onZipline;
    this.inBaseSanctuary = inBase;
    if (inBase) {
      if (p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + 75 * dt);
      }
      p.stamina = Math.min(p.maxStamina, p.stamina + 1.5 * dt);
      if (p.ammo < p.maxAmmo && !p.reloadTimer) p.ammo = p.maxAmmo;
      this._baseFxAcc = (this._baseFxAcc || 0) + dt;
      if (this._baseFxAcc >= 0.22 && this.abilityVfx && this.abilityVfx.particles) {
        this._baseFxAcc = 0;
        const a = Math.random() * Math.PI * 2;
        this.abilityVfx.particles.spawn({
          kind: 'heal_mote',
          x: p.x + Math.cos(a) * 0.85, y: p.y + 0.2, z: p.z + Math.sin(a) * 0.85,
          vy: 1.8, drag: 0.7, size0: 0.20, size1: 0.08,
          color: [0.46, 1.0, 0.82], alpha: 0.85, maxAge: 0.75,
        });
      }
    }

    // 2. Teleport cooldown & active channel
    if (!tp) return;
    if (tp.cd > 0) tp.cd = Math.max(0, tp.cd - dt);
    if (!tp.active) return;

    // Cancel if player sprints/dashes/jumps away during channel (after 0.35s grace window)
    if (p.dashTimer > 0 || p.slideTimer > 0 || p.onZipline || (tp.timer > 0.35 && Math.hypot(p.vx, p.vz) > 4.2)) {
      tp.active = false;
      this.addFloatingText(p.x, p.y + 2.4, p.z, 'ТЕЛЕПОРТ ПРЕРВАН', '#ff9b71', 1.05);
      return;
    }

    tp.timer += dt;
    tp.fxAcc += dt;
    if (tp.fxAcc >= 0.09 && this.abilityVfx && this.abilityVfx.particles) {
      tp.fxAcc = 0;
      const prog = Math.min(1, tp.timer / tp.duration);
      for (let i = 0; i < 3; i++) {
        const a = this.time * 7.0 + i * 2.094;
        const rad = 1.35 * (1.0 - prog * 0.55);
        this.abilityVfx.particles.spawn({
          kind: 'heal_mote',
          x: p.x + Math.cos(a) * rad, y: p.y + 0.15 + prog * 1.4, z: p.z + Math.sin(a) * rad,
          vx: -Math.sin(a) * 1.6, vy: 2.2, vz: Math.cos(a) * 1.6,
          drag: 1.0, size0: 0.22, size1: 0.08,
          color: i % 2 === 0 ? [0.28, 0.96, 1.0] : [0.74, 0.44, 1.0],
          alpha: 0.92, maxAge: 0.42,
        });
      }
    }

    if (tp.timer >= tp.duration) {
      const fromX = p.x, fromZ = p.z;
      tp.active = false;
      tp.cd = tp.mode === 'pad' ? 10.0 : 16.0;
      p.x = tp.destX;
      p.y = 0;
      p.z = tp.destZ;
      p.vx = p.vy = p.vz = 0;
      p.yaw = tp.destZ < 0 ? 0 : Math.PI * 0.15;
      this.audio.playAbility('E', [p.x, p.y + 1.4, p.z]);
      this.addFloatingText(p.x, p.y + 2.6, p.z, `✦ ${tp.destLabel}`, '#63ffe1', 1.35);
      if (this.abilityVfx) {
        if (this.abilityVfx.magic) {
          this.abilityVfx.magic.spawnShockwave({
            x: fromX, y: 0.08, z: fromZ, r0: 0.4, r1: 3.8,
            colorA: [0.34, 0.96, 1.0], colorB: [0.68, 0.36, 1.0],
            alpha: 0.9, distort: 0.7, maxAge: 0.5,
          });
          this.abilityVfx.magic.spawnShockwave({
            x: p.x, y: 0.08, z: p.z, r0: 0.5, r1: 4.5,
            colorA: [0.42, 1.0, 0.92], colorB: [0.68, 0.38, 1.0],
            alpha: 0.95, distort: 0.8, maxAge: 0.58,
          });
        }
        this.abilityVfx.addTempLight(p.x, p.y + 1.6, p.z, 16.0, [0.34, 0.96, 1.0], 0.55);
      }
    }
  }

  castPyromancy() {
    const cast = this._castPyromancy();
    if (cast) this.combatWorld?.onAbilityCast(this.selectedHeroId, 'Q', this.player.x, this.player.y, this.player.z, this.player.yaw);
    return cast;
  }

  _castPyromancy() {
    const p = this.player;
    if (p.qCd > 0) return false;
    if(this.selectedHeroId==='ren')return window.Ren.cast(this,'Q');
    const muzzle = this.getMuzzlePos();
    const baseYaw = p.yaw;
    const fx = Math.sin(baseYaw), fz = Math.cos(baseYaw);
    const qCdMult = p.cdMult * (1 - .06*this.progress.ranks[0]) * (p.ownedItems.has('w1') ? 0.80 : 1.0);
    const durMult = p.ownedItems.has('s1') ? 2.0 : 1.0;
    const dmg = 58 * p.spiritMult * (p.ownedItems.has('w4') ? 1.35 : 1.0);
    const qRange = p.ownedItems.has('w4') ? 29 : 25;
    if (p.ownedItems.has('w1')) p.ammo = Math.min(p.maxAmmo, p.ammo + 2);
    if (p.ownedItems.has('w3')) p.ammo = Math.min(p.maxAmmo, p.ammo + 3);
    if (p.ownedItems.has('v3')) p.stamina = Math.min(p.maxStamina, p.stamina + 1);
    this.audio.playAbility('Q', muzzle);

    if (this.selectedHeroId === 'sister_sulfur') {
      // SISTER SULFUR Q — "ПЕПЕЛЬНЫЙ ПАЛЛИАТИВ": Emerald ash-alchemy flasks, poison DoT + self & ally creep heal
      this.destruction?.onAbility('sister_sulfur', 'Q', p.x, p.y, p.z, baseYaw, 6.5);
      p.qCd = 5.2 * qCdMult;
      if (!this.abilityVfx) {
        for (let i = -2; i <= 2; i++) {
          const ang = baseYaw + i * 0.14;
          const dx = Math.sin(ang), dz = Math.cos(ang);
          const end = [muzzle[0] + dx * 21, muzzle[1] - 0.25, muzzle[2] + dz * 21];
          this.bullets.push({
            p1: muzzle, p2: end,
            color: [0.34, 0.96, 0.72],
            age: 0, maxAge: 0.34, thickness: 0.24,
          });
        }
        this.spawnBurstParticles(muzzle[0], muzzle[1], muzzle[2], [0.36, 0.96, 0.72], 24, 8.5, 0.28);
      }
      if (this.aftermath) {
        this.aftermath.addBloodGoldSplash(p.x + fx * 6.0, p.z + fz * 6.0, true, 1.5);
        this.aftermath.disturbArea(p.x + fx * 7.0, p.z + fz * 7.0, 9.0, 4.5);
      }

      let hitCount = 0;
      const healedAllies = [];
      const poisonedEnemies = [];
      for (const c of this.creeps) {
        if (c.hp <= 0) continue;
        const vx = c.x - p.x, vz = c.z - p.z;
        const dist = Math.hypot(vx, vz, (c.y||0)-p.y);
        if (c.team === 1 && dist < 19) {
          // Heal allied creeps!
          const heal = Math.round((90 + (this.progress.bonus.allyHeal||0)) * p.spiritMult);
          c.hp = Math.min(c.maxHp, c.hp + heal);
          healedAllies.push([c.x, c.y + 0.5, c.z]);
          if (!this.abilityVfx) this.spawnBurstParticles(c.x, c.y + 1.3, c.z, [0.35, 0.98, 0.74], 10, 4.5, 0.2);
          this.addFloatingText(c.x, c.y + 2.4, c.z, `+${heal} ♥`, '#5ce6b8', 1.0);
        } else if (c.team === -1 && dist < qRange - 2 && (vx * fx + vz * fz) / (dist || 1) > 0.68) {
          hitCount++;
          this.damageCreep(c, dmg * 0.88, true, '☠ ');
          c.poisonTimer = (4.5 + (this.progress.bonus.poison||0)) * durMult;
          c.poisonTick = 0.2;
          poisonedEnemies.push([c.x, c.y + 1.1, c.z]);
          if (!this.abilityVfx) this.spawnBurstParticles(c.x, c.y + 1.2, c.z, [0.34, 0.96, 0.72], 12, 5.0, 0.22);
        }
      }
      if (this.guardian.alive && Math.hypot(this.guardian.x - p.x, this.guardian.z - p.z) < qRange) {
        this.damageGuardian(dmg * 1.05);
        poisonedEnemies.push([this.guardian.x, this.guardian.y + 2.2, this.guardian.z]);
        hitCount++;
      }
      const v2Bonus = p.ownedItems.has('v2') ? Math.round(hitCount * dmg * 0.20) : 0;
      const selfHeal = Math.round((72 + hitCount * 22) * p.spiritMult) + v2Bonus;
      p.hp = Math.min(p.maxHp, p.hp + selfHeal);
      this.addFloatingText(p.x, p.y + 2.5, p.z, `+${selfHeal} ♥`, '#5ce6b8', 1.2);
      if (this.abilityVfx) {
        this.abilityVfx.spawnSulfurFlasks(muzzle[0], muzzle[1], muzzle[2], baseYaw, {
          range: qRange,
          allies: healedAllies,
          enemies: poisonedEnemies,
          selfPos: [p.x, p.y + 0.3, p.z],
        });
      }
      return true;
    }

    if (this.selectedHeroId === 'cobb_the_drowning') {
      // COBB Q — "ПРИЛИВ ДОЛГА": heavy forward LUNGE + wide anchor CLEAVE in a tight melee arc.
      // (Melee bruiser rework: no longer a ranged wave — closes distance and staggers nearby foes.)
      p.qCd = 5.8 * qCdMult;
      const lungeDist = 3.2;
      const fromZ=p.z;
      p.x += fx*lungeDist;
      p.z = Math.max(-88, Math.min(76, p.z + fz * lungeDist));
      if (!window.CAVisuals?.Lifts?.constrain(p) && !window.CAVisuals?.Rooftops?.constrain(p, this.buildings) && !window.CAVisuals?.Quarters?.constrain(p,fromZ) && !window.CAVisuals?.Avenue?.constrain(p)) p.x=Math.max(-11.2,Math.min(11.2,p.x));
      const cleaveR = (4.6 + (this.progress.bonus.cleave||0)) * (p.ownedItems.has('w4') ? 1.25 : 1.0);
      const cleaveDmg = dmg * 1.15 * (1+(this.progress.bonus.cleavePower||0));
      const arcCos = 0.35; // ~70° half-angle cone in front
      if (!this.abilityVfx) this.spawnBurstParticles(p.x + fx * 2.2, 1.0, p.z + fz * 2.2, [0.22, 0.84, 1.0], 30, 10.5, 0.3);
      let qhits = 0;
      const cobbHits = [];
      for (const c of this.creeps) {
        if (c.team !== -1 || c.hp <= 0) continue;
        const vx = c.x - p.x, vz = c.z - p.z, dist = Math.hypot(vx, vz, (c.y||0)-p.y) || 1;
        if (dist <= cleaveR && (vx * fx + vz * fz) / dist > arcCos) {
          qhits++;
          this.damageCreep(c, cleaveDmg, true, '⚓ ');
          // heavy stagger / knockback + brief knockdown
          c.x = Math.max(-10.5, Math.min(10.5, c.x + (vx / dist) * 3.6));
          c.z = Math.max(-72, Math.min(72, c.z + (vz / dist) * 3.6));
          c.slowTimer = Math.max(c.slowTimer || 0, 1.6);
          if (!c.trip) this.tripCreep(c, true);
          cobbHits.push([c.x, c.y + 1.1, c.z]);
          if (!this.abilityVfx) this.spawnBurstParticles(c.x, c.y + 1.2, c.z, [0.3, 0.9, 1.0], 12, 6.0, 0.22, 'water');
        }
      }
      if (this.guardian.alive && Math.hypot(this.guardian.x - p.x, this.guardian.z - p.z) < cleaveR + 1.5) {
        this.damageGuardian(cleaveDmg * 1.2); qhits++;
        cobbHits.push([this.guardian.x, this.guardian.y + 2.0, this.guardian.z]);
      }
      if (this.abilityVfx && this.abilityVfx.spawnCobbCleave) {
        this.abilityVfx.spawnCobbCleave(p.x, p.y, p.z, baseYaw, cleaveR, { hits: cobbHits });
      }
      if (this.aftermath) this.aftermath.disturbArea(p.x + fx * 2.0, p.z + fz * 2.0, cleaveR, 5.0);
      if (p.ownedItems.has('v2') && qhits > 0) { const h = Math.round(qhits * cleaveDmg * 0.20); p.hp = Math.min(p.maxHp, p.hp + h); }
      // empower the immediate follow-up melee strike
      p.meleeEmpower = Math.max(p.meleeEmpower || 0, 2.0);
      this.destruction?.onAbility('cobb_the_drowning', 'Q', p.x, p.y, p.z, baseYaw, cleaveR + 1.2);
      if (this.visuals) this.visuals.notifyHeavyMelee && this.visuals.notifyHeavyMelee();
      return true;
    }

    // MAESTRO NOIR Q — "АККОРД РАЗРЫВА": Sculpted curved golden acoustic crescents, burn DoT + knockback + scorch rings
    p.qCd = 5.5 * qCdMult;
    if (!this.abilityVfx) {
      for (let i = -2; i <= 2; i++) {
        const ang = baseYaw + i * 0.11;
        const dx = Math.sin(ang), dz = Math.cos(ang);
        const end = [muzzle[0] + dx * 24, muzzle[1] - 0.3, muzzle[2] + dz * 24];
        this.bullets.push({
          p1: muzzle,
          p2: end,
          color: [1.0, 0.56, 0.16],
          age: 0,
          maxAge: 0.28,
          thickness: 0.22,
        });
      }
      this.spawnBurstParticles(muzzle[0], muzzle[1], muzzle[2], [1.0, 0.56, 0.16], 22, 9.5, 0.26);
    }

    if (this.aftermath) {
      this.aftermath.addPyroScorch(p.x + fx * 6.5, p.z + fz * 6.5, 2.5);
      this.aftermath.addPyroScorch(p.x + fx * 13.5, p.z + fz * 13.5, 3.0);
      this.aftermath.triggerBlast(p.x + fx * 9.0, p.z + fz * 9.0, 9.5, dmg);
    }
    this.destruction?.onAbility('maestro_noir', 'Q', p.x, p.y, p.z, baseYaw, 8.0);
    if (this.interiors && this.interiors.glass) {
      this.interiors.glass.blastRadius(p.x + fx * 9.0, p.z + fz * 9.0, 9.5);
    }
    let mHits = 0;
    const maestroHits = [];
    for (const c of this.creeps) {
      if (c.team !== -1 || c.hp <= 0) continue;
      const vx = c.x - p.x, vz = c.z - p.z;
      const dist = Math.hypot(vx, vz, (c.y||0)-p.y);
      if (dist < qRange && (vx * fx + vz * fz) / (dist || 1) > 0.72) {
        mHits++;
        this.damageCreep(c, dmg, true, '🔥 ');
        c.burnTimer = (4 + (this.progress.bonus.burn||0)) * durMult;
        // Acoustic brass knockback
        c.x = Math.max(-10.5, Math.min(10.5, c.x + (vx / (dist || 1)) * 2.8));
        c.z = Math.max(-72, Math.min(72, c.z + (vz / (dist || 1)) * 2.8));
        maestroHits.push([c.x, c.y + 1.2, c.z]);
        if (!this.abilityVfx) this.spawnBurstParticles(c.x, c.y + 1.2, c.z, [1.0, 0.48, 0.14], 12, 5.5, 0.22);
      }
    }
    if (this.guardian.alive) {
      const g = this.guardian;
      const dist = Math.hypot(g.x - p.x, g.z - p.z);
      if (dist < qRange + 1) {
        this.damageGuardian(dmg * 1.2); mHits++;
        maestroHits.push([g.x, g.y + 2.2, g.z]);
      }
    }
    if (this.abilityVfx) {
      this.abilityVfx.spawnMaestroChord(muzzle[0], muzzle[1], muzzle[2], baseYaw, { range: qRange, hits: maestroHits });
    }
    if (p.ownedItems.has('v2') && mHits > 0) {
      const qHeal = Math.round(mHits * dmg * 0.20);
      p.hp = Math.min(p.maxHp, p.hp + qHeal);
    }
    return true;
  }

  castChainLightning() {
    const cast = this._castChainLightning();
    if (cast) this.combatWorld?.onAbilityCast(this.selectedHeroId, 'E', this.player.x, this.player.y, this.player.z, this.player.yaw);
    return cast;
  }

  _castChainLightning() {
    const p = this.player;
    if (!this.isAbilityUnlocked('E') || p.eCd > 0) return false;
    if(this.selectedHeroId==='ren')return window.Ren.cast(this,'E');
    const eDmgMult = p.ownedItems.has('w2') ? 1.30 : 1.0;
    const eRangeMult = p.ownedItems.has('s2') ? 1.40 : 1.0;

    if (this.selectedHeroId === 'cobb_the_drowning') {
      // COBB E — "СОЛЯНАЯ БРОНЯ": Instant 240 HP salt-crystal shield (+90 with v1!) + rusted-chain pull & shockwave!
      this.destruction?.onAbility('cobb_the_drowning', 'E', p.x, p.y, p.z, p.yaw, 7.2);
      p.eCd = 7.5 * p.cdMult * (1 - .06*this.progress.ranks[1]);
      const v1Shield = p.ownedItems.has('v1') ? 90 : 0;
      p.ward = Math.round((240 + (this.progress.bonus.shield||0)) * p.spiritMult) + v1Shield;
      p.wardTime = 5 + (this.progress.bonus.shieldTime||0);
      if (p.ownedItems.has('w3')) p.ammo = Math.min(p.maxAmmo, p.ammo + 3);
      const dmg = 68 * p.spiritMult * eDmgMult;
      // Melee bruiser rework: tight chain YANK pulls nearby foes straight into melee reach.
      const pullRadius = 9.0 * eRangeMult;
      this.audio.playAbility('E', [p.x, p.y + 1.4, p.z]);
      if (!this.abilityVfx) this.spawnBurstParticles(p.x, p.y + 1.2, p.z, [0.32, 0.96, 0.88], 28, 9.0, 0.26);
      this.addFloatingText(p.x, p.y + 2.6, p.z, `🛡 ЩИТ +${p.ward}`, '#63ffe1', 1.25);
      if (this.aftermath) this.aftermath.triggerBlast(p.x, p.z, 7.0, dmg);
      // Empower next melee strike (close-range aura window).
      p.meleeEmpower = Math.max(p.meleeEmpower || 0, 3.0);
      if (this.visuals) this.visuals.notifyHeavyMelee && this.visuals.notifyHeavyMelee();

      const chainTargets = [];
      for (const c of this.creeps) {
        if (c.team !== -1 || c.hp <= 0) continue;
        const dx = p.x - c.x, dz = p.z - c.z;
        const dist = Math.hypot(dx, dz);
        if (dist < pullRadius) {
          const prePos = [c.x, c.y + 1.2, c.z];
          chainTargets.push({ pos: prePos, entity: c });
          if (!this.abilityVfx) this.addJaggedLightning([p.x, p.y + 1.3, p.z], prePos, [0.28, 0.92, 0.94], 0.35);
          // Pull enemy creeps ALL the way into melee reach (~1.8m) with rusted sea chains!
          const pull = Math.max(0, dist - 1.8);
          if (pull > 0 && dist > 0.1) {
            c.x = Math.max(-10.5, Math.min(10.5, c.x + (dx / dist) * pull));
            c.z = Math.max(-72, Math.min(72, c.z + (dz / dist) * pull));
          }
          c.slowTimer = Math.max(c.slowTimer || 0, 2.4);
          this.damageCreep(c, dmg, true, '⚓ ');
        }
      }
      if (this.guardian.alive && !this.guardian.shielded && Math.hypot(this.guardian.x - p.x, this.guardian.z - p.z) < 15.0 * eRangeMult) {
        const gPos = [this.guardian.x, this.guardian.y + 2.5, this.guardian.z];
        chainTargets.push({ pos: gPos, entity: null });
        if (!this.abilityVfx) this.addJaggedLightning([p.x, p.y + 1.3, p.z], gPos, [0.28, 0.92, 0.94], 0.38);
        this.damageGuardian(dmg * 1.15);
      }
      if (this.abilityVfx && this.abilityVfx.spawnCobbArmor) {
        this.abilityVfx.spawnCobbArmor([p.x, p.y + 1.25, p.z], chainTargets, { pullRadius });
      }
      return true;
    }

    // Find nearest enemy target in front
    const enemies = this.creeps.filter(c => c.team === -1 && c.hp > 0);
    if (this.guardian.alive && !this.guardian.shielded) {
      enemies.push({ isGuardian: true, x: this.guardian.x, y: this.guardian.y + 2.2, z: this.guardian.z });
    }
    enemies.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    if (enemies.length === 0 || Math.hypot(enemies[0].x - p.x, enemies[0].z - p.z) > 34 * eRangeMult) return false;
    if (p.ownedItems.has('v1')) { p.ward = Math.max(p.ward, 90); p.wardTime = Math.max(p.wardTime, 3.5); }
    if (p.ownedItems.has('w3')) p.ammo = Math.min(p.maxAmmo, p.ammo + 3);

    if (this.selectedHeroId === 'sister_sulfur') {
      // SISTER SULFUR E — "РЕВИЗИЯ": Siphons HP from all enemies near target (55% heal) & applies Debt Mark (+30% dmg)
      p.eCd = 6.8 * p.cdMult * (1 - .06*this.progress.ranks[1]);
      const anchor = enemies[0];
      const muzzle = this.getMuzzlePos();
      this.audio.playAbility('E', [anchor.x, (anchor.y || 0) + 1.3, anchor.z]);
      const dmg = 68 * p.spiritMult * eDmgMult;
      let totalHeal = 0;
      const siphonTargets = [];

      for (const target of enemies) {
        const dToAnchor = Math.hypot(target.x - anchor.x, target.z - anchor.z);
        if (dToAnchor > 12.5 * eRangeMult) continue;
        const tPos = [target.x, (target.y || 0) + 1.35, target.z];
        siphonTargets.push(tPos);
        if (!this.abilityVfx) {
          this.addJaggedLightning(muzzle, tPos, [0.42, 0.94, 0.98], 0.42);
          this.spawnBurstParticles(tPos[0], tPos[1], tPos[2], [0.45, 0.96, 0.82], 12, 6.0, 0.22);
        }
        if (target.isGuardian) {
          this.damageGuardian(dmg * 1.15);
          totalHeal += dmg * (0.55 + (this.progress.bonus.siphon||0));
        } else {
          target.markedTimer = 5 + (this.progress.bonus.mark||0);
          this.damageCreep(target, dmg, true, '💉 ');
          totalHeal += dmg * (0.55 + (this.progress.bonus.siphon||0));
        }
      }
      if (this.abilityVfx && this.abilityVfx.spawnSulfurSiphon) {
        this.abilityVfx.spawnSulfurSiphon([p.x, p.y + 1.22, p.z], siphonTargets);
      }
      const healed = Math.round(totalHeal);
      p.hp = Math.min(p.maxHp, p.hp + healed);
      this.addFloatingText(p.x, p.y + 2.6, p.z, `РЕВИЗИЯ +${healed} ♥`, '#82d4ff', 1.25);
      return true;
    }

    // MAESTRO NOIR E — "ТЕНЬ ЗАПОНКИ": Bouncing violet echo lightning, refills +1 ammo per target & grants Tempo buff
    p.eCd = 7.0 * p.cdMult * (1 - .06*this.progress.ranks[1]);
    this.audio.playAbility('E', [enemies[0].x, (enemies[0].y || 0) + 1.3, enemies[0].z]);

    let prevPos = this.getMuzzlePos();
    const chainHops = [prevPos];
    const visited = new Set();
    let current = enemies[0];
    const maxHits = p.chainBounces + 1;
    const dmg = 82 * p.spiritMult * eDmgMult;

    for (let hop = 0; hop < maxHits && current; hop++) {
      visited.add(current);
      const nextPos = [current.x, (current.y || 0) + 1.3, current.z];
      chainHops.push(nextPos);
      if (!this.abilityVfx) {
        this.addJaggedLightning(prevPos, nextPos, [0.72, 0.46, 1.0], 0.38);
        this.spawnBurstParticles(nextPos[0], nextPos[1], nextPos[2], [0.76, 0.52, 1.0], 12, 6.5, 0.2);
      }
      if (this.aftermath) this.aftermath.addLightningChar(current.x, current.z, 1.3);

      if (current.isGuardian) {
        this.damageGuardian(dmg);
      } else {
        this.damageCreep(current, dmg, true, '⚡ ');
      }
      prevPos = nextPos;

      // Find next closest unvisited enemy within 14.5m * eRangeMult
      let best = null, bestD = 14.5 * eRangeMult;
      for (const cand of enemies) {
        if (visited.has(cand)) continue;
        const d = Math.hypot(cand.x - current.x, cand.z - current.z);
        if (d < bestD) { bestD = d; best = cand; }
      }
      current = best;
    }
    if (this.abilityVfx && this.abilityVfx.spawnMaestroChain) {
      this.abilityVfx.spawnMaestroChain(chainHops);
    }
    p.ammo = Math.min(p.maxAmmo, p.ammo + visited.size);
    p.tempoTimer = 3.5 + (this.progress.bonus.tempo||0);
    this.addFloatingText(p.x, p.y + 2.5, p.z, `♪ ТАКТ +${visited.size} ПАТР.`, '#ffd166', 1.15);
    return true;
  }

  castOccultStorm(centerOverride = null) {
    const cast = this._castOccultStorm(centerOverride);
    if (cast) this.combatWorld?.onAbilityCast(this.selectedHeroId, 'R', this.player.x, this.player.y, this.player.z, this.player.yaw);
    return cast;
  }

  _castOccultStorm(centerOverride) {
    const p = this.player;
    if (!this.isAbilityUnlocked('R') || p.rCd > 0) return false;
    p.rCd = 16.0 * p.cdMult * (1 - .06*this.progress.ranks[2]);
    if(this.selectedHeroId==='ren')return window.Ren.cast(this,'R');
    // Cobb's ult is a point-blank ground SLAM centered on his own position (brawling arena),
    // not a distant ranged storm. Other heroes keep their forward-offset placement.
    const isCobb = this.selectedHeroId === 'cobb_the_drowning';
    const cx = centerOverride ? centerOverride[0] : (isCobb ? p.x : p.x + Math.sin(p.yaw) * 8.5);
    const cz = centerOverride ? centerOverride[1] : (isCobb ? p.z : p.z + Math.cos(p.yaw) * 8.5);
    this.audio.playAbility('R', [cx, 1.5, cz]);

    // Synergy v4 ("Второе дыхание"): Ult activation heals +220 HP & refunds 35% of Q & E cooldowns!
    if (p.ownedItems.has('v4')) {
      p.hp = Math.min(p.maxHp, p.hp + 220);
      p.qCd *= 0.65;
      p.eCd *= 0.65;
      this.addFloatingText(p.x, p.y + 2.6, p.z, '✦ ВТОРОЕ ДЫХАНИЕ +220 ♥', '#6ef7a3', 1.25);
    }

    const hasS4 = p.ownedItems.has('s4');
    const bonusR = (hasS4 ? 3 : 0) + (this.progress.bonus.zone||0);
    const bonusDur = (hasS4 ? 2.0 : 0) + (this.progress.bonus.duration||0);
    let kind = 'maestro_march';
    let radius = 10.5 + bonusR;
    let maxAge = 5.2 + bonusDur;
    if (this.selectedHeroId === 'sister_sulfur') {
      kind = 'sulfur_anesthesia';
      radius = 12.0 + bonusR;
      maxAge = 6.0 + bonusDur;
    } else if (this.selectedHeroId === 'cobb_the_drowning') {
      kind = 'cobb_abyss';
      radius = 8.5 + bonusR;     // tighter brawling arena around Cobb
      maxAge = 5.5 + bonusDur;
    }

    const centerX = Math.max(-10, Math.min(10, cx));
    const fractured = p.level >= 5 && this.road.impact(centerX,cz,radius*.38,this.time,this.getHeroData().accentColor);
    if (fractured) {
      this.visuals?.refreshMarkings?.(this.road);
      for (const c of this.creeps) {
        if (c.team === -1 && c.hp > 0 && Math.hypot(c.x-centerX,c.z-cz) <= radius*.38 &&
            this.road.broken(c.x,c.z)) this.tripCreep(c,true);
      }
      this.spawnBurstParticles(centerX,.25,cz,[.24,.22,.21],36,7,.28, 'dust');
      this.combatFeel?.addShake(.19);
      this.aftermath?.disturbArea(centerX,cz,radius*.5,5);
      this.audio.playThunder?.([centerX,.3,cz],.65);
    }
    const newStorm = {
      kind,
      fractured,
      x: centerX,
      z: cz,
      radius,
      age: 0,
      maxAge,
      rateMult: hasS4 ? 0.75 : 1.0,
      strikeTimer: 0.05,
    };
    this.storms.push(newStorm);
    if (this.abilityVfx && this.abilityVfx.onStormStart) this.abilityVfx.onStormStart(newStorm);
    this.destruction?.onAbility(this.selectedHeroId, 'R', centerX, p.y, cz, p.yaw, radius * 0.9);
    // Cobb's point-blank slam knocks down all nearby enemies immediately (brawling arena).
    if (isCobb) {
      const slamDmg = 70 * p.spiritMult;
      for (const c of this.creeps) {
        if (c.team === -1 && c.hp > 0 && Math.hypot(c.x - centerX, c.z - cz) <= radius) {
          this.damageCreep(c, slamDmg, true, '⚓');
          if (!c.trip) this.tripCreep(c, true);
        }
      }
      if (!this.abilityVfx) this.spawnBurstParticles(centerX, 0.35, cz, [0.24, 0.82, 1.0], 40, 11.0, 0.32);
      this.combatFeel?.addShake(0.16);
    }
    return true;
  }

  addJaggedLightning(p1, p2, color = [0.75, 0.5, 1.0], maxAge = 0.32) {
    const steps = 6;
    const pts = [p1];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      pts.push([
        p1[0] + (p2[0] - p1[0]) * t + (Math.random() - 0.5) * 1.1,
        p1[1] + (p2[1] - p1[1]) * t + (Math.random() - 0.5) * 0.9,
        p1[2] + (p2[2] - p1[2]) * t + (Math.random() - 0.5) * 1.1,
      ]);
    }
    pts.push(p2);
    this.lightningBolts.push({ pts, color, age: 0, maxAge });
  }

  // Cosmetic-only tick used while the main menu is open: advances visual timers, weather and
  // hero idle animations (via render each frame) without running combat, creep waves or damage.
  menuUpdate(dt) {
    dt = Math.min(Math.max(dt, 0), 0.05);
    this.time += dt;
    if (this.menuCam) {
      const mc = this.menuCam;
      mc.drift += dt;
      // Gentle autonomous sway + user drag target eased in.
      mc.yawTarget += Math.sin(mc.drift * 0.22) * dt * 0.10;
      mc.yaw += (mc.yawTarget - mc.yaw) * Math.min(1, dt * 5.0);
    }
    if (this.atmosphere) this.atmosphere.update(dt);
    if (this.combatFeel) this.combatFeel.update(dt);
    if (this.combatVfx) this.combatVfx.update(dt);
    if (this.abilityVfx) {
      const q = this.atmosphere?.quality || this.postProcess?.preset;
      if (q && q !== this.abilityVfx.quality) this.abilityVfx.setQuality(q);
      this.abilityVfx.update(dt);
    }
    if (this.nightSky) {
      this.nightSky.setQuality(this.atmosphere?.quality || this.postProcess?.preset || 'high');
      const rr = this.atmosphere?.weather?.state?.rainRate;
      this.nightSky.update(dt, rr === undefined ? 0.7 : rr);
    }
    if (this.livingCity) this.livingCity.update(dt);
    if (this.road && this.road.pos && this.visuals) this.visuals.refreshMarkings?.(this.road);
  }

  update(dt) {
    if (this.progress.open) return;
    dt = Math.min(dt, 0.05);
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      dt *= 0.22;
    }
    this.time += dt;
    if (!this.victory) this.matchTime += dt;

    this.audio.lastEventImpulse = Math.max(0, this.audio.lastEventImpulse - dt * 3.2);
    if (this.hitmarkerTimer > 0) this.hitmarkerTimer -= dt;

    if (this.road?.flooded) this.road.updateRunoff(dt,this.atmosphere?.weather?.state?.rainRate ?? this.renderer.wetness ?? .6);
    this.updateBell(dt);
    this.updatePlayer(dt);
    window.CAVisuals?.HeroGestures?.tick(this);
    this.updateTeleportAndBase(dt);
    this.footTrails?.update(this,dt);
    this.updateOutposts(dt);
    this.updateWavesAndCreeps(dt);
    this.chapter?.update();
    if (this.road.pos) for (const c of this.creeps) c.y = this.road.bed(c.x,c.z) + this.road.height(c.x,c.z);
    this.updateGuardian(dt);
    this.updateSoulOrbs(dt);
    this.updateStormsAndEffects(dt);
    this.checkAbilityUnlocks();
    if (this.combatFeel) this.combatFeel.update(dt);
    if (this.aftermath) this.aftermath.update(dt);
    if (this.destruction) {
      const q = this.atmosphere?.quality || this.postProcess?.preset;
      if (q && q !== this.destruction.quality) this.destruction.setQuality(q);
      this.destruction.update(dt);
    }
    if (this.combatWorld) this.combatWorld.update(dt);
    if (this.interiors) this.interiors.update(dt);
    if (this.cover) this.cover.update(dt);
    if (this.abilityVfx) {
      const q = this.atmosphere?.quality || this.postProcess?.preset;
      if (q && q !== this.abilityVfx.quality) this.abilityVfx.setQuality(q);
      this.abilityVfx.update(dt);
    }
    if (this.combatVfx) this.combatVfx.update(dt);
    this.eliteEffects?.update(dt);
    if (this.nightSky) {
      this.nightSky.setQuality(this.atmosphere?.quality || this.postProcess?.preset || 'high');
      const wName = (this.atmosphere?.weather?.currentName) || 'district';
      this.nightSky.setWeather(wName);
      const rr = this.atmosphere?.weather?.state?.rainRate;
      this.nightSky.update(dt, rr === undefined ? 0.7 : rr);
    }
    if (this._muzzleLight) { this._muzzleLight.age -= dt; if (this._muzzleLight.age <= 0) this._muzzleLight = null; }

    // Narrative subtitle timer
    if (this.activeNarrative) {
      this.activeNarrative.age += dt;
      if (this.activeNarrative.age >= this.activeNarrative.maxAge) {
        this.activeNarrative = null;
      }
    }

    // Eternal Lanterns (Вечные фонари) noir atmosphere event
    if (!this.chapter && !this.victory && !this.directorActive) {
      if (this.lanternDimTimer > 0) {
        this.lanternDimTimer -= dt;
      } else {
        this.lanternEventTimer -= dt;
        if (this.lanternEventTimer <= 0) {
          this.lanternEventTimer = 34.0;
          this.lanternDimTimer = 5.5;
          this.pushNarrative(
            'ВЕЧНЫЕ ФОНАРИ · 1949',
            'Фонари на улице замерцали — завеса сделки 1609 года истончается!',
            '#ffd166',
            4.5
          );
        }
      }
    }
    if (this.atmosphere) {
      this.atmosphere.update(dt);
    }
    if (this.livingCity) this.livingCity.update(dt);

    // 3D Audio Listener & Adaptive Noir Jazz Soundtrack
    if (this.audio) {
      if (typeof this.audio.updateListener === 'function') {
        const cam = this.getCameraPose();
        const fx = cam.target[0] - cam.eye[0];
        const fy = cam.target[1] - cam.eye[1];
        const fz = cam.target[2] - cam.eye[2];
        const fl = Math.hypot(fx, fy, fz) || 1;
        this.audio.updateListener(cam.eye, [fx / fl, fy / fl, fz / fl]);
      }
      if (typeof this.audio.updateMusic === 'function') {
        const p = this.player;
        let targetIntensity = this.victory ? 0.12 : 0.16;
        if (!this.victory) {
          let inSkirmish = p.recoil > 0.08 || this.storms.length > 0;
          if (!inSkirmish) {
            for (let i = 0; i < this.creeps.length; i++) {
              const c = this.creeps[i];
              if (c.team === -1 && c.hp > 0 && Math.hypot(c.x - p.x, c.z - p.z) < 24) {
                inSkirmish = true;
                break;
              }
            }
          }
          if (inSkirmish) targetIntensity = Math.max(targetIntensity, 0.55);
          if (this.guardian && this.guardian.alive) {
            const gDist = Math.hypot(this.guardian.x - p.x, this.guardian.z - p.z);
            if (gDist < 36) {
              if (this.guardian.phase >= 3) targetIntensity = 1.0;
              else if (this.guardian.phase === 2) targetIntensity = 0.85;
              else if (!this.guardian.shielded) targetIntensity = Math.max(targetIntensity, 0.68);
            }
          }
        }
        const rainRate = (this.atmosphere && this.atmosphere.weather && this.atmosphere.weather.state)
          ? this.atmosphere.weather.state.rainRate
          : 0.65;
        this.audio.updateMusic(dt, targetIntensity, rainRate);
      }
    }
  }

  updatePlayer(dt) {
    const previousX=this.player.x;
    const p = this.player;
    p.wardTime = Math.max(0, p.wardTime - dt);
    if (!p.wardTime) p.ward = 0;
    if (p.meleeEmpower > 0) p.meleeEmpower = Math.max(0, p.meleeEmpower - dt);
    if (p.tempoTimer > 0) p.tempoTimer = Math.max(0, p.tempoTimer - dt);
    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    if (p.qCd > 0) p.qCd = Math.max(0, p.qCd - dt);
    if (p.eCd > 0) p.eCd = Math.max(0, p.eCd - dt);
    if (p.rCd > 0) p.rCd = Math.max(0, p.rCd - dt);
    p.recoil = Math.max(0, p.recoil - dt * 5.5);

    if (p.reloadTimer > 0) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) {
        p.reloadTimer = 0;
        p.ammo = p.maxAmmo;
      }
    }

    p.stamina = Math.min(p.maxStamina, p.stamina + dt * 0.55 * (p.ownedItems.has('v4') ? 1.5 : 1));
    if (!this.guardian.laserTarget || !this.guardian.laserTarget.isPlayer) {
      p.hp = Math.min(p.maxHp, p.hp + 42 * dt);
    }

    if (window.CAVisuals?.Lifts?.tick(p,dt,this.audio,this.combatFeel)) return;
    if (window.CAVisuals?.Rooftops?.tickZipline(p,dt,this)) return;
    if (p.onZipline) {
      const bend = Math.abs(this.railX(p.z))/3.25;
      const speed = p.railSpeed || 18;
      p.railSpeed = speed + (30-2.5*bend-speed)*(1-Math.exp(-5*dt));
      const distance = p.ziplineDir * (speed+p.railSpeed)*.5*dt;
      // Integrate along the cable rather than accelerating on diagonals.
      const mid = p.z + distance*.5;
      const dy = -.56*Math.PI/30*Math.sin(mid*Math.PI/15);
      p.z += distance/Math.hypot(1,this.railSlope(mid),dy);
      p.x = this.railX(p.z);
      p.y = this.railY(p.z)-2.55;
      this.audio.updateRailSound?.(p.railSpeed,bend);
      if (Math.random() < 0.65) {
        this.particles.push({
          x: p.x, y: p.y+2.45, z: p.z,
          vx: (Math.random() - 0.5) * 3.2,
          vy: -1.5 - Math.random() * 2,
          vz: -p.ziplineDir * (4 + Math.random() * 4),
          color: [.66,1,.18],
          size: 0.055,
          age: 0,
          maxAge: 0.28,
        });
      }
      if (p.ziplineDir > 0 ? p.z >= 64 : p.z <= -84) {
        this.detachZipline(true);
      }
      return;
    }

    if (p.dashTimer > 0) {
      const step = Math.min(dt, p.dashTimer);
      const prevX = p.x, prevZ = p.z;
      const u = Math.max(0, Math.min(1, 1 - p.dashTimer / 0.26));
      p.dashTimer -= step;
      // Smooth ease-out burst: crisp initial acceleration settling naturally into run momentum
      // Average the quadratic over this frame for a 7.02 m dash at any FPS.
      const end = u + step / .26;
      const dashSpd = 32.4 * (1 - (u*u + u*end + end*end)/6);
      p.x += p.dashDir[0] * dashSpd * step;
      p.z += p.dashDir[1] * dashSpd * step;
      p.vx = p.dashDir[0] * dashSpd * 0.42;
      p.vz = p.dashDir[1] * dashSpd * 0.42;
      if(p.dashTimer<=0 && !(this.keys.KeyW||this.keys.KeyA||this.keys.KeyS||this.keys.KeyD)) p.vx=p.vz=0;
      p._dashTrailCd = (p._dashTrailCd || 0) - step;
      if (p._dashTrailCd <= 0) {
        p._dashTrailCd = 0.036;
        this.afterimages.push({
          x: p.x, y: p.y, z: p.z,
          prevX, prevZ,
          dx: p.dashDir[0], dz: p.dashDir[1],
          yaw: p.yaw,
          age: 0,
          maxAge: 0.20,
        });
      }
      // Subtle aerodynamic sparks & low boot-level wet-street mist
      const ps = this.atmosphere?.particles;
      if (ps && typeof ps.spawn === 'function' && Math.random() < 0.55) {
        ps.spawn(
          p.x + (Math.random() - 0.5) * 0.35,
          p.y + 0.16 + Math.random() * 0.18,
          p.z + (Math.random() - 0.5) * 0.35,
          -p.dashDir[0] * 1.8 + (Math.random() - 0.5) * 0.6,
          0.35 + Math.random() * 0.45,
          -p.dashDir[1] * 1.8 + (Math.random() - 0.5) * 0.6,
          0.34 + Math.random() * 0.16,
          0.20, 0.72,
          0.62, 0.68, 0.76,
          0.18, 0, 0.35
        );
      }
      if (Math.random() < 0.42) {
        const hd = this.getHeroData();
        const ac = hd ? hd.accentColor : [1.0, 0.72, 0.32];
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 0.45,
          y: p.y + 0.35 + Math.random() * 0.95,
          z: p.z + (Math.random() - 0.5) * 0.45,
          vx: -p.dashDir[0] * 2.8 + (Math.random() - 0.5) * 0.9,
          vy: 0.25 + Math.random() * 0.55,
          vz: -p.dashDir[1] * 2.8 + (Math.random() - 0.5) * 0.9,
          color: [ac[0] * 1.05, ac[1] * 1.05, ac[2] * 1.05],
          size: 0.045,
          age: 0,
          maxAge: 0.20,
        });
      }
    } else if (p.slideTimer > 0) {
      const step = Math.min(dt, p.slideTimer);
      p.slideTimer -= step;
      const slideSpd = 16.5 * (0.45 + 0.55 * ((p.slideTimer + step / 2) / 0.68));
      p.x += Math.sin(p.slideYaw) * slideSpd * step;
      p.z += Math.cos(p.slideYaw) * slideSpd * step;
      if (Math.random() < 0.6) {
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 0.6,
          y: p.y + 0.12,
          z: p.z,
          vx: (Math.random() - 0.5) * 2.4,
          vy: 1.2 + Math.random() * 1.5,
          vz: -Math.cos(p.yaw) * 3.0,
          color: [1.0, 0.64, 0.22],
          size: 0.12,
          age: 0,
          maxAge: 0.25,
        });
      }
    } else if (!this.directorActive && !this.shopOpen) {
      let mx = 0, mz = 0;
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const rx = -Math.cos(p.yaw), rz = Math.sin(p.yaw);
      if (this.keys['KeyW']) { mx += fx; mz += fz; }
      if (this.keys['KeyS']) { mx -= fx; mz -= fz; }
      if (this.keys['KeyD']) { mx += rx; mz += rz; }
      if (this.keys['KeyA']) { mx -= rx; mz -= rz; }
      const l = Math.hypot(mx, mz);
      const marchBoost = this.storms.some(st => st.kind === 'maestro_march' && Math.hypot(p.x - st.x, p.z - st.z) <= st.radius) ? 1.25 : 1.0;
      const pace = this.keys.AltLeft || this.keys.AltRight ? Math.min(2.4,p.moveSpeed) : p.moveSpeed;
      const speed = (pace * marchBoost * (1 - .20*this.road.wading(p))) / Math.max(1, l);
      // Grounded traction on street, balconies, moving lifts, and rooftops; air control only when actually airborne.
      const groundY = this.interiors ? this.interiors.getGroundHeight(p.x, p.z, p.y) : 0;
      const airborne = p.y > groundY + 0.12 || Math.abs(p.vy) > 0.05;
      let response = airborne ? 6 : 24;
      if (this.selectedHeroId === 'maestro_noir') {
        const reversing = mx*p.vx + mz*p.vz < 0;
        response = airborne ? 4.8 : !l ? 21 : reversing ? 17 : 13;
      }
      const blend = 1 - Math.exp(-response * dt);
      p.vx += (mx * speed - p.vx) * blend;
      p.vz += (mz * speed - p.vz) * blend;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      if (this.mouseDown) this.fireRevolver();
    }

    // Gravity, Verticality (Ladders/Balconies) & Interior/Street Boundaries
    if (this.interiors) {
      window.CAVisuals?.Lifts?.guard(p,previousX);
      this.interiors.updatePlayerPhysics(p, dt);
    } else {
      if (p.y > 0 || p.vy !== 0) {
        p.vy -= 24.0 * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) {
          p.y = 0;
          p.vy = 0;
          if (p.pendingSlam) {
            p.pendingSlam = false;
            this.audio.playAbility('Q', [p.x, 0.3, p.z]);
            this.spawnBurstParticles(p.x, 0.3, p.z, [1.0, 0.72, 0.22], 26, 9.5, 0.26);
            if (this.aftermath) {
              this.aftermath.addPyroScorch(p.x, p.z, 3.2);
              this.aftermath.triggerBlast(p.x, p.z, 7.5, 55);
            }
            for (const c of this.creeps) {
              if (c.team === -1 && c.hp > 0 && Math.hypot(c.x - p.x, c.z - p.z) < 7.5) {
                this.damageCreep(c, 68 * p.spiritMult, true, '💥 ');
              }
            }
          }
        }
      }
      p.x = Math.max(-11.2, Math.min(11.2, p.x));
      p.z = Math.max(-88, Math.min(76, p.z));
    }
    if (p.y < 4.5) {
      if (this.destruction) this.destruction.resolvePlayerCollision(p);
      if (this.combatWorld) this.combatWorld.resolvePlayerCollision(p);
    }
    for (const pil of this.pillars) {
      if (p.y >= pil.h) continue;
      const dx = p.x - pil.x, dz = p.z - pil.z;
      const d = Math.hypot(dx, dz);
      const minD = pil.r + 0.55;
      if (d < minD) {
        const nx = d ? dx / d : 1, nz = d ? dz / d : 0;
        p.x = pil.x + nx * minD;
        p.z = pil.z + nz * minD;
        const inward = Math.min(0, p.vx * nx + p.vz * nz);
        p.vx -= inward * nx;
        p.vz -= inward * nz;
      }
    }
  }

  get objective() {
    return this.directorActive || this.victory ? null : this.outposts[this.front];
  }

  occupation(site) {
    const inside = u => Math.hypot(u.x - site.x, u.z - site.z) <= site.radius;
    const p = this.player;
    const present = inside(p) && !p.onZipline && p.y < 0.1 && p.hp > 0;
    let enemies = 0, allies = 0;
    for (const c of this.creeps) {
      if (c.hp <= 0 || !inside(c)) continue;
      if (c.team === 1) allies++;
      else enemies++;
    }
    return { present, enemies, allies };
  }

  sendDefenders(site, count) {
    const start = this.creeps.length;
    this.spawnCreepWave(site.z + 10, -1, count);
    for (let i = 0; i < count; i++) {
      const c = this.creeps[start + i];
      c.x = site.x + (i - (count - 1) / 2) * 1.65;
      c.post = site;
    }
  }

  updateOutposts(dt) {
    const site = this.objective;
    if (!site || this.shopOpen) return;
    const { present, enemies, allies } = this.occupation(site);
    if (!present) {
      // A retreat costs progress, but the counterattack checkpoint is permanent.
      const floor = site.counter ? site.duration / 2 : 0;
      site.held = Math.max(floor, site.held - dt * 0.5);
      return;
    }
    if (!site.started) {
      site.started = true;
      this.sendDefenders(site, 2 + this.front);
      this.pushNarrative(site.name, 'Удерживай круг. Союзники ускоряют захват.', '#ffd166', 3);
    }
    if (enemies) return;
    site.held = Math.min(site.duration, site.held + dt * (allies ? 1.5 : 1));
    if (!site.counter && site.held >= site.duration / 2) {
      site.counter = true;
      this.sendDefenders(site, 3 + this.front);
      this.pushNarrative('КОНТРАТАКА', 'Вторая волна! Не дай врагам занять круг.', '#ff8966', 3);
    }
    if (site.held < site.duration) return;
    this.front++;
    this.frontSpawn = site.z - 3;
    this.progress.gain(120);
    this.player.souls += site.reward;
    this.player.totalSoulsEarned += site.reward;
    this.spawnCreepWave(this.frontSpawn, 1, 4);
    this.spawnBurstParticles(site.x, 1, site.z, [0.2, 1, 0.75], 30, 7, 0.25);
    this.pushNarrative(site.name + ' · +' + site.reward + ' душ',
      this.objective ? 'Подкрепление уже здесь. Следующая цель — Таможня.' :
        'Оба рубежа наши! Проведи союзников к Счётчику, чтобы снять щит.', '#66ffd4', 5);
  }

  tripCreep(c, blast) {
    if (c.trip || c.tripCooldown > 0) return;
    c.trip = {age:0, direction:blast ? 1 : -1, duration:blast ? 1.35 : .95};
    c.onRubble = true;
    c.tripCooldown = 3;
  }

  updateTrip(c, dt) {
    if (c.team !== -1 || !this.road.pos) return false;
    c.tripCooldown = Math.max(0,(c.tripCooldown || 0)-dt);
    const broken = this.road.broken(c.x,c.z);
    if (broken && !c.onRubble) this.tripCreep(c,false);
    c.onRubble = broken;
    const trip = c.trip;
    if (!trip) return false;
    const before = trip.age;
    trip.age += dt;
    if (trip.age >= trip.duration) {
      c.trip = null;
      c.fall = 0;
      c.shootCd = Math.max(.18,c.shootCd);
      return false;
    }
    const contact = .28;
    const t = Math.min(1,trip.age/contact,(trip.duration-trip.age)/.4);
    c.fall = trip.direction*t*t*(3-2*t);
    if (before < contact && trip.age >= contact) {
      this.spawnBurstParticles(c.x,c.y+.24,c.z,[.44,.38,.32],8,1.7,.12);
    }
    return true;
  }

  // ---------- Phase 8.2 elite hooks ----------
  announceEliteWave(cls, born) {
    window.CAVisuals?.EliteHUD?.announce?.(born);
    const def = window.CA?.EliteConfig?.CLASSES?.[cls];
    if (def) this.pushNarrative('ЭЛИТА НА ПОЛЕ', def.label + ' · ' + def.role + ' — ' + (born.some(b=>b.team===1)?'союзная':'вражеская') + ' волна', '#ffd47c', 3.2);
  }
  eliteReaperShot(u, foe, dmg, st) {
    const p1 = this.getCreepMuzzlePos(u, foe);
    const p2 = [foe.x, (foe.y || 0) + 1.2, foe.z];
    this.bullets.push({ p1, p2, color: u.team === 1 ? [0.3, 0.95, 0.85] : [1.0, 0.36, 0.26], age: 0, maxAge: 0.1, thickness: 0.09 });
    const dmgTo = foe === this.guardian ? 0 : dmg;
    if (foe === this.guardian) { if (!this.guardian.shielded) this.damageGuardian(dmg); }
    else if (foe === this.player) {
      // Enemy reaper suppresses the player: light chip damage, fair dodge window (projectile visible).
      this.damagePlayer?.(Math.round(dmg * 0.6));
    } else this.damageCreep(foe, dmgTo, u.team === 1 && false, false);
    this.audio?.playCreepShot?.(p1, u.team === 1);
  }
  onEliteHeal(u, target, amount, emergency) {
    this.eliteEffects?.damageSparks?.(target.x, (target.y||0)+1.2, target.z, [0.4,1.0,0.8]);
    this.audio?.playEliteHeal?.([u.x, (u.y||0)+1.3, u.z], emergency);
    if (emergency) this.addFloatingText(target.x, (target.y||0) + 2.3, target.z, '+' + amount + ' ЭКСТРЕННО', '#68f3cf', 1.0);
  }
  onEliteGuard(u) { this.audio?.playEliteShieldImpact?.([u.x, (u.y||0)+1.2, u.z]); }
  onEliteOverheat(u) {
    this.eliteEffects?.overheatSteam?.(u.x, (u.y||0)+1.25, u.z);
    this.audio?.playEliteOverheat?.([u.x, (u.y||0)+1.2, u.z]);
    this.addFloatingText(u.x, (u.y||0) + 2.4, u.z, 'ПЕРЕГРЕВ', '#ff9a40', 1.0);
  }
  onEliteOverheatEnd() {}
  onEliteShieldBreak(u) {
    this.eliteEffects?.shieldBreak?.(u.x, (u.y||0)+1.1, u.z, u.team===-1?[1.0,0.45,0.3]:[0.4,1.0,0.9]);
    this.audio?.playEliteShieldImpact?.([u.x, (u.y||0)+1.1, u.z]);
    this.addFloatingText(u.x, (u.y||0) + 2.2, u.z, 'ЩИТ РАЗБИТ', '#7cc8ff', 1.15);
  }
  onEliteSiegeAim(u, x, z) {
    const def = window.CA.EliteConfig.CLASSES.siege;
    this.eliteEffects?.artilleryWarning?.(x, z, def.splash, 0.9);
    this.audio?.playEliteArtilleryCharge?.([u.x, (u.y||0)+1.6, u.z]);
  }
  eliteSiegeImpact(u, x, z, def) {
    this.eliteEffects?.artilleryImpact?.(x, 0.2, z, u.team===-1?[1.0,0.5,0.3]:[0.4,1.0,0.9]);
    this.audio?.playEliteArtilleryImpact?.([x, 0.5, z]);
    // Area damage with distance falloff. Cannot bypass Guardian protection rules (damageGuardian
    // checks shield/objective itself), and the player takes reduced splash.
    for (const c of this.creeps) {
      if (c.hp <= 0 || c.team === u.team) continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d <= def.splash) {
        const falloff = 1 - (d / def.splash) * 0.65;
        this.damageCreep(c, Math.round(def.shellDmg * falloff), false, '💥 ');
      }
    }
    if (this.guardian.alive) {
      const dg = Math.hypot(this.guardian.x - x, this.guardian.z - z);
      if (dg <= def.splash) this.damageGuardian(Math.round(def.shellDmg * def.structureMult * 0.8));
    }
    const pd = this.player ? Math.hypot(this.player.x - x, this.player.z - z) : 1e9;
    if (u.team === -1 && pd <= def.splash && this.player.hp > 0) {
      const falloff = 1 - (pd / def.splash) * 0.7;
      this.damagePlayer?.(Math.round(def.shellDmg * 0.5 * falloff));
    }
    this.road?.impact?.(x, z, 1.4, this.time, [0.9,0.55,0.3]);
    if (this.combatFeel) this.combatFeel.addShake(0.08);
  }
  // Dev-only elite spawn console helper (window.__devElite('bastion')). Disabled in normal play.
  __devElite(cls, team) {
    if (!this.eliteManager) return null;
    return this.eliteManager.devSpawn(cls, team || -1);
  }
  worldToScreen(x, y, z, cam) {
    const r = this.renderer;
    if (!r || !r.vpMat) return null;
    const m = r.vpMat;
    const cx = m[0]*x + m[4]*y + m[8]*z + m[12];
    const cy = m[1]*x + m[5]*y + m[9]*z + m[13];
    const cw = m[3]*x + m[7]*y + m[11]*z + m[15];
    if (cw <= 0.001) return { x: -9999, y: -9999, z: -1 };
    const sx = (cx / cw * 0.5 + 0.5) * this.width / (this._uiScale || 1);
    const sy = (0.5 - cy / cw * 0.5) * this.height / (this._uiScale || 1);
    return { x: sx, y: sy, z: cw };
  }

  updateWavesAndCreeps(dt) {
    this.waveTimer -= dt;
    if (!this.chapter && this.waveTimer <= 0) {
      this.waveTimer = 17.0;
      const allyCount = this.creeps.filter(c => c.team === 1 && c.hp > 0).length;
      const enemyCount = this.creeps.filter(c => c.team === -1 && c.hp > 0).length;
      const allyOk = allyCount < 8, enemyOk = enemyCount < 8 && this.guardian.alive;
      if (allyOk) this.spawnCreepWave(this.directorActive ? -74 : this.frontSpawn, 1, 4);
      if (enemyOk) this.spawnCreepWave(68, -1, 4);
      // Phase 8.2A: every 4th reinforcement wave fields one elite per faction.
      this.eliteManager?.onWave(++this.eliteWaves, {
        allySpawnZ: (this.directorActive ? -72 : this.frontSpawn - 3),
        enemySpawnZ: 66, allyOk, enemyOk,
      });
    }

    const count = this.creeps.length;
    this._eliteTick = ((this._eliteTick || 0) + 1) % 2;
    const targets = window.creepTargets?.prepare(this.creeps);
    for (let i = 0; i < this.creeps.length; i++) {
      const c = this.creeps[i];
      if (c.hp <= 0) continue;
      c.animPhase += dt * 7.5;

      // Poison DoT (Sister Sulfur Q) & Status Timers (Slow, Debt Mark)
      if (c.slowTimer > 0) c.slowTimer = Math.max(0, c.slowTimer - dt);
      if (c.markedTimer > 0) c.markedTimer = Math.max(0, c.markedTimer - dt);
      if (c.poisonTimer > 0) {
        c.poisonTimer -= dt;
        c.poisonTick = (c.poisonTick || 0) - dt;
        if (c.poisonTick <= 0) {
          c.poisonTick = 0.5;
          this.damageCreep(c, 15 * this.player.spiritMult, true, '☠');
          this.spawnBurstParticles(c.x, c.y + 1.4, c.z, [0.32, 0.96, 0.7], 3, 2.2, 0.14);
          if (c.hp <= 0) {
            targets?.write(i, c);
            continue;
          }
        }
      }

      // Burn DoT
      if (c.burnTimer > 0) {
        c.burnTimer -= dt;
        c.burnTick -= dt;
        if (c.burnTick <= 0) {
          c.burnTick = 0.45;
          this.damageCreep(c, 16 * this.player.spiritMult, true, '🔥');
          this.spawnBurstParticles(c.x, c.y + 1.5, c.z, [1.0, 0.42, 0.1], 3, 2.5, 0.14);
          if (c.hp <= 0) {
            targets?.write(i, c);
            continue;
          }
        }
      }

      // Physical hit-reaction decay & smooth knockback slide across the wet pavement
      if (c.hurtTimer > 0) {
        c.hurtTimer = Math.max(0, c.hurtTimer - dt);
        c.hurtPower = c.hurtTimer > 0 ? (c.hurtPower || 0) * Math.exp(-5.5 * dt) : 0;
      }
      if (c.kbVx || c.kbVz) {
        const kbDrag = Math.exp(-9.5 * dt);
        c.x = Math.max(-10.5, Math.min(10.5, c.x + (c.kbVx || 0) * dt));
        c.z = Math.max(-72, Math.min(72, c.z + (c.kbVz || 0) * dt));
        c.kbVx = (c.kbVx || 0) * kbDrag;
        c.kbVz = (c.kbVz || 0) * kbDrag;
        if (Math.abs(c.kbVx) < 0.08) c.kbVx = 0;
        if (Math.abs(c.kbVz) < 0.08) c.kbVz = 0;
      }
      if (c.staggerTimer > 0) {
        c.staggerTimer = Math.max(0, c.staggerTimer - dt);
        targets?.write(i, c);
        continue;
      }

      // Status damage still ticks while down. The creep cannot shoot, deny or march.
      if (this.updateTrip(c,dt)) continue;

      // Phase 8.2: elite FSM consumes the unit's action slot when it acts (staggered by id).
      if (c.elite && this.eliteManager && (i + (this._eliteTick || 0)) % 2 === 0) {
        this.eliteManager.update(c, dt);
      }

      if(c.sentry){
        if(this.victory)continue;
        const p=this.player;
        if(Math.hypot(p.x-c.x,p.z-c.z)<18 && this.hasLineOfSightToPlayer(c.x,c.z)){
          c.shootCd-=dt;
          if(c.shootCd<=0){
            c.shootCd=1.75;
            const p1=this.getCreepMuzzlePos(c,p);
            this.bullets.push({p1,p2:[p.x,p.y+1.3,p.z],color:[1,.32,.24],age:0,maxAge:.14,thickness:.07});
            this.audio.playCreepShot?.(p1,-1);
            p.hp=Math.max(85,p.hp-14*(1-p.armor));
          }
        }
        continue;
      }

      // Enemy sharpshooter tries to DENY floating Soul Orbs after orb.denyDelay!
      let deniedOrb = false;
      if (c.team === -1 && !c.elite && (c.sharpshooter || this.directorActive)) {
        for (const orb of this.soulOrbs) {
          if (orb.alive && orb.allowEnemyDeny && orb.age >= orb.denyDelay) {
            if (Math.hypot(orb.x - c.x, orb.z - c.z) < 26) {
              this.denySoulOrb(orb, this.getCreepMuzzlePos(c, orb));
              c.shootCd = 0.9;
              deniedOrb = true;
              break;
            }
          }
        }
      }
      if (deniedOrb) continue;

      // Find nearest opponent
      // A boss phase change can append a wave mid-frame. Use JS until the next snapshot.
      let targetIndex = -1;
      if (targets && this.creeps.length === count) {
        targetIndex = targets.nearest(count, c.x, c.z, c.team);
      } else {
        let distance = 20 * 20;
        for (let j = 0; j < this.creeps.length; j++) {
          const other = this.creeps[j];
          if (other.team === c.team || other.hp <= 0) continue;
          const d = (other.x - c.x) ** 2 + (other.z - c.z) ** 2;
          if (d < distance) { distance = d; targetIndex = j; }
        }
      }
      let bestTarget = targetIndex < 0 ? null : this.creeps[targetIndex];
      let bestDist = bestTarget ? Math.hypot(bestTarget.x - c.x, bestTarget.z - c.z) : 20;
      if (c.team === 1 && !bestTarget && this.guardian.alive) {
        const dg = Math.hypot(this.guardian.x - c.x, this.guardian.z - c.z);
        if (dg < 22) { bestDist = dg; bestTarget = this.guardian; }
      }

      const haste = !this.directorActive && !this.victory && this.bell?.owner === c.team ? 1.3 : 1;
      if (c.elite) continue; // elite attacks handled by elite-manager FSM (reaper/siege)
      if (bestTarget && bestDist < 15.5) {
        c.shootCd -= dt * haste;
        if (c.shootCd <= 0) {
          c.shootCd = 1.05 + Math.random() * 0.45;
          const p1 = this.getCreepMuzzlePos(c, bestTarget);
          const p2 = [bestTarget.x, (bestTarget.y || 0) + 1.3, bestTarget.z];
          this.bullets.push({
            p1, p2,
            color: c.team === 1 ? [0.28, 0.95, 0.85] : [1.0, 0.32, 0.24],
            age: 0,
            maxAge: 0.14,
            thickness: 0.07,
          });
          if (this.audio && typeof this.audio.playCreepShot === 'function' &&
              Math.hypot(c.x - this.player.x, c.z - this.player.z) < 46) {
            this.audio.playCreepShot(p1, c.team === 1);
          }
          if (bestTarget === this.guardian) {
            this.damageGuardian(12);
          } else {
            this.damageCreep(bestTarget, 18 + .5*((c.level || 1)-1), false);
            if (bestTarget.hp <= 0 && targetIndex < count) targets?.write(targetIndex, bestTarget);
          }
        }
      } else {
        // March forward along lane (slowed by Anesthesia / Salt Tide / Abyss!)
        const slowMult = c.slowTimer > 0 ? 0.35 : 1.0;
        const marchLimit = c.post && c.post === this.objective ? c.post.z + 1 : (c.team === 1 ? 70 : -72);
        if ((c.team === 1 && c.z < marchLimit) || (c.team === -1 && c.z > marchLimit)) {
          c.z += c.team * 4.4 * slowMult * haste * dt;
          if (i < count) targets?.write(i, c);
        }
      }
    }

    // Prune dead creeps
    this.creeps = this.creeps.filter(c => c.hp > 0);
    // Physical unit separation & Dota-style body-blocking (creeps have weight and solid volume).
    this.resolveUnitCollisions();
  }

  resolveUnitCollisions() {
    const creeps = this.creeps;
    const n = creeps.length;
    if (n === 0) return;
    const CREEP_R = 0.56;
    const CREEP_MIN = CREEP_R * 2.08; // ~1.16m clear spacing between creeps
    const p = this.player;
    const PLAYER_R = this.selectedHeroId === 'cobb_the_drowning' ? 0.66 : 0.58;
    const playerSolid = p && p.hp > 0 && !p.onZipline && !p.onLadder && (p.y || 0) < 1.25 && (p.dashTimer || 0) <= 0;
    const pillars = this.pillars || [];

    for (let iter = 0; iter < 2; iter++) {
      // 1. Creep <-> Creep separation so units never stack inside each other
      for (let i = 0; i < n; i++) {
        const a = creeps[i];
        if (a.hp <= 0) continue;
        const aDown = Math.abs(a.fall || 0) > 0.35;
        for (let j = i + 1; j < n; j++) {
          const b = creeps[j];
          if (b.hp <= 0) continue;
          const bDown = Math.abs(b.fall || 0) > 0.35;
          if (aDown && bDown) continue;
          const minD = (aDown || bDown) ? CREEP_MIN * 0.65 : CREEP_MIN;
          let dx = b.x - a.x, dz = b.z - a.z;
          let d = Math.hypot(dx, dz);
          if (d < minD) {
            if (d < 1e-4) {
              // Deterministic lateral spread when perfectly aligned along Z
              dx = ((a.id || i) % 2 === 0) ? 1 : -1;
              dz = 0.15;
              d = Math.hypot(dx, dz);
            }
            const nx = dx / d, nz = dz / d;
            const overlap = minD - d;
            const wA = aDown ? 0.15 : (bDown ? 0.85 : 0.5);
            const wB = 1 - wA;
            // Bias slightly laterally when same-team creeps march in a column so they fan out cleanly
            const latBoost = (a.team === b.team && Math.abs(nx) < 0.25) ? 0.22 : 0;
            const latSign = ((a.id || i) < (b.id || j)) ? -1 : 1;
            a.x = Math.max(-10.5, Math.min(10.5, a.x - nx * overlap * wA + latSign * overlap * latBoost));
            a.z = Math.max(-72, Math.min(72, a.z - nz * overlap * wA));
            b.x = Math.max(-10.5, Math.min(10.5, b.x + nx * overlap * wB - latSign * overlap * latBoost));
            b.z = Math.max(-72, Math.min(72, b.z + nz * overlap * wB));
          }
        }
      }

      // 2. Creep <-> Stone Pillars (so creeps smoothly steer around columns)
      for (let i = 0; i < n; i++) {
        const c = creeps[i];
        if (c.hp <= 0) continue;
        for (let k = 0; k < pillars.length; k++) {
          const pil = pillars[k];
          const minD = (pil.r || 1.2) + CREEP_R;
          const dx = c.x - pil.x, dz = c.z - pil.z;
          const d = Math.hypot(dx, dz);
          if (d < minD && d > 1e-4) {
            const push = minD - d;
            c.x = Math.max(-10.5, Math.min(10.5, c.x + (dx / d) * push));
            c.z = Math.max(-72, Math.min(72, c.z + (dz / d) * push));
          }
        }
      }

      // 3. Player <-> Creep body-blocking (creeps have real weight; hero must path around or jump/dash)
      if (playerSolid) {
        const minPD = PLAYER_R + CREEP_R;
        for (let i = 0; i < n; i++) {
          const c = creeps[i];
          if (c.hp <= 0 || Math.abs(c.fall || 0) > 0.35) continue;
          let dx = p.x - c.x, dz = p.z - c.z;
          let d = Math.hypot(dx, dz);
          if (d < minPD) {
            if (d < 1e-4) {
              dx = ((c.id || i) % 2 === 0) ? 1 : -1;
              dz = 0;
              d = 1;
            }
            const nx = dx / d, nz = dz / d;
            const overlap = minPD - d;
            // Hero feels the creep's weight (78% push on hero, 22% yield on creep -> enables Dota-style creep blocking)
            p.x += nx*overlap*.78;
            if(!window.CAVisuals?.Lifts?.constrain(p) && !window.CAVisuals?.Rooftops?.constrain(p, this.buildings) && !window.CAVisuals?.Avenue?.constrain(p)) p.x=Math.max(-11.2,Math.min(11.2,p.x));
            p.z = Math.max(-88, Math.min(76, p.z + nz * overlap * 0.78));
            c.x = Math.max(-10.5, Math.min(10.5, c.x - nx * overlap * 0.22));
            c.z = Math.max(-72, Math.min(72, c.z - nz * overlap * 0.22));
            // Cancel inward velocity component so the hero slides tangentially instead of jittering
            const vn = (p.vx || 0) * nx + (p.vz || 0) * nz;
            if (vn < 0) {
              p.vx -= vn * nx * 0.85;
              p.vz -= vn * nz * 0.85;
            }
          }
        }
      }
    }
  }

  hasLineOfSightToPlayer(gx, gz) {
    if (this.cover && this.cover.isBlockedFrom(gx, gz)) return false;
    const px = this.player.x, pz = this.player.z;
    for (const pil of this.pillars) {
      // Check segment distance to stone pillar
      const vx = px - gx, vz = pz - gz;
      const len2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((pil.x - gx) * vx + (pil.z - gz) * vz) / len2));
      const cx = gx + vx * t, cz = gz + vz * t;
      if (Math.hypot(pil.x - cx, pil.z - cz) < pil.r + 0.25) {
        return false; // Blocked by stone column!
      }
    }
    return true;
  }

  updateGuardian(dt) {
    const g = this.guardian;
    if (!g.alive) return;
    if(this.chapter && !this.chapter.boss)return;
    g.ringAngle += dt * (1.2 + g.phase * 0.55);

    // Shield drops ONLY when allied creeps push within 22m of the Guardian steps!
    const nearbyAllies = this.creeps.filter(c => c.team === 1 && c.hp > 0 && Math.hypot(c.x - g.x, c.z - g.z) < 22.5);
    const wasShielded = g.shielded;
    g.shielded = !!this.objective || (nearbyAllies.length === 0 && !g.forceUnshielded);
    if (wasShielded && !g.shielded) {
      this.addFloatingText(g.x, g.y + 4.8, g.z - 2, 'ПЕЧАТЬ СЧЁТЧИКА СНЯТА!', '#5ef298', 1.4);
      this.spawnBurstParticles(g.x, g.y + 3.0, g.z, [0.35, 0.92, 1.0], 28, 10.0, 0.28);
      if (this.lore && g.phase === 1) {
        this.pushNarrative('СЧЁТЧИК · ФАЗА I', this.lore.boss.phases[0].quote, '#ff9f4d', 4.8);
      }
    }

    // Phase 2 & 3 electrical grid arcs around the arena
    if (g.phase >= 2 && !g.shielded) {
      g.auditTimer -= dt;
      if (g.auditTimer <= 0) {
        g.auditTimer = g.phase === 3 ? 1.55 : 2.8;
        const ax = (Math.random() - 0.5) * 14;
        const az = g.z - 5 - Math.random() * 14;
        this.addJaggedLightning([g.x, g.y + 4.2, g.z - 0.6], [ax, 0.3, az], g.phase === 3 ? [1.0, 0.35, 0.22] : [1.0, 0.78, 0.28], 0.34);
        this.spawnBurstParticles(ax, 0.4, az, [1.0, 0.62, 0.24], 10, 5.5, 0.18);
      }
    }

    // Laser targeting: attacks nearest allied creep or exposed player within 25m
    const p = this.player;
    const distPlayer = Math.hypot(p.x - g.x, p.z - g.z);
    g.laserTarget = null;

    if (distPlayer < 25.0 && this.hasLineOfSightToPlayer(g.x, g.z)) {
      g.laserTarget = { isPlayer: true, pos: [p.x, p.y + 1.25, p.z] };
      const phaseMult = 1 + (g.phase - 1) * 0.16;
      const rawDmg = (g.shielded ? 155 : 95) * phaseMult * (1 - p.armor) * dt;
      const absorbed = Math.min(p.ward, rawDmg);
      p.ward -= absorbed;
      p.hp = Math.max(85, p.hp - (rawDmg - absorbed));
    } else if (nearbyAllies.length > 0) {
      const targetCreep = nearbyAllies[0];
      g.laserTarget = { isPlayer: false, pos: [targetCreep.x, targetCreep.y + 1.2, targetCreep.z] };
      this.damageCreep(targetCreep, 52 * dt, false);
    }
  }

  updateSoulOrbs(dt) {
    for (const orb of this.soulOrbs) {
      if (!orb.alive) continue;
      orb.age += dt;
      orb.x += orb.vx * dt + Math.sin(this.time * 3.5 + orb.id) * 0.25 * dt;
      orb.y += orb.vy * dt;
      orb.z += orb.vz * dt;
      orb.vy = Math.max(0.45, orb.vy - 0.25 * dt);
      if (orb.age >= orb.maxAge) {
        if (orb.side === 1) this.secureSoulOrb(orb,true);
        else {
          if (orb.side === -1) { this.progress.train(-1,15); this.chargeBell(-1); }
          orb.alive=false;
        }
      }
    }
    this.soulOrbs = this.soulOrbs.filter(o => o.alive);
  }

  updateStormsAndEffects(dt) {
    // Cobb's Rolling Saltwater Tidal Waves (Q — "ПРИЛИВ ДОЛГА")
    if (this.tidalWaves && this.tidalWaves.length > 0) {
      for (const w of this.tidalWaves) {
        w.age += dt;
        w.x += w.dx * w.speed * dt;
        w.z += w.dz * w.speed * dt;
        if (Math.random() < 0.75) {
          const rx = -w.dz, rz = w.dx;
          const off = (Math.random() - 0.5) * w.width;
          this.spawnBurstParticles(w.x + rx * off, 0.65, w.z + rz * off, [0.35, 0.92, 1.0], 2, 3.6, 0.18, 'water');
        }
        if (this.aftermath) this.aftermath.triggerBlast(w.x, w.z, 3.4, 30);
        for (const c of this.creeps) {
          if (c.team !== -1 || c.hp <= 0 || w.hitIds.has(c.id)) continue;
          if (Math.hypot(c.x - w.x, c.z - w.z) <= w.width * 0.62) {
            w.hitIds.add(c.id);
            this.damageCreep(c, w.dmg, true, '🌊 ');
            c.slowTimer = Math.max(c.slowTimer || 0, w.slowDur || 2.5);
            c.x = Math.max(-10.5, Math.min(10.5, c.x + w.dx * 3.8));
            c.z = Math.max(-72, Math.min(72, c.z + w.dz * 3.8));
            this.spawnBurstParticles(c.x, c.y + 1.2, c.z, [0.3, 0.9, 1.0], 12, 6.0, 0.22, 'water');
          }
        }
        if (!w.hitGuardian && this.guardian.alive && Math.hypot(this.guardian.x - w.x, this.guardian.z - w.z) <= w.width * 0.75) {
          w.hitGuardian = true;
          this.damageGuardian(w.dmg * 1.15);
        }
      }
      this.tidalWaves = this.tidalWaves.filter(w => w.age < w.maxAge);
    }

    for (const st of this.storms) {
      st.age += dt;
      st.strikeTimer -= dt;
      const p = this.player;

      if (st.kind === 'cobb_abyss') {
        // Continuous whirlpool pull toward center of the Abyss!
        for (const c of this.creeps) {
          if (c.team !== -1 || c.hp <= 0) continue;
          const dx = st.x - c.x, dz = st.z - c.z;
          const dist = Math.hypot(dx, dz);
          if (dist < st.radius && dist > 1.0) {
            c.x += (dx / dist) * 4.2 * dt;
            c.z += (dz / dist) * 4.2 * dt;
            c.slowTimer = Math.max(c.slowTimer || 0, 0.5);
          }
        }
      } else if (st.kind === 'sulfur_anesthesia') {
        // Continuous heavy slow inside Anesthesia dome!
        for (const c of this.creeps) {
          if (c.team === -1 && c.hp > 0 && Math.hypot(c.x - st.x, c.z - st.z) <= st.radius) {
            c.slowTimer = Math.max(c.slowTimer || 0, 0.6);
          }
        }
      }

      if (st.strikeTimer <= 0) {
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * st.radius * 0.85;
        const sx = st.x + Math.cos(ang) * rad;
        const sz = st.z + Math.sin(ang) * rad;

        if (st.kind === 'sulfur_anesthesia') {
          // SISTER SULFUR R — "АНЕСТЕЗИЯ": Rising lavender/emerald mist motes, drains enemies & heals player + allied creeps
          st.strikeTimer = 0.40 * (st.rateMult || 1.0);
          if (this.abilityVfx?.onStormPulse) this.abilityVfx.onStormPulse(st, sx, sz);
          else this.spawnBurstParticles(sx, 0.4, sz, [0.52, 0.96, 0.82], 7, 3.2, 0.22);
          if (Math.hypot(p.x - st.x, p.z - st.z) <= st.radius) {
            p.hp = Math.min(p.maxHp, p.hp + 26 * p.spiritMult);
          }
          const tickDmg = 28 * p.spiritMult;
          for (const c of this.creeps) {
            if (c.hp <= 0 || Math.hypot(c.x - st.x, c.z - st.z) > st.radius) continue;
            if (c.team === 1) {
              c.hp = Math.min(c.maxHp, c.hp + 24 * p.spiritMult);
            } else {
              this.damageCreep(c, tickDmg, true, '💤');
            }
          }
          if (this.guardian.alive && Math.hypot(this.guardian.x - st.x, this.guardian.z - st.z) <= st.radius + 3.0) {
            this.damageGuardian(tickDmg * 1.25);
          }
        } else if (st.kind === 'cobb_abyss') {
          // COBB R — "ПОХОРОНЫ НА ПИРСЕ": Erupting dark-teal sea-chain geysers from the abyssal pool!
          st.strikeTimer = 0.32 * (st.rateMult || 1.0);
          if (this.abilityVfx?.onStormPulse) {
            this.abilityVfx.onStormPulse(st, sx, sz);
          } else {
            this.addJaggedLightning([sx, 0.1, sz], [sx + (Math.random() - 0.5) * 1.4, 7.5, sz + (Math.random() - 0.5) * 1.4], [0.22, 0.82, 1.0], 0.28);
            this.spawnBurstParticles(sx, 0.4, sz, [0.25, 0.88, 1.0], 10, 6.8, 0.24);
          }
          if (this.aftermath) this.aftermath.triggerBlast(sx, sz, 3.5, 36);
          const tickDmg = 38 * p.spiritMult;
          for (const c of this.creeps) {
            if (c.team === -1 && c.hp > 0 && Math.hypot(c.x - st.x, c.z - st.z) <= st.radius) {
              this.damageCreep(c, tickDmg, true, '⚓');
            }
          }
          if (this.guardian.alive && Math.hypot(this.guardian.x - st.x, this.guardian.z - st.z) <= st.radius + 3.0) {
            this.damageGuardian(tickDmg * 1.35);
          }
        } else {
          // MAESTRO NOIR R — "ТРИУМФАЛЬНЫЙ МАРШ": Golden-violet brass sky bolts + speed boost inside
          st.strikeTimer = 0.26 * (st.rateMult || 1.0);
          if (this.abilityVfx?.onStormPulse) {
            this.abilityVfx.onStormPulse(st, sx, sz);
          } else {
            this.addJaggedLightning([sx, 12.5, sz], [sx, 0.2, sz], [0.95, 0.68, 1.0], 0.24);
            this.spawnBurstParticles(sx, 0.3, sz, [1.0, 0.78, 0.34], 8, 6.0, 0.2);
          }
          if (this.aftermath) {
            if (!st.fractured) this.aftermath.addLightningChar(sx, sz, 1.55);
            this.aftermath.triggerBlast(sx, sz, 3.4, 34);
          }
          const tickDmg = 34 * p.spiritMult;
          for (const c of this.creeps) {
            if (c.team === -1 && c.hp > 0 && Math.hypot(c.x - st.x, c.z - st.z) <= st.radius) {
              this.damageCreep(c, tickDmg, true, '⚡');
            }
          }
          if (this.guardian.alive && Math.hypot(this.guardian.x - st.x, this.guardian.z - st.z) <= st.radius + 3.0) {
            this.damageGuardian(tickDmg * 1.35);
          }
        }
      }
    }
    this.storms = this.storms.filter(s => s.age < s.maxAge);

    for (const b of this.bullets) b.age += dt;
    this.bullets = this.bullets.filter(b => b.age < b.maxAge);

    for (const l of this.lightningBolts) l.age += dt;
    this.lightningBolts = this.lightningBolts.filter(l => l.age < l.maxAge);

    for (const a of this.afterimages) a.age += dt;
    this.afterimages = this.afterimages.filter(a => a.age < a.maxAge);

    for (const pt of this.particles) {
      pt.age += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.vy -= 9.5 * dt;
    }
    this.particles = this.particles.filter(pt => pt.age < pt.maxAge);

    for (const ft of this.floatingTexts) {
      ft.age += dt;
      ft.y += 1.15 * dt;
    }
    this.floatingTexts = this.floatingTexts.filter(ft => ft.age < ft.maxAge);
  }

  getCameraPose() {
    if (this.cameraOverride) return this.cameraOverride;
    if (this.menuMode) {
      // Cinematic front-3/4 showcase framing the hero, gently orbiting; hero stays off-center
      // (right of frame) so left/rail UI never covers the model.
      const p = this.player;
      const mc = this.menuCam || (this.menuCam = { yaw: 0.62, yawTarget: 0.62, distance: 4.6, height: 1.42, drift: 0 });
      const eyeY = p.y + mc.height + Math.sin(this.time * 0.9) * 0.05;
      const eye = [
        p.x - Math.sin(mc.yaw) * mc.distance,
        eyeY,
        p.z - Math.cos(mc.yaw) * mc.distance,
      ];
      // Aim slightly right/down-center so the hero sits in the right half of frame.
      const target = [
        p.x + Math.sin(mc.yaw + Math.PI) * 0.55,
        p.y + 1.02,
        p.z + Math.cos(mc.yaw + Math.PI) * 0.55,
      ];
      return { eye, target };
    }
    const p = this.player;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw); // Right vector when facing +Z (yaw=0): rx=+1? Wait: facing +Z -> right is -X!
    // Let's verify right-hand coordinate system (Y up, looking towards [sin(yaw), 0, cos(yaw)]):
    // forward = (sin y, 0, cos y), up = (0, 1, 0) -> right = forward x up = (-cos y, 0, sin y)!
    const rightX = -Math.cos(p.yaw);
    const rightZ = Math.sin(p.yaw);

    const crouch = p.slideTimer > 0 ? -0.55 : 0;
    const abSt = this.visuals?.getAbilityState ? this.visuals.getAbilityState(0.25) : null;
    const abPullback = abSt ? (abSt.camBoost || 0) * 0.72 : 0;
    const zipBack = (p._roofZip ? 4.35 : p.onZipline ? 5.2 : 3.85) + abPullback;
    const shoulder = p._roofZip ? 0.85 : p.onZipline ? 1.55 : 1.08;
    const minEye = Math.abs(p.x)>30 ? p.y+.65 : .75;
    const camY = p._roofZip ? (p.y + 2.95) : p.onZipline ? (p.y + 1.45) : Math.max(minEye, p.y + 2.18 + crouch + abPullback * 0.18 - Math.sin(p.pitch) * 1.4);

    const eye = [
      p.x + rightX * shoulder - fx * zipBack,
      camY,
      p.z + rightZ * shoulder - fz * zipBack,
    ];
    const target = [
      p.x + rightX * (shoulder * 0.45) + fx * 18.0,
      p.y + 1.65 + crouch + Math.sin(p.pitch) * 16.0,
      p.z + rightZ * (shoulder * 0.45) + fz * 18.0,
    ];
    // Orbit a shoulder pivot so steep shots clear the roof edge under the crosshair.
    if(p.y>12 && p.pitch<0){
      const blend=Math.min(1,(p.y-12)/7,-p.pitch*3);
      const dir=[fx*Math.cos(p.pitch),Math.sin(p.pitch),fz*Math.cos(p.pitch)];
      const pivot=[p.x+rightX*.85,p.y+1.67+crouch,p.z+rightZ*.85];
      for(let i=0;i<3;i++){
        eye[i]+=blend*(pivot[i]-dir[i]*zipBack-eye[i]);
        target[i]+=blend*(pivot[i]+dir[i]*18-target[i]);
      }
    }
    window.CAVisuals?.Avenue?.clipCamera(p,eye);
    window.CAVisuals?.Rooftops?.clipCamera(p,eye,this.buildings);
    return { eye, target };
  }

  render() {
    const r = this.renderer;
    const rawCam = this.getCameraPose();
    const clampedCam = this.cover ? this.cover.clampCamera(rawCam) : rawCam;
    const cam = this.combatFeel ? this.combatFeel.applyCameraShake(clampedCam) : clampedCam;
    r.camPos = cam.eye;
    r.camTarget = cam.target;

    // Collect dynamic point lights
    r.clearLights();
    const muzzle = this.getMuzzlePos();
    if (this.isMeleeHero()) {
      if ((this.player.meleeEmpower || 0) > 0 || (this.combatFeel && this.combatFeel.meleeSwing > 0)) {
        r.addPointLight(muzzle[0], muzzle[1], muzzle[2], 8.5, 0.25, 0.92, 0.98);
      }
    } else {
      const muzCol = { maestro_noir: [1.0,0.78,0.30], sister_sulfur: [0.35,1.0,0.65], cobb_the_drowning: [0.30,0.92,0.96] }[this.selectedHeroId] || [1.0,0.7,0.25];
      const flashBoost = this._muzzleLight ? 10 * (this._muzzleLight.age / .09) ** 2 : 0;
      r.addPointLight(muzzle[0], muzzle[1], muzzle[2], 9.0 + this.player.recoil * 5.0 + flashBoost, muzCol[0], muzCol[1], muzCol[2]);
    }

    if (this.player.onZipline) {
      r.addPointLight(this.player.x, this.player.y+2.5, this.player.z, 9, .48, 1, .08);
    }
    if (window.CAVisuals?.Cellars?.contains(this.player.x,this.player.z)) {
      const p=this.player;
      r.addPointLight(p.x,p.y+2.9,p.z,8,...(p.x<0?[1,.52,.24]:[.25,.78,.9]));
    }
    const abLight = this.visuals?.getAbilityState ? this.visuals.getAbilityState(0.25) : null;
    if (abLight && abLight.handWorld && abLight.glow > 0.05) {
      const hw = abLight.handWorld, c = abLight.color || [1, 0.72, 0.24];
      r.addPointLight(hw[0], hw[1], hw[2], (abLight.key === 'R' ? 14.0 : 9.5) * abLight.glow, c[0], c[1], c[2]);
    }
    if (this.storms.length > 0) {
      const st = this.storms[0];
      const sc = st.kind === 'sulfur_anesthesia' ? [0.42, 0.96, 0.82]
        : (st.kind === 'cobb_abyss' ? [0.22, 0.78, 1.0] : [0.75, 0.42, 1.0]);
      r.addPointLight(st.x, 2.5, st.z, 22.0, sc[0], sc[1], sc[2]);
    }
    if (this.abilityVfx && this.abilityVfx.addDynamicLights) {
      this.abilityVfx.addDynamicLights(r);
    }
    for (let i = 0; i < Math.min(2, this.soulOrbs.length); i++) {
      const o = this.soulOrbs[i];
      r.addPointLight(o.x, o.y, o.z, 11.0, 1.0, 0.62, 0.18);
    }
    if (this.guardian.alive) {
      const bossCol = this.guardian.phase === 3 ? [1.0, 0.24, 0.16] : [1.0, 0.42, 0.22];
      r.addPointLight(this.guardian.x, this.guardian.y + 3.5, this.guardian.z - 1.5, 24.0, bossCol[0], bossCol[1], bossCol[2]);
    }
    // Nearest 2 Eternal Streetlamps cast real warm amber pools onto the wet street
    const lampDim = this.lanternDimTimer > 0 ? (0.35 + 0.35 * Math.abs(Math.sin(this.time * 18))) : 1.0;
    const nearLamps = this.streetLamps
      .filter(sl => !sl.broken)
      .sort((a, b) => Math.hypot(a.x - this.player.x, a.z - this.player.z) - Math.hypot(b.x - this.player.x, b.z - this.player.z));
    for (let i = 0; i < Math.min(2, nearLamps.length); i++) {
      const sl = nearLamps[i];
      const flk = (sl.flickerTimer > 0) ? (Math.sin(this.time * 52 + sl.z) > 0 ? 0.95 : 0.12) : 1.0;
      r.addPointLight(sl.x * 0.92, 4.9, sl.z, 17.5, 1.0 * lampDim * flk, 0.72 * lampDim * flk, 0.34 * lampDim * flk);
    }
    if (this.destruction) this.destruction.addDynamicLights(r);
    if (this.combatWorld) this.combatWorld.injectLights(r);

    if (this.aftermath) this.aftermath.injectLights(r);
    if (this.interiors) this.interiors.injectLights(r);
    window.CAVisuals?.Lifts?.injectLights(r);
    if (this.atmosphere) this.atmosphere.injectLights(r);
    if (this.livingCity) this.livingCity.injectLights(r);

    this.postProcess?.beginScene(); // The shadow pass restores this framebuffer.
    r.beginFrame(this.time, this);
    r.drawSkyDome();
    this.renderWorld3D(r);
    if (this.interiors) this.interiors.render(r);
    if (!this.directorActive && !this.menuMode) this.renderOutposts(r);
    const coverCrouch = (this.player.coverBlend || 0) * (1 - (this.player.peekBlend || 0)) * 0.34;
    this.renderHero3D(r, this.player.x, this.player.y + this.road.height(this.player.x,this.player.z)*Math.min(1,Math.max(0,1-this.player.y)) - coverCrouch, this.player.z, this.player.yaw, 1.0);
    if (this.afterimages.length > 0) {
      const gl = r.gl;
      const hd = this.getHeroData();
      const ac = hd ? hd.accentColor : [0.95, 0.75, 0.42];
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      for (const ai of this.afterimages) {
        const t = ai.age / ai.maxAge;
        const inv = Math.max(0, 1 - t);
        const alpha = inv * inv * 0.24;
        const len = 0.95 * (0.4 + 0.6 * inv);
        const rx = -(ai.dz || 0), rz = (ai.dx || 1);
        // 2 fine, understated aerodynamic wind-shear threads (shoulder + hip; no bulky cones/rings)
        const heights = [1.42, 0.88];
        const offsets = [-0.24, 0.24];
        for (let k = 0; k < 2; k++) {
          const sx = ai.x + rx * offsets[k], sz = ai.z + rz * offsets[k];
          const p1 = [sx, ai.y + heights[k], sz];
          const p2 = [sx - (ai.dx || 0) * len, ai.y + heights[k] - 0.04, sz - (ai.dz || 0) * len];
          r.drawBeam(p1, p2, 0.018 * inv, [0.78 + ac[0] * 0.22, 0.84 + ac[1] * 0.16, 0.90 + ac[2] * 0.10, alpha], 4);
        }
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
    }
    if (!this.menuMode) {
      this.renderCreeps3D(r);
      if (!window.CityArt?.guardian?.(r, this)) this.renderGuardian3D(r);
    }
    if (this.road.flooded) {
      r.drawTRS('rainBasin',[0,.006,0],0,[24,1,18],[1,1,1,1],14);
      if (this.visuals?.ready && r.runoffFlow>0 && Math.abs(r.camPos[2])<46) {
        const flow=r.runoffFlow;
        r.drawTRS('runoff',[-9.53,1.4,0],0,[1.12*flow,1,Math.sqrt(flow)],[1,1,1,1],15);
        if (Math.abs(r.camPos[2])<16) {
          for(let j=0;j<Math.ceil(12*flow);j++){
            const t=(this.time*2.6+j*.618)%1, a=j*2.4, size=.014+.034*(1-t)*flow;
            r.drawTRS('sphere',[-9.53+1.12*flow+t*(.24+.32*Math.cos(a)),
              .02+flow*t*(1-t)*(.56+.48*Math.sin(j*4)),.43*t*Math.sin(a)],0,
              [size,size*1.55,size],[.58,.85,.94,.67*(1-t)],4);
          }
        }
      }
    }
    this.renderEffects3D(r);
    if (this.aftermath) this.aftermath.render(r);
    if (this.wetReflections) this.wetReflections.render(r, this);
    if (this.landmarks) this.landmarks.render(r);
    if (this.destruction) this.destruction.render(r);
    if (this.combatWorld) this.combatWorld.render(r);
    if (this.combatFeel) this.combatFeel.render3D(r);
    if (this.combatVfx) this.combatVfx.render(r, this.footTrails && !this.footTrails.failed && !this.menuMode && this._muzzleLight ? this.getMuzzlePos() : null);
    if (!this.menuMode) this.eliteEffects?.render(r);
    if (!this.menuMode) this.footTrails?.render(r,this.time,this);
    if (this.atmosphere && !window.CAVisuals?.Cellars?.contains(this.player.x,this.player.z)) this.atmosphere.render(r);
    if (this.postProcess) this.postProcess.render(this.time);
    if (!this.menuMode) this.renderHud2D();
  }

  renderOutposts(r) {
    const gold = [1, 0.71, 0.21], mint = [0.19, 0.93, 0.76];
    for (const [i, site] of this.outposts.entries()) {
      if (Math.abs(site.z - this.player.z) > 85) continue;
      const active = site === this.objective;
      const contested = active && this.occupation(site).enemies > 0;
      const color = contested ? [1, 0.28, 0.18] : active ? gold : i < this.front ? mint : [0.33, 0.35, 0.49];
      // Flat segmented boundary keeps projectiles and navigation unobstructed.
      const n = active ? 32 : 16;
      for (let j = 0; j < n; j++) {
        const a = j * Math.PI * 2 / n;
        const pos = [site.x + Math.sin(a)*site.radius, 0.055, site.z + Math.cos(a)*site.radius];
        r.drawTRS('box', pos, a, [site.radius * 5 / n, 0.055, 0.16],
          active && j < Math.floor(n*site.held/site.duration) ? mint : color, 4);
      }
      if (!active) continue;
      const y = 3.9 + 0.18 * Math.sin(this.time * 2.5);
      for (const side of [-1, 1]) {
        r.drawTRS('box', [site.x, y + side*0.17, site.z], this.time, [0.64,0.64,0.64], color, 4, 0, Math.PI/4);
      }
    }
  }

  drawPier(r,x,z) {
    const ring=(y,w,h,col,mat=3)=>r.drawTRS('cylinder',[x,y,z],0,[w,h,w],col,mat);
    const brass=[.56,.35,.13];
    ring(5,.72,10,[.16,.19,.22]);
    ring(.43,1.18,.86,[.23,.23,.26]);
    ring(.91,1.03,.12,brass);
    ring(8.86,1.05,.2,brass);
    ring(9.27,1.48,.65,[.25,.25,.28]);
    ring(8.61,.81,.11,[1,.65,.25],4);
    for(let i=1;i<=5;i++){
      const a=i*.26;
      r.drawTRS('cylinder',[x-Math.sign(x)*3*(1-Math.cos(a)),6.9+3*Math.sin(a),z],0,
        [.34,.95,.34],brass,0,0,Math.sign(x)*a);
    }
  }

  renderWorld3D(r) {
    // Occult Moon + Soft Lunar Halo & Distant 1949 Art-Deco NY Skyline with Spires
    r.drawTRS('sphere', [-28, 52, 145], 0, [15, 15, 15], [1.0, 0.88, 0.62], 4);
    r.drawTRS('sphere', [-28, 52, 146], 0, [24, 24, 24], [1.0, 0.76, 0.44, 0.14], 4);
    // Phase: Living Night Skyline — layered storm clouds, moon halo fade, brass airship.
    // Drawn after the static moon/backdrop so clouds occlude the halo; the airship is depth-tested
    // against the skyline geometry drawn below it (rooftop occlusion).
    this.nightSky?.render(r, this);
    if (this.visuals?.ready) this.visuals.drawBackdrop(r);
    else for (let i = -4; i <= 4; i++) {
      const h = 44 + Math.abs(i * 11) % 28;
      const sx = i * 16;
      const sz = 132 + (i % 2) * 10;
      r.drawTRS('box', [sx, h * 0.5, sz], 0, [11.5, h, 11.5], [0.09, 0.085, 0.15], 0);
      // Art-Deco stepped crown & spire on tall skyscrapers
      if (i % 2 === 0) {
        r.drawTRS('box', [sx, h + 3.5, sz], 0, [7.2, 7.0, 7.2], [0.11, 0.10, 0.17], 0);
        r.drawTRS('cone', [sx, h + 13.5, sz], 0, [3.2, 13.5, 3.2], [0.16, 0.14, 0.20], 7);
        const beacon = 0.55 + 0.45 * Math.sin(this.time * 2.8 + i);
        r.drawTRS('sphere', [sx, h + 20.4, sz], 0, [1.1, 1.1, 1.1], [1.0 * beacon, 0.24 * beacon, 0.18 * beacon], 4);
      }
    }

    // Cobblestone Avenue & Raised Sidewalks
    if (!this.road.draw(r,this.time)) r.drawTRS('box', [0, -0.25, 0], 0, [24.0, 0.5, 210], [0.16, 0.16, 0.20], 2);
    for (const side of [-1,1]) {
      let start = -105;
      for (const c of window.CAVisuals?.Avenue?.openings || []) {
        if (c.side !== side) continue;
        const end = c.z - 5.35;
        r.drawTRS('box', [side*13.1,.15,(start+end)/2],0,[2.4,.35,end-start],[.22,.21,.25],3);
        start = c.z + 5.35;
      }
      r.drawTRS('box',[side*13.1,.15,(start+105)/2],0,[2.4,.35,105-start],[.22,.21,.25],3);
    }

    // Allied Sanctuary Platform (z = -82) & Enemy Meter Steps (z = +72..80)
    r.drawTRS('cylinder', [0, 0.18, -82], 0, [11, 0.36, 11], [0.18, 0.42, 0.40], 3);
    r.drawTRS('cylinder', [0, 0.25, -82], 0, [7.5, 0.4, 7.5], [0.25, 0.88, 0.78, 0.45], 4);
    r.drawTRS('torus', [0, 0.45, -82], this.time * 0.4, [10.8, 1.6, 10.8], [0.85, 0.65, 0.25], 7);

    for (let step = 0; step < 4; step++) {
      r.drawTRS('box', [0, 0.25 + step * 0.42, 78 + step * 2.6], 0, [18 - step * 1.4, 0.45, 8], [0.28, 0.24, 0.26], 3);
    }

    // Contact Shadows under Stone Cover Pillars
    for (const pil of this.pillars) {
      r.drawShadow(pil.x, pil.z, pil.r * 1.65, 0.48);
    }

    // Opaque architecture must never inherit additive blending from sky lights.
    r.gl.blendFunc(r.gl.SRC_ALPHA, r.gl.ONE_MINUS_SRC_ALPHA);
    if (this.lod) {
      this.lod.update(r.camPos, r.vpMat);
      this.lod.draw(r);
    } else {
      this.visuals?.drawStaticNoLOD(r);
      // 1940s NY Brick Tenements
      for (const b of (this.visuals?.ready ? [] : this.buildings)) {
        r.drawTRS('box', [b.x, b.y, b.z], 0, [b.w, b.h, b.d], b.col, 1);
        // Stone cornice trim
        r.drawTRS('box', [b.x, b.h + 0.25, b.z], 0, [b.w + 0.5, 0.5, b.d + 0.4], [0.22, 0.20, 0.22], 3);
        if (b.roofTower) {
          r.drawTRS('cylinder', [b.x - b.side * 1.8, b.h + 2.2, b.z], 0, [2.2, 2.8, 2.2], [0.24, 0.16, 0.13], 0);
        }
      }

      // Neon Sign Boards
      for (const ns of (this.visuals?.ready ? [] : this.neonSigns)) {
        r.drawTRS('box', [ns.x, ns.y, ns.z], 0, [0.45, 1.45, 5.4], [0.08, 0.08, 0.12], 0);
        r.drawTRS('box', [ns.x - ns.side * 0.26, ns.y, ns.z], 0, [0.14, 1.15, 5.0], ns.col, 4);
      }

      // Stone Cover Pillars
      for (const pil of this.pillars) {
        r.drawTRS('cylinder', [pil.x, pil.h * 0.5, pil.z], 0, [pil.r * 1.85, pil.h, pil.r * 1.85], [0.30, 0.28, 0.31], 3);
        r.drawTRS('cylinder', [pil.x, pil.h + 0.25, pil.z], 0, [pil.r * 2.3, 0.5, pil.r * 2.3], [0.34, 0.31, 0.34], 3);
      }

      // Overhead Transit Gantries & Mid-Lane Stone Arch Bridge
      for (const ar of this.arches) {
        this.drawPier(r,-11.5,ar.z);
        this.drawPier(r,11.5,ar.z);
        r.drawTRS('box', [0, 10.1, ar.z], 0, [24.5, 1.1, ar.isBridge ? 5.2 : 1.4], [0.28, 0.25, 0.29], 3);
        // Hanger strut holding the Sky-Zipline
        r.drawTRS('cylinder', [this.railX(ar.z), 9.35, ar.z], 0, [0.35, 1.4, 0.35], [0.72, 0.55, 0.24], 0);
      }

      // Vintage Streetlamps
      for (const sl of (this.visuals?.ready ? [] : this.streetLamps)) {
        r.drawTRS('cylinder', [sl.x, 2.5, sl.z], 0, [0.22, 5.0, 0.22], [0.14, 0.15, 0.18], 0);
        r.drawTRS('sphere', [sl.x, 5.15, sl.z], 0, [0.68, 0.68, 0.68], [1.0, 0.76, 0.38], 4);
      }
    }

    this.visuals?.drawDynamic(r);
    this.chapter?.world(r);
    if (this.livingCity) this.livingCity.render(r);

    // Volumetric light cones under Eternal Streetlamps (handled in 1 batched pass by AtmosphereManager when active)
    if (!this.atmosphere?.handlesLampCones) {
      const lampAlpha = this.lanternDimTimer > 0 ? 0.06 : 0.14;
      for (const sl of this.streetLamps) {
        if (!sl.broken && Math.abs(sl.z - this.player.z) < 75) {
          r.drawLightCone(sl.x, 2.55, sl.z, 2.75, 4.9, [1.0, 0.74, 0.34], lampAlpha);
        }
      }
    }

    // Floating paper receipts (квитанции) drifting in the noir wind
    if (this.floatingReceipts) {
      for (const rc of this.floatingReceipts) {
        const rx = rc.x + Math.sin(this.time * rc.speed + rc.phase) * 1.4;
        const ry = rc.y + Math.cos(this.time * rc.speed * 0.7 + rc.phase) * 0.65;
        r.drawTRS(
          'box',
          [rx, ry, rc.z],
          this.time * 1.1 + rc.phase,
          [0.36, 0.02, 0.24],
          [0.92, 0.86, 0.72, 0.72],
          0,
          Math.sin(this.time * 1.7 + rc.phase) * 0.45
        );
      }
    }

    this.drawRail(r);
  }

  renderHero3D(r, x, y, z, yaw, scale = 1.0) {
    if (this.visuals?.drawHero(r, x, y, z, yaw)) return;
    const p = this.player;
    const heroData = this.getHeroData();
    const coatCol = heroData ? heroData.coatColor : [0.09, 0.10, 0.16];
    const accCol = heroData ? heroData.accentColor : [0.95, 0.54, 0.16];
    const isCobb = heroData && heroData.id === 'cobb_the_drowning';
    const isMaestro = !heroData || heroData.id === 'maestro_noir';
    const widthScale = isCobb ? 1.18 : 1.0;

    const isSlide = p.slideTimer > 0;
    const isZip = p.onZipline;
    const bob = (!isSlide && !isZip) ? Math.sin(this.time * 11) * 0.05 : 0;
    const baseY = y + (isSlide ? -0.52 : 0) + bob;

    // Ground contact shadow
    r.drawShadow(x, z, isZip ? 0.65 : 0.92 * widthScale, isZip ? 0.28 : 0.56);

    const rightX = -Math.cos(yaw), rightZ = Math.sin(yaw);
    const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);

    // Boots / Legs
    const stride = (!isSlide && !isZip) ? Math.sin(this.time * 11) * 0.22 : 0;
    r.drawTRS('box', [x - rightX * 0.19 + fwdX * stride, y + 0.42, z - rightZ * 0.19 + fwdZ * stride], yaw, [0.24 * widthScale, 0.84, 0.28], [0.11, 0.10, 0.13], 0);
    r.drawTRS('box', [x + rightX * 0.19 - fwdX * stride, y + 0.42, z + rightZ * 0.19 - fwdZ * stride], yaw, [0.24 * widthScale, 0.84, 0.28], [0.11, 0.10, 0.13], 0);

    // Flowing Dark Occult Trenchcoat / Surgical Coat / Tidal Sweater
    const coatFlare = isZip ? -0.22 : (isSlide ? 0.35 : 0.08);
    r.drawTRS('box', [x - fwdX * 0.08, baseY + 0.82, z - fwdZ * 0.08], yaw, [0.76 * widthScale, 0.92, 0.52], coatCol, 0, coatFlare);
    r.drawTRS('box', [x, baseY + 1.32, z], yaw, [0.72 * widthScale, 0.82, 0.44], [coatCol[0] * 1.15, coatCol[1] * 1.15, coatCol[2] * 1.15], 0);
    // Polished Brass Belt / Chain
    r.drawTRS('box', [x, baseY + 1.04, z], yaw, [0.75 * widthScale, 0.10, 0.47], isCobb ? [0.42, 0.36, 0.30] : [0.84, 0.62, 0.22], 7);
    // Glowing Occult Lapel / Monogram Accent
    r.drawTRS('box', [x + fwdX * 0.19, baseY + 1.56, z + fwdZ * 0.19], yaw, [0.36, 0.20, 0.18], accCol, 4);

    // Head + Classic 1940s Wide-Brimmed Fedora Hat
    r.drawTRS('sphere', [x, baseY + 1.86, z], yaw, [0.42, 0.46, 0.42], [0.24, 0.20, 0.22], 0);
    r.drawTRS('cylinder', [x, baseY + 2.02, z], yaw, [0.88, 0.07, 0.88], [0.10, 0.09, 0.14], 0, -0.06);
    r.drawTRS('cylinder', [x, baseY + 2.15, z], yaw, [0.50, 0.26, 0.52], [0.13, 0.12, 0.18], 0, -0.06);
    r.drawTRS('cylinder', [x, baseY + 2.06, z], yaw, [0.52, 0.06, 0.54], accCol, 7, -0.06);

    // Left Arm (Zipline Hook OR Maestro's Brass Trombone Arm)
    if (isZip) {
      const handTop = [x, y+2.5, z];
      const shoulderL = [x - rightX * 0.40, baseY + 1.58, z - rightZ * 0.40];
      r.drawBeam(shoulderL, handTop, 0.15, [0.16, 0.14, 0.22], 0);
      r.drawTRS('cylinder', [x, y+2.55, z], 0, [0.45, 0.55, 0.45], [.48,1,.065], 4, Math.PI * 0.5);
    } else if (isMaestro) {
      r.drawTRS('box', [x - rightX * 0.46, baseY + 1.25, z - rightZ * 0.46], yaw, [0.18, 0.68, 0.20], [0.84, 0.64, 0.22], 7, 0.25);
    } else {
      r.drawTRS('box', [x - rightX * 0.46 * widthScale, baseY + 1.25, z - rightZ * 0.46 * widthScale], yaw, [0.18 * widthScale, 0.66, 0.20], coatCol, 0, 0.25);
    }

    // Right Arm + Flaming Mystic Revolver
    const shoulderR = [x + rightX * 0.42 * widthScale, baseY + 1.50, z + rightZ * 0.42 * widthScale];
    const muzzle = this.getMuzzlePos();
    const gunBack = [
      muzzle[0] - fwdX * (0.36 + p.recoil * 0.12),
      muzzle[1] - 0.04 + p.recoil * 0.08,
      muzzle[2] - fwdZ * (0.36 + p.recoil * 0.12),
    ];
    r.drawBeam(shoulderR, gunBack, 0.16, [0.16, 0.14, 0.22], 0);
    r.drawBeam(gunBack, muzzle, 0.13, [0.76, 0.64, 0.38], 7);
    const flamePulse = 0.22 + Math.sin(this.time * 24) * 0.04 + p.recoil * 0.16;
    r.drawTRS('sphere', muzzle, 0, [flamePulse, flamePulse, flamePulse], [accCol[0], accCol[1], accCol[2], 0.9], 4);
  }

  renderCreeps3D(r) {
    if (this.visuals?.drawCreeps(r, this.creeps)) return;
    for (const c of this.creeps) {
      const isAlly = c.team === 1;
      const bodyCol = isAlly ? [0.20, 0.34, 0.36] : [0.38, 0.17, 0.16];
      const visorCol = isAlly ? [0.28, 0.96, 0.84] : [1.0, 0.32, 0.20];
      const yaw = isAlly ? 0 : Math.PI;
      const step = Math.sin(c.animPhase) * 0.18;
      if (c.fall) {
        const pitch = -c.fall*1.45;
        for (const [h,size,color] of [[.42,[.42,.8,.24],bodyCol],[1.08,[.68,.82,.44],bodyCol],[1.68,[.44,.42,.44],visorCol]]) {
          const pos = [c.x,c.y+.24*Math.abs(c.fall)+h*Math.cos(pitch),c.z+(h-.85)*c.team*Math.sin(pitch)];
          r.drawTRS('box',pos,yaw,size,color,0,pitch);
        }
        continue;
      }

      r.drawShadow(c.x, c.z, 0.72, 0.46);
      r.drawTRS('box', [c.x - 0.16, c.y + 0.38, c.z + step], yaw, [0.20, 0.75, 0.22], [0.15, 0.15, 0.18], 0);
      r.drawTRS('box', [c.x + 0.16, c.y + 0.38, c.z - step], yaw, [0.20, 0.75, 0.22], [0.15, 0.15, 0.18], 0);
      r.drawTRS('box', [c.x, c.y + 1.08, c.z], yaw, [0.68, 0.82, 0.44], bodyCol, 0);
      r.drawTRS('cylinder', [c.x, c.y + 1.68, c.z], yaw, [0.44, 0.42, 0.44], [0.72, 0.56, 0.28], 7);
      r.drawTRS('sphere', [c.x, c.y + 1.70, c.z + c.team * 0.18], 0, [0.26, 0.18, 0.22], visorCol, 4);

      if (c.burnTimer > 0) {
        const fl = 0.48 + Math.sin(this.time * 22 + c.id) * 0.1;
        r.drawTRS('sphere', [c.x, c.y + 1.3, c.z], 0, [fl, fl * 1.5, fl], [1.0, 0.45, 0.1, 0.55], 4);
      }
    }
  }

  renderGuardian3D(r) {
    const g = this.guardian;
    if (!g.alive) return;

    // Ground contact shadow
    r.drawShadow(g.x, g.z, 3.8, 0.62);

    // Pedestal & Mercury-Column Body ("Счётчик" from lore.json!)
    r.drawTRS('cylinder', [g.x, g.y + 0.85, g.z], 0, [3.5, 2.0, 3.5], [0.22, 0.20, 0.26], 3);
    const mercuryCol = g.phase === 3 ? [0.72, 0.28, 0.24] : [0.58, 0.62, 0.72];
    r.drawTRS('cylinder', [g.x, g.y + 3.25, g.z], g.ringAngle * 0.2, [2.1, 4.4, 2.1], mercuryCol, 7);
    // Art-Deco brass crown spire
    r.drawTRS('cone', [g.x, g.y + 6.1, g.z], 0, [1.8, 1.7, 1.8], [0.88, 0.66, 0.26], 7);

    // 4 Articulated Arms (Blood, Souls, Silence, Time)
    for (let arm = 0; arm < 4; arm++) {
      const side = arm < 2 ? -1 : 1;
      const tier = arm % 2 === 0 ? 3.8 : 2.5;
      const sway = Math.sin(this.time * 2.2 + arm * 1.5) * 0.25;
      const shoulder = [g.x + side * 1.15, g.y + tier, g.z - 0.1];
      const hand = [g.x + side * (2.65 + sway * 0.4), g.y + tier + 0.4 + sway, g.z - 1.35];
      r.drawBeam(shoulder, hand, 0.26, [0.78, 0.58, 0.24], 7);
      r.drawTRS('sphere', hand, 0, [0.46, 0.46, 0.46], g.phase === 3 ? [1.0, 0.35, 0.2] : [1.0, 0.78, 0.32], 4);
    }

    // Dual Intersecting Brass Occult Torus Halos
    r.drawTRS('torus', [g.x, g.y + 3.6, g.z], g.ringAngle, [6.2, 1.5, 6.2], [0.92, 0.68, 0.26], 7, 0.35, 0.2);
    r.drawTRS('torus', [g.x, g.y + 3.6, g.z], -g.ringAngle * 1.3, [5.0, 1.3, 5.0], [0.82, 0.58, 0.22], 7, -0.55, 0.3);

    // Orbiting Glowing Paper Receipts (Квитанции)
    for (let i = 0; i < 6; i++) {
      const ang = g.ringAngle * 0.9 + (i / 6) * Math.PI * 2;
      const rad = 3.2 + (g.phase - 1) * 0.35;
      r.drawTRS(
        'box',
        [g.x + Math.cos(ang) * rad, g.y + 2.6 + Math.sin(this.time * 2.5 + i) * 0.6, g.z + Math.sin(ang) * rad],
        -ang,
        [0.52, 0.72, 0.04],
        [1.0, 0.92, 0.72, 0.88],
        4
      );
    }

    // Blazing Crimson-Gold Audit Eye Core
    const pulse = 1.35 + Math.sin(this.time * (6 + g.phase * 3)) * 0.16;
    const eyePos = [g.x, g.y + 3.65, g.z - 1.15];
    r.drawTRS('sphere', eyePos, 0, [pulse, pulse, pulse], g.phase === 3 ? [1.0, 0.22, 0.14] : [1.0, 0.42, 0.18], 4);

    // Impenetrable Tactical Shield Dome (when no allied creeps nearby!)
    if (g.shielded) {
      r.drawTRS('sphere', [g.x, g.y + 3.0, g.z], this.time * 0.6, [8.8, 8.4, 8.8], [0.26, 0.85, 1.0, 0.24], 4);
    }

    // Continuous Searing Audit Laser Beam!
    if (g.laserTarget) {
      r.drawBeam(eyePos, g.laserTarget.pos, 0.34, [1.0, 0.24, 0.14, 0.85], 4);
      r.drawBeam(eyePos, g.laserTarget.pos, 0.14, [1.0, 0.92, 0.55, 0.98], 4);
    }
  }

  renderEffects3D(r) {
    // Fallback for devices without the sprite shader
    if (!this.footTrails || this.footTrails.failed || this.menuMode)
    for (const orb of this.soulOrbs) {
      const s = 0.82 + Math.sin(this.time * 12 + orb.id) * 0.09;
      r.drawTRS('sphere', [orb.x, orb.y, orb.z], 0, [s, s, s], orb.side===-1 ? [1,.08,.2,.96] :
        orb.gift==='heal' ? [.1,1,.4,.96] : orb.gift==='haste' ? [.7,.15,1,.96] : [1,.58,.14,.95], 4);
      r.drawTRS('sphere', [orb.x, orb.y, orb.z], 0, [s * 0.55, s * 0.55, s * 0.55], [1.0, 0.95, 0.65, 1.0], 4);
    }

    // Glowing Occult Teleport Pad Portal Rings
    if (this.teleportPads) {
      for (const pad of this.teleportPads) {
        const bob = 1.25 + Math.sin(this.time * 3.2 + pad.x) * 0.14;
        const ready = !(this.teleport && this.teleport.cd > 0);
        const col = ready ? [0.26, 0.94, 1.0, 0.62] : [0.52, 0.34, 0.72, 0.28];
        r.drawTRS('torus', [pad.x, bob, pad.z], this.time * 1.8, [1.55, 0.22, 1.55], col, 4);
      }
    }

    if (this.abilityVfx) {
      this.abilityVfx.render(r);
    } else {
      // Fallback primitives if AbilityVFX module is absent
      const p = this.player;
      if (p && p.ward > 0) {
        const pulse = 1.0 + 0.06 * Math.sin(this.time * 10);
        r.drawTRS('torus', [p.x, p.y + 1.15, p.z], this.time * 2.4, [1.55 * pulse, 0.35, 1.55 * pulse], [0.32, 0.96, 0.92, 0.55], 4);
      }
      if (this.tidalWaves) {
        for (const w of this.tidalWaves) {
          const alpha = Math.max(0, 1.0 - w.age / w.maxAge);
          r.drawTRS('sphere', [w.x, 0.55, w.z], w.yaw, [w.width, 1.1, 1.35], [0.16, 0.74, 0.96, 0.72 * alpha], 4);
        }
      }
      for (const st of this.storms) {
        r.drawTRS('cylinder', [st.x, 0.08, st.z], this.time * 2.5, [st.radius * 2, 0.12, st.radius * 2], [0.64, 0.32, 1.0, 0.38], 4);
      }
    }

    // Bullets & Tracers
    for (const b of this.bullets) {
      const alpha = 1.0 - b.age / b.maxAge;
      r.drawBeam(b.p1, b.p2, b.thickness * Math.sqrt(Math.max(0,alpha)), [b.color[0], b.color[1], b.color[2], alpha], 4, 'sphere');
    }

    // Jagged 3D Chain Lightning & Storm Bolts
    for (const bolt of this.lightningBolts) {
      const alpha = 1.0 - bolt.age / bolt.maxAge;
      for (let i = 0; i < bolt.pts.length - 1; i++) {
        r.drawBeam(bolt.pts[i], bolt.pts[i + 1], 0.16, [bolt.color[0], bolt.color[1], bolt.color[2], alpha], 4);
        r.drawBeam(bolt.pts[i], bolt.pts[i + 1], 0.06, [1.0, 0.96, 1.0, alpha], 4);
      }
    }

    // 3D Sparks & Explosion Particles
    for (const pt of this.particles) {
      const s = pt.size * (1.0 - pt.age / pt.maxAge);
      r.drawTRS('sphere', [pt.x, pt.y, pt.z], 0, [s*.62, s, s*.62], pt.color, 4);
    }
  }

  // Complete crisp 2D Canvas HUD (captures 100% cleanly into 1080p MP4!)
  renderHud2D() {
    const ctx = this.ctx;
    const W = this.width, H = this.height;
    const uiScale = Math.min(W / 1920, H / 1080);
    const ox = (W - 1920 * uiScale) / 2, oy = (H - 1080 * uiScale) / 2;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(uiScale, uiScale);

    const r = this.renderer;
    const p = this.player;
    const g = this.guardian;

    // The 3D atlas already contains the lettering. Only plain fallback boards need HUD labels.
    ctx.textAlign = 'center';
    for (const ns of (this.visuals?.ready ? [] : this.neonSigns)) {
      const sp = r.projectToScreen(ns.x - ns.side * 0.35, ns.y, ns.z);
      if (sp && sp.inView && sp.w < 68) {
        const px = (sp.x - ox) / uiScale, py = (sp.y - oy) / uiScale;
        const fs = Math.max(9, Math.min(18, 360 / sp.w));
        ctx.font = `900 ${fs}px "Segoe UI", sans-serif`;
        ctx.fillStyle = `rgb(${Math.round(ns.col[0]*255)}, ${Math.round(ns.col[1]*255)}, ${Math.round(ns.col[2]*255)})`;
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 12;
        ctx.fillText(ns.text, px, py + 4);
        ctx.shadowBlur = 0;
      }
    }

    // 2. Projected Creep Health Bars & Soul Orb Target Rings
    for (const c of this.creeps) {
      const sp = r.projectToScreen(c.x, c.y + 2.15, c.z);
      if (!sp || !sp.inView || sp.w > 75) continue;
      const px = (sp.x - ox) / uiScale, py = (sp.y - oy) / uiScale;
      const bw = Math.max(38, Math.min(76, 850 / sp.w));
      const bh = 7;
      ctx.fillStyle = 'rgba(8, 10, 16, 0.82)';
      ctx.fillRect(px - bw * 0.5 - 1, py - 1, bw + 2, bh + 2);
      ctx.fillStyle = c.team === 1 ? '#3bf0c9' : '#ff543b';
      ctx.fillRect(px - bw * 0.5, py, bw * Math.max(0, c.hp / c.maxHp), bh);
      if (this.bell?.owner === c.team && !this.directorActive && !this.victory) {
        ctx.fillStyle = '#ffdb83';
        ctx.fillRect(px-bw*.5, py+bh+2, bw*this.bell.remaining/this.bell.duration, 2);
      }
      if (c.burnTimer > 0) {
        ctx.font = '800 13px "Segoe UI", sans-serif';
        ctx.fillStyle = '#ff9838';
        ctx.fillText('🔥 ГОРЕНИЕ', px, py - 6);
      }
    }

    for (const orb of this.soulOrbs) {
      const sp = r.projectToScreen(orb.x, orb.y, orb.z);
      if (!sp || !sp.inView) continue;
      const px = (sp.x - ox) / uiScale, py = (sp.y - oy) / uiScale;
      const rad = Math.max(16, Math.min(44, 520 / sp.w));
      ctx.strokeStyle = orb.side===-1?'#ff8088':orb.gift==='heal'?'#78ffb5':orb.gift==='haste'?'#e5afff':'#ffdc84';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, rad, -.56, .56);
      ctx.moveTo(px-rad*Math.cos(.56),py+rad*Math.sin(.56));
      ctx.arc(px, py, rad, Math.PI-.56, Math.PI+.56);
      ctx.stroke();
      ctx.font = '900 13px "Segoe UI", sans-serif';
      if (orb.gift) {
        ctx.fillStyle = orb.gift==='heal' ? '#78ffb5' : '#e5afff';
        ctx.fillText(orb.gift==='heal' ? '+80 ЗДОРОВЬЯ' : '−2 С ПЕРЕЗАРЯДКИ',px,py+rad+17);
      }
      ctx.fillStyle = orb.side===-1 ? '#ff8b89' : '#ffe28a';
      ctx.fillText(orb.side ? (orb.side===-1 ? 'ПЕРЕХВАТ +20' : '+15')+' ОП. · '+orb.value+' ДУШ' : '+'+orb.value,px,py-rad-6);
    }

    // 3. Floating Combat & Soul Texts
    for (const ft of this.floatingTexts) {
      const sp = r.projectToScreen(ft.x, ft.y, ft.z);
      if (!sp || !sp.inView) continue;
      const px = (sp.x - ox) / uiScale, py = (sp.y - oy) / uiScale;
      const alpha = Math.max(0, 1 - ft.age / ft.maxAge);
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(21 * ft.scale)}px "Segoe UI", sans-serif`;
      ctx.fillStyle = '#09090f';
      ctx.fillText(ft.text, px + 2, py + 2);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, px, py);
      ctx.globalAlpha = 1.0;
    }

    // 4. Center Crosshair + Deadlock Ammo Arc + Stamina Pips (hidden when Shop or Outro covers screen)
    if (!this.shopOpen && this.overlayState.outroCardAlpha < 0.5 && !this.cameraOverride) {
      const cx = 960, cy = 540;
      // Crosshair lines
      ctx.strokeStyle = 'rgba(255, 242, 214, 0.92)';
      ctx.lineWidth = 2.2;
      const gap = 8 + p.recoil * 7;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * gap, cy + dy * gap);
        ctx.lineTo(cx + dx * (gap + 10), cy + dy * (gap + 10));
        ctx.stroke();
      }
      // Hitmarker X
      if (this.hitmarkerTimer > 0) {
        ctx.strokeStyle = this.hitmarkerCrit ? '#ffd15c' : '#ffffff';
        ctx.lineWidth = 2.8;
        for (const [sx, sy] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
          ctx.beginPath();
          ctx.moveTo(cx + sx * 6, cy + sy * 6);
          ctx.lineTo(cx + sx * 16, cy + sy * 16);
          ctx.stroke();
        }
      }
      // Ammo Arc right of crosshair
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, -0.75, 0.75);
      ctx.stroke();

      const ammoFrac = p.reloadTimer > 0 ? (1 - p.reloadTimer / p.reloadDuration) : (p.ammo / p.maxAmmo);
      ctx.strokeStyle = p.reloadTimer > 0 ? '#70e4ff' : '#ffa94d';
      ctx.beginPath();
      ctx.arc(cx, cy, 34, -0.75, -0.75 + 1.5 * ammoFrac);
      ctx.stroke();

      // Stamina pips left of crosshair
      for (let i = 0; i < p.maxStamina; i++) {
        const a0 = Math.PI - 0.65 + i * (1.3 / p.maxStamina);
        const a1 = a0 + (1.3 / p.maxStamina) - 0.08;
        ctx.strokeStyle = p.stamina >= i + 1 ? '#ffd666' : 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 34, a0, a1);
        ctx.stroke();
      }

      // Lift, Rooftop & Sky-Zipline prompts
      const liftHint=window.CAVisuals?.Lifts?.prompt(p);
      const roofHint=window.CAVisuals?.Rooftops?.prompt(p);
      if(liftHint)this.drawPill(ctx,960,814,liftHint,'#ffd166');
      else if(roofHint)this.drawPill(ctx,960,814,roofHint,roofHint.startsWith('⚡')?'#b6ff51':'#72f2eb');
      else if (!p.onZipline && this.canGrabRail(p)) {
        this.drawPill(ctx, 960, 814, '⚡ [F] НЕБЕСНЫЙ ЗИПЛАЙН', '#b6ff51');
      } else if (p.onZipline) {
        this.drawPill(ctx, 960, 814, '⚡ ПОЛЁТ ПО ЗИПЛАЙНУ — [SPACE] УДАР СВЕРХУ', '#b6ff51');
      }
    }

    // 5. Top Match Header (Art-Deco Factions & District) & Boss "Счётчик" Bar
    const heroData = this.getHeroData();
    const distData = this.getDistrictData();
    BattleHUD.draw(ctx,this,heroData,distData);
    if(!this.chapter)this.drawBell(ctx);
    ctx.save();
    ctx.translate(0,this.chapter?55:28);
    const site = this.objective;
    if (site) {
      const { present, enemies, allies } = this.occupation(site);
      const distance = Math.ceil(Math.hypot(site.x-p.x, site.z-p.z));
      const behind = (site.x-p.x)*Math.sin(p.yaw) + (site.z-p.z)*Math.cos(p.yaw) < 0;
      const tip = !present ? (p.onZipline && distance <= 6 ? 'Спрыгни в круг' :
        (behind ? 'Развернись' : 'Войди в круг') + ' · ' + distance + ' м') :
        enemies ? 'Очисти круг · врагов ' + enemies : allies ? 'Захват ×1,5' : 'Удерживай круг';
      const tint = enemies && present ? '#ff906b' : '#ffd166';
      const ribbon=ctx.createLinearGradient(592,0,1328,0);
      ribbon.addColorStop(0,'#090e1800');
      ribbon.addColorStop(.12,'#090e18e6');
      ribbon.addColorStop(.88,'#090e18e6');
      ribbon.addColorStop(1,'#090e1800');
      ctx.fillStyle=ribbon;
      ctx.fillRect(592,70,736,56);
      ctx.font = '800 18px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff2d6';
      ctx.fillText(`${this.front+1}/${this.outposts.length}  ·  ${site.name}`, 666, 100);
      ctx.textAlign = 'right';
      ctx.fillStyle = tint;
      ctx.fillText(tip + '  ·  ' + Math.floor(100*site.held/site.duration) + '%', 1254, 100);
      ctx.fillStyle = '#434251';
      ctx.fillRect(666, 114, 588, 9);
      ctx.fillStyle = tint;
      ctx.fillRect(666, 114, 588*site.held/site.duration, 9);
      ctx.fillStyle = '#fff2d6';
      ctx.fillRect(959, 111, 2, 15);
    } else if(!this.chapter || this.chapter.boss) {
      // Boss "Счётчик" Bar with 3-Phase Indicator
      const phaseRom = g.phase === 3 ? 'III' : (g.phase === 2 ? 'II' : 'I');
      const phaseLabel = this.lore ? this.lore.boss.phases[g.phase - 1].name : `ФАЗА ${phaseRom}`;
      this.drawPanel(ctx, 960 - 270, 72, 540, 56, 'rgba(12, 14, 22, 0.90)', g.shielded ? '#5ce1ff' : (g.phase === 3 ? '#ff4a38' : '#e8a84a'));
      ctx.font = '800 13px "Georgia", serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f5e7cf';
      ctx.fillText(`СЧЁТЧИК · ${phaseLabel}`, 960 - 250, 94);
      ctx.textAlign = 'right';
      ctx.fillStyle = g.alive ? (g.shielded ? '#6be8ff' : '#ff9f4d') : '#67e894';
      ctx.fillText(!g.alive ? 'БАЛАНС ОБНУЛЁН' : (g.shielded ? 'ПЕЧАТЬ АКТИВНА' : `${g.hp} / ${g.maxHp} HP`), 960 + 250, 94);

      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(960 - 250, 104, 500, 13);
      ctx.fillStyle = g.shielded ? '#45cbe8' : (g.phase === 3 ? '#ff4433' : '#e87838');
      ctx.fillRect(960 - 250, 104, 500 * (g.hp / g.maxHp), 13);
      // Phase 33% and 66% threshold notches
      ctx.fillStyle = 'rgba(10, 12, 18, 0.85)';
      ctx.fillRect(960 - 250 + 500 * 0.33, 104, 2, 13);
      ctx.fillRect(960 - 250 + 500 * 0.66, 104, 2, 13);

    }
    ctx.restore();

    // 7b. Live Noir Narrative Subtitle Box
    if (this.activeNarrative && !this.shopOpen && !this.victory) {
      const n = this.activeNarrative;
      const fadeIn = Math.min(1, n.age / 0.35);
      const fadeOut = Math.min(1, (n.maxAge - n.age) / 0.5);
      const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
      ctx.save();
      ctx.globalAlpha = alpha;
      const nw = 760, nh = 74;
      const nx = 960 - nw * 0.5, ny = this.chapter?.boss ? 202 : 176;
      this.drawPanel(ctx, nx, ny, nw, nh, 'rgba(10, 12, 20, 0.90)', n.color);
      ctx.textAlign = 'center';
      ctx.font = '800 12px "Georgia", serif';
      ctx.fillStyle = n.color;
      ctx.fillText(n.speaker.toUpperCase(), 960, ny + 25);
      ctx.font = 'italic 17px "Georgia", serif';
      ctx.fillStyle = '#f5ecd8';
      ctx.fillText(n.text, 960, ny + 54, nw-30);
      ctx.restore();
    }

    // 7c. Playable Victory Faction Ending Card (when not in Director mode)
    if (this.victory && !this.directorActive) {
      const fac = this.chapter ? {accent:'#ffcf73',endingTitle:this.chapter.ending[0],endingText:this.chapter.ending[1],name:'Латунный мост'} : heroData && this.lore ? this.lore.factions[heroData.faction] : null;
      ctx.fillStyle = 'rgba(6, 7, 13, 0.72)';
      ctx.fillRect(0, 0, 1920, 1080);
      const cx = 460, cy = 220, cw = 1000, ch = 580;
      this.drawPanel(ctx, cx, cy, cw, ch, 'rgba(13, 15, 24, 0.96)', fac ? fac.accent : '#e8b95b');

      ctx.textAlign = 'center';
      ctx.font = '700 15px "Georgia", serif';
      ctx.fillStyle = '#7ce6d2';
      ctx.fillText(`${distData ? distData.name.toUpperCase() : 'МАНХЭТ'} · 1949`, 960, cy + 56);

      ctx.font = '900 40px "Georgia", serif';
      ctx.fillStyle = fac ? fac.accent : '#ffe29e';
      ctx.fillText(fac ? fac.endingTitle : 'СЧЁТЧИК ПОВЕРЖЕН', 960, cy + 110);

      // Wrap ending story text nicely
      ctx.font = 'italic 20px "Georgia", serif';
      ctx.fillStyle = '#efe5cf';
      const story = fac ? fac.endingText : 'Сделка 1609 года завершена.';
      const words = story.split(' ');
      let line = '', ly = cy + 168;
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > 820) {
          ctx.fillText(line, 960, ly);
          line = w;
          ly += 32;
        } else {
          line = test;
        }
      }
      if (line) ctx.fillText(line, 960, ly);

      const mStr = `${String(Math.floor(this.victoryTime / 60)).padStart(2, '0')}:${String(Math.floor(this.victoryTime % 60)).padStart(2, '0')}`;
      const rows = [
        ['Уровень '+p.level+'   ·   Крипов '+p.creepsKilled+'   ·   Время', mStr],
        ['Подтверждено Душ в воздухе', `${p.orbsSecured} сфер · ${p.totalSoulsEarned} душ`],
        ['Герой и фракция', heroData && fac ? `${heroData.name} (${fac.name})` : 'Маэстро Нуар'],
      ];
      rows.forEach(([k, v], i) => {
        const ry = cy + 310 + i * 54;
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        ctx.fillRect(cx + 90, ry - 30, cw - 180, 42);
        ctx.textAlign = 'left';
        ctx.font = '700 18px "Georgia", serif';
        ctx.fillStyle = '#d8ccb4';
        ctx.fillText(k, cx + 114, ry - 2);
        ctx.textAlign = 'right';
        ctx.font = '900 19px "Georgia", serif';
        ctx.fillStyle = '#f2c15c';
        ctx.fillText(v, cx + cw - 114, ry - 2);
      });

      this.drawPill(ctx, 960, cy + 515, this.chapter?'[ENTER] ПРОЙТИ ГЛАВУ ЗАНОВО':'[ENTER] НОВЫЙ КОНТРАКТ', '#e8b95b');
    }

    if (!this.directorActive && !this.shopOpen && !this.victory) {
      this.progress.draw(ctx);
      if (p.ward > 0) this.drawPill(ctx, 960, 773, `ЩИТ ${Math.ceil(p.ward)} · ${p.wardTime.toFixed(1)} с`, '#63ffe1');
      if (this.teleport && this.teleport.active) {
        const pct = Math.min(1, this.teleport.timer / this.teleport.duration);
        const rem = Math.max(0, this.teleport.duration - this.teleport.timer).toFixed(1);
        this.drawPill(ctx, 960, 725, `✦ ТЕЛЕПОРТ → ${this.teleport.destLabel} · ${rem} с`, '#63ffe1');
        ctx.fillStyle = 'rgba(10, 14, 24, 0.78)';
        ctx.fillRect(820, 746, 280, 8);
        ctx.fillStyle = '#4ef2ff';
        ctx.fillRect(820, 746, 280 * pct, 8);
      } else {
        const nearPad = this.getNearestTeleportPad();
        if (nearPad) {
          const msg = this.teleport.cd > 0
            ? `⏳ ПОРТАЛ (${this.teleport.cd.toFixed(1)} с)`
            : `[Z] ПОРТАЛ → ${nearPad.destLabel}`;
          this.drawPill(ctx, 960, 725, msg, '#4ef2ff');
        } else if (this.inBaseSanctuary) {
          this.drawPill(ctx, 960, 725, '✦ ЗОЛОТАЯ БАЗА · ВОССТАНОВЛЕНИЕ', '#6ef7b2');
        }
      }
    }
    // 8. Curiosity Shop Modal (3 Color Branches!)
    if (this.shopOpen) {
      if (this.progress.open) this.progress.draw(ctx);
      else this.renderShop2D(ctx);
    }

    // 9. Director Chapter Lower-Third / Code Inspector / WebAudio Scope / Outro Card
    this.renderDirectorOverlays2D(ctx);
    if (this.combatFeel && !this.shopOpen) this.combatFeel.renderHudOverlay(ctx);
    if (this.combatFeel && !this.shopOpen && this.combatFeel.renderHudBadges) this.combatFeel.renderHudBadges(ctx, this);
    if (this.cover) this.cover.renderHudPrompt(ctx);
    if (window.CAVisuals?.EliteHUD && !this.directorActive) {
      this._uiScale = Math.min(this.width / 1920, this.height / 1080) || 1;
      window.CAVisuals.EliteHUD.draw(ctx, this, this.getCameraPose());
    }

    this.chapter?.hud(ctx,ox,oy,uiScale);
    this.livingCity?.drawHUD(ctx,ox,oy,uiScale);
    ctx.restore();
  }

  renderShop2D(ctx) {
    if (this.talentTree) {
      this.talentTree.render(ctx);
      return;
    }
    ctx.fillStyle = 'rgba(5, 6, 12, 0.62)';
    ctx.fillRect(0, 0, 1920, 1080);

    const sx = 430, sy = 195, sw = 1060, sh = 650;
    this.drawPanel(ctx, sx, sy, sw, sh, 'rgba(16, 16, 26, 0.97)', '#e3b04b');

    ctx.textAlign = 'left';
    ctx.font = '900 26px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffe3a8';
    ctx.fillText('ЛАВКА АРТЕФАКТОВ (CURIOSITY SHOP)', sx + 34, sy + 50);

    ctx.textAlign = 'right';
    ctx.font = '900 24px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffb84d';
    ctx.fillText(`ДОСТУПНО: 🔮 ${this.player.souls} ДУШ`, sx + sw - 34, sy + 50);

    const branches = [
      { key: 'weapon', title: '🟧 ОРУЖИЕ (WEAPON)', col: '#ff8e3c' },
      { key: 'vitality', title: '🟩 ЖИВУЧЕСТЬ (VITALITY)', col: '#42e384' },
      { key: 'spirit', title: '🟪 МИСТИКА (SPIRIT)', col: '#b875ff' },
    ];

    this.shopHitboxes = [];
    branches.forEach((br, colIdx) => {
      const bx = sx + 32 + colIdx * 338;
      const by = sy + 82;
      const bw = 318, bh = 532;
      this.drawPanel(ctx, bx, by, bw, bh, 'rgba(255, 255, 255, 0.03)', br.col);

      ctx.textAlign = 'left';
      ctx.font = '900 16px "Segoe UI", sans-serif';
      ctx.fillStyle = br.col;
      ctx.fillText(br.title, bx + 18, by + 34);

      const items = this.shopCatalog.filter(it => it.branch === br.key);
      items.forEach((it, rowIdx) => {
        const ix = bx + 16;
        const iy = by + 56 + rowIdx * 118;
        const iw = bw - 32, ih = 110;
        const owned = this.player.ownedItems.has(it.id);
        const hi = this.highlightedShopId === it.id;

        this.drawPanel(
          ctx, ix, iy, iw, ih,
          owned ? 'rgba(40, 82, 54, 0.65)' : (hi ? 'rgba(72, 56, 22, 0.9)' : 'rgba(20, 22, 35, 0.94)'),
          owned ? '#67f09b' : (hi ? '#ffe47a' : 'rgba(255,255,255,0.16)')
        );

        ctx.textAlign = 'left';
        ctx.font = '800 17px "Segoe UI", sans-serif';
        ctx.fillStyle = '#fff5e0';
        ctx.fillText(it.name, ix + 16, iy + 34);

        ctx.font = '700 14px "Segoe UI", sans-serif';
        ctx.fillStyle = '#c4bcb0';
        ctx.fillText(it.desc, ix + 16, iy + 61, iw - 32);

        ctx.font = '900 16px "Segoe UI", sans-serif';
        ctx.fillStyle = owned ? '#6ef7a3' : '#ffc057';
        const missing = it.cost - this.player.souls;
        let label = `${it.cost} душ` + (missing > 0 ? ` · нужно ещё ${missing}` : '');
        if (this.locked(it)) label = `${it.cost} · нужны 2 из ветки`;
        if (owned) label = '✓ КУПЛЕНО';
        ctx.fillText(label, ix + 16, iy + 93, iw - 32);

        const t = ctx.getTransform();
        this.shopHitboxes.push({
          id: it.id,
          x: ix * t.a + t.e,
          y: iy * t.d + t.f,
          w: iw * t.a,
          h: ih * t.d,
        });
      });
    });
  }

  renderDirectorOverlays2D(ctx) {
    const ov = this.overlayState;

    // Subtle Chapter Title Lower-Third / Top-Left Card
    if (ov.chapterAlpha > 0.01 && ov.chapterTitle) {
      ctx.save();
      ctx.globalAlpha = ov.chapterAlpha;
      this.drawPanel(ctx, 36, 146, 510, 78, 'rgba(14, 15, 25, 0.90)', '#f5b642');
      ctx.fillStyle = '#f5b642';
      ctx.fillRect(36, 146, 6, 78);
      ctx.textAlign = 'left';
      ctx.font = '800 13px "Segoe UI", sans-serif';
      ctx.fillStyle = '#ffcc66';
      ctx.fillText(ov.chapterTag, 58, 173);
      ctx.font = '900 23px "Segoe UI", sans-serif';
      ctx.fillStyle = '#fff6e6';
      ctx.fillText(ov.chapterTitle, 58, 205);
      ctx.restore();
    }

    // Center Feature Callout Pill
    if (ov.featureLabel) {
      this.drawPill(ctx, 960, 170, ov.featureLabel, '#53e2c6');
    }

    // Live Code / WebGL Shader Split-Screen Overlay (for Block 1 & Block 2!)
    if (ov.codeBoxVisible) {
      this.drawPanel(ctx, 36, 244, 590, 420, 'rgba(9, 12, 20, 0.92)', '#53e2c6');
      ctx.fillStyle = '#53e2c6';
      ctx.fillRect(36, 244, 5, 420);
      ctx.textAlign = 'left';
      ctx.font = '800 13px "Segoe UI", sans-serif';
      ctx.fillStyle = '#53e2c6';
      ctx.fillText(ov.codeTitle || 'ZERO-ENGINE WEBGL + JS CODE', 56, 274);

      ctx.font = '14.5px "Menlo", "Consolas", monospace';
      const lines = (ov.codeText || '').split('\n');
      lines.forEach((ln, idx) => {
        ctx.fillStyle = ln.trim().startsWith('//') ? '#7ee6b8' : (ln.includes('uniform') || ln.includes('const') || ln.includes('function') ? '#ffd175' : '#d8e7ff');
        ctx.fillText(ln, 56, 308 + idx * 23);
      });
    }

    // Real-time Web Audio Synthesizer Oscilloscope (for Block 2 audio synthesis showcase!)
    if (ov.audioScopeVisible) {
      const bx = 1490, by = 156, bw = 390, bh = 148;
      this.drawPanel(ctx, bx, by, bw, bh, 'rgba(12, 14, 24, 0.92)', '#ffa94d');
      ctx.textAlign = 'left';
      ctx.font = '800 13px "Segoe UI", sans-serif';
      ctx.fillStyle = '#ffb963';
      ctx.fillText('🔊 WEB AUDIO API — СИНТЕЗ В РЕАЛЬНОМ ВРЕМЕНИ', bx + 16, by + 28);

      ctx.strokeStyle = '#53f2c9';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      const amp = 8 + this.audio.lastEventImpulse * 36;
      for (let i = 0; i <= 90; i++) {
        const px = bx + 18 + (i / 90) * (bw - 36);
        const wave = Math.sin(i * 0.45 + this.time * 38) * Math.cos(i * 0.13 - this.time * 19);
        const env = Math.sin((i / 90) * Math.PI);
        const py = by + 92 + wave * amp * env;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Block 7 Final Match Summary & Call-To-Action Card
    if (ov.outroCardAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = ov.outroCardAlpha;
      ctx.fillStyle = 'rgba(7, 8, 15, 0.68)';
      ctx.fillRect(0, 0, 1920, 1080);

      const cx = 460, cy = 220, cw = 1000, ch = 610;
      this.drawPanel(ctx, cx, cy, cw, ch, 'rgba(16, 17, 28, 0.96)', '#f5b642');

      ctx.textAlign = 'center';
      ctx.font = '900 48px "Segoe UI", sans-serif';
      ctx.fillStyle = '#ffe29e';
      ctx.fillText('СТРАЖ ПОВЕРЖЕН — DEADLOCK В БРАУЗЕРЕ', 960, cy + 78);

      ctx.font = '700 20px "Segoe UI", sans-serif';
      ctx.fillStyle = '#5ef2c8';
      ctx.fillText('Чистый WebGL + JavaScript + Web Audio API • 0 скачанных моделей и текстур', 960, cy + 118);

      const stats = [
        ['Время сноса вражеского Стража', '01:44.6'],
        ['Собрано и подтверждено Душ', `🔮 ${Math.max(2350, this.player.totalSoulsEarned)}`],
        ['Точность добивания сфер в воздухе', '94%'],
        ['Вес всего 3D-движка и игры', '68 КБ чистого кода'],
      ];
      stats.forEach(([k, v], i) => {
        const ry = cy + 190 + i * 64;
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        ctx.fillRect(cx + 90, ry - 34, cw - 180, 50);
        ctx.textAlign = 'left';
        ctx.font = '700 22px "Segoe UI", sans-serif';
        ctx.fillStyle = '#e5dccb';
        ctx.fillText(k, cx + 118, ry);
        ctx.textAlign = 'right';
        ctx.font = '900 24px "Segoe UI", sans-serif';
        ctx.fillStyle = '#ffc45c';
        ctx.fillText(v, cx + cw - 118, ry);
      });

      this.drawPill(ctx, 960, cy + 505, '🎮 ИГРАЙ ПО ССЫЛКЕ В ОПИСАНИИ — ПИШИ СВОЙ РЕКОРД В КОММЕНТАРИЯХ!', '#ffd166');
      ctx.font = '800 18px "Segoe UI", sans-serif';
      ctx.fillStyle = '#c8bfb0';
      ctx.fillText('Ставь лайк за эксперимент и подписывайся на ЭЙДЕН НОР!', 960, cy + 566);
      ctx.restore();
    }
  }

  drawAbilityIcon(ctx, cx, cy, iconId, col) {
    ctx.save();
    ctx.translate(cx, cy);

    // Subtle Art-Deco radial glow medallion behind every ability icon
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 29);
    grad.addColorStop(0, col + '44');
    grad.addColorStop(0.65, col + '18');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, Math.PI * 2);
    ctx.fill();

    // Thin decorative frame ring
    ctx.strokeStyle = 'rgba(232, 185, 91, 0.25)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, 25, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (iconId.startsWith('ren_')) {
      ctx.strokeStyle=col; ctx.lineWidth=2.4;
      if(iconId.endsWith('R')){
        for(let i=0;i<6;i++){ctx.rotate(Math.PI/3);ctx.beginPath();ctx.ellipse(0,-10,4,9,.4,0,Math.PI*2);ctx.stroke();}
      }else if(iconId.endsWith('E')){
        ctx.beginPath();ctx.arc(0,0,16,-1,4.2);ctx.arc(7,-2,14,2.95,-1.47,true);ctx.stroke();
      }else{
        ctx.beginPath();ctx.moveTo(-16,14);ctx.quadraticCurveTo(8,3,16,-17);ctx.quadraticCurveTo(8,7,-16,14);ctx.stroke();
      }
    } else if (iconId === 'maestro_noir_Q') {
      // Brass trombone bell + 3 radiating fiery acoustic sound-waves
      ctx.beginPath();
      ctx.moveTo(-18, 5); ctx.lineTo(-4, 0); ctx.lineTo(3, -11); ctx.lineTo(3, 11); ctx.lineTo(-4, 0);
      ctx.fillStyle = col + '55';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-18, 9); ctx.lineTo(-9, 9); ctx.lineTo(-9, 3);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(3, 0, 7 + i * 5.5, -0.78, 0.78);
        ctx.strokeStyle = i === 1 ? '#ffe08a' : col;
        ctx.lineWidth = 2.2 - i * 0.35;
        ctx.stroke();
      }
    } else if (iconId === 'maestro_noir_E') {
      // Art-Deco tuning fork + branching violet echo-lightning arcs
      ctx.beginPath();
      ctx.moveTo(0, 18); ctx.lineTo(0, 3);
      ctx.moveTo(-7, -15); ctx.lineTo(-7, -1); ctx.quadraticCurveTo(-7, 5, 0, 5);
      ctx.quadraticCurveTo(7, 5, 7, -1); ctx.lineTo(7, -15);
      ctx.stroke();
      ctx.strokeStyle = '#ffd97d';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(-18, -8); ctx.lineTo(-12, -4); ctx.lineTo(-15, 2); ctx.lineTo(-9, 6);
      ctx.moveTo(18, -8); ctx.lineTo(12, -4); ctx.lineTo(15, 2); ctx.lineTo(9, 6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -10, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe59e';
      ctx.fill();
    } else if (iconId === 'maestro_noir_R') {
      // Art-Deco Sunburst Crown + central golden lightning pillar
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
        ctx.lineTo(Math.cos(a) * 20, Math.sin(a) * 20);
        ctx.strokeStyle = i % 2 === 0 ? col : '#b784ff';
        ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.4;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = col + '33';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(2, -13); ctx.lineTo(-5, 1); ctx.lineTo(1, 1); ctx.lineTo(-3, 13); ctx.lineTo(6, -2); ctx.lineTo(0, -2);
      ctx.closePath();
      ctx.fillStyle = '#fff1be';
      ctx.fill();
    } else if (iconId === 'sister_sulfur_Q') {
      // Emerald Alchemical Flask with brass neck + healing cross
      ctx.beginPath();
      ctx.moveTo(-4, -17); ctx.lineTo(4, -17);
      ctx.moveTo(-3, -17); ctx.lineTo(-3, -7);
      ctx.lineTo(-13, 8); ctx.quadraticCurveTo(-15, 15, -7, 16);
      ctx.lineTo(7, 16); ctx.quadraticCurveTo(15, 15, 13, 8);
      ctx.lineTo(3, -7); ctx.lineTo(3, -17);
      ctx.fillStyle = col + '38';
      ctx.fill();
      ctx.stroke();
      // Glowing emerald serum inside + cross emblem
      ctx.fillStyle = '#a8ffe0';
      ctx.fillRect(-1.8, 1, 3.6, 11);
      ctx.fillRect(-5.5, 4.7, 11, 3.6);
      // Rising bubbles
      ctx.beginPath();
      ctx.arc(8, -11, 2.2, 0, Math.PI * 2);
      ctx.arc(12, -16, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (iconId === 'sister_sulfur_E') {
      // Vintage diagonal medical syringe + glowing cyan serum drop
      ctx.save();
      ctx.rotate(-0.78);
      ctx.strokeStyle = col;
      ctx.fillStyle = col + '44';
      ctx.fillRect(-10, -4.5, 18, 9);
      ctx.strokeRect(-10, -4.5, 18, 9);
      ctx.beginPath();
      ctx.moveTo(-18, 0); ctx.lineTo(-10, 0);
      ctx.moveTo(-18, -5); ctx.lineTo(-18, 5);
      ctx.moveTo(8, 0); ctx.lineTo(20, 0);
      ctx.stroke();
      ctx.restore();
      // Glowing drop falling off needle tip
      ctx.beginPath();
      ctx.moveTo(14, -10);
      ctx.quadraticCurveTo(18, -4, 14, -1);
      ctx.quadraticCurveTo(10, -4, 14, -10);
      ctx.fillStyle = '#b8f5ff';
      ctx.fill();
    } else if (iconId === 'sister_sulfur_R') {
      // Gothic Anesthesia Sanctuary Dome + suspended alchemical censer
      ctx.beginPath();
      ctx.arc(0, 6, 16, Math.PI, 0);
      ctx.lineTo(16, 14); ctx.lineTo(-16, 14); ctx.closePath();
      ctx.fillStyle = col + '2e';
      ctx.fill();
      ctx.stroke();
      // Inner gothic arch rib + glowing crescent
      ctx.beginPath();
      ctx.arc(0, 6, 10, Math.PI, 0);
      ctx.strokeStyle = '#6cf2c8';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -17); ctx.lineTo(0, 0);
      ctx.strokeStyle = '#f2d28b';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 3, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#e5c4ff';
      ctx.fill();
    } else if (iconId === 'cobb_the_drowning_Q') {
      // Curling Hokusai / Art-Deco cyan tsunami wave + foam droplets
      ctx.beginPath();
      ctx.moveTo(-18, 12);
      ctx.quadraticCurveTo(-14, -14, 4, -14);
      ctx.quadraticCurveTo(15, -14, 13, -3);
      ctx.quadraticCurveTo(11, 3, 4, 0);
      ctx.quadraticCurveTo(7, -6, 1, -6);
      ctx.quadraticCurveTo(-6, -6, -4, 6);
      ctx.quadraticCurveTo(4, 11, 18, 12);
      ctx.closePath();
      ctx.fillStyle = col + '55';
      ctx.fill();
      ctx.stroke();
      // White spray foam crest
      ctx.fillStyle = '#d8fbff';
      ctx.beginPath();
      ctx.arc(14, -9, 2.2, 0, Math.PI * 2);
      ctx.arc(17, -3, 1.6, 0, Math.PI * 2);
      ctx.arc(9, -15, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (iconId === 'cobb_the_drowning_E') {
      // Faceted hexagonal turquoise Salt-Crystal Shield + anchor chain links
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(15, -10); ctx.lineTo(13, 6); ctx.lineTo(0, 18); ctx.lineTo(-13, 6); ctx.lineTo(-15, -10);
      ctx.closePath();
      ctx.fillStyle = col + '42';
      ctx.fill();
      ctx.stroke();
      // Inner crystal facet lines
      ctx.strokeStyle = '#c2fff5';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(0, 18);
      ctx.moveTo(-15, -10); ctx.lineTo(0, 0); ctx.lineTo(15, -10);
      ctx.stroke();
      // Diagonal iron chain link overlay
      ctx.strokeStyle = '#d4a36a';
      ctx.lineWidth = 2.0;
      ctx.strokeRect(-9, -4, 7, 4);
      ctx.strokeRect(2, 1, 7, 4);
    } else if (iconId === 'cobb_the_drowning_R') {
      // Swirling Abyssal Whirlpool + heavy iron ship's anchor
      ctx.strokeStyle = '#38c8ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 2, 17, 0.2, Math.PI * 1.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 2, 12, Math.PI * 0.9, Math.PI * 2.15);
      ctx.stroke();
      // Ship's anchor silhouette in center
      ctx.strokeStyle = '#c8ecff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, -13, 3.5, 0, Math.PI * 2);
      ctx.moveTo(0, -9); ctx.lineTo(0, 13);
      ctx.moveTo(-7, -4); ctx.lineTo(7, -4);
      ctx.moveTo(-11, 5); ctx.quadraticCurveTo(0, 17, 11, 5);
      ctx.stroke();
    } else {
      // Generic Art-Deco diamond fallback
      ctx.beginPath();
      ctx.moveTo(0, -16); ctx.lineTo(14, 0); ctx.lineTo(0, 16); ctx.lineTo(-14, 0); ctx.closePath();
      ctx.stroke();
    }

    ctx.restore();
  }

  drawPanel(ctx, x, y, w, h, bg, borderCol) {
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Art-Deco inner corner bevels (matching sprint-1/src/hud.js aesthetic)
    const c = Math.min(11, w * 0.14, h * 0.28);
    ctx.strokeStyle = 'rgba(232, 196, 120, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 5 + c); ctx.lineTo(x + 5, y + 5); ctx.lineTo(x + 5 + c, y + 5);
    ctx.moveTo(x + w - 5 - c, y + h - 5); ctx.lineTo(x + w - 5, y + h - 5); ctx.lineTo(x + w - 5, y + h - 5 - c);
    ctx.stroke();
  }

  drawPill(ctx, cx, cy, text, borderCol) {
    ctx.font = '900 17px "Segoe UI", sans-serif';
    const tw = ctx.measureText(text).width + 44;
    this.drawPanel(ctx, cx - tw * 0.5, cy - 22, tw, 44, 'rgba(16, 16, 24, 0.94)', borderCol);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3cf';
    ctx.fillText(text, cx, cy + 6);
  }
}

DeadlockGame.raySphere = function(ox, oy, oz, dx, dy, dz, sx, sy, sz, r) {
  const lx = sx - ox, ly = sy - oy, lz = sz - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  if (tca < 0) return null;
  const d2 = (lx * lx + ly * ly + lz * lz) - tca * tca;
  const r2 = r * r;
  if (d2 > r2) return null;
  const thc = Math.sqrt(r2 - d2);
  return Math.max(0, tca - thc);
};

window.DeadlockGame = DeadlockGame;
