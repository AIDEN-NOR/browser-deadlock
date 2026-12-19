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
    // Each path contains a skill, two parallel upgrades, a junction and a mastery.
    const book = {
      maestro_noir: [
        ['Дуэлянт','Искра', ['Меткий глаз','bulletDmg',4,'урона пули'],['Ловкий палец','fireRateMult',.08,'к темпу огня'],['Латунная гильза','maxAmmo',2,'патрона'],['Канонада','burn',3,'с горения от Q']],
        ['Дирижёр','Отзвук', ['Резонанс','chainBounces',1,'цель цепи E'],['Аллегро','moveSpeed',.4,'м/с скорости'],['Камертон','spiritMult',.08,'к силе умений'],['Бис','tempo',4,'с ускорения от E']],
        ['Пиромант','Увертюра', ['Жар рампы','spiritMult',.1,'к силе умений'],['Бархат','maxHp',50,'здоровья'],['Сцена','zone',.8,'м радиуса R'],['Крещендо','duration',3,'с действия R']]
      ],
      sister_sulfur: [
        ['Целитель','Настой', ['Перевязка','maxHp',55,'здоровья'],['Антидот','allyHeal',20,'к лечению союзников Q'],['Полевой врач','moveSpeed',.45,'м/с скорости'],['Реанимация','allyHeal',120,'к лечению союзников Q']],
        ['Алхимик','Реакция', ['Катализатор','fireRateMult',.09,'к темпу огня'],['Токсин','poison',.65,'с отравления от Q'],['Экстракт','siphon',.1,'к доле лечения E'],['Приговор','mark',5,'с метки от E']],
        ['Чумной доктор','Седация', ['Концентрат','spiritMult',.12,'к силе умений'],['Изоляция','armor',.03,'брони'],['Карантин','duration',.7,'с действия R'],['Лазарет','zone',5,'м радиуса купола R']]
      ],
      ren: [
        ['Иай','Рассечение',['Острие','bulletDmg',3,'урона'],['Темп','fireRateMult',.07,'к скорости атак'],['Длинный клинок','cleave',.4,'м радиуса Q'],['Красная луна','cleavePower',.36,'урона Q']],
        ['Стойка','Равновесие',['Ламелляр','armor',.025,'брони'],['Дыхание','maxHp',45,'здоровья'],['Отвод','shield',32,'к щиту E'],['Полная луна','shieldTime',2,'с стойки']],
        ['Сакура','Вихрь',['Шаг ветра','moveSpeed',.35,'м/с скорости'],['Дух','spiritMult',.07,'к силе умений'],['Листопад','zone',.5,'м радиуса R'],['Иней','duration',1,'с замедления R']]
      ],
      cobb_the_drowning: [
        ['Бастион','Прибой', ['Чугун','armor',.04,'брони'],['Балласт','maxHp',70,'здоровья'],['Солевой панцирь','shield',50,'к щиту E'],['Волнорез','shieldTime',5,'с действия щита E']],
        ['Разрушитель','Закалка', ['Тяжёлый якорь','bulletDmg',5,'базового урона'],['Абордаж','lifesteal',.035,'вампиризма'],['Широкий замах','cleave',.5,'м радиуса Q'],['Крушение','cleavePower',.6,'урона удара Q']],
        ['Прилив','Глубина', ['Быстрина','moveSpeed',.45,'м/с скорости'],['Напор','spiritMult',.09,'к силе умений'],['Водоворот','zone',.8,'м радиуса R'],['Бездна','duration',3,'с действия R']]
      ]
    };
    this.paths = book[hero] || book.maestro_noir;
    this.growth = hero === 'cobb_the_drowning' ? 22 : 14;
    // IDs 0–2 are shared with cooldown calculations and Alt shortcuts.
    this.ranks = Array(15).fill(0);
    this.bonus = Object.create(null);
    this.hover = null;
    this.focus = 0;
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

  talent(i) {
    const path=this.paths[i%3];
    if(i<3)return [path[1], 'cooldown', .06, 'к сокращению отката '+ 'QER'[i]];
    return path[[0,2,5,3,4][Math.floor(i/3)]];
  }

  cap(i) { return [5,3,1,3,2][Math.floor(i/3)]; }

  requirement(i) {
    const col=i%3, rank=this.ranks[i];
    if(rank>=this.cap(i))return 'Изучено';
    if(i>=6 && i<9 && this.ranks.slice(6,9).some(Boolean))return 'Мастерство уже выбрано';
    const min=[1,2,5,4,4,5,10,10,10,4,4,5,7,7,7][i]+rank;
    if(this.game.player.level<min)return 'Нужен уровень '+min;
    if(i<3)return '';
    if(i>=6 && i<9 && !this.ranks[col+12])return 'Нужен талант «'+this.talent(col+12)[0]+'»';
    if(this.ranks[col]<2)return 'Нужно 2 ранга «'+this.talent(col)[0]+'»';
    if(i>=12 && Math.max(this.ranks[col+3],this.ranks[col+9])<2)
      return 'Нужно 2 ранга в одном из двух ответвлений';
    return '';
  }

  learn(i) {
    const p=this.game.player;
    if(!Number.isInteger(i)||i<0||i>=this.ranks.length||!p.points||this.requirement(i))return false;
    this.focus=i;
    p.points--;
    this.ranks[i]++;
    if(i>=3){
      const [,stat,amount]=this.talent(i);
      if(typeof p[stat]==='number'){
        p[stat]+=amount;
        if(stat==='maxHp')p.hp+=amount;
        if(stat==='maxAmmo')p.ammo+=amount;
      }else this.bonus[stat]=(this.bonus[stat]||0)+amount;
    }
    this.game.audio.playBuy();
    return true;
  }

  target(x,y){
    const g=this.game, scale=Math.min(g.width/1920,g.height/1080);
    x=(x-g.width/2)/scale+960;
    y=(y-g.height/2)/scale+540;
    if(x>=1710 && x<=1810 && y>=42 && y<=137)return -1;
    return this.nodes.find(n=>Math.abs(x-n.x)<101 && y>=n.y-49 && y<=n.y+68)?.i ?? null;
  }

  click(x,y){
    const i=this.target(x,y);
    if(i===-1){this.open=this.game.shopOpen=false;return;}
    if(i!==null){this.focus=this.hover=i;this.learn(i);}
  }

  draw(c) {
    const g=this.game,p=g.player;
    if(!this.open){
      if(this.flash>g.time)g.drawPill(c,960,730,this.notice,'#ffcf79');
      return;
    }
    const gold='#ffd58b',cream='#fff0d3',quiet='#abb4c6',ink='#101521';
    const colors=['#ffaf66','#66e4c4','#c29aff'];
    const text=(s,x,y,size,color=cream,align='center',max=1500,font='Arial')=>{
      c.font='bold '+size+'px '+font;c.textAlign=align;c.fillStyle=color;c.fillText(s,x,y,max);
    };
    const line=(x,y,X,Y,color,w=2)=>{
      c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
    };
    const disc=(x,y,r,fill,edge,w=2)=>{
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();
      c.lineWidth=w;c.strokeStyle=edge;c.stroke();
    };
    c.save();c.textBaseline='middle';
    c.fillStyle='#030610ce';c.fillRect(0,0,1920,1080);
    g.drawPanel(c,115,35,1690,1010,'#0c101cf7','#b28e56');
    text('Древо талантов',164,91,46,gold,'left',470,'Georgia');
    text(g.getHeroData().name.toUpperCase()+'   /   УР. '+p.level,960,80,27);
    text(p.level===25?'Высший уровень':p.xp+' / '+Progression.cost(p.level)+' опыта',960,115,20,quiet);
    text('Очки развития   '+p.points,1660,94,29,gold,'right');
    text('×',1760,90,44,quiet);
    this.nodes=[];
    const active=this.hover>=0 && this.hover!==null?this.hover:this.focus;
    const icons={bulletDmg:'w2',maxAmmo:'w3',fireRateMult:'w1',moveSpeed:'v3',maxHp:'v1',
      armor:'v1',shield:'v1',shieldTime:'s3',allyHeal:'v4',poison:'v2',lifesteal:'v2',
      mark:'w4',siphon:'v2',chainBounces:'s2',tempo:'w1',burn:'s1',spiritMult:'s1',
      duration:'s3',zone:'s4',cleave:'w4',cleavePower:'w2'};
    for(let b=0;b<3;b++){
      const x=440+b*520,col=colors[b];
      g.drawPanel(c,x-248,151,496,713,col+'0b',col+'50');
      text(this.paths[b][0].toUpperCase(),x,195,31,col,'center',458,'Georgia');
      text('QER'[b]+'   ·   '+g.getHeroData().abilities['QER'[b]].name,x,233,19,quiet,'center',450);
      const points=[[b,x,309],[b+3,x-119,476],[b+9,x+119,476],[b+12,x,630],[b+6,x,788]];
      const connect=(a,d,on)=>{
        const [,ax,ay]=points[a],[,dx,dy]=points[d];
        const mid=(ay+dy)/2+11;
        c.beginPath();c.moveTo(ax,ay);c.bezierCurveTo(ax,mid,dx,mid,dx,dy);
        c.strokeStyle=on?col:'#465064';c.lineWidth=on?5:3;c.stroke();
      };
      for(const k of [1,2]){
        connect(0,k,this.ranks[b]>=2);
        connect(k,3,this.ranks[points[k][0]]>=2);
      }
      connect(3,4,this.ranks[b+12]>=1);
      for(const [i,nx,ny] of points){
        this.nodes.push({i,x:nx,y:ny});
        const rank=this.ranks[i],master=i===b+6;
        const locked=!!this.requirement(i)&&!rank;
        const edge=locked?'#596377':rank?col:gold;
        c.save();c.translate(nx,ny);
        if(i===active||rank){c.shadowBlur=19;c.shadowColor=edge;}
        if(master){
          c.save();c.rotate(Math.PI/4);c.fillStyle=ink;c.fillRect(-38,-38,76,76);
          c.strokeStyle=edge;c.lineWidth=3;c.strokeRect(-38,-38,76,76);c.restore();
        }
        disc(0,0,42,ink,edge,i===active?5:2);c.shadowBlur=0;
        disc(0,0,36,col+(locked?'09':'24'),edge+'88');
        if(i<3 && g.talentTree)g.drawAbilityIcon(c,0,0,g.selectedHeroId+'_'+'QER'[b],locked?quiet:col);
        else g.talentTree?._drawTalentIcon(c,0,0,icons[this.talent(i)[1]],locked?quiet:col,locked);
        c.fillStyle=ink;c.fillRect(12,17,53,27);
        text(rank+'/'+this.cap(i),38,31,20,edge);
        c.fillStyle='#121725';c.fillRect(-91,47,182,26);
        text(this.talent(i)[0],0,60,21,locked?quiet:cream,'center',180);
        c.restore();
      }
    }
    const [name,stat,amount,unit]=this.talent(active);
    const percent=['cooldown','armor','fireRateMult','lifesteal','siphon','cleavePower','spiritMult'].includes(stat);
    const value=percent?Math.round(amount*1000)/10+'%':amount;
    const desc='+'+String(value).replace('.',',')+' '+unit;
    const reason=this.requirement(active);
    text(name,175,907,31,colors[active%3],'left',371,'Georgia');
    text(desc+' за ранг',175,951,24,cream,'left',810);
    text(reason||(p.points?'Изучить   ·   1 очко':'Нет свободных очков'),1745,920,25,reason?quiet:gold,'right',700);
    line(165,982,1755,982,'#544a3e');
    text('Одна вершина на матч    ·    ЛКМ  Изучить    ·    Alt + Q / E / R  Быстрый ранг    ·    B  Лавка    ·    T  Закрыть',960,1013,21,quiet);
    c.restore();
  }
}
