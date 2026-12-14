// Choreographed 5:03.27 AI Gameplay Director & Cinematographer Synced to timeline.json
class DeadlockDirector {
  constructor(game) {
    this.game = game;
    this.totalDuration = 303.27;
    this.sfxLog = [];
    this.triggered = new Set();
    this.botShootTimer = 0;

    // Wrap audio methods to log exact frame timestamps for 48kHz stereo soundtrack mixing
    const aud = game.audio;
    const hook = (fnName, tag) => {
      const orig = aud[fnName].bind(aud);
      aud[fnName] = (...args) => {
        this.sfxLog.push({ t: Number(this.game.time.toFixed(3)), tag, arg: args[0] ?? null });
        return orig(...args);
      };
    };
    hook('playShot', 'shot');
    hook('playReload', 'reload');
    hook('playDash', 'dash');
    hook('setZiplineActive', 'zipline');
    hook('playSoulSecure', 'soul_secure');
    hook('playSoulDeny', 'soul_deny');
    hook('playAbility', 'ability');
    hook('playBuy', 'buy');
    hook('playGuardianExplosion', 'guardian_explosion');
  }

  once(key, fn) {
    if (this.triggered.has(key)) return;
    this.triggered.add(key);
    fn();
  }

  aimPlayerAt(tx, ty, tz, lerp = 0.25) {
    const p = this.game.player;
    const dx = tx - p.x, dz = tz - p.z;
    const targetYaw = Math.atan2(dx, dz);
    let diff = targetYaw - p.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.yaw += diff * lerp;

    const dist = Math.hypot(dx, dz) || 1;
    const targetPitch = Math.max(-0.5, Math.min(0.65, Math.atan2(ty - (p.y + 1.6), dist)));
    p.pitch += (targetPitch - p.pitch) * lerp;
  }

