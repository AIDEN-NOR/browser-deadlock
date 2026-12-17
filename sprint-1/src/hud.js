/**
 * hud.js — HUD для Cursed Apple (AIDEN AI STUDIO).
 * Браузерный 3D action-MOBA. Без внешних библиотек и изображений.
 *
 * Визуальный стиль: мистический Нью-Йорк 1940-х, ар-деко, тёмное стекло,
 * золотые декоры, бирюзовое магическое свечение, оккультные глифы.
 *
 * ВХОДНЫЕ ДАННЫЕ update(playerState) — пример:
 *   hud.update({
 *     health:   73,                 // 0..100
 *     stamina:  41,                 // 0..100
 *     souls:    1287,               // собранные души (целое)
 *     level:    6,                  // уровень персонажа
 *     ammo:     { mag: 24, reserve: 96 },   // в обойме / запас
 *     abilities: {
 *       q: { cooldown: 1.8, max: 6.0 },     // оставшееся время / длительность кд, сек
 *       e: { cooldown: 0.0, max: 12.0 },
 *       r: { cooldown: 9.4, max: 90.0 }
 *     },
 *     timer:    517                 // секунды матча
 *   });
 *
 * showNotification(text, color) — плашка ресурса; color опционален
 *   (по умолчанию бирюзовый; золото/пурпур для редких ресурсов).
 *
 * Не трогает существующие стили страницы: добавляет только один <style>
 * (префикс ca-hud- у каждого правила) и свой корневой контейнер.
 */

const STYLE_ID = 'ca-hud-styles';

