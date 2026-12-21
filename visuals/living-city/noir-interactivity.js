// visuals/living-city/noir-interactivity.js
// Non-conflicting [G] Interactivity Layer for 1949 Living Noir City:
// - Hinged swinging doors at interior entrances
// - Working interior light switches
// - Jazz radios (toggleable procedural 1949 jazz audio)
// - Street phone booths (ringing & atmospheric noir voice notes)
// - Readable 1949 newspapers & detective notes (vintage HUD overlay)
// - Secret passages & hidden stashes with soul/HP rewards
(function () {
  'use strict';
  const LC = (window.CALivingCity = window.CALivingCity || {});

  class NoirInteractivity {
    constructor() {
      this.items = [];
      this.activeNote = null;
      this.nearest = null;
      this.time = 0;
    }

    build(game) {
      this.activeNote = null;
      this.items = [
        // Swinging interior doors
        { id: 'door_bar',    kind: 'door',   x: -12.2, y: 1.4, z: -35.4, open: false, angle: 0, label: 'Дверь бара «Последний свет»' },
        { id: 'door_police', kind: 'door',   x:  12.2, y: 1.4, z:  -7.4, open: false, angle: 0, label: 'Дверь Полицейского участка' },
        { id: 'door_armory', kind: 'door',   x: -12.2, y: 1.4, z:  20.5, open: false, angle: 0, label: 'Дверь Оружейного магазина' },
        { id: 'door_hotel',  kind: 'door',   x:  12.2, y: 1.4, z:  48.5, open: false, angle: 0, label: 'Дверь отеля «Астория-1928»' },
        { id: 'door_metro',  kind: 'door',   x:  12.2, y: 1.4, z: -63.4, open: false, angle: 0, label: 'Вход на станцию метро' },

        // Working light switches inside rooms
        { id: 'sw_bar',    kind: 'switch', roomId: 'bar',    x: -13.0, y: 1.3, z: -37.2, on: true,  label: 'Выключатель света (Бар)' },
        { id: 'sw_police', kind: 'switch', roomId: 'police', x:  13.0, y: 1.3, z:  -9.2, on: true,  label: 'Выключатель света (Участок)' },
        { id: 'sw_hotel',  kind: 'switch', roomId: 'hotel',  x:  13.0, y: 1.3, z:  46.2, on: false, label: 'Выключатель люстры (Отель)' },

        // Jazz radios
        { id: 'radio_bar',    kind: 'radio', x: -16.0, y: 1.25, z: -40.0, on: true,  label: 'Радиоприёмник (Джаз 1949)' },
        { id: 'radio_police', kind: 'radio', x:  16.0, y: 1.25, z: -12.0, on: false, label: 'Полицейская рация' },

        // Street phone booths
        { id: 'phone_1', kind: 'phone', x: -10.8, y: 1.4, z: -26.5, used: false, label: 'Телефонная будка №4',
          title: 'ТЕЛЕФОННАЯ БУДКА · 00:08',
          text: '«Не верь часам на площади. В подвале отеля Астория осталась дверь, которую замуровали ещё в двадцать восьмом...»' },
        { id: 'phone_2', kind: 'phone', x:  10.8, y: 1.4, z:  28.0, used: false, label: 'Телефонная будка №11',
          title: 'ТЕЛЕФОННАЯ БУДКА · 00:22',
          text: '«Слышишь гул под асфальтом? Синяя линия всё ещё ходит, хотя ток отключили час назад.»' },

        // Readable 1949 newspapers & detective notes
        { id: 'news_1', kind: 'note', x: 10.6, y: 0.9, z: -32.0, label: 'Газета «Нью-Йорк Геральд · 1949»',
          title: 'NEW YORK HERALD · 14 ОКТЯБРЯ 1949',
          text: 'ЗАГАДОЧНОЕ ОТКЛЮЧЕНИЕ НА ЛАТУННОМ МОСТУ. Горожане сообщают о синих вспышках в окнах снесённого отеля «Астория-1928» и странном шёпоте из решёток метро.' },
        { id: 'note_2', kind: 'note', x: 15.5, y: 1.1, z: 43.0, label: 'Записка портье отеля',
          title: 'ЖУРНАЛ ОТЕЛЯ «АСТОРИЯ-1928»',
          text: '«Комната 409 снова горит светом. Гость с бронзовым саквояжем спрятал тайник за секретной панелью в переулке за оружейной.»' },

        // Secret passage & hidden stash
        { id: 'secret_1', kind: 'secret', x: -18.5, y: 1.2, z: 10.5, opened: false, label: 'Потайная панель в стене' },
        { id: 'stash_1',  kind: 'stash',  x:  17.5, y: 0.8, z: -68.0, looted: false, souls: 120, label: 'Спрятанный тайник метро (+120 душ)' },
        { id: 'stash_2',  kind: 'stash',  x: -17.5, y: 0.8, z:  16.0, looted: false, souls: 120, label: 'Тайный латунный сейф (+120 душ)' },
      ];
    }

    update(dt, game) {
      this.time += dt;
      if (!game || !game.player) return;
      const p = game.player;
      let best = null, bestD = 3.2;

      for (const it of this.items) {
        if (it.kind === 'door') {
          const targetAngle = it.open ? Math.PI * 0.48 : 0;
          it.angle += (targetAngle - it.angle) * Math.min(1, dt * 8);
        }
        if (it.kind === 'stash' && it.looted) continue;
        const d = Math.hypot(p.x - it.x, p.z - it.z);
        if (d < bestD && Math.abs(p.y - (it.y - 1.0)) < 2.5) {
          bestD = d;
          best = it;
        }
      }
      this.nearest = best;
    }

    interact(game, noirAudio) {
      if (this.activeNote) {
        this.activeNote = null;
        return true;
      }
      const it = this.nearest;
      if (!it || !game) return false;

      if (it.kind === 'door') {
        it.open = !it.open;
        if (noirAudio) noirAudio.playDoorCreak();
        game.pushNarrative?.(it.label, it.open ? 'Дверь со скрипом открылась.' : 'Дверь закрыта.', '#ffd699', 2.5);
        return true;
      }
      if (it.kind === 'switch') {
        it.on = !it.on;
        if (noirAudio) noirAudio.playClick();
        if (game.interiors && game.interiors.rooms) {
          const room = game.interiors.rooms.find(r => r.id === it.roomId);
          if (room) room.lightDisabled = !it.on;
        }
        game.pushNarrative?.(it.label, it.on ? 'Свет включён.' : 'Свет выключен.', '#b8e8ff', 2.5);
        return true;
      }
      if (it.kind === 'radio') {
        it.on = !it.on;
        if (noirAudio) { noirAudio.playClick(); noirAudio.setJazzBoost(it.on); }
        game.pushNarrative?.(it.label, it.on ? 'Из динамика льётся тёплый нуар-джаз 1949 года.' : 'Радио выключено.', '#ffe09c', 3.0);
        return true;
      }
      if (it.kind === 'phone' || it.kind === 'note') {
        this.activeNote = { title: it.title, text: it.text };
        if (noirAudio) noirAudio.playClick();
        return true;
      }
      if (it.kind === 'secret') {
        it.opened = !it.opened;
        if (noirAudio) noirAudio.playDoorCreak();
        game.pushNarrative?.('СЕКРЕТНЫЙ ПРОХОД', it.opened ? 'Каменная панель сдвинулась, открывая тайную нишу!' : 'Панель закрыта.', '#7cf5d0', 3.5);
        return true;
      }
      if (it.kind === 'stash' && !it.looted) {
        it.looted = true;
        game.player.souls = (game.player.souls || 0) + it.souls;
        game.player.hp = Math.min(game.player.maxHp, game.player.hp + 80);
        if (noirAudio) noirAudio.playClick();
        game.pushNarrative?.('ТАЙНИК НАЙДЕН', `${it.label} · Восстановлено +80 ОЗ`, '#85f6cf', 4.0);
        return true;
      }
      return false;
    }

    render(r, cam) {
      if (!r || !r.drawTRS) return 0;
      const cx = cam ? cam[0] : 0, cz = cam ? cam[2] : 0;
      let draws = 0;

      for (const it of this.items) {
        if (Math.hypot(it.x - cx, it.z - cz) > 52) continue;

        if (it.kind === 'door') {
          r.drawTRS('cube', [it.x, 1.35, it.z], it.angle, [0.12, 2.55, 1.15], [0.28, 0.16, 0.10], 0);
          draws++;
        } else if (it.kind === 'switch') {
          r.drawTRS('cube', [it.x, it.y, it.z], 0, [0.12, 0.22, 0.12], [0.85, 0.72, 0.32], it.on ? 1.4 : 0.15);
          draws++;
        } else if (it.kind === 'radio') {
          r.drawTRS('cube', [it.x, it.y, it.z], 0, [0.46, 0.32, 0.28], [0.34, 0.20, 0.12], 0);
          r.drawTRS('cube', [it.x, it.y, it.z + 0.15], 0, [0.28, 0.14, 0.03], it.on ? [1.0, 0.78, 0.30] : [0.15, 0.15, 0.15], it.on ? 2.2 : 0);
          draws += 2;
        } else if (it.kind === 'phone') {
          r.drawTRS('cube', [it.x, 1.35, it.z], 0, [0.95, 2.6, 0.95], [0.55, 0.11, 0.10], 0.15);
          const ringGlow = 1.4 + 0.8 * Math.sin(this.time * 6);
          r.drawTRS('sphere', [it.x, 2.55, it.z], 0, [0.28, 0.22, 0.28], [1.0, 0.76, 0.32], ringGlow);
          draws += 2;
        } else if (it.kind === 'note') {
          r.drawTRS('cube', [it.x, it.y, it.z], 0.3, [0.36, 0.04, 0.46], [0.92, 0.86, 0.72], 0.8);
          draws++;
        } else if (it.kind === 'secret') {
          const shift = it.opened ? 1.4 : 0;
          r.drawTRS('cube', [it.x, 1.4, it.z + shift], 0, [0.35, 2.5, 1.6], [0.24, 0.22, 0.26], it.opened ? 0.5 : 0.05);
          draws++;
        } else if (it.kind === 'stash' && !it.looted) {
          const pulse = 1.2 + 0.5 * Math.sin(this.time * 4);
          r.drawTRS('cube', [it.x, 0.45, it.z], 0, [0.75, 0.52, 0.50], [0.46, 0.32, 0.14], 0.3);
          r.drawTRS('sphere', [it.x, 0.95, it.z], 0, [0.22, 0.22, 0.22], [0.25, 0.96, 0.82], pulse);
          draws += 2;
        }
      }
      return draws;
    }

    drawHUD(ctx, ox, oy, scale, game) {
      if (!ctx || !game || game.menuMode || game.paused) return;
      ctx.save();
      ctx.textAlign = 'center';

      if (this.activeNote) {
        game.drawPanel?.(ctx, 480, 260, 960, 320, 'rgba(12, 10, 18, 0.96)', '#c9a252');
        ctx.fillStyle = '#ffda8a';
        ctx.font = 'bold 24px Georgia, serif';
        ctx.fillText(this.activeNote.title, 960, 320);
        ctx.fillStyle = '#efe8d5';
        ctx.font = '20px Georgia, serif';
        // Word-wrap text into lines
        const words = this.activeNote.text.split(' ');
        let line = '', y = 380;
        for (const w of words) {
          if ((line + w).length > 56) { ctx.fillText(line.trim(), 960, y); line = w + ' '; y += 34; }
          else line += w + ' ';
        }
        if (line.trim()) ctx.fillText(line.trim(), 960, y);
        ctx.fillStyle = '#8ef5d0';
        ctx.font = 'bold 16px "Segoe UI", sans-serif';
        ctx.fillText('[G] Закрыть', 960, 545);
        ctx.restore();
        return;
      }

      if (this.nearest) {
        game.drawPanel?.(ctx, 640, 730, 640, 50, 'rgba(10, 14, 22, 0.92)', '#c9a252');
        ctx.fillStyle = '#ffe29c';
        ctx.font = 'bold 20px "Segoe UI", sans-serif';
        ctx.fillText('[G]  ' + this.nearest.label, 960, 762);
      }
      ctx.restore();
    }

    dispose() {
      this.items = [];
      this.activeNote = null;
      this.nearest = null;
    }
  }

  LC.NoirInteractivity = NoirInteractivity;
})();