  movePlayerToward(tx, tz, dt, speedMult = 1.0) {
    const p = this.game.player;
    if (p.onZipline || p.dashTimer > 0) return;
    const dx = tx - p.x, dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.35) {
      const spd = p.moveSpeed * speedMult;
      p.x += (dx / d) * spd * dt;
      p.z += (dz / d) * spd * dt;
    }
  }

  setChapter(tag, title, alpha = 1.0) {
    const ov = this.game.overlayState;
    ov.chapterTag = tag;
    ov.chapterTitle = title;
    ov.chapterAlpha = alpha;
  }

  autoCombatStep(dt, preferOrbs = true, allowAbilities = false) {
    const g = this.game;
    const p = g.player;
    this.botShootTimer -= dt;

    // Priority 1: Snipe floating Soul Orbs!
    const orbs = g.soulOrbs.filter(o => o.alive && (!o.ignoreByBot));
    if (preferOrbs && orbs.length > 0 && orbs[0].age > 0.28) {
      const o = orbs[0];
      this.aimPlayerAt(o.x, o.y, o.z, 0.45);
      if (this.botShootTimer <= 0) {
        if (p.ammo <= 0) g.startReload();
        else if (g.fireRevolver([o.x, o.y, o.z])) this.botShootTimer = 0.26;
      }
      return;
    }

    // Priority 2: Shoot enemy creeps
    const enemies = g.creeps.filter(c => c.team === -1 && c.hp > 0);
    enemies.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    if (enemies.length > 0) {
      const e = enemies[0];
      this.aimPlayerAt(e.x, e.y + 1.25, e.z, 0.32);
      if (allowAbilities && p.qCd <= 0 && enemies.length >= 2) {
        g.castPyromancy();
        this.botShootTimer = 0.35;
        return;
      }
      if (allowAbilities && p.eCd <= 0 && enemies.length >= 2) {
        g.castChainLightning();
        this.botShootTimer = 0.35;
        return;
      }
      if (this.botShootTimer <= 0) {
        if (g.fireRevolver([e.x, e.y + 1.2, e.z])) this.botShootTimer = 0.28 / p.fireRateMult;
      }
    }
  }

  step(dt) {
    const g = this.game;
    const p = g.player;
    const ov = g.overlayState;
    const t = g.time;

    // Reset transient overlays unless active in current block
    ov.codeBoxVisible = false;
    ov.audioScopeVisible = false;
    ov.featureLabel = '';
    ov.outroCardAlpha = 0;
    g.cameraOverride = null;
    g.renderer.wireframeWaveZ = -9999;

    // =========================================================================
    // BLOCK 1: HOOK & CHALLENGE (0.00s -> 39.04s, pause 37.24 -> 39.04)
    // =========================================================================
    if (t < 39.04) {
      this.setChapter('ЭКСПЕРИМЕНТ • ЧИСТЫЙ WEBGL + JS', 'DEADLOCK В БРАУЗЕРЕ БЕЗ ДВИЖКА', t < 7.5 ? 1.0 : 0.0);

      if (t < 8.5) {
        // High-energy cold-open teaser: Zipline fly-in -> drop slam -> chain lightning!
        this.once('b1_start', () => {
          p.x = 0; p.z = -58; p.yaw = 0;
          g.handleJumpOrZipline(true);
          g.spawnCreepWave(-6, -1, 4);
        });
        if (t > 3.2) {
          this.once('b1_drop', () => {
            g.detachZipline(true);
          });
          this.movePlayerToward(1.5, -14, dt, 0.7);
          this.once('b1_lightning', () => {
            if (t > 4.2) g.castChainLightning();
          });
          this.autoCombatStep(dt, true, true);
        }
      } else if (t < 21.5) {
        // Code & Procedural Geometry Blueprint Wave!
        ov.codeBoxVisible = true;
        ov.codeTitle = 'ENGINE3D.JS — 0 MB ASSETS / PURE WEBGL SHADERS';
        const fullCode = [
          '// Никаких движков и скачанных 3D-моделей',
          'uniform mat4 uVP, uModel;',
          'uniform vec4 uLightPos[6];',
          '',
          'void buildCursedAppleStreet() {',
          '  generateBrickTenements(96, WINDOWS_GLSL);',
          '  buildGoldenSkyZipline(y = 8.65);',
          '  spawnAutomatonWave(TEAM_ALLY, TEAM_ENEMY);',
          '  spawnBossGuardian(hp = 3400, shield = true);',
          '  synthWebAudioEngine(48000);',
          '}',
        ].join('\n');
        const chars = Math.floor(((t - 8.5) / 8.5) * fullCode.length);
        ov.codeText = fullCode.slice(0, Math.min(fullCode.length, chars));

        // Sweeping cyan wireframe blueprint wave down the street!
        g.renderer.wireframeWaveZ = -75 + ((t - 8.5) * 18) % 155;
        const angle = (t - 8.5) * 0.25;
        g.cameraOverride = {
          eye: [Math.sin(angle) * 11 + 4, 9.5, -25 + (t - 8.5) * 2.2],
          target: [0, 4.2, 12 + (t - 8.5) * 1.5],
        };
      } else if (t < 24.8) {
        // Feature callout 1: Sky Zipline
        ov.featureLabel = '⚡ НЕБЕСНЫЙ ЗИПЛАЙН НАД ЛИНИЕЙ';
        this.once('b1_zip2', () => {
          p.x = 0; p.z = -50; p.yaw = 0;
          g.handleJumpOrZipline(true);
        });
      } else if (t < 28.4) {
        // Feature callout 2: 3rd-person shooting & Soul Orbs
        ov.featureLabel = '🔮 СТРЕЛЬБА ОТ 3-ГО ЛИЦА И ДОБИВАНИЕ ДУШ';
        this.once('b1_orb_demo', () => {
          g.detachZipline(false);
          p.x = 1.5; p.y = 0; p.z = -12;
          g.spawnCreepWave(2, -1, 3);
          g.spawnSoulOrb(0.5, 1.8, -1, 75, false);
        });
        this.autoCombatStep(dt, true, false);
      } else if (t < 30.6) {
        // Feature callout 3: Curiosity Shop flash
        ov.featureLabel = '🛒 МИСТИЧЕСКИЙ МАГАЗИН АРТЕФАКТОВ';
        g.shopOpen = true;
        g.highlightedShopId = 'w2';
      } else if (t < 37.24) {
        // Feature callout 4: Towering Boss Guardian!
        g.shopOpen = false;
        ov.featureLabel = '🛡 БОСС ЛИНИИ — БРОНИРОВАННЫЙ СТРАЖ';
        const prog = (t - 30.6) / 6.6;
        g.cameraOverride = {
          eye: [5.5 - prog * 3.0, 3.2 + prog * 1.6, 62 + prog * 4.0],
          target: [0, 4.4, 81],
        };
      } else {
        // PAUSE 1 (37.24 -> 39.04): Crisp triple shot + Soul Orb DING!
        g.shopOpen = false;
        this.once('b1_pause_setup', () => {
          p.x = 0.8; p.y = 0; p.z = -8; p.yaw = 0; p.ammo = 12;
          const c = { id: 9901, team: -1, x: 0.8, y: 0, z: 4, hp: 40, maxHp: 210, shootCd: 5, burnTimer: 0, burnTick: 0, animPhase: 0 };
          g.creeps.push(c);
        });
        this.autoCombatStep(dt, true, false);
      }
    }

    // =========================================================================
    // BLOCK 2: CURSED APPLE WORLD, HERO & WEB AUDIO (39.04s -> 83.65s)
    // =========================================================================
    else if (t < 83.65) {
      const bt = t - 39.04;
      this.setChapter('ГЛАВА 1 • ПРОКЛЯТОЕ ЯБЛОКО', 'ГОРОД, ГЕРОЙ И ЗВУК ИЗ ЧИСТОГО КОДА', bt < 8.0 ? 1.0 : 0.0);

      if (bt < 13.0) {
        // Atmospheric evening New York flythrough
        const zCam = -68 + bt * 5.2;
        g.cameraOverride = {
          eye: [-6.5 + Math.sin(bt * 0.4) * 3.5, 6.2, zCam],
          target: [2.5, 5.2, zCam + 24],
        };
      } else if (bt < 25.0) {
        // Procedural GLSL Brick, Windows, Arches & Fog breakdown
        ov.codeBoxVisible = true;
        ov.codeTitle = 'FRAGMENT SHADER — КИРПИЧ, ОКНА, АРКИ И ТУМАН';
        ov.codeText = [
          '// Процедурные фасады Нью-Йорка 1940-х в шейдере',
          'vec2 brickUV = uv * vec2(1.4, 2.8);',
          'float mortar = step(0.08, bf.x) * step(0.12, bf.y);',
          'vec3 warmWindow = vec3(1.0, 0.68, 0.28) * flicker;',
          '',
          '// Вечерний оккультный туман',
          'float fog = exp(-distance(uCamPos, vWorldPos) * 0.0082);',
          'gl_FragColor = vec4(mix(fogColor, litSurface, fog), 1.0);',
        ].join('\n');
        g.renderer.wireframeWaveZ = -45 + ((bt - 13.0) * 14) % 110;
        const a = (bt - 13.0) * 0.35;
        g.cameraOverride = {
          eye: [Math.cos(a) * 8.5, 5.4, -12 + (bt - 13.0) * 2.2],
          target: [0, 4.8, 4 + (bt - 13.0) * 1.8],
        };
      } else if (bt < 34.8) {
        // Hero 360 showcase -> settles over right shoulder!
        this.once('b2_hero_pose', () => {
          p.onZipline = false;
          p.x = 0; p.y = 0; p.z = -24; p.yaw = 0; p.pitch = -0.04;
        });
        const u = Math.min(1, (bt - 25.0) / 8.2);
        // Orbit from front-right (angle PI*0.75) smoothly to over-right-shoulder (angle 0)
        const ang = (1 - u) * Math.PI * 0.85;
        const dist = 3.2 + u * 0.65;
        g.cameraOverride = {
          eye: [p.x - Math.cos(ang) * 1.08 + Math.sin(ang) * dist, 1.95 + u * 0.22, p.z - Math.cos(ang) * dist],
          target: [p.x - 0.3 * u, 1.65, p.z + 12 * u],
        };
      } else {
        // Real-time Web Audio Synthesizer showcase + PAUSE 2 (81.45 -> 83.65) revolver burst & reload!
        ov.audioScopeVisible = true;
        ov.featureLabel = '🔊 СИНТЕЗ ВЫСТРЕЛОВ И ПЕРЕЗАРЯДКИ В WEB AUDIO API';
        this.once('b2_targets', () => {
          p.x = 0.5; p.y = 0; p.z = -22; p.yaw = 0; p.ammo = 6;
          g.spawnCreepWave(-4, -1, 3);
        });
        if (t >= 81.45) {
          // Pause 2: rapid revolver burst emptying cylinder into reload!
          this.once('b2_pause_burst', () => { p.ammo = 4; p.fireCooldown = 0; });
          this.autoCombatStep(dt, false, false);
        } else {
          if (Math.floor(bt * 2.2) % 2 === 0) this.autoCombatStep(dt, false, false);
        }
      }
    }

    // =========================================================================
    // BLOCK 3: MOVEMENT, STAMINA, SLIDES & SKY-ZIPLINE (83.65s -> 128.77s)
    // =========================================================================
    else if (t < 128.77) {
      const bt = t - 83.65;
      this.setChapter('ГЛАВА 2 • СКОРОСТЬ И ВЕРТИКАЛЬНОСТЬ', 'РЫВКИ, ПОДКАТЫ И НЕБЕСНЫЙ ЗИПЛАЙН', bt < 8.0 ? 1.0 : 0.0);

      if (bt < 12.8) {
        // Fast sprint weave along avenue
        this.once('b3_init', () => {
          p.onZipline = false;
          p.x = -2; p.y = 0; p.z = -66; p.yaw = 0; p.stamina = 3;
        });
        const targetX = Math.sin(bt * 1.4) * 4.5;
        this.aimPlayerAt(targetX, 1.6, p.z + 18, 0.2);
        this.movePlayerToward(targetX, p.z + 12, dt, 1.15);
      } else if (bt < 23.2) {
        // Stamina Flame Dashes & Momentum Slides!
        ov.featureLabel = '🔥 РЫВКИ С ОГНЕННЫМ ШЛЕЙФОМ [SHIFT] И ПОДКАТЫ [CTRL]';
        p.stamina = Math.max(p.stamina, 2.2);
        if (bt > 13.2) this.once('b3_dash1', () => g.triggerDash([0.85, 0.5]));
        if (bt > 15.4) this.once('b3_slide1', () => { p.yaw = 0; g.triggerSlide(); });
        if (bt > 18.0) this.once('b3_dash2', () => g.triggerDash([-0.85, 0.5]));
        if (bt > 20.2) this.once('b3_slide2', () => { p.yaw = 0; g.triggerSlide(); });
        this.movePlayerToward(0, p.z + 10, dt, 1.0);
        this.aimPlayerAt(0, 1.8, p.z + 20, 0.25);
      } else if (bt < 27.5) {
        // Approach & look up at the gleaming Golden Sky-Zipline!
        ov.featureLabel = '⚡ ЗОЛОТАЯ ТРАНЗИТНАЯ РЕЛЬСА НАД УЛИЦЕЙ';
        this.once('b3_prep_zip', () => {
          p.x = 0.4; p.y = 0; p.z = -74; p.yaw = 0;
        });
        this.movePlayerToward(0, -68, dt, 0.8);
        this.aimPlayerAt(0, 8.6, -48, 0.18);
      } else if (t < 126.57) {
        // Hook onto Sky-Zipline & fly above the entire Cursed Apple avenue!
        ov.featureLabel = '⚡ ПОЛЁТ ПО НЕБЕСНОМУ ЗИПЛАЙНУ ЧЕРЕЗ ВСЮ КАРТУ';
        this.once('b3_attach_zip', () => {
          p.x = 0; p.z = -72; p.yaw = 0; p.pitch = -0.12;
          g.handleJumpOrZipline(true);
          g.spawnCreepWave(24, -1, 4);
        });
        // Keep zipline cruising across the whole city during explanation
        if (p.onZipline && p.z > 52) p.z = -58;
      } else {
        // PAUSE 3 (126.57 -> 128.77): High-speed zipline detach & explosive Aerial Drop-Slam into enemies!
        this.once('b3_pause_slam', () => {
          if (!p.onZipline) { p.x = 0; p.z = 12; g.handleJumpOrZipline(true); }
          p.z = 20;
          g.spawnCreepWave(24, -1, 4);
        });
        if (t > 127.25) {
          this.once('b3_do_slam', () => g.detachZipline(true));
          this.autoCombatStep(dt, true, false);
        }
      }
    }

    // =========================================================================
    // BLOCK 4A & 4B: CREEP WAVES, SOUL SECURE & ENEMY DENY (128.77s -> 180.21s)
    // =========================================================================
    else if (t < 180.21) {
      const bt = t - 128.77;
      this.setChapter('ГЛАВА 3 • ШУТЕР + MOBA', 'ВОЛНЫ КРИПОВ И ОХОТА ЗА ДУШАМИ', bt < 8.0 ? 1.0 : 0.0);

      if (bt < 14.5) {
        // Two automaton squads marching & clashing in mid-lane
        this.once('b4_clash', () => {
          p.onZipline = false;
          p.x = -2.2; p.y = 0; p.z = -18; p.yaw = 0.08;
          g.creeps = [];
          g.spawnCreepWave(-10, 1, 4);
          g.spawnCreepWave(8, -1, 4);
        });
        this.movePlayerToward(-1.8, -10, dt, 0.55);
        this.aimPlayerAt(0, 1.5, 4, 0.18);
      } else if (t < 166.09) {
        // Active Soul Orb farming!
        ov.featureLabel = '🔮 ПОДСТРЕЛИ СФЕРУ ДУШИ В ВОЗДУХЕ ДЛЯ ПОЛНОЙ НАГРАДЫ!';
        this.once('b4_farm_wave', () => {
          g.spawnCreepWave(6, -1, 4);
        });
        if (g.creeps.filter(c => c.team === -1).length < 2) {
          g.spawnCreepWave(10, -1, 3);
        }
        this.movePlayerToward(Math.sin(t) * 2.5, -8, dt, 0.5);
        this.autoCombatStep(dt, true, false);
      } else if (t < 167.89) {
        // PAUSE 4 (166.09 -> 167.89): Hero snipes center-stage floating orange Soul Orb -> DING!
        ov.featureLabel = '✨ ДЗЫНЬ! ДУША ПОДТВЕРЖДЕНА (+75 ДУШ)';
        this.once('b4_pause_ding', () => {
          g.soulOrbs = [];
          p.ammo = 12; p.reloadTimer = 0; p.fireCooldown = 0;
          const orb = g.spawnSoulOrb(p.x + 0.3, 1.5, p.z + 9.5, 75, false);
          orb.vy = 1.25;
          this.featuredOrb = orb;
        });
        if (this.featuredOrb && this.featuredOrb.alive) {
          this.aimPlayerAt(this.featuredOrb.x, this.featuredOrb.y, this.featuredOrb.z, 0.55);
          if (t > 166.65) {
            this.once('b4_snipe_ding', () => g.fireRevolver([this.featuredOrb.x, this.featuredOrb.y, this.featuredOrb.z]));
          }
        }
      } else {
        // BLOCK 4B (167.89 -> 180.21): Enemy Sharpshooter DENIES an orb right in front of player!
        ov.featureLabel = '⚠️ ВРАГ МОЖЕТ ПРОСТРЕЛИТЬ СФЕРУ РАНЬШЕ ТЕБЯ (DENY!)';
        this.once('b4_deny_setup', () => {
          g.soulOrbs = [];
          // Ensure an enemy sharpshooter creep is present
          const enemy = {
            id: 9955, team: -1, x: 2.2, y: 0, z: p.z + 14,
            hp: 210, maxHp: 210, shootCd: 5.0, burnTimer: 0, burnTick: 0, animPhase: 0, sharpshooter: true,
          };
          g.creeps.push(enemy);
          const orb = g.spawnSoulOrb(0.4, 1.5, p.z + 9.0, 75, true, 1.35);
          orb.ignoreByBot = true; // Hero hesitates for 1.35s so enemy denies it!
          this.denyOrbRef = orb;
        });
        if (this.denyOrbRef && this.denyOrbRef.alive) {
          this.aimPlayerAt(this.denyOrbRef.x + 1.2, this.denyOrbRef.y - 0.5, this.denyOrbRef.z, 0.2);
        } else if (t > 173.0) {
          // Retaliate and secure next soul!
          this.autoCombatStep(dt, true, false);
        }
      }
    }

    // =========================================================================
    // BLOCK 5: CURIOSITY SHOP & 3 ABILITIES Q / E / R (180.21s -> 227.58s)
    // =========================================================================
    else if (t < 227.58) {
      const bt = t - 180.21;
      this.setChapter('ГЛАВА 4 • ПРОКАЧКА И МАГИЯ', 'ЛАВКА АРТЕФАКТОВ И 3 СПОСОБНОСТИ', bt < 7.0 ? 1.0 : 0.0);

      if (bt < 19.3) {
        // Open Curiosity Shop & buy across Orange, Green, Purple branches!
        this.once('b5_open_shop', () => {
          p.souls = Math.max(p.souls, 2450);
          g.shopOpen = true;
        });
        if (bt < 11.5) {
          g.highlightedShopId = bt < 9.5 ? 'w1' : 'w2';
          if (bt > 9.2) this.once('buy_w1', () => g.buyItem('w1'));
          if (bt > 11.0) this.once('buy_w2', () => g.buyItem('w2'));
        } else if (bt < 15.5) {
          g.highlightedShopId = bt < 13.5 ? 'v1' : 'v2';
          if (bt > 13.2) this.once('buy_v1', () => g.buyItem('v1'));
          if (bt > 15.0) this.once('buy_v2', () => g.buyItem('v2'));
        } else {
          g.highlightedShopId = bt < 17.5 ? 's1' : 's2';
          if (bt > 17.0) this.once('buy_s1', () => g.buyItem('s1'));
          if (bt > 18.7) this.once('buy_s2', () => g.buyItem('s2'));
        }
      } else if (bt < 29.2) {
        // Ability 1: [Q] Pyromancy Volley & Burning DoT!
        g.shopOpen = false;
        ov.featureLabel = '🔥 СКИЛЛ 1 [Q] — ПИРОМАНТИЧЕСКИЙ ЗАЛП И ГОРЕНИЕ';
        this.once('b5_q_demo', () => {
          p.x = 0; p.y = 0; p.z = 2; p.yaw = 0; p.qCd = 0;
          g.creeps = g.creeps.filter(c => c.team === 1);
          g.spawnCreepWave(14, -1, 4);
        });
        this.aimPlayerAt(0, 1.3, 14, 0.35);
        if (bt > 21.0) this.once('b5_cast_q', () => g.castPyromancy());
        if (bt > 25.5) this.once('b5_cast_q2', () => { p.qCd = 0; g.castPyromancy(); });
        this.autoCombatStep(dt, true, false);
      } else if (bt < 37.2) {
        // Ability 2: [E] Chain Lightning arcing across squad!
        ov.featureLabel = '⚡ СКИЛЛ 2 [E] — ЦЕПНАЯ МОЛНИЯ ПО ВСЕМУ ОТРЯДУ';
        this.once('b5_e_demo', () => {
          g.spawnCreepWave(18, -1, 5);
          p.eCd = 0;
        });
        this.aimPlayerAt(0, 1.3, 17, 0.35);
        if (bt > 30.8) this.once('b5_cast_e1', () => g.castChainLightning());
        if (bt > 34.5) this.once('b5_cast_e2', () => {
          g.spawnCreepWave(19, -1, 4);
          p.eCd = 0;
          g.castChainLightning();
        });
      } else {
        // Ability 3: [R] Occult Storm Ultimate + PAUSE 5 (225.38 -> 227.58) full thunderclap!
        ov.featureLabel = '🌩 УЛЬТИМЕЙТ [R] — ОККУЛЬТНЫЙ ШТОРМ ПО ОБЛАСТИ';
        this.once('b5_r_prep', () => {
          p.x = 0; p.z = 8; p.yaw = 0;
          g.spawnCreepWave(20, -1, 5);
          p.rCd = 0;
          g.castOccultStorm([0, 20]);
        });
        if (t >= 225.2) {
          this.once('b5_r_pause_boost', () => {
            g.spawnCreepWave(21, -1, 4);
            p.rCd = 0;
            g.castOccultStorm([0, 21]);
          });
        }
        this.aimPlayerAt(0, 1.5, 20, 0.25);
        this.autoCombatStep(dt, true, false);
      }
    }

    // =========================================================================
    // BLOCK 6: BOSS ASSAULT — THE ARMORED GUARDIAN (227.58s -> 267.21s)
    // =========================================================================
    else if (t < 267.21) {
      const bt = t - 227.58;
      this.setChapter('ГЛАВА 5 • ФИНАЛЬНЫЙ ШТУРМ', 'БИТВА С БРОНИРОВАННЫМ СТРАЖЕМ', bt < 8.0 ? 1.0 : 0.0);

      if (bt < 17.5) {
        // Phase A: Solo push fails! Guardian Shield is UP & Laser melts player HP!
        ov.featureLabel = '🛡 БЕЗ СОЮЗНЫХ КРИПОВ СТРАЖ ЗАКРЫТ ЩИТОМ И ЖЖЁТ ЛАЗЕРОМ!';
        this.once('b6_solo_rush', () => {
          g.shopOpen = false;
          // Remove allied creeps near Guardian so Shield is guaranteed active!
          g.creeps = g.creeps.filter(c => !(c.team === 1 && c.z > 42));
          g.guardian.forceUnshielded = false;
          g.guardian.hp = g.guardian.maxHp;
          p.x = 0.8; p.y = 0; p.z = 60; p.yaw = 0; p.hp = p.maxHp;
        });
        this.aimPlayerAt(0, 4.5, 81, 0.3);
        if (bt < 12.5) {
          this.movePlayerToward(0.5, 63, dt, 0.45);
          if (Math.floor(bt * 3) % 2 === 0) g.fireRevolver([0, 4.5, 81]);
        } else {
          // Retreat behind cover pillar!
          this.once('b6_retreat_dash', () => { p.stamina = 3; g.triggerDash([1, -0.4]); });
          this.movePlayerToward(6.3, 50, dt, 1.0);
        }
      } else if (bt < 26.5) {
        // Phase B: Clear enemy wave & escort Allied Creeps onto Guardian steps -> SHIELD DROPS!
        ov.featureLabel = '⚔️ ЗАВОДИМ СОЮЗНЫХ КРИПОВ ПОД БАШНЮ — ЩИТ ПАДАЕТ!';
        this.once('b6_escort_wave', () => {
          g.spawnCreepWave(58, 1, 5);
          g.spawnCreepWave(68, -1, 3);
          p.eCd = 0;
          g.castChainLightning();
        });
        this.movePlayerToward(2.5, 61, dt, 0.75);
        this.autoCombatStep(dt, true, true);
      } else if (t < 264.75) {
        // Phase C: Dodge laser behind stone column (x = 6.2, z = 65), pop Ult + Q + unload revolver!
        ov.featureLabel = '💥 УКЛОНЕНИЕ ЗА КОЛОННУ + УЛЬТА И ВЕСЬ БАРАБАН В СТРАЖА!';
        g.guardian.forceUnshielded = true;
        this.once('b6_column_dash', () => {
          p.stamina = 3;
          p.x = 1.5; p.z = 63;
          g.triggerDash([1.0, 0.15]); // Flame-dash behind right pillar at x=6.2, z=65!
        });

        if (bt < 29.8) {
          // Peek cleanly past right stone column breaking laser line-of-sight!
          this.movePlayerToward(4.4, 61.8, dt, 0.9);
          this.aimPlayerAt(0, 4.5, 81, 0.35);
        } else {
          // Step out & unleash Ultimate + Pyromancy + full cylinder!
          this.once('b6_all_out', () => {
            p.rCd = 0; p.qCd = 0; p.eCd = 0; p.ammo = p.maxAmmo;
            p.bulletDmg = Math.max(p.bulletDmg, 115);
            g.castOccultStorm([0, 79]);
            g.castPyromancy();
          });
          this.movePlayerToward(2.8, 65.5, dt, 0.7);
          this.aimPlayerAt(0, 4.5, 81, 0.4);
          // Pace Guardian HP smoothly so it melts visibly down to 180 before shattering at 264.81s!
          if (g.guardian.hp > 220) {
            this.botShootTimer -= dt;
            if (this.botShootTimer <= 0) {
              g.fireRevolver([0, 4.6, 81]);
              this.botShootTimer = 0.13;
            }
          } else {
            g.guardian.hp = 180;
          }
        }
      } else {
        // PAUSE 6 CLIMAX (264.75 -> 267.21): GUARDIAN SHATTERS INTO CASCADE OF GOLDEN SOULS!
        this.once('b6_climax_kill', () => {
          g.triggerGuardianDestruction();
        });
        g.cameraOverride = {
          eye: [4.2, 3.6, 65],
          target: [0, 4.2, 81],
        };
      }
    }

    // =========================================================================
    // BLOCK 7: OUTRO FLYOVER & SCOREBOARD CTA (267.21s -> 303.27s)
    // =========================================================================
    else {
      const bt = t - 267.21;
      const orbit = bt * 0.22;
      g.cameraOverride = {
        eye: [Math.sin(orbit) * 14, 14.5 + Math.min(8, bt * 0.3), 52 - bt * 2.4],
        target: [0, 4.5, 25 - bt * 1.6],
      };

      if (bt > 9.5) {
        ov.outroCardAlpha = Math.min(1.0, (bt - 9.5) / 1.5);
      }
    }

    g.update(dt);
    g.render();
  }
}

window.DeadlockDirector = DeadlockDirector;