const CSS = `
.ca-hud-root {
  position: fixed; inset: 0;
  pointer-events: none;
  font-family: "Georgia", "Times New Roman", serif;
  color: #e8d9b8;
  text-shadow: 0 0 14px rgba(48,200,190,0.55);
  box-sizing: border-box;
}
.ca-hud-root, .ca-hud-root * { box-sizing: border-box; }

/* ---------- стекло и золото: общий язык панелей ---------- */
.ca-hud-panel {
  position: absolute;
  background: linear-gradient(180deg, rgba(14,18,24,0.82), rgba(8,11,16,0.90));
  border: 1px solid rgba(232,196,120,0.40);
  box-shadow:
    0 0 0 1px rgba(232,196,120,0.08) inset,
    0 0 22px rgba(52,196,186,0.22),
    0 6px 24px rgba(0,0,0,0.6);
  backdrop-filter: blur(6px);
  overflow: hidden;
}
.ca-hud-corner { /* ар-деко уголки — четыре декоративные фаски */
  position: absolute; inset: 0; pointer-events: none;
}
.ca-hud-corner::before, .ca-hud-corner::after {
  content: ""; position: absolute; width: 14px; height: 14px;
  border: 1px solid rgba(232,196,120,0.7);
}
.ca-hud-corner::before { top: 4px; left: 4px; border-right: none; border-bottom: none; }
.ca-hud-corner::after  { bottom: 4px; right: 4px; border-left: none; border-top: none; }
.ca-hud-glyph { /* оккультный глиф-печать над панелями */
  position: absolute; top: -2px; right: 10px;
  font-size: clamp(10px, 1.4vw, 15px);
  letter-spacing: 1px;
  color: rgba(120,220,210,0.9);
  text-shadow: 0 0 12px rgba(64,224,214,0.8);
  font-family: "Courier New", monospace;
}
.ca-hud-label {
  font-size: clamp(8px, 0.9vw, 11px);
  letter-spacing: 0.12em;
  color: rgba(216,184,120,0.85);
  text-transform: uppercase;
}

/* ---------- здоровье (слева, вертикальная классика ар-деко) ---------- */
.ca-hud-health {
  left: clamp(14px, 2.4vw, 34px); bottom: clamp(96px, 7vh, 150px);
  width: clamp(70px, 6.5vw, 120px); height: clamp(170px, 16vh, 260px);
  border-radius: 4px;
}
.ca-hud-health .ca-hud-label { display: block; margin: 7px 10px 2px; }
.ca-hud-hbar {
  position: absolute; left: 9px; right: 9px; bottom: 9px; top: 26px;
  background: rgba(6,9,14,0.7);
  border: 1px solid rgba(232,196,120,0.35);
}
.ca-hud-hfill {
  position: absolute; left: 0; right: 0; bottom: 0;
  background: linear-gradient(90deg, #0f6f68, #3fc6be, #9fd8c8);
  box-shadow: 0 0 16px rgba(64,224,214,0.7), 0 0 4px rgba(255,255,255,0.4);
  transition: height 0.18s ease;
}
.ca-hud-htext {
  position: absolute; left: 0; right: 0; bottom: -16px; text-align: center;
  font-size: clamp(11px, 1.3vw, 15px); font-weight: bold;
  color: #e8d9b8; letter-spacing: 0.04em;
}

/* ---------- выносливость (справа от здоровья) ---------- */
.ca-hud-stamina {
  left: clamp(14px, 2.4vw, 34px); bottom: clamp(28px, 2.4vh, 46px);
  width: clamp(180px, 17vw, 280px); height: clamp(46px, 4.4vh, 68px);
  border-radius: 3px;
}
.ca-hud-stamina .ca-hud-label { position: absolute; top: 5px; left: 10px; }
.ca-hud-sfill {
  position: absolute; left: 9px; right: 9px; bottom: 6px;
  height: 60%; background: linear-gradient(90deg, #7a5a1f, #d8a838, #ecc45c);
  box-shadow: 0 0 14px rgba(216,168,56,0.55);
  border-radius: 2px;
  transition: width 0.16s ease;
}
.ca-hud-svalue {
  position: absolute; right: 10px; bottom: 8px;
  font-size: clamp(12px, 1.4vw, 15px); font-weight: bold;
  color: #f3dd9a; text-shadow: 0 0 10px rgba(216,168,56,0.6);
}

/* ---------- души и уровень (верхний левый угол, «кассовая» табличка) ---------- */
.ca-hud-souls {
  top: clamp(16px, 2.2vh, 30px); left: clamp(14px, 2.4vw, 34px);
  width: clamp(150px, 14vw, 230px); height: clamp(58px, 5.4vh, 84px);
  border-radius: 4px; display: flex; align-items: center; justify-content: center;
}
.ca-hud-souls .ca-hud-glyph { top: 3px; right: 8px; }
.ca-hud-souls .ca-hud-value {
  font-size: clamp(20px, 3.2vw, 34px); font-weight: bold;
  color: #dff3ee; text-shadow: 0 0 18px rgba(64,224,214,0.75);
  letter-spacing: 0.03em; font-family: "Courier New", monospace;
}
.ca-hud-souls .ca-hud-unit {
  font-size: clamp(9px, 1.1vw, 12px); color: rgba(232,196,120,0.85);
  letter-spacing: 0.22em; text-transform: uppercase;
}

.ca-hud-level {
  top: clamp(86px, 9vh, 130px); left: clamp(14px, 2.4vw, 34px);
  width: clamp(76px, 7vw, 116px); height: clamp(76px, 7vw, 116px);
  border-radius: 50%; display: flex; flex-direction: column;
  align-items: center; justify-content: center; text-align: center;
}
.ca-hud-level .ca-hud-lv {
  font-size: clamp(8px, 0.9vw, 11px); letter-spacing: 0.24em;
  color: rgba(232,196,120,0.9);
}
.ca-hud-level .ca-hud-value {
  font-size: clamp(24px, 3.6vw, 40px); font-weight: bold;
  color: #f1e3bd; text-shadow: 0 0 16px rgba(216,168,56,0.6);
  font-family: "Courier New", monospace;
}

/* ---------- способности Q / E / R (низ по центру) ---------- */
.ca-hud-abilities {
  position: absolute;
  left: 50%; bottom: clamp(22px, 2.2vh, 40px);
  transform: translateX(-50%);
  display: flex; gap: clamp(8px, 1.4vw, 18px);
  align-items: flex-end;
}
.ca-hud-skill {
  position: relative; pointer-events: none;
  width: clamp(58px, 7vw, 96px); height: clamp(58px, 7vw, 96px);
  border-radius: 4px; display: flex; align-items: center; justify-content: center;
}
.ca-hud-skill .ca-hud-key {
  font-size: clamp(20px, 2.7vw, 34px); font-weight: bold;
  color: #1a2430; z-index: 2;
  text-shadow: 0 0 14px rgba(255,255,255,0.25);
  letter-spacing: 0.02em; font-family: "Courier New", monospace;
}
.ca-hud-skill .ca-hud-sigil {
  position: absolute; inset: 6px; z-index: 1;
  border: 1px solid rgba(232,196,120,0.55);
  box-shadow: 0 0 0 1px rgba(232,196,120,0.12) inset;
  border-radius: 3px;
}
.ca-hud-skill .ca-hud-sigil::before { /* верхний левый угол рамки */
  content: ""; position: absolute; top: 3px; left: 3px; width: 9px; height: 9px;
  border-top: 1px solid rgba(232,196,120,0.85); border-left: 1px solid rgba(232,196,120,0.85);
}
.ca-hud-skill .ca-hud-sigil::after { /* нижний правый угол рамки */
  content: ""; position: absolute; bottom: 3px; right: 3px; width: 9px; height: 9px;
  border-bottom: 1px solid rgba(232,196,120,0.85); border-right: 1px solid rgba(232,196,120,0.85);
}
.ca-hud-cooldown { /* затемнение перезарядки — растёт снизу вверх */
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 3;
  background: linear-gradient(0deg, rgba(6,9,14,0.92), rgba(6,9,14,0.55) 55%, rgba(6,9,14,0.18));
  box-shadow: 0 0 12px rgba(48,200,190,0.25) inset;
  transition: height 0.08s linear;
  display: flex; align-items: flex-end; justify-content: center;
  padding-bottom: 6px;
}
.ca-hud-cdtext {
  font-size: clamp(11px, 1.3vw, 15px); font-weight: bold;
  color: rgba(232,196,120,0.95); z-index: 4;
  text-shadow: 0 0 10px rgba(216,168,56,0.7); font-family: "Courier New", monospace;
}
.ca-hud-ready .ca-hud-key { color: #dff3ee; text-shadow: 0 0 16px rgba(64,224,214,0.8); }
.ca-hud-ready .ca-hud-cooldown { height: 0 !important; }

/* ---------- прицел (центр) ---------- */
.ca-hud-crosshair {
  left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: clamp(26px, 2.6vw, 44px); height: clamp(26px, 2.6vw, 44px);
  pointer-events: none;
}
.ca-hud-crosshair::before, .ca-hud-crosshair::after {
  content: ""; position: absolute; left: 50%; top: 50%;
  width: clamp(10px, 1.1vw, 18px); height: clamp(1.6px, 0.16vw, 3px);
  background: linear-gradient(90deg, transparent, #9fd8c8, transparent);
  box-shadow: 0 0 8px rgba(64,224,214,0.7);
}
.ca-hud-crosshair::before { transform: translate(-50%, -50%) rotate(0deg); }
.ca-hud-crosshair::after  { transform: translate(-50%, -50%) rotate(90deg); }
.ca-hud-crosshair i { /* центральная точка-«печать» */
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: clamp(5px, 0.55vw, 9px); height: clamp(5px, 0.55vw, 9px);
  border-radius: 50%; background: #dff3ee;
  box-shadow: 0 0 12px rgba(64,224,214,0.95), 0 0 4px #fff;
  font-style: normal;
}
.ca-hud-crosshair .ca-hud-cross-arms {
  position: absolute; inset: 0; pointer-events: none;
  background:
    linear-gradient(180deg, transparent 48%, rgba(64,224,214,0.35) 49%, rgba(64,224,214,0.35) 51%, transparent 52%),
    linear-gradient(90deg, transparent 48%, rgba(64,224,214,0.35) 49%, rgba(64,224,214,0.35) 51%, transparent 52%);
}

/* ---------- боеприпасы (низ-правый угол, вертикальная обойма) ---------- */
.ca-hud-ammo {
  right: clamp(14px, 2.4vw, 34px); bottom: clamp(28px, 2.4vh, 46px);
  width: clamp(84px, 8vw, 130px); height: clamp(110px, 10.5vh, 168px);
  border-radius: 4px; text-align: center;
}
.ca-hud-ammo .ca-hud-label { position: absolute; top: 6px; left: 0; right: 0; }
.ca-hud-ammo .ca-hud-mag {
  position: absolute; left: 9px; right: 9px; top: 24px; bottom: 26px;
  display: flex; flex-direction: column; justify-content: flex-end; gap: 3px;
}
.ca-hud-ammo .ca-hud-round {
  width: 100%; height: clamp(5px, 0.9vh, 9px);
  background: linear-gradient(90deg, #2a2112, #5c4a1e);
  border-top: 1px solid rgba(216,168,56,0.45);
}
.ca-hud-ammo .ca-hud-round.on { background: linear-gradient(90deg, #7a5a1f, #ecc45c); box-shadow: 0 0 7px rgba(216,168,56,0.65); }
.ca-hud-ammo .ca-hud-reserve {
  position: absolute; left: 9px; right: 9px; bottom: 7px;
  font-size: clamp(12px, 1.5vw, 17px); font-weight: bold;
  color: #f3dd9a; letter-spacing: 0.06em; font-family: "Courier New", monospace;
}

/* ---------- таймер матча (верх-центр, табличка «время — 21:47») ---------- */
.ca-hud-timer {
  left: 50%; top: clamp(14px, 2vh, 26px); transform: translateX(-50%);
  width: clamp(150px, 13vw, 230px); height: clamp(52px, 4.8vh, 76px);
  border-radius: 4px; text-align: center;
}
.ca-hud-timer .ca-hud-glyph { top: 2px; right: 10px; }
.ca-hud-timer .ca-hud-clock {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-size: clamp(22px, 3.4vw, 36px); font-weight: bold;
  color: #f1e3bd; letter-spacing: 0.08em;
  text-shadow: 0 0 16px rgba(216,168,56,0.55);
  font-family: "Courier New", monospace;
}
.ca-hud-timer .ca-hud-tlabel {
  position: absolute; bottom: 4px; left: 0; right: 0;
  font-size: clamp(8px, 0.85vw, 10px); letter-spacing: 0.3em;
  color: rgba(232,196,120,0.75); text-transform: uppercase;
}

/* ---------- уведомления о ресурсах ---------- */
.ca-hud-notify { /* стек снизу-справа, над боеприпасами */
  position: fixed; right: clamp(14px, 2.4vw, 34px); bottom: clamp(150px, 14vh, 230px);
  display: flex; flex-direction: column; gap: 8px; align-items: flex-end;
  pointer-events: none; z-index: 100;
}
.ca-hud-toast {
  max-width: clamp(180px, 20vw, 300px);
  padding: clamp(5px, 0.8vh, 9px) clamp(12px, 2vw, 20px);
  border: 1px solid rgba(232,196,120,0.45);
  background: linear-gradient(90deg, rgba(10,14,20,0.9), rgba(16,22,30,0.88));
  box-shadow: 0 0 0 1px rgba(232,196,120,0.1) inset, 0 0 18px rgba(64,224,214,0.35);
  border-radius: 3px; font-size: clamp(11px, 1.2vw, 14px);
  letter-spacing: 0.05em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  animation: ca-hud-toastin 0.35s ease-out;
}
@keyframes ca-hud-toastin {
  from { opacity: 0; transform: translateY(14px) scale(0.96); filter: blur(3px); }
  to   { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
}
.ca-hud-toast .ca-hud-tcolor {
  font-weight: bold; font-family: "Courier New", monospace;
  text-shadow: 0 0 12px currentColor;
}
.ca-hud-toast.out { animation: ca-hud-toastout 0.4s ease-in forwards; }
@keyframes ca-hud-toastout {
  to { opacity: 0; transform: translateX(26px) scale(0.94); filter: blur(2px); }
}

/* ---------- адаптация: планшеты ---------- */
@media (max-width: 1024px) {
  .ca-hud-root { font-size: 15px; }
  .ca-hud-health { left: clamp(10px, 2vw, 22px); bottom: clamp(78px, 6.5vh, 120px); }
  .ca-hud-stamina { left: clamp(10px, 2vw, 22px); }
  .ca-hud-ammo, .ca-hud-notify { right: clamp(10px, 2vw, 22px); }
}

/* ---------- адаптация: телефоны — узкие панели, стек способностей компактнее ---------- */
@media (max-width: 600px) {
  .ca-hud-root { font-size: 13px; }
  .ca-hud-health { width: 58px; height: 138px; bottom: clamp(74px, 7vh, 116px); left: 10px; }
  .ca-hud-stamina { width: 150px; height: 40px; left: 10px; }
  .ca-hud-skill { width: 52px; height: 52px; }
  .ca-hud-abilities { gap: 7px; bottom: 14px; }
  .ca-hud-ammo { width: 74px; height: 96px; right: 10px; bottom: 16px; }
  .ca-hud-souls { width: 132px; height: 50px; top: 10px; left: 10px; }
  .ca-hud-notify { bottom: clamp(120px, 13vh, 190px); right: 10px; }
  .ca-hud-timer { width: 132px; top: 10px; }
}
`;

