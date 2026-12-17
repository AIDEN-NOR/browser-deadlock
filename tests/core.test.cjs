const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function match(hero) {
  const events = {};
  const window = {addEventListener(key, fn) { events[key] = fn; }};
  const scope = vm.createContext({window, document:window, CursedApple3D: class {}});
  for (const file of ['lore_data.js','progression.js','game.js']) vm.runInContext(fs.readFileSync(file,'utf8'), scope);
  const audio = new Proxy({}, {get: () => () => {}});
  const g = new window.DeadlockGame(window, {getContext() {}}, audio);
  g.host = window;
  if (hero) g.setHero(hero);
  g.press = code => events.keydown({code});
  return g;
}

test('Branch upgrades require two items and charge once', () => {
  const g = match();
  const p = g.player;
  p.souls = 5000;
  assert.equal(g.buyItem('w4'), false);
  g.buyItem('w1');
  g.buyItem('w2');
  const before = p.bulletDmg;
  assert.ok(g.buyItem('w4'));
  assert.equal(g.buyItem('w4'), false);
  assert.equal(p.bulletDmg, before + 20);
  assert.equal(p.souls, 5000 - g.shopCatalog.filter(i => p.ownedItems.has(i.id)).reduce((sum,i)=>sum+i.cost,0));
});

test('Dash distance is independent of frame rate', () => {
  for (const fps of [30,60,144]) {
    const g = match();
    const z = g.player.z;
    g.triggerDash();
    for (let i=0;i<fps;i++) g.updatePlayer(1/fps);
    assert.ok(Math.abs(g.player.z-z-7.02)<1e-6);
  }
});

test('Jump, zipline and slide are distinct', () => {
  const g = match();
  g.press('Space');
  assert.ok(g.player.vy > 0);
  assert.equal(g.triggerSlide(), false);
  g.press('KeyF');
  assert.ok(g.player.onZipline);
});

test('Chain gives ammunition or a temporary ward', () => {
  for (const id of ['maestro_noir','cobb_the_drowning']) {
    const g = match(id);
    const p = g.player;
    g.progress.gain(35);
    p.ammo = 2;
    g.creeps = [{x:0,z:p.z+5,hp:500,team:-1}];
    g.damageCreep = () => {};
    assert.ok(g.castChainLightning());
    if (id === 'maestro_noir') assert.equal(p.ammo,3);
    else {
      assert.equal(p.ward,240);
      for(let i=0;i<101;i++) g.updatePlayer(.05);
      assert.equal(p.ward,0);
    }
  }
});

test('Storm heals its caster inside the radius', () => {
  const g = match('sister_sulfur');
  g.progress.gain(176);
  g.player.hp = 100;
  g.castOccultStorm();
  g.updateStormsAndEffects(.06);
  assert.equal(g.player.hp,126);
});

test('Shop clicks follow centered HUD at 2x pixel density', () => {
  const g = match();
  g.width = 2560;
  g.height = 1080;
  g.glCanvas.getBoundingClientRect = () => ({left:0,top:0,width:1280,height:540});
  const ctx = new Proxy({getTransform:()=>({a:1,d:1,e:320,f:0})}, {
    get: (target,key) => target[key] ?? (()=>{})
  });
  g.renderShop2D(ctx);
  assert.equal(g.shopHitboxes.length,12);
  g.handleShopClick((320+500)/2, 360/2);
  assert.ok(g.player.ownedItems.has('w1'));
});

test('Center of pillar resolves to a valid position', () => {
  const g = match();
  const pillar = g.pillars[0];
  Object.assign(g.player,{x:pillar.x,z:pillar.z});
  g.updatePlayer(.016);
  assert.ok(Math.hypot(g.player.x-pillar.x,g.player.z-pillar.z) >= pillar.r+.549);
});

async function loadTargets() {
  const window = {};
  await vm.runInNewContext(fs.readFileSync('ai/targets.js','utf8'), {
    window, location:{protocol:'https:'}, console,
    fetch: async path => ({ok:true, arrayBuffer:()=>fs.readFileSync(path)})
  });
  assert.ok(window.creepTargets);
  return window.creepTargets;
}

