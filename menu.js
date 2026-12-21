// menu.js — Live 3D Art-Deco main menu, hero showcase diorama and pause menu.
// Keeps the WebGL scene rendering every frame while open (menuMode showcase camera), swaps the
// live hero/district, previews abilities, and provides an in-match pause menu. Cosmetic/UX only.
(function () {
  'use strict';
  const PREF_KEY = 'cursedApple.controls';

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
  function clamp(x,a,b){ return Math.max(a, Math.min(b,x)); }

  // Combat-style tag per hero for the roster cards.
  const STYLE_TAG = {
    maestro_noir: '✦ РЕВОЛЬВЕР',
    sister_sulfur: '✦ СЫВОРОТКА',
    ren: '⚔ КАТАНА',
    cobb_the_drowning: '⚓ БЛИЖНИЙ БОЙ',
  };

  class MenuController {
    constructor(game, opts) {
      this.game = game;
      this.opts = opts || {};
      this.lore = (typeof window !== 'undefined' && window.CURSED_APPLE_LORE) || {};
      this.root = document.getElementById('menuRoot');
      this.pauseEl = document.getElementById('pauseMenu');
      this.tab = 'heroes';
      this.isOpen = false;
      this.running = false;      // gameplay loop running?
      this._lastRAF = 0;
      this._dragging = false;
      this._dragX = 0;
      this._raf = null;
      this._build();
      this._bindInput();
    }

    // ---------- DOM construction ----------
    _build() {
      const root = this.root; if (!root) return;
      root.innerHTML = '';
      // Masthead
      this.mast = el('div', 'm-mast', `
        <div class="m-title">CURSED APPLE</div>
        <div class="m-rule"></div>
        <div class="m-sub">НОЧНОЙ ВЫПУСК  /  1949</div>
        <div class="m-district" id="mDistrict">◆ <span></span></div>
      `);
      root.appendChild(this.mast);

      // Left rail
      this.rail = el('div', 'm-rail');
      this.playBtn = el('button', 'm-cta', 'ИГРАТЬ');
      this.playBtn.id = 'playBtn';
      const story=el('button','m-cta','ГЛАВА I');
      story.id='storyBtn';
      this.story=story;
      story.title='Погасшие фонари · Сюжетная прогулка';
      story.onclick=()=>this.startGame(true);
      this.resume=el('button','m-tab','ПРОДОЛЖИТЬ');
      this.resume.id='resumeStory';
      this.resume.onclick=()=>{
        const data=window.BridgeSave.read();
        if(data){
          this.game.selectedHeroId=data.hero;
          this.game.resumeCase=data;
          this.startGame(true);
        }
      };
      this.rail.appendChild(story);
      this.rail.appendChild(this.resume);
      this.playBtn.textContent='МАТЧ';
      this.rail.appendChild(this.playBtn);
      const tabs = [['heroes','ГЕРОИ'],['controls','УПРАВЛЕНИЕ'],['settings','НАСТРОЙКИ']];
      this.tabBtns = {};
      for (const [id,label] of tabs) {
        const b = el('div', 'm-tab', label);
        b.onclick = () => this.setTab(id);
        this.tabBtns[id] = b; this.rail.appendChild(b);
      }
      root.appendChild(this.rail);

      // Right inspector (heroes tab)
      this.inspector = el('div', 'm-inspector');
      root.appendChild(this.inspector);

      // Bottom roster (heroes tab)
      this.roster = el('div', 'm-roster');
      root.appendChild(this.roster);

      // Generic views (controls / settings)
      this.viewControls = el('div', 'm-view');
      this.viewSettings = el('div', 'm-view');
      root.appendChild(this.viewControls);
      root.appendChild(this.viewSettings);

      this._buildControlsView();
      this._buildSettingsView();
      this._buildRosterAndInspector();

      // Play
      this.playBtn.onclick = () => this.startGame();
    }

    _buildRosterAndInspector() {
      const lore = this.lore, game = this.game;
      const heroes = (lore.heroes || []);
      // roster cards
      this.roster.innerHTML = '';
      this.cardEls = {};
      for (const h of heroes) {
        const c = el('div', 'm-card');
        c.setAttribute('data-hero', h.id);
        const fac = lore.factions?.[h.faction];
        c.innerHTML = `
          <span class="sigil" aria-hidden="true">${({maestro_noir:'♫',sister_sulfur:'⚕',ren:'⚔',cobb_the_drowning:'⚓'})[h.id]||'◆'}</span>
          <div class="cn">${h.name}</div>
          <div class="cm">${fac ? fac.name : h.faction}</div>
          <div class="ct">${h.role || ''}</div>
          <div class="cstyle">${STYLE_TAG[h.id] || '✦ БОЕЦ'}</div>`;
        c.onclick = () => this.selectHero(h.id);
        this.cardEls[h.id] = c; this.roster.appendChild(c);
      }
      this._renderInspector();
    }

    _renderInspector() {
      const lore = this.lore, game = this.game;
      const h = (lore.heroes || []).find(x => x.id === game.selectedHeroId) || lore.heroes[0];
      if (!h) return;
      const fac = lore.factions?.[h.faction];
      // stat normalization across roster
      const all = lore.heroes || [h];
      const norm = (v, key) => { const vals = all.map(x => x.stats[key] || 0); const mx = Math.max(...vals, 1); return clamp(v / mx, 0.06, 1); };
      const s = h.stats;
      const quote = (h.quotes && h.quotes[0]) || '';
      const abHTML = ['Q','E','R'].map(k => {
        const a = h.abilities?.[k]; if (!a) return '';
        return `<div class="m-ab">
          <div class="k" style="background:${a.color}">${k}</div>
          <div class="txt"><div class="nm">${a.name}</div><div class="ds">${a.desc}</div></div>
          <button class="pv" data-k="${k}" title="Показать в 3D">▶</button>
        </div>`;
      }).join('');
      this.inspector.innerHTML = `
        <div class="m-hero-name">${h.name}</div>
        <div class="m-hero-fac">${fac ? fac.name : ''} · ${h.role || ''}</div>
        <div class="m-hero-bio">${h.shortBio || ''}</div>
        <div class="m-hero-quote">«${quote}»</div>
        <div class="m-stats">
          ${this._statRow('ЗДОРОВЬЕ', norm(s.maxHp,'maxHp'))}
          ${this._statRow('УРОН', norm(s.bulletDmg,'bulletDmg'))}
          ${this._statRow('СКОРОСТЬ', norm(s.moveSpeed,'moveSpeed'))}
          ${this._statRow('БРОНЯ', norm(s.armor,'armor'))}
        </div>
        <div class="m-abilities">${abHTML}</div>`;
      this.inspector.querySelectorAll('.m-ab .pv').forEach(btn => {
        btn.onclick = () => this.previewAbility(btn.getAttribute('data-k'));
      });
    }
    _statRow(label, frac) {
      return `<div class="m-stat">${label}<div class="bar"><i style="width:${Math.round(frac*100)}%"></i></div></div>`;
    }

    _buildControlsView() {
      const rows = [
        ['WASD', 'Движение'],
        ['ЛКМ', 'Огонь (Кобб — рассечение)'],
        ['ПКМ / X', 'Ближний бой'],
        ['Q / E / R', 'Способности I / II / Ультимейт'],
        ['SHIFT', 'Рывок (Dash)'],
        ['C / CTRL', 'Подкат'],
        ['F', 'Лифт / Зиплайн (улица и крыши)'],
        ['SPACE', 'Прыжок / Спрыгнуть с зиплайна'],
        ['Z', 'Телепорт на базу'],
        ['G', 'Укрытие (Cover)'],
        ['Y', 'Насмешка героя'],
        ['B', 'Лавка артефактов'],
        ['T', 'Дерево талантов'],
        ['P', 'Пауза / Настройки'],
      ];
      this.viewControls.innerHTML = `<div class="m-view-h">УПРАВЛЕНИЕ</div><div class="m-keygrid">${
        rows.map(([k,d]) => `<div class="m-kg"><div class="m-cap">${k}</div><div class="kd">${d}</div></div>`).join('')
      }</div>`;
    }

    _buildSettingsView() {
      const shadowsAvailable = this.game?.renderer?.shadows?.available !== false;
      this.viewSettings.innerHTML = `<div class="m-view-h">НАСТРОЙКИ</div>
        <div class="m-setrow"><label>Чувствительность мыши</label><div style="display:flex;align-items:center;gap:12px"><input id="mAim" type="range" min="0.3" max="2.5" step="0.1" value="1"><span class="val" id="mAimVal">1.0</span></div></div>
        <div class="m-setrow"><label>Погода</label><select id="mWeather">
          <option value="district">По умолчанию</option><option value="cycle">Смена погоды</option>
          <option value="clear">Ясно</option><option value="light_rain">Мелкий дождь</option>
          <option value="rain">Дождь</option><option value="heavy_rain">Ливень</option>
          <option value="storm">Гроза</option><option value="fog">Туман</option><option value="wind">Ветер</option>
        </select></div>
        <div class="m-setrow"><label>Качество графики</label><select id="mQuality">
          <option value="low">Низкая</option><option value="medium">Средняя</option>
          <option value="high" selected>Высокая</option><option value="ultra">Ультра</option>
        </select></div>
        <div class="m-setrow"><label>Динамические тени</label><input id="mShadows" type="checkbox" checked ${shadowsAvailable?'':'disabled'}></div>
        <div class="m-setrow"><label>Мини-карта</label><input id="mRadar" type="checkbox" checked></div>`;
      const aim = this.viewSettings.querySelector('#mAim');
      const aimVal = this.viewSettings.querySelector('#mAimVal');
      aim.addEventListener('input', () => { aimVal.textContent = Number(aim.value).toFixed(1); this._applySettings(); });
      ['#mWeather','#mQuality','#mShadows','#mRadar'].forEach(sel => {
        this.viewSettings.querySelector(sel).addEventListener('change', () => this._applySettings());
      });
      // load persisted
      try {
        const prefs = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
        if (prefs.aim !== undefined) { aim.value = prefs.aim; aimVal.textContent = Number(prefs.aim).toFixed(1); }
        const q = this.viewSettings.querySelector('#mQuality');
        if (prefs.quality && Array.from(q.options).some(o=>o.value===prefs.quality)) q.value = prefs.quality;
        const w = this.viewSettings.querySelector('#mWeather');
        if (prefs.weather && Array.from(w.options).some(o=>o.value===prefs.weather)) w.value = prefs.weather;
        this.viewSettings.querySelector('#mRadar').checked = prefs.map !== false;
        this.viewSettings.querySelector('#mShadows').checked = prefs.shadows !== false;
      } catch (_) {}
      this._applySettings();
    }

    _applySettings() {
      const g = this.game; if (!g || !this.viewSettings) return;
      const aim = this.viewSettings.querySelector('#mAim');
      const radar = this.viewSettings.querySelector('#mRadar');
      const weather = this.viewSettings.querySelector('#mWeather');
      const quality = this.viewSettings.querySelector('#mQuality');
      const shadows = this.viewSettings.querySelector('#mShadows');
      if (!aim) return;
      g.sensitivity = Number(aim.value);
      g.showMap = radar.checked;
      g.postProcess?.setPreset?.(quality.value);
      g.atmosphere?.setQuality?.(quality.value);
      g.atmosphere?.setMode?.(weather.value);
      const sh = shadows.checked && !shadows.disabled;
      if (g.renderer && g.renderer.shadows) g.renderer.shadows.enabled = sh;
      try {
        localStorage.setItem(PREF_KEY, JSON.stringify({ aim: g.sensitivity, map: g.showMap, quality: quality.value, weather: weather.value, shadows: sh }));
      } catch (_) {}
    }

    // ---------- state transitions ----------
    setTab(id) {
      if (!Object.hasOwn(this.tabBtns,id)) id='heroes';
      this.tab = id;
      for (const k in this.tabBtns) this.tabBtns[k].classList.toggle('active', k === id);
      const heroTab = id === 'heroes';
      this.inspector.style.display = heroTab ? '' : 'none';
      this.roster.style.display = heroTab ? '' : 'none';
      this.viewControls.classList.toggle('active', id === 'controls');
      this.viewSettings.classList.toggle('active', id === 'settings');
      if (id === 'settings') this._applySettings();
    }

    selectHero(id) {
      const g = this.game;
      if (g.selectedHeroId === id) { g.visuals?.menuFlourish?.(); return; }
      g.setHero(id);
      // keep showcase camera settled (reset drift so framing transitions smoothly)
      if (g.menuCam) g.menuCam.yawTarget = g.menuCam.yaw;
      for (const k in this.cardEls) this.cardEls[k].classList.toggle('selected', k === id);
      if (this.root) this.root.setAttribute('data-hero', id);
      this._renderInspector();
      this._updateDistrictBadge();
      g.visuals?.menuFlourish?.();
    }

    previewAbility(key) {
      if(this.game.selectedHeroId==='ren')return window.Ren.effect(this.game,key);
      this.game.visuals?.notifyAbility?.(key);
    }

    _updateDistrictBadge() {
      const d = this.game.getDistrictData ? this.game.getDistrictData() : null;
      const span = this.mast.querySelector('#mDistrict span');
      if (span) span.textContent = d ? d.name : '—';
    }

    // ---------- open / close / loop ----------
    open() {
      if (this.isOpen) return;
      this.isOpen = true;
      const checkpoint=window.BridgeSave?.read();
      this.story.textContent=checkpoint?'ЗАНОВО':'ГЛАВА I';
      this.resume.style.display=checkpoint?'block':'none';
      if(checkpoint)this.resume.textContent='Продолжить · '+(checkpoint.index+1)+'/16';
      this.root.classList.add('active');
      this.game.menuMode = true;
      this.game.paused = true;
      if (this.game.menuCam) this.game.menuCam.yaw = this.game.menuCam.yawTarget = 0.62;
      // select current hero card + tab + prefetch Ren GLB so selecting him never flashes
      window.Ren?.prefetch?.(this.game?.renderer);
      if (this.root && this.game?.selectedHeroId) this.root.setAttribute('data-hero', this.game.selectedHeroId);
      for (const k in this.cardEls) this.cardEls[k].classList.toggle('selected', k === this.game.selectedHeroId);
      this.setTab(this.tab || 'heroes');
      this._updateDistrictBadge();
      this._startLoop();
    }

    close() { // returns to gameplay (called by Play / Продолжить)
      this.isOpen = false;
      this.root.classList.remove('active');
      this.game.menuMode = false;
    }

    _startLoop() {
      if (this._raf) return;
      this._lastRAF = performance.now();
      const loop = (now) => {
        if (!this.isOpen) { this._raf = null; return; }
        const dt = Math.max(0, Math.min(0.05, (now - this._lastRAF) / 1000));
        this._lastRAF = now;
        // cosmetic-only tick + render (menuMode showcase camera); no combat.
        this.game.menuUpdate(dt);
        this.game.render();
        this._raf = requestAnimationFrame(loop);
      };
      this._raf = requestAnimationFrame(loop);
    }

    startGame(story=false) {
      // Entering gameplay: leave menu mode, start a fresh match, resume the gameplay loop.
      this.close();
      const g = this.game;
      g.storyMode=story;
      g.resetMatch();
      g.paused = false;
      this.opts.audio?.init?.();
      this.opts.audio?.startAmbient?.();
      Promise.resolve(this.opts.glCanvas?.requestPointerLock?.()).catch(() => {});
      this.opts.onStart?.();
    }

    returnToMenu() {
      // From in-match pause: back to the live 3D main menu without refreshing.
      const g = this.game;
      this.hidePause();
      g.paused = true;
      g.storyMode=false;
      g.resetMatch();
      this.open();
    }

    // ---------- pause menu ----------
    showPause() {
      if (!this.pauseEl) return;
      if (this.game.player?.onZipline) this.game.audio.setZiplineActive(false);
      this.pauseEl.classList.add('active');
      this.game.paused = true;
      this.game.keys = {};
      this.game.mouseDown = false;
      if (document.pointerLockElement) document.exitPointerLock?.();
    }
    hidePause() { if (this.pauseEl) this.pauseEl.classList.remove('active'); }
    togglePause() {
      if (!this.pauseEl) return;
      if (this.pauseEl.classList.contains('active')) {
        this.hidePause();
        this.game.paused = false;
        if (this.game.player?.onZipline) this.game.audio.setZiplineActive(true);
        Promise.resolve(this.opts.glCanvas?.requestPointerLock?.()).catch(() => {});
      } else this.showPause();
    }

    // ---------- input ----------
    _bindInput() {
      const root = this.root; if (!root) return;
      // Drag horizontally over the viewport to orbit the hero/camera.
      const startDrag = (x) => { this._dragging = true; this._dragX = x; };
      const moveDrag = (x) => {
        if (!this._dragging || !this.game.menuCam) return;
        const dx = x - this._dragX; this._dragX = x;
        this.game.menuCam.yawTarget = clamp(this.game.menuCam.yawTarget + dx * 0.006, -0.15, 1.35);
      };
      const endDrag = () => { this._dragging = false; };
      // Attach drag to the exposed viewport region (avoid panels which set pointer-events:auto).
      root.addEventListener('pointerdown', (e) => { if (e.target === root) startDrag(e.clientX); });
      window.addEventListener('pointermove', (e) => { if (this._dragging) moveDrag(e.clientX); });
      window.addEventListener('pointerup', endDrag);
      // Pause toggle
      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyP' && !e.repeat && this.pauseEl) {
          if (this.pauseEl.classList.contains('active')) this.togglePause();
          else if (!this.isOpen && this.opts.isRunning && this.opts.isRunning()) this.showPause();
        }
      });
      // Pause buttons
      if (this.pauseEl) {
        this.pauseEl.querySelectorAll('[data-act]').forEach(btn => {
          btn.onclick = () => {
            const act = btn.getAttribute('data-act');
            if (act === 'resume') this.togglePause();
            else if (act === 'restart') { this.hidePause(); this.game.resetMatch(); this.game.paused = false; Promise.resolve(this.opts.glCanvas?.requestPointerLock?.()).catch(()=>{}); }
            else if (act === 'menu') this.returnToMenu();
            else if (act === 'settings') { this.togglePause(); /* bring settings tab */ }
          };
        });
      }
    }
  }

  window.CursedAppleMenu = MenuController;
})();