class HUD {
  /**
   * @param {HTMLElement|string} container — DOM-элемент или CSS-селектор
   *   (например "#game-ui"). HUD позиционируется fixed поверх игры;
   *   контейнер используется только как точка вставки + проверка существования.
   */
  constructor(container) {
    this._root = null;
    this._styleEl = null;
    this._notifyStack = [];
    this._toastId = 0;

    const host = typeof container === "string"
      ? document.querySelector(container)
      : container;
    if (!host) throw new Error("HUD: container not found");

    this._ensureStyles();
    this._build();
    host.appendChild(this._root);
  }

  /* ---------- установка стилей: один <style> на весь документ ---------- */
  _ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const el = document.createElement("style");
    el.id = STYLE_ID;
    el.textContent = CSS;
    document.head.appendChild(el);
    this._styleEl = el;
  }

  /* ---------- построение DOM. Все классы строго ca-hud-* ---------- */
  _build() {
    const r = document.createElement("div");
    r.className = "ca-hud-root";

    const el = (cls, parent = r) => {
      const d = document.createElement("div");
      d.className = cls;
      parent.appendChild(d);
      return d;
    };

    // 1. здоровье
    const hp = el("ca-hud-panel ca-hud-health");
    el("ca-hud-corner", hp);
    el("ca-hud-glyph", hp).textContent = "✧";
    const hbar = el("ca-hud-hbar", hp);
    const hfill = el("ca-hud-hfill", hbar);
    el("ca-hud-label", hp).textContent = "Vita";
    const htext = el("ca-hud-htext", hp);
    hp._fill = hfill; hp._text = htext;

    // 2. выносливость
    const sp = el("ca-hud-panel ca-hud-stamina");
    el("ca-hud-corner", sp);
    el("ca-hud-glyph", sp).textContent = "◎";
    el("ca-hud-label", sp).textContent = "Spiritus";
    const sfill = el("ca-hud-sfill", sp);
    const svalue = el("ca-hud-svalue", sp);
    sp._fill = sfill; sp._value = svalue;

    // 3. счётчик душ
    const souls = el("ca-hud-panel ca-hud-souls");
    el("ca-hud-corner", souls);
    el("ca-hud-glyph", souls).textContent = "☽";
    const sv = el("ca-hud-value", souls);
    el("ca-hud-unit", souls).textContent = "Dust — Animae";
    souls._value = sv;

    // 4. уровень
    const lvl = el("ca-hud-panel ca-hud-level");
    el("ca-hud-corner", lvl);
    el("ca-hud-lv", lvl).textContent = "Gradus";
    const lv = el("ca-hud-value", lvl);
    el("ca-hud-glyph", lvl).textContent = "◆";
    lvl._value = lv;

    // 6. способности Q / E / R + визуализация перезарядки
    const ab = el("ca-hud-abilities");
    const skills = {};
    for (const key of ["Q", "E", "R"]) {
      const sk = el("ca-hud-panel ca-hud-skill", ab);
      el("ca-hud-sigil", sk);
      el("ca-hud-key", sk).textContent = key;
      const cd = el("ca-hud-cooldown", sk);
      el("ca-hud-cdtext", cd);
      cd.style.height = "0%";
      sk._cd = cd;
      skills[key] = sk;
    }

    // 7. прицел
    const aim = el("ca-hud-crosshair");
    el("ca-hud-cross-arms", aim);
    const pt = document.createElement("i");
    pt.textContent = "✦";
    aim.appendChild(pt);

    // 8. боеприпасы
    const ammo = el("ca-hud-panel ca-hud-ammo");
    el("ca-hud-corner", ammo);
    el("ca-hud-glyph", ammo).textContent = "✧";
    el("ca-hud-label", ammo).textContent = "Telum";
    const mag = el("ca-hud-mag", ammo);
    const reserve = el("ca-hud-reserve", ammo);
    ammo._mag = mag; ammo._reserve = reserve;
    ammo._rounds = [];

    // 10. таймер матча
    const timer = el("ca-hud-panel ca-hud-timer");
    el("ca-hud-corner", timer);
    el("ca-hud-glyph", timer).textContent = "◎";
    const clock = el("ca-hud-clock", timer);
    el("ca-hud-tlabel", timer).textContent = "Tempus — Cursed Apple";
    timer._clock = clock;

    // 9. уведомления — отдельный фиксированный стек
    const notify = document.createElement("div");
    notify.className = "ca-hud-notify";
    document.body.appendChild(notify);

    this._root = r;
    this._refs = { hp, sp, souls, lvl, skills, ammo, timer, notify };
  }

  /* ---------- helpers ---------- */
  _pct(v) { return Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0)) + "%"; }
  _fmtClock(s) {
    const t = Math.max(0, Math.floor(s));
    return String(Math.floor(t / 60)).padStart(2, "0")
      + ":" + String(t % 60).padStart(2, "0");
  }

  /**
   * Главный цикл обновления. Вызывается каждый кадр/тик из игры.
   * @param {object} st — см. пример входных данных в шапке файла.
   */
  update(st = {}) {
    const r = this._refs;
    if (!r) return;

    if (st.health != null) {
      r.hp._fill.style.height = this._pct(st.health);
      r.hp._text.textContent = Math.round(st.health) + "%";
      if (st.health <= 25) r.hp._fill.style.boxShadow = "0 0 20px rgba(255,90,70,0.85)";
      else r.hp._fill.style.boxShadow = "0 0 16px rgba(64,224,214,0.7), 0 0 4px rgba(255,255,255,0.4)";
    }

    if (st.stamina != null) {
      r.sp._fill.style.width = this._pct(st.stamina);
      r.sp._value.textContent = Math.round(st.stamina);
    }

    if (st.souls != null) r.souls._value.textContent = st.souls.toLocaleString("en-US");
    if (st.level != null) r.lvl._value.textContent = st.level;

    // способности: визуализация перезарядки (затемнение снизу вверх + секунды)
    if (st.abilities) {
      for (const key of ["Q", "E", "R"]) {
        const a = st.abilities[key];
        const sk = r.skills[key];
        if (!a || !sk) continue;
        const cd = a.cooldown > 0 ? a.cooldown : 0;
        const max = a.max > 0 ? a.max : 1;
        const h = (cd / max) * 100;
        sk._cd.style.height = this._pct(h);
        sk._cd.firstChild.textContent = cd > 0.05 ? cd.toFixed(1) : "";
        sk.classList.toggle("ca-hud-ready", cd <= 0.05);
      }
    }

    // боеприпасы: «обойма» из полосок-раундов (зажжённые = оставшиеся патроны)
    if (st.ammo) {
      const mag = Math.max(0, Math.floor(st.ammo.mag || 0));
      const reserve = Math.max(0, Math.floor(st.ammo.reserve || 0));
      const rows = r.ammo._rounds;
      while (rows.length < 12) {
        const rd = document.createElement("div");
        rd.className = "ca-hud-round";
        r.ammo._mag.appendChild(rd);
        rows.push(rd);
      }
      for (let i = 0; i < rows.length; i++) {
        rows[i].classList.toggle("on", i < mag && mag > 0);
        rows[i].style.opacity = i < mag ? "1" : (mag === 0 ? "0.28" : "0.45");
      }
      r.ammo._reserve.textContent = "⟳ " + reserve;
    }

    // таймер матча
    if (st.timer != null) r.timer._clock.textContent = this._fmtClock(st.timer);
  }

  /**
   * Уведомление о получении ресурса (стек справа-снизу, автоисчезание).
   * @param {string} text  — «+3 Dust — Animae»
   * @param {string} [color] — css-цвет; по умолчанию бирюзовое свечение.
   */
  showNotification(text, color) {
    const stack = this._refs && this._refs.notify;
    if (!stack) return;
    const t = document.createElement("div");
    t.className = "ca-hud-toast";
    const mark = document.createElement("span");
    mark.className = "ca-hud-tcolor";
    mark.textContent = "✦ ";
    mark.style.color = color || "rgba(64,224,214,0.95)";
    t.appendChild(mark);
    t.appendChild(document.createTextNode(text || ""));
    stack.appendChild(t);

    const id = ++this._toastId;
    this._notifyStack.push({ id, el: t });
    t._timer = setTimeout(() => {
      t.classList.add("out");
      t._removeTimer = setTimeout(() => t.remove(), 420);
    }, 1600);
  }

  /** Полное снятие HUD: DOM + стили (только если этот экземпляр их создавал). */
  destroy() {
    if (this._notifyStack) {
      for (const n of this._notifyStack) {
        clearTimeout(n.el && n.el._timer);
        clearTimeout(n.el && n.el._removeTimer);
        if (n.el && n.el.parentNode) n.el.remove();
      }
      this._notifyStack = [];
    }
    if (this._root && this._root.parentNode) this._root.parentNode.removeChild(this._root);
    this._root = null;
    this._refs = null;
    if (this._styleEl && this._styleEl.parentNode) {
      this._styleEl.parentNode.removeChild(this._styleEl);
      this._styleEl = null;
    }
  }
}

export default HUD;
if (typeof window !== "undefined") window.HUD = HUD;