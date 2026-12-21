(function(){
  'use strict';
  const {stops,gear,upgrades}=window.BridgeCase;
  const {save,restore}=window.BridgeSave;
  class FirstDistrict {
    constructor(game){
      this.game=game;
      this.index=0;
      this.choice=this.maker=this.panel=null;
      this.rooms=[];
      this.equipped=[];
      this.enemies=[];
      game.outposts=[];
      game.guardian.hp=game.guardian.maxHp=1800;
      game.pushNarrative('МАНХЭТТЕН · 1949','В полночь на мосту погасли все фонари. В пустом сквере зазвонил телефон.', '#ffda94',7);
      if(game.resumeCase){
        const checkpoint=game.resumeCase;
        game.resumeCase=null;
        restore(this,checkpoint);
      }
    }
    get stage(){return stops[this.index];}
    get boss(){return this.stage.fight==='boss';}
    get target(){return this.enemies.find(c=>c.hp>0)||this.stage;}
    get waypoint(){
      const p=this.game.player,t=this.target;
      if(Math.abs(p.x)>10 && Math.abs(p.z-t.z)>6){
        const court=window.CAVisuals?.Avenue?.openings.find(c=>c.side*p.x>0 && Math.abs(c.z-p.z)<5.5);
        if(court)return {x:Math.sign(p.x)*6,z:court.z};
      }
      if(Math.abs(t.x)>13 && Math.abs(p.z-t.z)>4)return {x:Math.sign(t.x)*8,z:t.z};
      return t;
    }
    get ending(){
      const note=this.maker==='free'?' Исаак оставил вам чертёж потайной лестницы.':' На записи показаний Исаака слышен ваш собственный голос.';
      return this.choice==='metro'
        ? ['Последний поезд','Из тоннеля выходит поезд с семнадцатью пассажирами. Марта обнимает брата. На билете адрес отеля, снесённого в 1928 году.'+note]
        : ['Свет в окнах','Больница снова работает. Марта получает звонок из пустого тоннеля. Голос брата диктует номер комнаты в давно снесённом отеле.'+note];
    }
    near(t=this.target){
      const p=this.game.player;
      return !p.onZipline && !p.onLadder && Math.abs(p.y)<2 && Math.hypot(p.x-t.x,p.z-t.z)<3.6;
    }
    owns(i){return stops.slice(0,this.index).some(s=>s.loot===i);}
    toggle(i){
      if(!gear[i]||!this.owns(i))return;
      const [,,stat,value]=gear[i];
      this.equipped[i]=!this.equipped[i];
      this.game.player[stat]+=this.equipped[i]?value:-value;
    }
    buy(i){
      const p=this.game.player;
      if(!upgrades[i]||this.rooms[i]||p.souls<upgrades[i][2]||!this.near(stops[1]))return;
      p.souls-=upgrades[i][2];
      this.rooms[i]=true;
      if(i===0){p.maxHp+=100;p.hp=p.maxHp;}
      if(i===1)p.bulletDmg+=6;
      if(i===2)p.cdMult*=.9;
      save(this);
    }
    input(e){
      const g=this.game,code=e.code;
      if(g.victory||g.shopOpen||g.menuMode)return false;
      const page={KeyN:'map',KeyL:'log',KeyI:'gear'}[code];
      if(page||this.panel){
        if(page||code==='Escape'||(code==='KeyH' && this.panel==='home'))this.panel=page===this.panel?null:page||null;
        else if(this.panel==='log' && (code==='ArrowRight'||code==='ArrowLeft'))this.page=1-this.page;
        else if(/^Digit[123]$/.test(code)){
          const id=Number(code.slice(-1))-1;
          if(this.panel==='gear')this.toggle(id);
          if(this.panel==='home')this.buy(id);
        }
        if(this.panel==='log'&&page)this.page=this.index>8?1:0;
        g.keys={};g.mouseDown=false;
        return true;
      }
      if(code==='KeyU' && this.index>=2 && !this.stage.fight){
        const p=g.player;
        if(p.onZipline||p.onLadder||p.y>1)return true;
        Object.assign(p,{x:-5,y:0,z:-65,vx:0,vy:0,vz:0,hp:p.maxHp});
        this.panel='home';g.keys={};g.mouseDown=false;
        return true;
      }
      if(code==='KeyH'||code==='KeyJ'){this.use(code);return true;}
      return false;
    }
    use(code){
      const g=this.game,p=g.player,s=this.stage;
      if(g.victory||g.shopOpen||g.paused||this.panel||this.stage.fight)return;
      if(code==='KeyH' && this.index>=2 && this.near(stops[1])){
        this.panel='home';g.keys={};g.mouseDown=false;return;
      }
      if(!this.near() || (code!=='KeyH' && !(s.dialog && code==='KeyJ')))return;
      if(s.dialog==='grid'){
        this.choice=code==='KeyH'?'metro':'hospital';
        if(this.choice==='metro')p.bulletDmg+=12;
        else {p.maxHp+=220;p.hp=p.maxHp;}
      }
      if(s.dialog==='maker'){
        this.maker=code==='KeyH'?'free':'witness';
        if(this.maker==='witness'){p.souls+=200;p.totalSoulsEarned+=200;}
      }
      this.advance();
    }
    advance(){
      const g=this.game,p=g.player,done=this.stage;
      this.index++;
      p.souls+=100;p.totalSoulsEarned+=100;
      g.progress.gain(35);
      if(done.loot!=null)this.toggle(done.loot);
      g.spawnBurstParticles(done.x,1.4,done.z,[.18,1,.76],18,3,.1);
      const award=done.loot!=null?'   /   '+gear[done.loot][0]:'   /   +100 ДУШ';
      g.pushNarrative(done.speaker+award,done.line,'#85f6cf',6);
      this.enter();
      save(this);
    }
    enter(){
      const g=this.game,s=this.stage;
      this.enemies=[];
      if(this.boss){
        g.guardian.forceUnshielded=true;
        g.guardian.shielded=false;
        g.player.hp=g.player.maxHp;
      }else if(s.fight){
        const major=['bell','bird'].includes(s.fight);
        const count=major?1:3;
        g.spawnCreepWave(s.z,-1,count);
        this.enemies=g.creeps.slice(-count);
        this.enemies.forEach((c,i)=>{
          Object.assign(c,{x:(i-(count-1)/2)*3,sentry:true,kind:s.fight,wind:0,nextPulse:3});
          if(major)c.hp=c.maxHp=s.fight==='bird'?980:this.maker==='free'?480:750;
        });
      }
    }
    attack(c,dt){
      const g=this.game,p=g.player;
      if(g.victory)return;
      const dist=Math.hypot(p.x-c.x,p.z-c.z);
      if(c.kind==='bell'||c.kind==='bird'){
        if(!c.wind && dist<24 && (c.nextPulse-=dt)<=0){
          c.wind=1.35;
          c.zone={x:p.x,z:p.z,r:c.kind==='bird'?3.6:2.7};
        }
        if(c.wind>0 && (c.wind-=dt)<=0){
          const {x,z,r}=c.zone;
          g.spawnBurstParticles(x,.5,z,[1,.27,.11],24,5,.12);
          g.audio.playAbility('Q',[x,1,z]);
          if(Math.hypot(p.x-x,p.z-z)<r && p.y<2)this.hit(125);
          c.wind=0;c.nextPulse=c.kind==='bird'?1.5:2.5;
        }
      }
      if(dist<18 && g.hasLineOfSightToPlayer(c.x,c.z) && (c.shootCd-=dt)<=0){
        c.shootCd=c.kind==='shades'?1.25:1.75;
        const p1=g.getCreepMuzzlePos(c,p);
        g.bullets.push({p1,p2:[p.x,p.y+1.3,p.z],color:[1,.32,.24],age:0,maxAge:.14,thickness:.07});
        g.audio.playCreepShot?.(p1,-1);
        this.hit(14);
      }
    }
    hit(amount){
      const p=this.game.player,damage=amount*(1-p.armor),blocked=Math.min(p.ward,damage);
      p.ward-=blocked;
      p.hp=Math.max(85,p.hp-damage+blocked);
    }
    update(){
      if(this.enemies.length && this.enemies.every(c=>c.hp<=0))this.advance();
    }
    world(r){window.CaseView.world(this,r);}
    hud(...args){window.CaseView.hud(this,...args);}
  }
  window.FirstDistrict=FirstDistrict;
})();
