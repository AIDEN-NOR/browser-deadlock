const scene=world(),hud=new HUD(document.body),shop=new Economy(),magic=new AbilitySystem(),keys=new Set()
function unit(id,x,z){return {id,team:id?2:1,position:{x,y:0,z},health:id?200:250,maxHealth:id?200:250,get hp(){return this.health},set hp(v){this.health=v},mana:500,souls:500,attackRange:3,attackCooldown:1.6}}
const p=unit(0,0,6),bots=[unit(1,-2,-5),unit(2,1,-7),unit(3,3,-4)],ais=bots.map(()=>new EnemyAI({detectionRange:40})),state={entities:[p,...bots],player:p,players:[p]},panel=document.querySelector('section'),info=document.querySelector('header')
let playing=false,t=0,last=0,ended=false,fire=0,ammo=12,reload=0
function start(){if(ended)return location.reload();panel.hidden=true;playing=true}
document.querySelector('button').onclick=start
document.querySelector('h1').textContent=lore.districts[0].name
document.querySelector('p').textContent=lore.districts[0].description
function near(){return bots.filter(b=>b.health>0).sort((a,b)=>dist(a)-dist(b))[0]}
function dist(b){return Math.hypot(p.position.x-b.position.x,p.position.z-b.position.z)}
onkeydown=e=>{keys.add(e.code);if(e.repeat)return;if(e.code==='Enter')return start();if(!playing)return
let b=near(),k=e.code.slice(3)
if(['Q','E','R'].includes(k)&&b){let v=magic.cast(k,p,b,state);if(v.ok)for(let target of k==='E'?bots:[b])scene.flash(p.position,target.position,{Q:0xff8040,E:0x63ffe1,R:0xbbaaff}[k]);else hud.showNotification(v.reason)}
if(e.code==='KeyB'){let item=shop.getItems()[0];hud.showNotification(shop.buyItem(p,item.id)?item.name+'  +12':'Недостаточно душ или места')}}
onkeyup=e=>keys.delete(e.code);onblur=()=>keys.clear()
function draw(now){let dt=Math.min(.05,(now-last)/1000);last=now
if(playing){t+=dt;fire-=dt;reload-=dt;if(reload<=0&&!ammo)ammo=12
const key=k=>Number(keys.has('Key'+k)),lim=(x,a,b)=>Math.max(a,Math.min(x,b))
p.position.x=lim(p.position.x+(key('D')-key('A'))*dt*6,-4,4);p.position.z=lim(p.position.z+(key('S')-key('W'))*dt*6,1,9)
shop.update(dt,p);magic.update(dt,state);p.mana=Math.min(500,p.mana+dt*6)
let b=near();if(b&&keys.has('Space')&&fire<=0&&ammo){fire=.32;if(!--ammo)reload=1.5;b.health-=18+(shop.calculateStats(p).attack||0);scene.flash(p.position,b.position,0xffbb33)}
bots.forEach((bot,i)=>{if(bot.health<=0){if(!bot.paid){bot.paid=true;shop.addSouls(p,250);hud.showNotification('+250 душ')}return}
let action=ais[i].update(dt,bot,state);bot.position.x=lim(bot.position.x+action.moveX*dt*1.6,-4,4);bot.position.z=lim(bot.position.z+action.moveZ*dt*1.6,-12,p.position.z-1.6)
if(action.attack){p.health-=10;scene.flash(bot.position,p.position,0xff4060)}})
if(!near()||p.health<=0){playing=false;ended=true;panel.hidden=false;document.querySelector('h1').textContent=p.health<=0?'Мост потерян':'Мост удержан';document.querySelector('button').textContent='Ещё раз  ↵'}}
let abilities={};for(let [k,v] of Object.entries(magic.getCooldowns()))abilities[k]={cooldown:v.remaining,max:v.total||1}
hud.update({health:Math.max(0,p.health/2.5),stamina:100,souls:p.souls,level:1,ammo:{mag:ammo,reserve:99},abilities,timer:Math.floor(t)})
info.textContent='МАНА  '+Math.floor(p.mana)+'   •   ВРАГИ  '+bots.filter(e=>e.hp>0).length+'   •   B   Клинок Зари  /  500'
scene.draw(p,bots);requestAnimationFrame(draw)}
requestAnimationFrame(draw)
