// Combat overlay in the game's 1920 × 1080 logical coordinate system.
const BattleHUD = (() => {
  const ink='#0b101afa', gold='#ffd47c', mint='#68f3cf', red='#ff7966', ivory='#fff4db';
  const tau=Math.PI*2, clamp=n=>Math.min(1,Math.max(0,n));
  function paint(c,fill,line,width=2) {
    if(fill){c.fillStyle=fill;c.fill()}
    if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke()}
  }
  function poly(c,points,...style) {
    c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.closePath();paint(c,...style);
  }
  function plate(c,x,y,w,h,fill=ink,line,cut=8) {
    const r=x+w,b=y+h;
    poly(c,[x+cut,y,r-cut,y,r,y+cut,r,b-cut,r-cut,b,x+cut,b,x,b-cut,x,y+cut],fill,line);
  }
  function disc(c,x,y,r,...style) {
    c.beginPath();c.arc(x,y,r,0,tau);paint(c,...style);
  }
  function label(c,s,x,y,size,color=ivory,align='center',max=900) {
    c.font='800 '+size+'px Arial';c.textAlign=align;c.textBaseline='middle';
    c.lineWidth=4;c.strokeStyle='#071018bf';c.strokeText(s,x,y,max);
    c.fillStyle=color;c.fillText(s,x,y,max);
  }
  function diamond(c,x,y,r,...style) {
    poly(c,[x,y-r,x+r,y,x,y+r,x-r,y],...style);
  }
  // Small illustrated emblems for the actual combatants in the current wave.
  function portrait(c,x,y,r,id,tint) {
    c.save();c.translate(x,y);c.scale(r/32,r/32);
    disc(c,0,0,32,ink,tint,2.4);disc(c,0,0,28,tint+'46');c.clip();
    const boss=id==='guardian',tank=id==='cobb_the_drowning',noir=id==='maestro_noir',medic=id==='sister_sulfur';
    const armor=boss?'#ae5538':tank?'#485878':medic?'#67794f':noir?'#175453':'#465160';
    poly(c,[-32,30,-26,13,0,5,26,13,32,30],armor);
    poly(c,[-23,13,-8,12,0,28,8,12,23,13,0,36],ink);
    if(boss){
      disc(c,0,0,21,ink,gold);diamond(c,0,0,19,red);disc(c,0,0,9,ivory);
      for(const s of [-1,1])poly(c,[15*s,0,29*s,-21,23*s,7,12*s,17],gold);
    }else{
      poly(c,[-16,-12,0,-23,16,-12,13,9,0,19,-13,9],noir||medic?'#cf916a':'#151b2d',ink);
      poly(c,[0,-17,13,-7,11,8,0,15],noir||medic?'#945842':'#343949');
      poly(c,[-19,-4,-15,-19,0,-25,15,-19,19,-4,0,0],armor,ink);
      if(id==='ren'){
        for(const s of [-1,1])poly(c,[0,-11,s*19,-18,s*24,-27,s*21,-12,0,-6],gold);
        poly(c,[-14,6,0,9,14,6,0,21],'#ce2944');diamond(c,0,-10,5,ivory);
      }else if(noir){
        poly(c,[-16,-9,-14,-23,0,-19,14,-23,16,-9,29,-5,0,1,-29,-5],'#181626');
        poly(c,[-16,-12,16,-12,16,-8,-16,-8],gold);
        poly(c,[-11,10,0,5,11,10,0,9],ink);
      }else if(tank){
        for(const s of [-1,1])poly(c,[s*10,-13,s*24,-28,s*20,-8,s*10,1],ivory);
        diamond(c,0,7,7,gold);
      }else if(medic){
        c.fillStyle=ivory;c.fillRect(-2,-22,4,12);c.fillRect(-6,-18,12,4);
      }else{
        poly(c,[-12,6,0,3,12,6,0,20],armor);
        diamond(c,0,-13,6,tint);
      }
      for(const s of [-1,1])poly(c,[s*2,1,s*14,-3,s*10,3,s*3,4],noir||tank?gold:tint);
      if(id==='sniper')disc(c,8,0,7,red,ivory);
    }
    c.restore();
  }

  function teams(c,g) {
    const p=g.player, alive=g.creeps.filter(u=>u.hp>0);
    const dist=u=>(p.x-u.x)**2+(p.z-u.z)**2;
    alive.sort((a,b)=>dist(a)-dist(b));
    for(const dir of [-1,1]) {
      const col=dir<0?mint:red, units=alive.filter(u=>u.team===-dir);
      const lead=dir<0?p:g.guardian;
      const x=960+dir*122;
      plate(c,x-36,4,72,54,ink,col);
      label(c,units.length,x,22,25,col);
      label(c,'КРИПЫ',x,45,13,ivory);
      units.slice(0,4).forEach((u,i)=>{
        const px=x+dir*(165+i*71);
        portrait(c,px,33,26,u.sharpshooter?'sniper':'troop',col);
        plate(c,px-27,60,54,8,ink,null,2);
        c.fillStyle=col;c.fillRect(px-24,62,48*clamp(u.hp/u.maxHp),4);
      });
      const lx=x+dir*79;
      portrait(c,lx,37,34,dir<0?g.selectedHeroId:'guardian',dir<0?gold:col);
      plate(c,lx-36,66,72,24,ink);
      label(c,Math.max(0,Math.ceil(lead.hp)),lx,79,17,col);
      c.fillStyle=ink;c.fillRect(lx+dir*39-4,10,8,53);
      const h=49*clamp(lead.hp/lead.maxHp);
      c.fillStyle=col;c.fillRect(lx+dir*39-2,61-h,4,h);
    }
    poly(c,[879,0,1041,0,1025,55,960,66,895,55],ink,gold);
    const t=Math.floor(g.matchTime);
    label(c,String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0'),960,29,32);
    diamond(c,960,65,6,gold);
  }

  function player(c,g,hero) {
    const p=g.player, hp=clamp(p.hp/p.maxHp), color=hp<.3?red:gold;
    const fade=c.createLinearGradient(0,0,515,0);
    fade.addColorStop(0,'#080c16ec');fade.addColorStop(1,'#080c1600');
    c.fillStyle=fade;c.fillRect(0,833,515,247);
    portrait(c,88,907,57,g.selectedHeroId,gold);
    diamond(c,88,961,25,ink,gold);label(c,p.level,88,962,23);
    label(c,hero.name.toUpperCase(),164,863,20,ivory,'left',247);
    label(c,Math.max(0,Math.ceil(p.hp)),163,907,52,color,'left',112);
    label(c,'/ '+p.maxHp,281,915,21,ivory,'left');
    const xp=Progression.cost(p.level);
    c.fillStyle='#414250';c.fillRect(164,940,238,8);
    c.fillStyle=mint;c.fillRect(164,940,238*(p.level>=25?1:clamp(p.xp/xp)),8);
    label(c,p.level>=25?'МАКС.':p.xp+' / '+xp+' ОП',164,969,17,mint,'left');
    label(c,'[T] ТАЛАНТЫ'+(p.points?' +'+p.points:''),402,969,17,p.points?gold:ivory,'right');
    c.save();c.translate(462,992);c.transform(1,0,.19,1,0,0);
    poly(c,[-13,0,-35,-214,19,-214,10,0],ink,color);
    poly(c,[-8,-5,-29,-207,13,-207,5,-5],'#363333');c.clip();
    const grad=c.createLinearGradient(0,-207,0,0);grad.addColorStop(0,color);grad.addColorStop(1,hp<.3?'#ae2739':'#ef922d');
    c.fillStyle=grad;c.fillRect(-32,-5-202*hp,50,202*hp);
    c.fillStyle='#171223a0';for(let j=1;j<10;j++)c.fillRect(-32,-5-j*20.2,50,2);
    c.restore();
    diamond(c,462,1000,18,ink,color);c.fillStyle=color;c.fillRect(454,998,16,4);c.fillRect(460,992,4,16);
    for(let j=0;j<p.maxStamina;j++){
      const x=42+j*30;
      poly(c,[x,1005,x+8,991,x+30,991,x+22,1005],'#565462');
      c.save();c.clip();c.fillStyle=gold;c.fillRect(x,990,30*clamp(p.stamina-j),16);c.restore();
    }
    diamond(c,55,1037,14,mint);diamond(c,55,1037,7,ink);
    label(c,p.souls,81,1038,36,mint,'left',128);
    label(c,'[B] ЛАВКА',218,1039,19,ivory,'left');
    label(c,'[M] ЭФИР',339,1039,17,'#b3b8c5','left');
  }

  function abilities(c,g,hero) {
    const p=g.player;
    const durations=g.selectedHeroId==='ren'?[5,8]:g.selectedHeroId==='sister_sulfur'?[5.2,7.5]:g.selectedHeroId==='cobb_the_drowning'?[5.8,6.8]:[5.5,7];
    for(const [i,key] of ['Q','E','R','X'].entries()){
      const melee=i===3, ab=melee?{name:'УДАР',color:mint}:hero.abilities[key];
      const ready=melee||g.isAbilityUnlocked(key);
      const cd=melee?g.combatFeel?.meleeCd||0:p[key.toLowerCase()+'Cd'];
      const duration=melee?g.combatFeel?.meleeMaxCd||1:(durations[i]||16)*(1-.06*g.progress.ranks[i])*(i===0&&p.ownedItems.has('w1') ? .8 : 1);
      const col=ready?ab.color:'#a2a3b4', x=960+(i-1.5)*164;
      c.save();c.translate(x,974);
      diamond(c,0,0,60,ink,col);
      disc(c,0,0,42,col+'28',col,2);
      if(melee){
        for(let j=0;j<3;j++)poly(c,[-23+j*11,12,8+j*11,-20,1+j*11,-3,-23+j*11,20],col);
      }else {
        c.save();c.scale(1.34,1.34);
        g.drawAbilityIcon(c,0,0,g.selectedHeroId+'_'+key,col);
        c.restore();
      }
      if(!ready){
        const level=i===1?2:5;
        const progress=(p.level-1+p.xp/Progression.cost(p.level))/(level-1);
        c.beginPath();c.arc(0,0,42,-Math.PI/2,tau*clamp(progress)-Math.PI/2);paint(c,null,mint,4);
        disc(c,0,0,40,'#080e1bc9');
        c.beginPath();c.arc(0,-10,8,Math.PI,0);paint(c,null,ivory,4);
        plate(c,-13,-10,26,17,ivory,null,3);
        label(c,'УР. '+(i===1?2:5),0,21,16);
      }else if(cd>0){
        disc(c,0,0,40,'#0b0d1ad9');
        c.beginPath();c.arc(0,0,41,-Math.PI/2,tau*(1-clamp(cd/(duration*p.cdMult)))-Math.PI/2);paint(c,null,col,5);
        label(c,cd.toFixed(1),0,2,27);
      }
      const w=melee?86:39;
      plate(c,-w/2,-60,w,26,ink,col,5);label(c,melee?'ПКМ / X':key,0,-46,18);
      const title=ab.name.length>14?ab.name.split(' '):[ab.name];
      title.forEach((word,j)=>label(c,word,0,title.length===1?73:65+j*18,18,ready?ivory:col,'center',154));
      c.restore();
    }
    plate(c,1286,939,154,83,ink,'#ac956e');
    if (g.selectedHeroId === 'cobb_the_drowning' || g.selectedHeroId==='ren') {
      label(c,g.selectedHeroId==='ren'?'⚔':'⚓',1363,973,36,p.meleeEmpower>0?'#63ffe1':gold);
      label(c,p.meleeEmpower>0?'УСИЛЕННЫЙ':'БЛИЖНИЙ БОЙ',1363,1006,14,p.meleeEmpower>0?'#63ffe1':ivory);
    } else {
      label(c,p.reloadTimer>0?'•••':p.ammo,1333,973,40,p.ammo?gold:red);
      label(c,'/ '+p.maxAmmo,1394,979,21);
      label(c,p.reloadTimer>0?'ПЕРЕЗАРЯДКА':'БОЕЗАПАС',1363,1006,15);
    }
  }

  function radar(c,g) {
    c.save();c.translate(1747,912);
    plate(c,-144,-144,288,288,'#0a111bec',gold,42);
    plate(c,-136,-136,272,272,'#1c2431','#696351',38);
    c.clip();
    // Schematic: street width exaggerated to separate units along the avenue.
    const X=u=>Math.sign(u.x)*(Math.min(12,Math.abs(u.x))*4+Math.max(0,Math.abs(u.x)-12)*2.12), Y=u=>-u.z*1.4;
    for(const side of [-1,1]){
      c.fillStyle='#414957';
      for(let j=-4;j<=4;j++) c.fillRect(side*106-17,28*j-11,34,22);
      c.fillStyle='#323b48';c.fillRect(side*68-16,-135,32,270);
    }
    c.fillStyle='#101825';c.fillRect(-46,-136,92,272);
    for(const room of g.interiors?.rooms||[]){
      if(Number.isFinite(room.xMin)){
        c.fillStyle='#7d8798';c.fillRect(X({x:room.xMin}),-room.zMax*1.4,X({x:room.xMax})-X({x:room.xMin}),(room.zMax-room.zMin)*1.4);
      }
    }
    const lifts=window.CAVisuals?.Lifts;
    const rooftops=window.CAVisuals?.Rooftops;
    if(rooftops){
      c.fillStyle='rgba(171,141,83,0.34)';
      for(const d of rooftops.decks){
        const rx=X({x:d.xMin}),rw=X({x:d.xMax})-rx,ry=-d.zMax*1.4,rh=(d.zMax-d.zMin)*1.4;
        c.fillRect(rx,ry,rw,rh);
      }
      c.fillStyle='#55e0cf';
      for(const v of rooftops.vents){
        c.beginPath();c.arc(X(v),-v.z*1.4,2.8,0,Math.PI*2);c.fill();
      }
      if(rooftops.ziplines){
        c.save();c.strokeStyle='#9aff47';c.lineWidth=1.5;c.setLineDash([3,3]);
        for(const zl of rooftops.ziplines){
          c.beginPath();c.moveTo(X(zl.a),-zl.a.z*1.4);c.lineTo(X(zl.b),-zl.b.z*1.4);c.stroke();
        }
        c.restore();
      }
    }
    if(lifts){
      c.fillStyle='#ab8d53';
      c.fillRect(-57,-lifts.span*1.4-1,114,2);
      for(const car of lifts.cars){
        const x=car.side*47,y=-lifts.stop*1.4;
        const rim=car.moving?'#ffae33':car.y>=lifts.height-0.1?'#55e0cf':gold;
        diamond(c,x,y,8,ink,rim,2);
        c.beginPath();c.moveTo(x-3,y+1);c.lineTo(x,y-2);c.lineTo(x+3,y+1);paint(c,null,rim,2);
      }
    }
    for(const block of window.CAVisuals?.Quarters?.blocks||[]){
      const z=Y(block), side=block.side;
      c.fillStyle=block.park?'#204f43':'#644c37';
      c.fillRect(side*45,z-8,side*52,16);
      c.fillStyle=block.park?mint:gold;
      c.fillRect(side*45,z-1,side*50,2);
      diamond(c,side*77,z,6,ink,block.park?mint:gold,2);
    }
    for (const tunnel of window.CAVisuals?.Cellars?.routes||[]) {
      const x=tunnel.side*119,y=Y(tunnel.a),end=Y(tunnel.b);
      c.beginPath();c.moveTo(tunnel.side*96,y);c.lineTo(x,y);c.lineTo(x,end);c.lineTo(tunnel.side*96,end);
      paint(c,null,ink,8);
      paint(c,null,tunnel.side<0?gold:mint,3);
      for(const z of [y,end])diamond(c,tunnel.side*96,z,5,ink,ivory,2);
    }
    const route=g.chapter?[g.player,g.chapter.waypoint,g.chapter.target]:[{x:0,z:-84},...g.outposts,g.guardian];
    if(g.chapter)diamond(c,X(g.chapter.target),Y(g.chapter.target),12,ink,gold,3);
    for(let i=1;i<route.length;i++){
      c.beginPath();c.moveTo(X(route[i-1]),Y(route[i-1]));c.lineTo(X(route[i]),Y(route[i]));
      paint(c,null,i<=g.front?mint:i===g.front+1?gold:red,5);
    }
    for(const u of g.pillars)disc(c,X(u),Y(u),4,'#95919a');
    g.outposts.forEach((u,i)=>{
      const col=i<g.front?mint:i===g.front?gold:ivory;
      diamond(c,X(u),Y(u),15,ink,col,3);label(c,i+1,X(u),Y(u)+1,16,col);
    });
    const p=g.player;
    c.save();c.translate(X(p),Y(p));c.rotate(p.yaw);
    c.beginPath();c.moveTo(0,0);c.arc(0,0,62,-2.16,-.98);paint(c,'#f8ffed44');c.restore();
    for(const u of g.creeps)if(u.hp>0)disc(c,X(u),Y(u),5.4,u.team===1?mint:red,ink);
    if(g.guardian.alive) portrait(c,X(g.guardian),Y(g.guardian),15,'guardian',red);
    c.translate(X(p),Y(p));c.rotate(p.yaw);disc(c,0,0,12,ink,mint);
    poly(c,[0,-11,8,7,0,4,-8,7],ivory);c.restore();
  }

  function draw(c,g,hero,district) {
    if(!hero) return;
    c.save();c.lineJoin='round';
    const fade=c.createLinearGradient(0,0,0,154);
    fade.addColorStop(0,'#060915c9');fade.addColorStop(1,'#06091500');
    c.fillStyle=fade;c.fillRect(0,0,1920,154);
    if(!g.chapter)teams(c,g);
    if(district&&!g.directorActive){
      diamond(c,47,45,17,ink,gold);diamond(c,47,45,7,gold);
      const cellar=window.CAVisuals?.Cellars;
      const area=cellar?.contains(g.player.x,g.player.z)?cellar.route(g.player.x).name:window.CAVisuals?.Quarters?.at(g.player.x,g.player.z)?.name;
      label(c,(area||district.name).toUpperCase(),80,46,22,ivory,'left',340);
      const exit=cellar?.direction(g.player);
      if(exit)label(c,exit,80,74,18,g.player.x<0?gold:mint,'left',350);
    }
    if(!g.shopOpen&&!g.victory){
      player(c,g,hero);abilities(c,g,hero);
      if(g.showMap&&!g.directorActive)radar(c,g);
    }
    c.restore();
  }
  return {draw};
})();
