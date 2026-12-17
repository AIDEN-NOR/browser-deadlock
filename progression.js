// Match-only progression. XP rolls over, souls and talent points are independent.
class Progression {
  static cost(level) { return 35 + (level - 1) * 6; }
  static advance(unit, xp) {
    const before = unit.level;
    unit.xp += xp;
    while (unit.level < 25 && unit.xp >= this.cost(unit.level)) {
      unit.xp -= this.cost(unit.level++);
    }
    if (unit.level === 25) unit.xp = 0;
    return unit.level - before;
  }

  constructor(game) {
    this.game = game;
    this.armies = {1:{level:1,xp:0}, '-1':{level:1,xp:0}};
    this.open = false;
    this.flash = 0;
    this.nodes = [];
    const hero = game.selectedHeroId;
    const paths = {
      maestro_noir: [['Дуэлянт','bulletDmg',4,'урона пули'],['Дирижёр','chainBounces',1,'цель цепи'],['Пиромант','spiritMult',.1,'силы умений']],
      sister_sulfur: [['Целитель','maxHp',55,'здоровья'],['Алхимик','fireRateMult',.09,'темпа огня'],['Чумной доктор','spiritMult',.12,'силы умений']],
      cobb_the_drowning: [['Бастион','armor',.04,'брони'],['Разрушитель','bulletDmg',5,'урона пули'],['Повелитель приливов','moveSpeed',.45,'скорости']]
    };
    this.paths = paths[hero] || paths.maestro_noir;
    this.growth = hero === 'cobb_the_drowning' ? 22 : 14;
    this.ranks = Array(9).fill(0);
  }

  gain(amount) {
    const g = this.game, p = g.player;
    if (g.directorActive || g.victory || p.level === 25) return;
    const gained = Progression.advance(p, amount);
    p.points += gained;
    p.maxHp += this.growth*gained;
    p.hp = Math.min(p.maxHp,p.hp + this.growth*gained);
    p.bulletDmg += gained;
    if (!gained && g.time < this.levelNoticeUntil) return;
    if (gained) this.levelNoticeUntil = g.time + 2;
    this.flash = g.time + (gained ? 2 : 1);
    this.notice = gained ? 'УРОВЕНЬ ' + p.level + '   +'+gained+' ОЧК.' : '+'+amount+' ОПЫТА';
    if (!gained) return;
    g.spawnBurstParticles(p.x,p.y+.8,p.z,[1,.76,.22],28,6,.22);
    g.audio.playSoulSecure([p.x,p.y,p.z]);
    g.checkAbilityUnlocks();
  }

  train(team, amount) {
    if (this.game.directorActive) return;
    const army = this.armies[team];
    if (Progression.advance(army,amount)) {
      for (const c of this.game.creeps) if (c.team === team && c.hp>0) this.scale(c);
    }
  }

  scale(c) {
    const level = this.armies[c.team].level;
    const hp = 5*(level-(c.level || 1));
    c.level = level;
    c.hp += hp;
    c.maxHp += hp;
  }

  requirement(i) {
    const row = Math.floor(i/3), rank = this.ranks[i];
    if (rank === (row===2 ? 1 : 5)) return 'Изучено';
    const min = [1,2,5,4,4,4,10,10,10][i] + rank;
    if (this.game.player.level < min) return 'Уровень '+min;
    if (row && this.ranks[i-3] < 2) return '2 ранга в узле выше';
    if (row===2 && this.ranks.slice(6).some(Boolean)) return 'Путь уже выбран';
    return '';
  }

  learn(i) {
    const p = this.game.player;
    if (!Number.isInteger(i) || i<0 || i>=9 || !p.points || this.requirement(i)) return false;
    p.points--;
    this.ranks[i]++;
    if (i>=3) {
      const [,stat,amount] = this.paths[i%3];
      const delta = amount*(i>=6 ? 3 : 1);
      p[stat] += delta;
      if (stat==='maxHp') p.hp += delta;
    }
    this.game.audio.playBuy();
    return true;
  }

  click(x,y) {
    const g=this.game, scale=Math.min(g.width/1920,g.height/1080);
    x=(x-g.width/2)/scale+960;
    y=(y-g.height/2)/scale+540;
    if (x>=1610 && x<=1710 && y>=70 && y<=160) {
      this.open=g.shopOpen=false;
      return;
    }
    const node=this.nodes.find(n=>x>=n.x && x<n.x+460 && y>=n.y && y<n.y+152);
    if (node) this.learn(node.i);
  }

  draw(ctx) {
    const g=this.game,p=g.player;
    const gold='#ffcf79', mint='#7df4d7', ivory='#fff0ce';
    ctx.save();
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    const label=(s,x,y,size,color=ivory)=> {
      ctx.font='bold '+size+'px Arial';
      ctx.fillStyle=color;
      ctx.fillText(s,x,y);
    };
    const panel=(x,y,w,h,col)=>g.drawPanel(ctx,x,y,w,h,'rgba(9,15,28,.96)',col);
    const xp=p.level===25?'МАКС.':p.xp+' / '+Progression.cost(p.level);
    if (!this.open) {
      panel(34,90,320,78,p.points?gold:mint);
      label('УР. '+p.level+'    ·    '+xp+'    ·    [T] Таланты +'+p.points,194,116,17,p.points?gold:mint);
      ctx.fillStyle='#384255';
      ctx.fillRect(50,140,288,9);
      ctx.fillStyle=mint;
      ctx.fillRect(50,140,288*(p.level===25?1:p.xp/Progression.cost(p.level)),9);
      if(this.flash>g.time) g.drawPill(ctx,960,730,this.notice,gold);
    } else {
      ctx.fillStyle='rgba(4,8,17,.82)';
      ctx.fillRect(0,0,1920,1080);
      panel(205,70,1510,940,gold);
      label('×',1660,118,48,gold);
      label(g.getHeroData().name.toUpperCase()+'    /    РАЗВИТИЕ',960,133,40);
      label('Уровень '+p.level+'   ·   Опыт '+xp+'   ·   Очков развития '+p.points,960,193,27,mint);
      this.nodes=[];
      this.ranks.forEach((rank,i)=>{
        const col=i%3,row=Math.floor(i/3),x=245+485*col,y=250+211*row;
        const key='QER'[col], [name,,amount,unit]=this.paths[col];
        const reason=this.requirement(i), ready=!reason && p.points;
        const color=ready?gold:rank?mint:'#8391aa';
        const title=[key+'   '+g.getHeroData().abilities[key].name,name,'Мастерство · '+name][row];
        const desc=row ? '+'+Number((amount*(row===2?3:1)).toFixed(2))+' '+unit : '−6% времени перезарядки';
        if (row) {
          ctx.fillStyle=color;
          ctx.fillRect(x+228,y-59,4,59);
        }
        panel(x,y,460,152,color);
        label(title,x+230,y+34,22,color);
        label(desc,x+230,y+77,22);
        label(rank+'/'+(row===2?1:5)+'   ·   '+(reason || (ready?'Изучить за 1 очко':'Нет очков')),x+230,y+119,20,color);
        this.nodes.push({x,y,i});
      });
      label('Выберите одно мастерство за матч. Каждый ранг усиливает указанный эффект.',960,880,22);
      label('[T] Закрыть     ·     [B] Лавка     ·     Alt + Q / E / R   Быстрый ранг',960,948,22,gold);
    }
    ctx.restore();
  }
}