test('WASM targeting matches original scan, including ties and range limits', async () => {
  const t = await loadTargets();
  const creep = (x,z,team,hp=100) => ({x,z,team,hp});
  const wave = [creep(0,0,1),creep(1,0,-1,0),creep(20,0,-1)];
  t.prepare(wave);
  assert.equal(t.nearest(3,0,0,1),-1);
  wave.push(creep(3,4,-1),creep(-3,4,-1));
  t.prepare(wave);
  assert.equal(t.nearest(5,0,0,1),3);
  assert.equal(t.prepare(Array(257)),null);
  for (const n of [8,20,50,100,200,256]) {
    const rows = Array.from({length:n}, (_,i)=>creep(i*37%23,i*71%143,i%2?1:-1,i%7));
    t.prepare(rows);
    for (const c of rows) {
      let best=-1, distance=20;
      rows.forEach((v,i)=>{
        if (!v.hp || v.team===c.team) return;
        const d=Math.hypot(v.x-c.x,v.z-c.z);
        if(d<distance) {best=i;distance=d;}
      });
      assert.equal(t.nearest(n,c.x,c.z,c.team),best);
    }
  }
});

test('Mid-frame deaths, movement and boss reinforcements agree with JS', async () => {
  const t = await loadTargets();
  function frame(accelerator) {
    const g = match();
    g.host.creepTargets = accelerator;
    g.waveTimer = 10;
    const unit = (z,team,hp=100) => ({x:0,y:0,z,team,hp,shootCd:0,animPhase:0});
    g.creeps = [unit(0,1),unit(2,-1,1),unit(5,1),unit(21,-1),unit(70,1),unit(70,1)];
    g.guardian.shielded=false;
    g.damageGuardian = () => g.creeps.push(unit(69,-1));
    g.updateWavesAndCreeps(.05);
    assert.equal(g.creeps.length,6);
    assert.equal(g.creeps.at(-1).hp,82);
    return JSON.stringify(g.creeps.map(c=>[c.z,c.hp]));
  }
  assert.equal(frame(t),frame(null));
});

test('Outposts require ground presence, repel a counterattack and retain the halfway checkpoint', () => {
  const g = match(), site = g.objective;
  g.creeps = [];
  Object.assign(g.player,{x:site.x,z:site.z,onZipline:true});
  g.updateOutposts(.05);
  assert.equal(site.started,false);
  g.player.onZipline = false;
  g.updateOutposts(.05);
  assert.equal(g.creeps.length,2);
  g.waveTimer = 50;
  for(let i=0;i<80;i++) g.updateWavesAndCreeps(.05);
  assert.equal(g.occupation(site).enemies,2);
  const old = site.held;
  g.updateOutposts(.05);
  assert.equal(site.held,old);
  g.creeps = [{team:1,hp:100,x:site.x,z:site.z}];
  for(let i=0;i<100;i++) g.updateOutposts(.05);
  assert.ok(site.counter);
  assert.equal(g.creeps.length,4);
  g.player.z = 0;
  for(let i=0;i<100;i++) g.updateOutposts(.05);
  assert.equal(site.held,7);
  assert.equal(g.creeps.length,4);
});

test('Two ordered captures unlock the escort phase exactly once, then reset on restart', () => {
  const g = match(), boss = g.guardian;
  const hp = boss.hp, souls = g.player.souls;
  g.player.z = g.outposts[1].z;
  g.updateOutposts(.05);
  assert.equal(g.front,0);
  for (const site of g.outposts) {
    boss.shielded = false;
    g.damageGuardian(100);
    assert.equal(boss.hp,hp);
    Object.assign(g.player,{x:site.x,z:site.z});
    for(let i=0;i<450 && g.objective===site;i++) {
      g.creeps=[];
      g.updateOutposts(.05);
    }
    assert.equal(g.frontSpawn,site.z-3);
    assert.equal(g.creeps.length,4);
  }
  g.updateOutposts(.05);
  assert.equal(g.player.souls,souls+800);
  g.updateGuardian(.05);
  assert.ok(boss.shielded);
  g.spawnCreepWave(69,1);
  g.updateGuardian(.05);
  assert.equal(boss.shielded,false);
  g.damageGuardian(10);
  assert.equal(boss.hp,hp-10);
  g.resetMatch();
  assert.equal(g.front,0);
  assert.equal(g.objective.held,0);
  assert.equal(g.frontSpawn,-74);
});

test('Hero landing absorbs impact and settles consistently at 30, 60 and 144 FPS', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync('visuals/animations.js','utf8'), {window});
  const peaks = [];
  for (const fps of [30,60,144]) {
    const rig = new window.CAVisuals.Rig();
    const step = input => rig.update(1/fps, {hero:true, ...input});
    for (let i=0; i<fps; i++) step({airborne:true, vy:-7});
    let peak = 0;
    for (let i=0; i<fps; i++) {
      const pose = step({});
      peak = Math.max(peak,rig.motion.landing.x);
      assert.ok(Number.isFinite(pose.legL.knee));
    }
    assert.ok(peak > .08 && peak < .18);
    assert.ok(Math.abs(rig.motion.landing.x) < .001);
    peaks.push(peak);
  }
  assert.ok(Math.max(...peaks)-Math.min(...peaks)<.015);
});

