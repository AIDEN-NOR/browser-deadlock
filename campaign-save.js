(function(){
  'use strict';
  const key='cursedApple.bridge.v1';
  const stats='level xp points souls totalSoulsEarned orbsSecured orbsDenied creepsKilled maxHp hp maxAmmo ammo fireRateMult bulletDmg reloadDuration armor lifesteal moveSpeed spiritMult chainBounces cdMult'.split(' ');
  function read(){
    try{
      const data=JSON.parse(localStorage.getItem(key));
      if(!data || data.version!==1 || !Number.isInteger(data.index) || data.index<1 ||
        data.index>=window.BridgeCase.stops.length || !window.CURSED_APPLE_LORE.heroes.some(h=>h.id===data.hero) ||
        !stats.every(k=>Number.isFinite(data.stats[k])) || !Array.isArray(data.items) ||
        !Array.isArray(data.ranks)||data.ranks.length!==15||!data.ranks.every(Number.isFinite)||
        !Array.isArray(data.equipped)||!Array.isArray(data.rooms)||!data.bonus||
        ![data.x,data.z,data.time].every(Number.isFinite))return null;
      return data;
    }catch{return null;}
  }
  function save(q){
    const g=q.game,p=g.player;
    if(!q.index || g.victory)return;
    const data={version:1,index:q.index,hero:g.selectedHeroId,choice:q.choice,maker:q.maker,
      x:p.x,z:p.z,time:g.matchTime,stats:Object.fromEntries(stats.map(k=>[k,p[k]])),
      items:[...p.ownedItems],equipped:q.equipped,rooms:q.rooms,
      ranks:g.progress.ranks,bonus:g.progress.bonus};
    try{localStorage.setItem(key,JSON.stringify(data));q.saveOK=true;}
    catch{q.saveOK=false;}
  }
  function restore(q,data){
    const g=q.game,p=g.player;
    Object.assign(p,data.stats,{x:data.x,z:data.z,ownedItems:new Set(data.items),
      unlockedAbilities:{Q:true,E:data.stats.level>=2,R:data.stats.level>=5}});
    Object.assign(q,{index:data.index,choice:data.choice,maker:data.maker,
      equipped:data.equipped,rooms:data.rooms,saveOK:true});
    g.progress.ranks=data.ranks;
    g.progress.bonus=Object.assign(Object.create(null),data.bonus);
    g.matchTime=data.time;
    g.pushNarrative('Маяк · Этап '+(q.index+1),q.stage.action,'#86eed1',4);
    q.enter();
  }
  window.BridgeSave={read,save,restore};
})();
