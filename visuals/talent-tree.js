// visuals/talent-tree.js — Classic 3-Branch RPG Talent Tree UI (1949 Noir Art-Deco Style)
// Replaces the flat row-by-row Curiosity Shop with a branching 3-column Talent Tree:
//   - 3 atmospheric branch panels: Weapon (Amber/Crimson), Vitality (Emerald/Teal), Spirit (Violet/Indigo)
//   - Branching node layout with glowing prerequisite arrows (dim when locked, radiant gold when active)
//   - 12 unique custom-drawn vector talent icons in square beveled frames with WoW-style rank badges (0/1, 1/1)
//   - Live hover tooltip showing full description, cost, and prerequisite status
//   - 100% compatible with game.shopCatalog, game.buyItem(), game.locked(), and tests/core.test.cjs
(function () {
  'use strict';

  // Tree coordinates & Skill Synergy metadata for every talent node
  const NODE_LAYOUT = {
    // Weapon branch
    w1: { u: 0.50, row: 0, parents: [], skill: 'Q', synergy: 'Синергия [Q]: -20% КД и +2 патрона при применении Q' },
    w2: { u: 0.25, row: 1, parents: ['w1'], skill: 'E', synergy: 'Синергия [E]: +30% критического урона умения E' },
    w3: { u: 0.75, row: 1, parents: ['w1'], skill: 'Q·E', synergy: 'Синергия [Q/E]: каст Q или E возвращает +3 патрона' },
    w4: { u: 0.50, row: 2, parents: ['w2', 'w3'], capstone: true, skill: 'Q·R', synergy: 'Синергия [Q/R]: Q +35% урона/дальности; +25% урона пуль в R' },
    // Vitality branch
    v1: { u: 0.50, row: 0, parents: [], skill: 'E', synergy: 'Синергия [E]: каст E даёт щит +90 HP на 3.5 с (суммируется у Кобба)' },
    v2: { u: 0.25, row: 1, parents: ['v1'], skill: 'Q·R', synergy: 'Синергия [Q/R]: 20% урона от Q и R исцеляет героя' },
    v3: { u: 0.75, row: 1, parents: ['v1'], skill: 'Q', synergy: 'Синергия [Q]: применение Q мгновенно восстанавливает 1 заряд рывка' },
    v4: { u: 0.50, row: 2, parents: ['v2', 'v3'], capstone: true, skill: 'R', synergy: 'Синергия [R]: ультимейт R лечит +220 HP и снимает 35% КД Q и E' },
    // Spirit branch
    s1: { u: 0.50, row: 0, parents: [], skill: 'Q', synergy: 'Синергия [Q]: x2 длительность ожога / яда / замедления от Q' },
    s2: { u: 0.25, row: 1, parents: ['s1'], skill: 'E', synergy: 'Синергия [E]: +40% радиус и дальность цепи/выкачки/стяжки E' },
    s3: { u: 0.75, row: 1, parents: ['s1'], skill: 'E·R', synergy: 'Синергия [E/R]: мгновенно открывает умения E и R + -35% КД' },
    s4: { u: 0.50, row: 2, parents: ['s2', 's3'], capstone: true, skill: 'R', synergy: 'Синергия [R]: +3 м радиуса, +2 с длительности и +25% частоты импульсов R' },
  };

  const BRANCHES = [
    {
      key: 'weapon',
      title: 'ОРУЖИЕ',
      sub: 'ОГНЕВАЯ МОЩЬ',
      col: '#ff9640',
      bgTop: 'rgba(92, 32, 16, 0.52)',
      bgBot: 'rgba(18, 10, 12, 0.92)',
      accentGlow: 'rgba(255, 140, 52, 0.26)',
    },
    {
      key: 'vitality',
      title: 'ЖИВУЧЕСТЬ',
      sub: 'СТОЙКОСТЬ И КРОВЬ',
      col: '#42e384',
      bgTop: 'rgba(18, 72, 52, 0.50)',
      bgBot: 'rgba(10, 18, 16, 0.92)',
      accentGlow: 'rgba(66, 227, 132, 0.24)',
    },
    {
      key: 'spirit',
      title: 'МИСТИКА',
      sub: 'ОККУЛЬТНЫЙ ДАР',
      col: '#b875ff',
      bgTop: 'rgba(58, 24, 96, 0.54)',
      bgBot: 'rgba(14, 10, 24, 0.92)',
      accentGlow: 'rgba(184, 117, 255, 0.26)',
    },
  ];

  class TalentTreeUI {
    constructor(game) {
      this.game = game;
      this.hoverId = null;
      this.mouseX = -1;
      this.mouseY = -1;
    }

    onMouseMove(clientX, clientY) {
      const g = this.game;
      if (!g.shopOpen || !g.glCanvas) return;
      const rect = g.glCanvas.getBoundingClientRect();
      this.mouseX = ((clientX - rect.left) / rect.width) * g.width;
      this.mouseY = ((clientY - rect.top) / rect.height) * g.height;
    }

    render(ctx) {
      const g = this.game;
      const p = g.player;
      const time = g.time || 0;

      // Dark atmospheric backdrop
      ctx.fillStyle = 'rgba(5, 6, 12, 0.74)';
      ctx.fillRect(0, 0, 1920, 1080);

      // Outer Art-Deco frame
      const sx = 240, sy = 105, sw = 1440, sh = 855;
      g.drawPanel(ctx, sx, sy, sw, sh, 'rgba(12, 13, 21, 0.97)', '#d9a84e');

      // Header bar
      ctx.textAlign = 'left';
      ctx.font = '900 28px "Georgia", serif';
      ctx.fillStyle = '#ffe3a8';
      ctx.fillText('ДЕРЕВО ТАЛАНТОВ · КОНТРАКТ 1949', sx + 36, sy + 50);

      ctx.font = '700 13px "Georgia", serif';
      ctx.fillStyle = '#a89f8e';
      const eUnl = g.isAbilityUnlocked ? g.isAbilityUnlocked('E') : true;
      const rUnl = g.isAbilityUnlocked ? g.isAbilityUnlocked('R') : true;
      const unlockHint = !eUnl
        ? '1-й талант откроет умение [E] · 2-й талант откроет ультимейт [R] · [B] или [ESC] — закрыть'
        : (!rUnl
          ? 'Умение [E] открыто! Ещё 1 талант откроет ультимейт [R] · [B] или [ESC] — закрыть'
          : 'Все умения [Q / E / R] открыты! Усиливайте их синергиями · [B] или [ESC] — закрыть');
      ctx.fillText(unlockHint, sx + 36, sy + 74);

      // Souls counter pill
      ctx.textAlign = 'right';
      ctx.font = '900 26px "Georgia", serif';
      ctx.fillStyle = '#ffc14d';
      ctx.fillText(`🔮 ${p.souls} ДУШ`, sx + sw - 36, sy + 52);

      const totalOwned = p.ownedItems.size;
      ctx.font = '700 13px "Georgia", serif';
      ctx.fillStyle = '#cbbba2';
      ctx.fillText(`ИЗУЧЕНО ТАЛАНТОВ: ${totalOwned} / ${g.shopCatalog.length}`, sx + sw - 36, sy + 74);

      // Divider line
      ctx.strokeStyle = 'rgba(217, 168, 78, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx + 28, sy + 90);
      ctx.lineTo(sx + sw - 28, sy + 90);
      ctx.stroke();

      g.shopHitboxes = [];
      let hoveredItem = null;
      let hoveredPos = null;
      const t = ctx.getTransform();

      const colW = 444;
      const colGap = 22;
      const colStartX = sx + 32;
      const colY = sy + 106;
      const colH = 616;
      const rowY = [colY + 132, colY + 318, colY + 516];
      const nodeSize = 94;

      // Render all 3 Talent Tree columns
      BRANCHES.forEach((br, colIdx) => {
        const bx = colStartX + colIdx * (colW + colGap);

        // Atmospheric themed gradient backdrop per branch (WoW-inspired)
        const bgGrad = ctx.createLinearGradient(bx, colY, bx, colY + colH);
        bgGrad.addColorStop(0, br.bgTop);
        bgGrad.addColorStop(0.55, 'rgba(16, 17, 27, 0.88)');
        bgGrad.addColorStop(1, br.bgBot);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(bx, colY, colW, colH);

        // Subtle Art-Deco sunburst rays in top background of each branch
        ctx.save();
        ctx.beginPath();
        ctx.rect(bx, colY, colW, colH);
        ctx.clip();
        const rcx = bx + colW * 0.5, rcy = colY + 60;
        const radG = ctx.createRadialGradient(rcx, rcy, 10, rcx, rcy, 280);
        radG.addColorStop(0, br.accentGlow);
        radG.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = radG;
        ctx.fillRect(bx, colY, colW, colH);
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.lineWidth = 1.2;
        for (let k = -3; k <= 3; k++) {
          ctx.beginPath();
          ctx.moveTo(rcx, colY);
          ctx.lineTo(rcx + k * 95, colY + colH);
          ctx.stroke();
        }
        ctx.restore();

        // Branch border
        ctx.strokeStyle = br.col + '88';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, colY, colW, colH);

        // Branch Header
        const items = g.shopCatalog.filter(it => it.branch === br.key);
        const branchOwned = items.filter(it => p.ownedItems.has(it.id)).length;
        ctx.textAlign = 'center';
        ctx.font = '900 20px "Georgia", serif';
        ctx.fillStyle = br.col;
        ctx.fillText(br.title, bx + colW * 0.5, colY + 34);
        ctx.font = '700 12px "Georgia", serif';
        ctx.fillStyle = '#c8bfb0';
        ctx.fillText(`${br.sub} · ${branchOwned}/${items.length}`, bx + colW * 0.5, colY + 55);

        // Precompute node centers
        const centers = {};
        for (const it of items) {
          const lay = NODE_LAYOUT[it.id] || { u: 0.5, row: 0, parents: [] };
          centers[it.id] = {
            x: bx + lay.u * colW,
            y: rowY[lay.row],
            lay,
            item: it,
          };
        }

        // 1. Draw connecting prerequisite arrows FIRST (underneath node tiles)
        for (const it of items) {
          const dst = centers[it.id];
          const isLocked = g.locked(it);
          const isOwned = p.ownedItems.has(it.id);

          for (const pid of dst.lay.parents) {
            const src = centers[pid];
            if (!src) continue;
            const parentOwned = p.ownedItems.has(pid);
            const activeArrow = isOwned || (parentOwned && !isLocked);

            this._drawTreeArrow(
              ctx,
              src.x, src.y + nodeSize * 0.5 + 4,
              dst.x, dst.y - nodeSize * 0.5 - 6,
              activeArrow,
              isOwned ? '#ffd166' : br.col
            );
          }
        }

        // 2. Draw each Talent Node Tile
        for (const it of items) {
          const c = centers[it.id];
          const nx = c.x - nodeSize * 0.5;
          const ny = c.y - nodeSize * 0.5;
          const owned = p.ownedItems.has(it.id);
          const locked = g.locked(it);
          const canAfford = !locked && !owned && p.souls >= it.cost;

          // Register hitbox in transformed screen space (for clicks & core.test.cjs!)
          const hx = nx * t.a + t.e;
          const hy = ny * t.d + t.f;
          const hw = nodeSize * t.a;
          const hh = nodeSize * t.d;
          g.shopHitboxes.push({ id: it.id, x: hx, y: hy, w: hw, h: hh });

          const isHover = (this.mouseX >= hx && this.mouseX <= hx + hw && this.mouseY >= hy && this.mouseY <= hy + hh)
            || g.highlightedShopId === it.id;
          if (isHover) {
            hoveredItem = it;
            hoveredPos = { x: c.x, y: c.y, branch: br };
          }

          // Node Tile Frame
          ctx.save();
          if (c.lay.capstone) {
            // Subtle crown halo behind capstone
            const pulse = 0.75 + 0.25 * Math.sin(time * 3.5);
            ctx.strokeStyle = owned ? `rgba(255, 209, 102, ${0.7 * pulse})` : (locked ? 'rgba(120,120,130,0.22)' : br.col + '88');
            ctx.lineWidth = 2.5;
            ctx.strokeRect(nx - 6, ny - 6, nodeSize + 12, nodeSize + 12);
          }

          // Tile fill
          ctx.fillStyle = owned
            ? 'rgba(42, 34, 16, 0.96)'
            : (locked ? 'rgba(18, 19, 24, 0.94)' : (isHover ? 'rgba(34, 32, 48, 0.98)' : 'rgba(20, 22, 32, 0.95)'));
          ctx.fillRect(nx, ny, nodeSize, nodeSize);

          // Draw unique talent icon inside tile
          const iconCol = owned ? '#ffd97d' : (locked ? '#686b74' : br.col);
          this._drawTalentIcon(ctx, c.x, c.y - 4, it.id, iconCol, locked);

          // Double Art-Deco bevel border
          ctx.strokeStyle = owned
            ? '#ffd166'
            : (isHover ? '#ffe89e' : (canAfford ? br.col : (locked ? '#444854' : 'rgba(200,190,175,0.45)')));
          ctx.lineWidth = owned || isHover ? 3.2 : (canAfford ? 2.4 : 1.8);
          ctx.strokeRect(nx, ny, nodeSize, nodeSize);

          // Inner bevel hairline
          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 1;
          ctx.strokeRect(nx + 4, ny + 4, nodeSize - 8, nodeSize - 8);

          // Top-left Skill Synergy Badge ("[Q]", "[E]", "[R]")
          if (c.lay.skill) {
            const sbw = c.lay.skill.length > 2 ? 36 : 26;
            const sbh = 18;
            ctx.fillStyle = '#0c0d14';
            ctx.fillRect(nx - 3, ny - 3, sbw, sbh);
            ctx.strokeStyle = owned ? '#ffd166' : (locked ? '#4d515e' : br.col);
            ctx.lineWidth = 1.4;
            ctx.strokeRect(nx - 3, ny - 3, sbw, sbh);
            ctx.textAlign = 'center';
            ctx.font = '900 10px "Segoe UI", sans-serif';
            ctx.fillStyle = owned ? '#ffe07a' : (locked ? '#7c808c' : br.col);
            ctx.fillText(c.lay.skill, nx - 3 + sbw * 0.5, ny - 3 + 13);
          }

          // WoW-style Rank Badge in bottom-right corner ("1/1" or "0/1")
          const bw = 34, bh = 20;
          const rbx = nx + nodeSize - bw + 4;
          const rby = ny + nodeSize - bh + 4;
          ctx.fillStyle = '#0c0d14';
          ctx.fillRect(rbx, rby, bw, bh);
          ctx.strokeStyle = owned ? '#ffd166' : (canAfford ? '#5ef298' : '#555866');
          ctx.lineWidth = 1.6;
          ctx.strokeRect(rbx, rby, bw, bh);
          ctx.textAlign = 'center';
          ctx.font = '900 12px "Segoe UI", sans-serif';
          ctx.fillStyle = owned ? '#ffd166' : (canAfford ? '#6ef7a3' : '#8d909c');
          ctx.fillText(owned ? '1/1' : '0/1', rbx + bw * 0.5, rby + 14);

          // Node short title + soul cost cleanly underneath tile
          ctx.textAlign = 'center';
          ctx.font = '800 13px "Georgia", serif';
          ctx.fillStyle = owned ? '#ffe59e' : (locked ? '#7c808c' : '#f2e8d4');
          ctx.fillText(it.name, c.x, ny + nodeSize + 20);

          ctx.font = '800 12px "Segoe UI", sans-serif';
          ctx.fillStyle = owned ? '#6ef7a3' : (locked ? '#6b6f7b' : (canAfford ? '#ffc45c' : '#d47a6a'));
          const statusTxt = owned ? '✓ ИЗУЧЕНО' : (locked ? '🔒 НУЖНЫ 2 В ВЕТКЕ' : `🔮 ${it.cost}`);
          ctx.fillText(statusTxt, c.x, ny + nodeSize + 37);
          ctx.restore();
        }
      });

      // Bottom Inspection / Tooltip Bar (always visible — shows hovered talent details or helpful prompt)
      const tipX = sx + 32, tipY = sy + sh - 114, tipW = sw - 64, tipH = 92;
      g.drawPanel(ctx, tipX, tipY, tipW, tipH, 'rgba(18, 19, 30, 0.96)', hoveredItem ? hoveredPos.branch.col : 'rgba(217, 168, 78, 0.45)');

      if (hoveredItem) {
        const owned = p.ownedItems.has(hoveredItem.id);
        const locked = g.locked(hoveredItem);
        const missing = hoveredItem.cost - p.souls;
        const lay = NODE_LAYOUT[hoveredItem.id] || {};

        ctx.textAlign = 'left';
        ctx.font = '900 19px "Georgia", serif';
        ctx.fillStyle = owned ? '#ffd166' : hoveredPos.branch.col;
        ctx.fillText(`${hoveredItem.name.toUpperCase()}  (${hoveredPos.branch.title})`, tipX + 24, tipY + 28);

        ctx.font = '700 14px "Segoe UI", sans-serif';
        ctx.fillStyle = '#efe6d6';
        ctx.fillText(hoveredItem.desc, tipX + 24, tipY + 52);

        if (lay.synergy) {
          ctx.font = '800 14px "Segoe UI", sans-serif';
          ctx.fillStyle = '#ffd97d';
          ctx.fillText(`✦ ${lay.synergy}`, tipX + 24, tipY + 76);
        }

        ctx.textAlign = 'right';
        ctx.font = '900 18px "Georgia", serif';
        if (owned) {
          ctx.fillStyle = '#6ef7a3';
          ctx.fillText('✓ ТАЛАНТ ИЗУЧЕН (РАНГ 1/1)', tipX + tipW - 24, tipY + 52);
        } else if (locked) {
          ctx.fillStyle = '#ff8a75';
          ctx.fillText(`🔒 ЗАБЛОКИРОВАНО · ИЗУЧИТЕ 2 ТАЛАНТА ВЕТКИ «${hoveredPos.branch.title}»`, tipX + tipW - 24, tipY + 52);
        } else if (missing > 0) {
          ctx.fillStyle = '#f2a65a';
          ctx.fillText(`СТОИМОСТЬ: ${hoveredItem.cost} ДУШ (НУЖНО ЕЩЁ ${missing})`, tipX + tipW - 24, tipY + 52);
        } else {
          ctx.fillStyle = '#ffe07a';
          ctx.fillText(`✦ НАЖМИТЕ ДЛЯ ИЗУЧЕНИЯ · ${hoveredItem.cost} ДУШ`, tipX + tipW - 24, tipY + 52);
        }
      } else {
        ctx.textAlign = 'center';
        ctx.font = '700 16px "Georgia", serif';
        ctx.fillStyle = '#b9b0a0';
        ctx.fillText('Наведите курсор на любой узел дерева, чтобы увидеть описание и требования, или кликните для изучения таланта.', tipX + tipW * 0.5, tipY + 52);
      }
    }

    _drawTreeArrow(ctx, x1, y1, x2, y2, active, col) {
      ctx.save();
      const midY = (y1 + y2) * 0.5;
      ctx.strokeStyle = active ? col : 'rgba(120, 126, 145, 0.35)';
      ctx.lineWidth = active ? 4.2 : 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (active) {
        ctx.shadowColor = col;
        ctx.shadowBlur = 12;
      }

      // Clean orthogonal RPG tree elbow connector
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, midY);
      ctx.lineTo(x2, midY);
      ctx.lineTo(x2, y2 - 6);
      ctx.stroke();

      // Arrowhead pointing into child node
      ctx.fillStyle = active ? col : 'rgba(120, 126, 145, 0.45)';
      ctx.beginPath();
      ctx.moveTo(x2, y2 + 2);
      ctx.lineTo(x2 - 7, y2 - 10);
      ctx.lineTo(x2 + 7, y2 - 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawTalentIcon(ctx, cx, cy, id, col, locked) {
      ctx.save();
      ctx.translate(cx, cy);
      if (locked) ctx.globalAlpha = 0.55;

      // Soft inner glow behind icon
      if (!locked) {
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
        g.addColorStop(0, col + '44');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (id === 'w1') {
        // Rapid Barrel / Twin Fire Rate Stripes
        ctx.beginPath();
        ctx.moveTo(-18, -8); ctx.lineTo(14, -8); ctx.lineTo(6, -15);
        ctx.moveTo(-14, 2); ctx.lineTo(18, 2); ctx.lineTo(10, -5);
        ctx.moveTo(-18, 12); ctx.lineTo(12, 12); ctx.lineTo(4, 5);
        ctx.stroke();
      } else if (id === 'w2') {
        // Runic Bullets (3 glowing shells)
        for (let i = -1; i <= 1; i++) {
          const ox = i * 11, oy = Math.abs(i) * 4;
          ctx.beginPath();
          ctx.moveTo(ox - 3.5, 14 + oy); ctx.lineTo(ox - 3.5, -4 + oy);
          ctx.quadraticCurveTo(ox, -16 + oy, ox + 3.5, -4 + oy);
          ctx.lineTo(ox + 3.5, 14 + oy); ctx.closePath();
          ctx.fillStyle = col + '55';
          ctx.fill();
          ctx.stroke();
        }
      } else if (id === 'w3') {
        // Titanium Revolver Cylinder (6 chambers)
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, Math.PI * 2);
        ctx.fillStyle = col + '28';
        ctx.fill();
        ctx.stroke();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 10, Math.sin(a) * 10, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
        }
      } else if (id === 'w4') {
        // Capstone: Last Chord (Radiant Golden Crosshair + Star)
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -22); ctx.lineTo(5, -5); ctx.lineTo(22, 0); ctx.lineTo(5, 5);
        ctx.lineTo(0, 22); ctx.lineTo(-5, 5); ctx.lineTo(-22, 0); ctx.lineTo(-5, -5); ctx.closePath();
        ctx.fillStyle = col + '66';
        ctx.fill();
        ctx.stroke();
      } else if (id === 'v1') {
        // Occult Armor Shield
        ctx.beginPath();
        ctx.moveTo(0, -19); ctx.lineTo(16, -11); ctx.lineTo(14, 6); ctx.lineTo(0, 19); ctx.lineTo(-14, 6); ctx.lineTo(-16, -11);
        ctx.closePath();
        ctx.fillStyle = col + '3a';
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.moveTo(-7, 0); ctx.lineTo(7, 0);
        ctx.stroke();
      } else if (id === 'v2') {
        // Soul Lifesteal Chalice / Crimson-Emerald Heart Drop
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.bezierCurveTo(16, -2, 18, 16, 0, 18);
        ctx.bezierCurveTo(-18, 16, -16, -2, 0, -18);
        ctx.fillStyle = col + '48';
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-4, 4, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#d8ffe8';
        ctx.fill();
      } else if (id === 'v3') {
        // Kinetic Winged Boots
        ctx.beginPath();
        ctx.moveTo(-14, -14); ctx.lineTo(-2, -14); ctx.lineTo(-2, 4); ctx.lineTo(15, 7); ctx.lineTo(15, 15); ctx.lineTo(-14, 15); ctx.closePath();
        ctx.fillStyle = col + '42';
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-18, -6); ctx.lineTo(-9, -6);
        ctx.moveTo(-20, 0); ctx.lineTo(-10, 0);
        ctx.stroke();
      } else if (id === 'v4') {
        // Capstone: Second Wind (Spread Wings + Pulse)
        ctx.beginPath();
        ctx.moveTo(0, 10); ctx.quadraticCurveTo(-18, 6, -22, -12); ctx.quadraticCurveTo(-8, -8, 0, -2);
        ctx.quadraticCurveTo(8, -8, 22, -12); ctx.quadraticCurveTo(18, 6, 0, 10);
        ctx.fillStyle = col + '55';
        ctx.fill();
        ctx.stroke();
      } else if (id === 's1') {
        // Pyromancer Seal (Flame inside circle)
        ctx.beginPath();
        ctx.moveTo(0, -19);
        ctx.quadraticCurveTo(15, -4, 11, 11);
        ctx.quadraticCurveTo(6, 18, 0, 18);
        ctx.quadraticCurveTo(-6, 18, -11, 11);
        ctx.quadraticCurveTo(-15, -4, 0, -19);
        ctx.fillStyle = col + '4a';
        ctx.fill();
        ctx.stroke();
      } else if (id === 's2') {
        // Tesla Coil (Spire + Electric Rings)
        ctx.beginPath();
        ctx.moveTo(0, -17); ctx.lineTo(0, 17);
        ctx.moveTo(-10, 17); ctx.lineTo(10, 17);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -15, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-16, -6); ctx.lineTo(-7, -2); ctx.lineTo(-13, 4);
        ctx.moveTo(16, -6); ctx.lineTo(7, -2); ctx.lineTo(13, 4);
        ctx.stroke();
      } else if (id === 's3') {
        // Hourglass of Chronos (Cooldown Reduction)
        ctx.beginPath();
        ctx.moveTo(-13, -17); ctx.lineTo(13, -17);
        ctx.lineTo(2, 0); ctx.lineTo(13, 17); ctx.lineTo(-13, 17); ctx.lineTo(-2, 0); ctx.closePath();
        ctx.fillStyle = col + '3f';
        ctx.fill();
        ctx.stroke();
      } else {
        // s4 Capstone: Eye of the Hurricane (Swirling Storm Vortex)
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0.2, Math.PI * 1.4);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 12, Math.PI * 1.1, Math.PI * 2.35);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  window.TalentTreeUI = TalentTreeUI;
})();
