// Chapter I shares the avenue, weapons and simulation with the lane match.
(function () {
  'use strict';
  const stops = [
    [-19,-54,'Кленовый сквер','Ответьте на звонок','МАРТА · ДИСПЕТЧЕР','Весь мост погас. Найдите катушку в аркаде. На ней голос моего брата.'],
    [17,-40,'Аркада «Орхидея»','Снимите катушку','ЗАПИСЬ № 17','Марта, я в тоннеле. Счётчик кормится от сети! Не включай оба контура.'],
    [0,-24,'Площадь часовщиков','Устраните сборщиков','МАРТА','Путь свободен. Верните ток в литейную, пока не затопило метро.'],
    [-17,-12,'Латунная литейная','Запустите генератор','СТАРЫЙ РУБИЛЬНИК','Хватит только на одну линию. На станции решите, кого подключить.'],
    [17,16,'Станция «Синяя линия»','Выберите контур','МАРТА','Теперь к суду фонарей. Снимите печать с северной подстанции.'],
    [-17,44,'Двор фонарей','Сорвите печать','РАДИО · 00:17','Щит Счётчика отключён. Разбейте его сердце до следующего удара часов.'],
    [0,81,'Северная застава','Уничтожьте Счётчика']
  ].map(([x,z,name,action,speaker,line])=>({x,z,name,action,speaker,line}));
  const amber=[1,.64,.18], mint=[.18,1,.76], bronze=[.36,.22,.11];
  class FirstDistrict {
    constructor(game) {
      this.game=game;
      this.index=0;
      this.choice=null;
      this.entries=[];
      this.enemies=[];
      game.outposts=[];
      game.guardian.hp=game.guardian.maxHp=1800;
      game.activeNarrative=null;
      game.pushNarrative('МАНХЭТТЕН · 1949','В полночь на мосту погасли все фонари. В пустом сквере зазвонил телефон.', '#ffda94',7);
    }
    get target(){return this.index===2 ? this.enemies.find(c=>c.hp>0)||stops[2] : stops[this.index];}
    // Lead out of a side street before pointing at the next doorway.
    get waypoint(){
      const p=this.game.player,t=this.target;
      if(Math.abs(p.x)>10 && Math.abs(p.z-t.z)>6){
        const court=window.CAVisuals?.Avenue?.openings.find(c=>c.side*p.x>0 && Math.abs(c.z-p.z)<5.5);
        if(court)return {x:Math.sign(p.x)*6,z:court.z};
      }
      if(Math.abs(t.x)>13 && Math.abs(p.z-t.z)>4)return {x:Math.sign(t.x)*8,z:t.z};
      return t;
    }
    get boss(){return this.index===6;}
    get ending(){
      return this.choice==='metro'
        ? ['Последний поезд','Из тоннеля выходит поезд с семнадцатью пассажирами. Марта обнимает брата. На обороте билета проступает адрес отеля, снесённого в 1928 году.']
        : ['Свет в окнах','Больница снова работает. На рассвете Марта получает звонок из пустого тоннеля. Голос брата диктует номер комнаты в давно снесённом отеле.'];
    }
    near(){
      const p=this.game.player,t=this.target;
      return !p.onZipline && !p.onLadder && Math.abs(p.y)<2 && Math.hypot(p.x-t.x,p.z-t.z)<3.6;
    }
    use(code){
      const g=this.game,p=g.player;
      if(g.victory || g.shopOpen || g.paused || this.boss || this.index===2 || !this.near())return;
      if(code!=='KeyH' && !(this.index===4 && code==='KeyJ'))return;
      if(this.index===4){
        this.choice=code==='KeyH'?'metro':'hospital';
        if(this.choice==='metro')p.bulletDmg+=12;
        else {p.maxHp+=220;p.hp=p.maxHp;}
      }
      this.advance();
    }
    advance(){
      const g=this.game,p=g.player,done=stops[this.index++];
      p.souls+=150;
      p.totalSoulsEarned+=150;
      g.progress.gain(60);
      g.spawnBurstParticles(done.x,1.4,done.z,mint,18,3,.1);
      this.entries.push(done);
      g.pushNarrative(done.speaker+'   /   +150 ДУШ',done.line,'#85f6cf',6);
      if(this.index===2){
        g.spawnCreepWave(-24,-1,3);
        this.enemies=g.creeps.slice(-3);
        for(const c of this.enemies)c.sentry=true;
      }
      if(this.boss){
        g.guardian.forceUnshielded=true;
        g.guardian.shielded=false;
        p.hp=p.maxHp;
      }
    }
    update(){
      if(this.index===2 && this.enemies.every(c=>c.hp<=0))this.advance();
    }
    world(r){
      const g=this.game;
      for(const [i,t] of stops.entries()){
        if(i===2 || i===6 || Math.abs(g.player.z-t.z)>62)continue;
        const lit=i<this.index?mint:i===this.index?amber:[.17,.23,.26];
        const part=(shape,y,w,h,d,col,em=0,x=0,z=0,roll=0)=>
          r.drawTRS(shape,[t.x+x,y,t.z+z],0,[w,h,d],col,em,0,roll);
        part('cylinder',.1,1.05,.2,1.05,bronze);
        part('cylinder',.68,.22,1.2,.22,bronze);
        part('cylinder',1.22,.85,.1,.85,lit,4);
        if(i===0){
          part('sphere',1.47,.74,.5,.61,[.57,.09,.04]);
          r.drawTRS('cylinder',[t.x,1.8,t.z],0,[.16,.85,.16],bronze,0,Math.PI/2);
          for(const z of [-.36,.36])part('sphere',1.7,.26,.29,.26,bronze,0,0,z);
          for(let k=0;k<8;k++)part('sphere',1.48+.135*Math.sin(k*.785),.06,.06,.06,amber,4,.34,.135*Math.cos(k*.785));
        }else if(i===1){
          for(const z of [-.27,.27]){
            part('cylinder',1.53,.48,.12,.48,bronze,0,0,z,Math.PI/2);
            part('sphere',1.54,.18,.18,.18,lit,4,0,z);
          }
        }else{
          part('sphere',1.62,.52,.78,.52,lit,4);
          part('cylinder',2,.66,.12,.66,bronze);
          for(let k=0;k<4;k++)part('cylinder',1.61,.045,.81,.045,bronze,0,.32*Math.cos(k*1.57),.32*Math.sin(k*1.57));
        }
        if(i===this.index)for(let k=0;k<9;k++){
          const a=g.time*1.25+k*2*Math.PI/9;
          part('sphere',.27+.11*Math.sin(a*3),.12,.12,.12,amber,4,1.46*Math.cos(a),1.46*Math.sin(a));
        }
      }
    }
    hud(ctx,ox,oy,scale){
      const g=this.game,p=g.player,t=this.waypoint,s=stops[this.index];
      if(g.shopOpen || g.victory)return;
      const dx=t.x-p.x,dz=t.z-p.z,d=Math.hypot(dx,dz);
      const screen=g.renderer.projectToScreen(t.x,2.85,t.z);
      ctx.save();
      ctx.textAlign='center';
      const text=(str,x,y,size,color='#ffdb90')=>{
        ctx.fillStyle=color;ctx.font='bold '+size+'px "Segoe UI",sans-serif';
        ctx.fillText(str,x,y);
      };
      if(screen?.inView && d>3){
        const x=(screen.x-ox)/scale,y=(screen.y-oy)/scale;
        ctx.shadowColor='#080a15';ctx.shadowBlur=6;
        text(t===this.target?'◆':'◇',x,y+5*Math.sin(g.time*3),36);
        ctx.shadowBlur=0;
      }
      const y=25;
      g.drawPanel(ctx,574,y,772,84,'rgba(9,17,24,.94)','#ad8950');
      text('ПОГАСШИЕ ФОНАРИ   /   '+(this.index+1)+' ИЗ 7   ·   '+s.name.toUpperCase()+'   ·   [L] ЖУРНАЛ',960,y+29,17);
      const action=this.index===2?s.action+'  '+this.enemies.filter(c=>c.hp<=0).length+'/3':s.action;
      text(action+'   ·   '+(t===this.target?'':'до прохода ')+Math.round(d)+' м',945,y+64,25,'#fff6df');
      ctx.save();ctx.translate(1295,y+47);ctx.rotate(p.yaw-Math.atan2(dx,dz));
      ctx.beginPath();ctx.moveTo(0,-19);ctx.lineTo(13,14);ctx.lineTo(0,7);ctx.lineTo(-13,14);ctx.closePath();ctx.fillStyle='#70f3cd';ctx.fill();ctx.restore();
      if(this.near() && !this.boss && this.index!==2){
        const hint=this.index===4?'[H] Метро  +12 к урону     /     [J] Больница  +220 ОЗ':'[H]  '+s.action;
        g.drawPanel(ctx,570,655,780,62,'rgba(7,20,24,.96)','#77efce');
        text(hint,960,695,26,'#95ffdb');
      }
      if(g.keys.KeyL){
        g.drawPanel(ctx,420,163,1080,620,'rgba(9,17,24,.98)','#ad8950');
        text('ПОГАСШИЕ ФОНАРИ   /   ЗАПИСИ ДЕЛА',960,218,30);
        text('Латунный мост, 1949 год. В полночь на линии остался один абонент.',960,260,22,'#f3efdf');
        ctx.textAlign='left';
        this.entries.forEach((entry,k)=>{
          text(entry.name+'   /   '+entry.speaker,470,315+k*67,19);
          text(entry.line,470,342+k*67,21,'#e1ece9');
        });
        text(this.choice ? (this.choice==='metro'?'Питание метро  ·  +12 к урону':'Питание больницы  ·  +220 ОЗ'):'Улики добавляются по мере расследования',470,746,21,'#76edcc');
      }
      ctx.restore();
    }
  }
  window.FirstDistrict=FirstDistrict;
})();