test('Hero turns smoothly, steps sideways and recovers after stopping', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync('visuals/animations.js','utf8'), {window});
  const rig = new window.CAVisuals.Rig();
  let stepSize = 0;
  for (let i=0; i<60; i++) {
    const pose = rig.update(1/60,{hero:true,turn:5,speed:9,vs:9});
    stepSize = Math.max(stepSize, Math.abs(pose.legL.splay-.03));
    assert.ok(Math.abs(pose.hipYaw)<.5);
  }
  assert.ok(stepSize>.3 && rig.motion.turn.x<-.2);
  for (let i=0; i<90; i++) rig.update(1/60,{hero:true});
  assert.ok(Math.abs(rig.j.hipYaw)<.001 && Math.abs(rig.j.shift)<.001);
});

test('Creep and sphere pay once, thresholds gate casts even with shop purchases', () => {
  const g=match(),p=g.player;
  g.buyItem('s3',true);
  assert.equal(g.castChainLightning(),false);
  assert.equal(g.castOccultStorm(),false);
  const c=g.creeps.find(c=>c.team===-1 && !c.sharpshooter);
  g.damageCreep(c,999,true);
  g.damageCreep(c,999,true);
  assert.equal(p.xp,20);
  assert.equal(g.soulOrbs.length,1);
  const o=g.soulOrbs[0];
  g.secureSoulOrb(o);
  g.secureSoulOrb(o);
  assert.equal(p.level,2);
  assert.equal(p.points,1);
  assert.equal(p.xp,0);
  assert.ok(g.isAbilityUnlocked('E'));
  g.progress.gain(140);
  assert.equal(g.isAbilityUnlocked('R'),false);
  g.progress.gain(1);
  assert.ok(g.isAbilityUnlocked('R'));
});

test('Contested spheres, automatic settlement and army growth', () => {
  const g=match(),p=g.player;
  const drop=team=>{
    g.damageCreep({team,x:p.x,y:0,z:p.z,hp:1},2,false);
    return g.soulOrbs.at(-1);
  };
  const lost=drop(-1);
  g.denySoulOrb(lost);
  g.secureSoulOrb(lost);
  assert.equal(p.xp,10);
  g.secureSoulOrb(drop(1));
  assert.equal(p.xp,30);
  drop(-1);
  g.updateSoulOrbs(2.51);
  assert.equal(p.xp,10);
  assert.equal(g.soulOrbs.length,0);
  g.spawnCreepWave(15,-1);
  assert.equal(g.creeps.at(-1).level,2);
  assert.equal(g.creeps.at(-1).maxHp,215);
});

test('Hero paths enforce dependencies, one mastery, cap and reset', () => {
  for (const id of ['maestro_noir','sister_sulfur','cobb_the_drowning']) {
    const g=match(id), t=g.progress;
    assert.equal(t.learn(0),false);
    t.gain(10000);
    assert.equal(g.player.level,25);
    assert.equal(g.player.points,24);
    assert.equal(t.learn(3),false);
    for(const i of [0,0,3,3,6,1,1,4,4]) assert.ok(t.learn(i));
    assert.equal(t.learn(7),false);
    assert.equal(g.player.points,15);
    g.resetMatch();
    assert.equal(g.player.level,1);
    assert.equal(g.player.points,0);
    assert.equal(g.progress.ranks[6],0);
  }
});

test('T pauses match, click maps through letterbox, B switches back to shop',()=>{
  const g=match();
  g.width=2560;g.height=1080;
  g.glCanvas.getBoundingClientRect=()=>({left:0,top:0,width:1280,height:540});
  g.progress.gain(35);
  g.press('KeyT');
  g.update(.04);
  assert.equal(g.matchTime,0);
  g.progress.draw(new Proxy({},{get:()=>()=>{}}));
  g.handleShopClick(380,165);
  assert.equal(g.progress.ranks[0],1);
  assert.equal(g.player.points,0);
  g.press('KeyB');
  assert.ok(g.shopOpen && !g.progress.open);
  g.press('Escape');
  assert.equal(g.shopOpen,false);
});
