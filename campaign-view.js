(function(){
  'use strict';
  const {gear,stops,upgrades}=window.BridgeCase;
  const amber=[1,.64,.18], mint=[.18,1,.76], bronze=[.36,.22,.11];
  function world(q,r){
      const g=q.game;
      shelter(q,r);
      relics(q,r);
      for(const c of q.enemies)if(c.hp>0)monster(g,c,r);
      for(const [i,t] of stops.entries()){
        if(t.fight || Math.abs(g.player.z-t.z)>62)continue;
        const lit=i<q.index?mint:i===q.index?amber:[.17,.23,.26];
        const part=(shape,y,w,h,d,col,em=0,x=0,z=0,roll=0)=>
          r.drawTRS(shape,[t.x+x,y,t.z+z],0,[w,h,d],col,em,0,roll);
        part('cylinder',.1,1.05,.2,1.05,bronze);
        part('cylinder',.68,.22,1.2,.22,bronze);
        part('cylinder',1.22,.85,.1,.85,lit,4);
        if(t.prop==='phone'){
          part('sphere',1.47,.74,.5,.61,[.57,.09,.04]);
          r.drawTRS('cylinder',[t.x,1.8,t.z],0,[.16,.85,.16],bronze,0,Math.PI/2);
          for(const z of [-.36,.36])part('sphere',1.7,.26,.29,.26,bronze,0,0,z);
          for(let k=0;k<8;k++)part('sphere',1.48+.135*Math.sin(k*.785),.06,.06,.06,amber,4,.34,.135*Math.cos(k*.785));
        }else if(t.prop==='reel'){
          for(const z of [-.27,.27]){
            part('cylinder',1.53,.48,.12,.48,bronze,0,0,z,Math.PI/2);
            part('sphere',1.54,.18,.18,.18,lit,4,0,z);
          }
        }else{
          part('sphere',1.62,.52,.78,.52,lit,4);
          part('cylinder',2,.66,.12,.66,bronze);
          for(let k=0;k<4;k++)part('cylinder',1.61,.045,.81,.045,bronze,0,.32*Math.cos(k*1.57),.32*Math.sin(k*1.57));
        }
        if(i===q.index)for(let k=0;k<9;k++){
          const a=g.time*1.25+k*2*Math.PI/9;
          part('sphere',.27+.11*Math.sin(a*3),.12,.12,.12,amber,4,1.46*Math.cos(a),1.46*Math.sin(a));
        }
      }
    }
  function shelter(q,r){
    if(q.game.player.z>-5)return;
    const active=q.index>=2;
    const beam=(a,b,w,col,mat=0)=>r.drawBeam(a,b,w,col,mat);
    const metal=[.12,.19,.2];
    for(const x of [-7,-3]){
      beam([x,0,-66],[x,3.55,-66],.13,bronze);
      beam([x,3.5,-66],[x,3.1,-63.7],.13,bronze);
    }
    for(let i=0;i<11;i++)r.drawTRS('box',[-7+i*.4,3.35,-64.85],0,[.4,.09,2.4],i%2?metal:[.17,.37,.31],0,.17);
    for(let i=0;i<3;i++){
      const x=-6.5+i*1.5;
      r.drawTRS('cylinder',[x,1.4,-66.3],0,[.87,2.7,.87],metal,0);
      for(const y of [.22,2.25,2.68])r.drawTRS('cylinder',[x,y,-66.3],0,[.96,.11,.96],bronze);
      r.drawTRS('sphere',[x,2.45,-66],0,[.3,.3,.3],q.rooms[i]?mint:active?amber:bronze,4);
      if(!q.rooms[i])continue;
      if(i===0){
        for(const a of [0,Math.PI/2])r.drawTRS('box',[x,1.6,-65.82],0,[.65,.16,.08],mint,4,0,a);
      }else if(i===1){
        beam([x-.25,1.3,-65.8],[x+.25,2,-65.8],.1,amber,4);
        beam([x,2.06,-65.8],[x+.42,1.78,-65.8],.16,amber,4);
      }else{
        beam([x,2,-66],[x,5,-66],.05,bronze);
        r.drawTRS('sphere',[x,5,-66],0,[.19,.19,.19],mint,4);
      }
    }
  }
  function relics(q,r){
    const g=q.game,p=g.player;
    const y=p.y+g.road.height(p.x,p.z)*Math.max(0,1-p.y)-.34*(p.coverBlend||0)*(1-(p.peekBlend||0));
    const pos=(u,h,d)=>[p.x+u*Math.cos(p.yaw)+d*Math.sin(p.yaw),y+h,p.z-u*Math.sin(p.yaw)+d*Math.cos(p.yaw)];
    if(q.equipped[0]){
      const light=pos(.34,1.46+.04*Math.sin(g.time*3),-.4);
      r.drawBeam(pos(.25,1.57,-.18),light,.045,bronze,0);
      r.drawTRS('sphere',light,0,[.18,.24,.18],amber,4);
      for(const h of [-.12,.12])r.drawTRS('cylinder',[light[0],light[1]+h,light[2]],0,[.22,.05,.22],bronze,0);
    }
    if(q.equipped[1])for(let i=0;i<3;i++)
      r.drawTRS('sphere',pos(-.32-i*.035,1.51-i*.085,-.04),p.yaw,[.4,.18,.5],i===1?amber:bronze,i===1?4:0);
    if(q.equipped[2])for(const side of [-1,1])for(let k=0;k<4;k++)
      r.drawBeam(pos(.09*side,1.03,-.31),pos(side*(.75-.075*k),1.68-.15*k,-.47),.055,k%2?bronze:mint,k%2?0:4);
  }
  function monster(g,c,r){
    if(!c.kind||c.kind==='patrol')return;
    const bird=c.kind==='bird', col=bird?[1,.31,.06]:c.kind==='bell'?amber:[.57,.29,1];
    const pos=(x,y,z=0)=>[c.x+x,c.y+y,c.z+z];
    for(const side of [-1,1]){
      if(bird)for(let k=0;k<6;k++){
        const f=1.6+Math.sin(g.time*4)*.36;
        r.drawBeam(pos(.2*side,1.3),pos(side*(1.9-k*.16),f+.7-k*.29,.35),.12,k%2?bronze:col,k%2?0:4);
      }
      else r.drawBeam(pos(side*.16,1.63),pos(side*.46,2.24),.105,col,4);
    }
    if(c.kind==='bell')for(let k=0;k<4;k++)
      r.drawTRS('cylinder',pos(0,1.92+k*.12),0,[1.12-.21*k,.13,1.12-.21*k],k?bronze:amber,k?0:4);
    if(c.wind>0){
      const {x,z,r:radius}=c.zone;
      for(let i=0;i<22;i++){
        const a=i*Math.PI/11;
        r.drawTRS('sphere',[x+radius*Math.cos(a),.18,z+radius*Math.sin(a)],0,[.24,.15,.24],[1,.08,.04],4);
      }
    }
  }
  const gold='#ffda91',teal='#86f1d4',cream='#fff4dc',grey='#b2c4c6';
  function hud(q,c,ox,oy,scale){
    const g=q.game,p=g.player,s=q.stage,t=q.waypoint;
    if(g.shopOpen||g.victory)return;
    c.save();
    function text(str,x,y,size,color=cream,width=1320,align='center'){
      c.textAlign=align;c.fillStyle=color;c.font='600 '+size+'px "Segoe UI",sans-serif';
      c.fillText(str,x,y,width);
    }
    const panel=(x,y,w,h)=>g.drawPanel(c,x,y,w,h,'rgba(8,18,26,.96)','#a88754');
    if(q.panel){
      c.fillStyle='#020911af';c.fillRect(0,0,1920,1080);
      panel(195,86,1530,904);
      const title={map:'План Латунного моста',gear:'Снаряжение',home:'Убежище «Маяк»',log:'Журнал расследования'}[q.panel];
      text('ДЕЛО  01    /    ПОГАСШИЕ ФОНАРИ       •       НЬЮ-ЙОРК    1949',960,148,22,gold);
      text(title,960,214,44);
      text('[N] Карта     [I] Предметы     [L] Записи     •     [Esc] Закрыть',960,943,25,grey);
      if(q.panel==='map')map(q,c,text);
      else if(q.panel==='log'){
        const start=q.page*8;
        for(let i=start;i<Math.min(start+8,stops.length);i++){
          const a=stops[i],y=292+(i-start)*75;
          const state=i<q.index?'✓':i===q.index?'◆':'·';
          text(state+'   '+(i+1)+'   '+a.name,280,y,24,i<q.index?teal:gold,400,'left');
          let note=i<q.index?a.line:i===q.index?a.action:'Пока не открыто';
          if(i<q.index && a.dialog==='maker')note=q.maker==='free'?'Исаак на свободе. Он испортил механизм Звонаря.':'Показания записаны. Получено 200 душ.';
          if(i<q.index && a.dialog==='grid')note=q.choice==='metro'?'Ток идёт в метро. Оружие наносит на 12 урона больше.':'Больница подключена. Запас здоровья увеличен на 220.';
          text(note,705,y,22,i<=q.index?cream:grey,930,'left');
        }
        text('←    Страница '+(q.page+1)+' / 2    →',960,880,24,gold);
      }else{
        const home=q.panel==='home';
        text(home?'Выберите улучшение     •     '+p.souls+' душ':'Нажмите 1, 2 или 3, чтобы надеть или снять предмет',960,290,27,teal);
        (home?upgrades:gear).forEach(([name,desc,cost],i)=>{
          const y=335+i*142,active=home?q.rooms[i]:q.equipped[i],owned=home||q.owns(i);
          c.fillStyle=active?'#163935':'#15252d';c.fillRect(304,y,1312,119);
          text('0'+(i+1),375,y+72,35,gold);
          text(name,462,y+48,29,cream,600,'left');
          text(desc,462,y+89,23,grey,660,'left');
          const msg=home?(active?'Построено':cost+' душ'):!owned?'Награда этапа '+(1+stops.findIndex(a=>a.loot===i)):active?'Надето':'В сумке';
          text(msg,1550,y+72,26,active?teal:gold,390,'right');
        });
        text('Здоровье '+Math.ceil(p.hp)+' / '+p.maxHp+'     •     Урон '+p.bulletDmg+'     •     Броня '+Math.round(100*p.armor)+'%     •     Скорость '+p.moveSpeed.toFixed(1),960,812,26);
        text(home?'Улучшения действуют до конца главы':'Найденные предметы экипируются автоматически',960,867,22,grey);
      }
      c.restore();return;
    }
    const dx=t.x-p.x,dz=t.z-p.z,d=Math.hypot(dx,dz);
    const screen=g.renderer.projectToScreen(t.x,2.85,t.z);
    if(screen?.inView&&d>3)text(t===q.target?'◆':'◇',(screen.x-ox)/scale,(screen.y-oy)/scale+5*Math.sin(g.time*3),34,gold);
    panel(548,22,824,88);
    text('ПОГАСШИЕ ФОНАРИ    /    '+(q.index+1)+' ИЗ '+stops.length+'    •    '+s.name.toUpperCase(),938,54,21,gold,710);
    const kills=q.enemies.length>1?' '+q.enemies.filter(e=>e.hp<=0).length+'/'+q.enemies.length:'';
    text(s.action+kills+'   ·   '+(t===q.target?'':'до прохода ')+Math.round(d)+' м',938,92,26,cream,710);
    c.save();c.translate(1323,68);c.rotate(p.yaw-Math.atan2(dx,dz));
    c.beginPath();c.moveTo(0,-19);c.lineTo(13,14);c.lineTo(0,7);c.lineTo(-13,14);c.closePath();c.fillStyle=teal;c.fill();c.restore();
    panel(1480,26,410,96);
    text('[N] Карта    [I] Вещи    [L] Дело',1685,63,22,cream,390);
    text(q.saveOK===false?'Сохранение недоступно':q.index<2?'Автосохранение по этапам':s.fight?'Маяк недоступен в бою':'[U] Вернуться в Маяк',1685,98,20,gold);
    if(q.near()&&!s.fight){
      if(s.dialog){
        panel(384,576,1152,158);
        text(s.dialog==='maker'?'Исаак просит отпустить его. «Я могу заставить колокол замолчать».':'Марта шепчет в трубку. «В поезде мой брат. А в больнице целая палата».',960,625,26,cream,1090);
        text(s.dialog==='maker'?'[H] Отпустить · ослабить Звонаря      [J] Записать показания · +200 душ':'[H] Питать метро · +12 урона      [J] Питать больницу · +220 ОЗ',960,692,27,teal,1090);
      }else{
        panel(570,655,780,62);text('[H]  '+s.action,960,695,26,teal);
      }
    }else if(q.index>=2&&q.near(stops[1])&&!s.fight){
      panel(570,655,780,62);text('[H]  Улучшить убежище',960,695,25,teal);
    }
    if(s.fight==='bell'||s.fight==='bird'){
      const ratio=Math.max(0,q.target.hp/q.target.maxHp);
      c.fillStyle='#160f17';c.fillRect(612,117,696,15);
      c.fillStyle='#fc885a';c.fillRect(615,120,690*ratio,9);
    }
    if(q.target.wind>0){
      panel(669,638,582,60);text('Выйдите из красного круга!',960,676,28,'#ff9877');
    }
    c.restore();
  }

  function map(q,c,text){
    const p=q.game.player;
    const X=z=>320+(z+88)*7.5,Y=x=>538+x*6.2;
    const line=(a,b,color,width)=>{
      c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();
    };
    c.fillStyle='#12262e';c.fillRect(265,265,1390,492);
    for(let i=0;i<33;i++)line([285+i*42,265],[285+i*42,757],'#1b333b',1);
    for(let i=0;i<12;i++)line([265,280+i*42],[1655,280+i*42],'#1b333b',1);
    for(const a of window.CAVisuals?.Avenue?.openings||[]){
      const x=X(a.z),end=Y(a.side*(a.beds?34:22));
      line([x,Y(0)],[x,end],'#305052',64);
    }
    line([X(-88),Y(0)],[X(83),Y(0)],'#395055',123);
    line([X(-88),Y(0)],[X(83),Y(0)],'#c29c58',2);
    const t=q.waypoint;
    c.setLineDash([9,7]);
    line([X(p.z),Y(p.x)],[X(t.z),Y(t.x)],teal,3);
    c.setLineDash([]);
    for(const [i,a] of stops.entries()){
      const x=X(a.z),y=Y(a.x);
      const col=i<q.index?teal:i===q.index?gold:grey;
      c.beginPath();c.arc(x,y,i===q.index?25:18,0,Math.PI*2);c.fillStyle='#06131b';c.fill();
      c.strokeStyle=col;c.lineWidth=i===q.index?4:2;c.stroke();
      text(i===1?'⌂':String(i+1),x,y+7,19,col);
      if(Math.abs(a.x)>10){
        const labelY=a.x<0?(i===4?323:378):(i===8?673:730);
        text(a.name,x,labelY,19,col,167);
      }
    }
    for(const e of q.enemies)if(e.hp>0)text('◆',X(e.z),Y(e.x)+6,16,'#ff7766');
    c.save();c.translate(X(p.z),Y(p.x));c.rotate(p.yaw);
    text('▶',0,9,29,'#80eaff');c.restore();
    text('▶ Вы     •     ⌂ Маяк     •     Золото — цель     •     Бирюза — пройдено     •     Красный — враги',960,808,22,grey);
    text(q.stage.name+'    /    '+q.stage.action,960,868,28,gold);
  }
  window.CaseView={world,hud};
})();
