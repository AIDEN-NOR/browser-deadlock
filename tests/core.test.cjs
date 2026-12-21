const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function match(hero) {
  const events = {};
  const window = {addEventListener(key, fn) { events[key] = fn; }};
  const scope = vm.createContext(Object.assign(window, {window, document:window, CursedApple3D: class {}}));
  for (const file of ['lore_data.js','visuals/ren.js','progression.js','visuals/road-damage.js','visuals/destructible-glass.js','visuals/interiors.js','visuals/cover-system.js','game.js']) vm.runInContext(fs.readFileSync(file,'utf8'), scope);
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
    for(const i of [0,0,3,3,12,6,1,1,4,4,13]) assert.ok(t.learn(i));
    assert.equal(t.learn(7),false);
    assert.equal(g.player.points,13);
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

test('Level five storms break the road once per cast for all three heroes',()=>{
  for (const id of ['maestro_noir','cobb_the_drowning','sister_sulfur']) {
    const g=match(id);
    g.progress.gain(175);
    assert.equal(g.castOccultStorm([0,0]),false);
    assert.equal(g.road.height(0,0),0);
    g.progress.gain(1);
    assert.ok(g.castOccultStorm([0,0]));
    assert.ok(g.road.height(0,0)<-.23);
    assert.equal(g.road.height(8,0),0);
    assert.equal(g.castOccultStorm([8,0]),false);
    assert.equal(g.road.height(8,0),0);
    assert.equal(g.road.debris.length,32);
    g.resetMatch();
    assert.equal(g.road.height(0,0),0);
  }
});

test('Road geometry is bounded, reused and disposed, platforms stay intact',()=>{
  const g=match(), road=g.road;
  const hit=(x,z)=>road.impact(x,z,5.7,1,[1,.5,.1]);
  assert.equal(hit(0,-82),false);
  assert.equal(hit(0,72),false);
  let allocations=0, deletes=0;
  Object.assign(g.renderer,{
    createBatchMesh(pos,norm,col,mat,indices){
      assert.ok(pos.every(Number.isFinite));
      assert.ok(indices.every(i=>i<65536 && i<pos.length/3));
      return ++allocations;
    },
    deleteBatchMesh(){ deletes++; },
    drawBatchMesh(){}
  });
  hit(-10,-88);
  road.draw(g.renderer,4);
  road.draw(g.renderer,5);
  assert.equal(allocations,1);
  for(let i=0;i<8;i++) hit(10,65);
  assert.ok(road.height(10,65)>=-.331);
  assert.equal(road.height(10,67),0);
  road.draw(g.renderer,6);
  assert.equal(deletes,1);
  g.resetMatch();
  assert.equal(deletes,2);
});

test('Blast knocks enemies down once, allies keep fighting, damage ticks while prone',()=>{
  const g=match();
  g.creeps=[];
  g.waveTimer=30;
  g.spawnCreepWave(0,-1,1);
  g.spawnCreepWave(2,1,1);
  const [enemy,ally]=g.creeps;
  enemy.x=ally.x=0;
  enemy.shootCd=0;
  enemy.burnTimer=1;
  enemy.burnTick=0;
  ally.shootCd=4;
  g.progress.gain(176);
  g.castOccultStorm([0,0]);
  for(let i=0;i<10;i++)g.updateWavesAndCreeps(.05);
  assert.equal(enemy.fall,1);
  assert.ok(enemy.hp<enemy.maxHp);
  assert.ok(!ally.trip);
  assert.equal(ally.hp,ally.maxHp);
  for(let i=0;i<80;i++)g.updateWavesAndCreeps(.05);
  assert.equal(enemy.fall,0);
  assert.ok(ally.hp<ally.maxHp);
});

test('A later wave trips forward once crossing a crater and resumes marching',()=>{
  for (const fps of [30,60,144]){
    const g=match();
    g.creeps=[];
    g.waveTimer=30;
    g.progress.gain(176);
    g.castOccultStorm([0,0]);
    g.storms=[];
    g.spawnCreepWave(6,-1,1);
    const c=g.creeps[0];
    c.x=0;
    let falls=0;
    for(let i=0;i<4*fps;i++){
      const before=c.trip;
      g.updateWavesAndCreeps(1/fps);
      if(!before && c.trip) {
        falls++;
        assert.equal(c.trip.direction,-1);
      }
    }
    assert.equal(falls,1);
    assert.ok(c.z < -6 && !c.trip);
  }
});

test('All fire escapes reach a stable balcony with W and Space',()=>{
  for (const fps of [30,60,144]) for (const code of ['KeyW','Space']) {
    const g=match();
    assert.deepEqual(Array.from(g.interiors.ladders,l=>l.roomId).sort(),['armory','bar','hotel','metro','police']);
    for(const l of g.interiors.ladders) {
      g.resetMatch();
      Object.assign(g.player,{x:l.x,z:l.z,yaw:0});
      g.press(code);
      for(let i=0;i<fps;i++) g.updatePlayer(1/fps);
      g.keys={};
      for(let i=0;i<fps/2;i++) g.updatePlayer(1/fps);
      assert.equal(g.player.y,4.55);
      assert.equal(g.player.vy,0);
    }
  }
});

test('Dash opens each storefront to navigation, reset restores glass',()=>{
  const g=match();
  for(const room of g.interiors.rooms){
    g.resetMatch();
    const v=g.interiors.glass.panes.find(p=>p.roomId===room.id);
    const open=()=>g.getNavigationObstacles().portals.find(pt=>pt.paneId===v.id).passable;
    assert.equal(open(),false);
    Object.assign(g.player,{x:room.side*10,z:v.z,yaw:room.side*Math.PI/2});
    g.press('ShiftLeft');
    for(let i=0;i<15;i++)g.updatePlayer(1/60);
    assert.ok(open());
    assert.ok(Math.abs(g.player.x)>12.2);
    g.resetMatch();
    assert.equal(open(),false);
  }
});

test('Cobb Q melee lunge closes distance and cleaves/staggers foes in front', () => {
  const g = match('cobb_the_drowning');
  const p = g.player;
  g.progress.gain(35);
  p.x = 0; p.z = -30; p.yaw = 0;
  const startZ = p.z;
  g.creeps = [{ id: 1, x: 0, z: p.z + 5.5, y: 0, hp: 500, maxHp: 500, team: -1, shootCd: 1 }];
  let dmg = 0; g.damageCreep = (c, d) => { dmg += d; };
  assert.ok(g.castPyromancy());
  assert.ok(p.z > startZ + 2.0, 'Cobb lunges forward');           // closes distance
  assert.ok(dmg > 0, 'cleave damages front enemy');
  assert.ok(g.creeps[0].trip || g.creeps[0].slowTimer > 0, 'stagger/knockdown applied');
  assert.ok(p.meleeEmpower > 0, 'next melee empowered');
});

test('Cobb Q only hits foes inside the front arc (not behind)', () => {
  const g = match('cobb_the_drowning');
  const p = g.player; g.progress.gain(35);
  p.x = 0; p.z = -30; p.yaw = 0;
  g.creeps = [{ id: 2, x: 0, z: p.z - 3.0, y: 0, hp: 500, maxHp: 500, team: -1, shootCd: 1 }]; // BEHIND
  let dmg = 0; g.damageCreep = (c, d) => { dmg += d; };
  g.castPyromancy();
  assert.equal(dmg, 0, 'enemy behind Cobb is not cleaved');
});

test('Cobb E pulls nearby foes into melee reach and grants ward', () => {
  const g = match('cobb_the_drowning');
  const p = g.player; g.progress.gain(70);
  p.x = 0; p.z = -30;
  g.creeps = [{ id: 3, x: 0, z: p.z + 6.0, y: 0, hp: 500, maxHp: 500, team: -1, shootCd: 1 }];
  g.damageCreep = () => {};
  assert.ok(g.castChainLightning());
  assert.ok(p.ward >= 240, 'salt ward applied');
  const dist = Math.hypot(g.creeps[0].x - p.x, g.creeps[0].z - p.z);
  assert.ok(dist < 2.4, 'enemy yanked into melee reach, dist='+dist);
  assert.ok(g.creeps[0].slowTimer > 0, 'yanked enemy slowed');
});

test('Cobb R slams at his own position (brawling arena) and knocks down nearby foes', () => {
  const g = match('cobb_the_drowning');
  const p = g.player; g.progress.gain(176);
  p.x = 2; p.z = -20; p.yaw = 0;
  g.creeps = [{ id: 4, x: 2, z: -18, y: 0, hp: 500, maxHp: 500, team: -1, shootCd: 1 }];
  g.damageCreep = () => {};
  assert.ok(g.castOccultStorm());
  const st = g.storms[g.storms.length - 1];
  assert.ok(Math.abs(st.x - p.x) < 0.01 && Math.abs(st.z - p.z) < 0.01, 'arena centered on Cobb');
  assert.ok(g.creeps[0].trip, 'nearby enemy knocked down by slam');
});

test('Cobb LMB swings melee weapon instead of shooting bullets or spending ammo', () => {
  const g = match('cobb_the_drowning');
  const p = g.player;
  p.x = 0; p.z = -30; p.yaw = 0;
  const startAmmo = p.ammo;
  g.bullets = [];
  g.creeps = [
    { id: 10, x: 0, z: p.z + 3.0, y: 0, hp: 500, maxHp: 500, team: -1, shootCd: 1 },
    { id: 11, x: 0, z: p.z + 18.0, y: 0, hp: 500, maxHp: 500, team: -1, shootCd: 1 },
  ];
  const hitIds = [];
  g.damageCreep = (c, d) => { hitIds.push(c.id); c.hp -= d; };
  assert.equal(g.fireRevolver(), true);
  assert.equal(g.bullets.length, 0, 'Cobb never spawns gun bullets');
  assert.equal(p.ammo, startAmmo, 'Cobb does not spend ammo');
  assert.deepEqual(hitIds, [10], 'Cobb melee swing hits only nearby front creep');
  g.startReload();
  assert.equal(p.reloadTimer, 0, 'Cobb does not reload');
});

test('Creep shots originate from weapon muzzle rather than chest center', () => {
  const g = match('maestro_noir');
  const c = { id: 20, x: 0, y: 0, z: -10, hp: 200, maxHp: 200, team: 1, shootCd: 0 };
  const target = { id: 21, x: 0, y: 0, z: 0, hp: 200, maxHp: 200, team: -1, shootCd: 5 };
  const m = g.getCreepMuzzlePos(c, target);
  assert.ok(m[2] > c.z + 0.5, 'muzzle is forward of creep chest: ' + m[2]);
  assert.ok(Math.abs(m[0] - c.x) > 0.15, 'muzzle is offset to right weapon hand: ' + m[0]);
  c._muzzleWorld = [1.5, 1.3, -8.8];
  assert.deepEqual(g.getCreepMuzzlePos(c, target), [1.5, 1.3, -8.8], 'prefers live renderer muzzleWorld');
});

test('Creeps physically separate from each other and body-block the hero on the ground', () => {
  const g = match('maestro_noir');
  const p = g.player;
  g.creeps = [
    { id: 30, x: 0, y: 0, z: -20, hp: 200, maxHp: 200, team: 1, shootCd: 5 },
    { id: 31, x: 0, y: 0, z: -20, hp: 200, maxHp: 200, team: 1, shootCd: 5 },
  ];
  p.x = 5; p.z = -30; p.y = 0;
  g.resolveUnitCollisions();
  const creepDist = Math.hypot(g.creeps[1].x - g.creeps[0].x, g.creeps[1].z - g.creeps[0].z);
  assert.ok(creepDist >= 1.1, 'overlapping creeps separate cleanly: ' + creepDist);

  // Hero trying to run straight into a standing creep is physically blocked & slowed
  g.creeps = [{ id: 32, x: 0, y: 0, z: -20, hp: 200, maxHp: 200, team: 1, shootCd: 5 }];
  p.x = 0; p.z = -20.4; p.y = 0; p.vx = 0; p.vz = 9.0; p.dashTimer = 0;
  g.resolveUnitCollisions();
  const pd = Math.hypot(p.x - g.creeps[0].x, p.z - g.creeps[0].z);
  assert.ok(pd >= 1.1, 'hero cannot clip through standing creep: ' + pd);
  assert.ok(p.vz < 3.0, 'hero inward velocity damped by creep body-block: ' + p.vz);

  // Hero jumping over a creep (y > 1.25) clears the collision cleanly
  p.x = 0; p.z = -20.2; p.y = 1.6; p.vz = 9.0;
  g.resolveUnitCollisions();
  assert.equal(p.vz, 9.0, 'jumping hero clears creep body-block');
});

test('Phase5: fire + notifyHit + getMuzzlePos run safely under headless game', () => {
  const g = match('maestro_noir');
  const p = g.player;
  g.progress.gain(40);
  // muzzle fallback (no visuals muzzleWorld in headless) must be finite
  const m = g.getMuzzlePos();
  assert.ok(m.every(Number.isFinite));
  // notifyHit typed path sets legacy + (if combatFeel present) typed state
  g.notifyHit('crit');
  assert.ok(g.hitmarkerTimer > 0);
  assert.equal(g.hitmarkerCrit, true);
  if (g.combatFeel) assert.equal(g.combatFeel.hitMarker.type, 'crit');
  // firing a shot shouldn't throw and still decrements ammo
  p.ammo = 5; p.fireCooldown = 0;
  const before = p.ammo;
  g.fireRevolver();
  assert.ok(p.ammo <= before);
  // kill hitmarker type
  g.notifyHit('kill');
  if (g.combatFeel) assert.equal(g.combatFeel.hitMarker.type, 'kill');
});

test('Scars survive overlapping impacts until reset without turning soot into a trip hazard',()=>{
  const g=match(),r=g.road;
  r.stain(0,0,2);
  assert.ok(r.scarred(0,0));
  assert.equal(r.broken(0,0),false);
  r.impact(0,0,4,10,[1,.5,.1]);
  const depth=r.height(0,0);
  r.impact(3,0,4,900,[1,.5,.1]);
  assert.ok(r.height(0,0)<=depth);
  assert.ok(r.broken(0,0));
  g.resetMatch();
  assert.equal(g.road.scarred(0,0),false);
});

test('Each hero can reach every mastery through either fork without spending souls',()=>{
  const names=new Set();
  for(const id of ['maestro_noir','sister_sulfur','cobb_the_drowning']){
    for(let b=0;b<3;b++)for(const offset of [3,9]){
      const g=match(id),t=g.progress,p=g.player;
      t.gain(10000);
      const souls=p.souls;
      for(let i=0;i<15;i++)names.add(t.talent(i)[0]);
      const side=b+offset;
      for(const i of [b,b,side])assert.ok(t.learn(i));
      assert.equal(t.learn(b+12),false);
      assert.ok(t.learn(side));
      assert.equal(t.learn(b+6),false);
      assert.ok(t.learn(b+12));
      assert.ok(t.learn(b+6));
      assert.equal(t.learn(b+6),false);
      assert.equal(p.points,18);
      assert.equal(p.souls,souls);
    }
  }
  assert.equal(names.size,45);
});

test('Hero masteries change actual casts and expire at match reset',()=>{
  for(const [id,radius,seconds] of [['maestro_noir',11.3,8.2],['sister_sulfur',17,6.7],['cobb_the_drowning',9.3,8.5]]){
    const g=match(id);
    g.progress.gain(10000);
    for(const i of [2,2,5,5,14,8])assert.ok(g.progress.learn(i));
    assert.ok(g.castOccultStorm([0,0]));
    assert.equal(g.storms[0].radius,radius);
    assert.equal(g.storms[0].maxAge,seconds);
    g.resetMatch();
    assert.equal(Object.keys(g.progress.bonus).length,0);
  }
});

test('Zipline follows both bends and releases riders in either direction', () => {
  for (const dir of [1,-1]) {
    const g = match();
    const p = Object.assign(g.player,{z:0,x:0,yaw:dir === 1 ? 0 : Math.PI});
    g.press('KeyF');
    const xs = [];
    for (let i=0; i<240 && p.onZipline; i++) {
      g.update(1/60);
      if (!p.onZipline) break;
      xs.push(p.x);
      assert.equal(p.x,g.railX(p.z));
      assert.equal(p.y,g.railY(p.z)-2.55);
    }
    assert.ok(Math.max(...xs)>3 && Math.min(...xs)<-3);
    assert.ok(!p.onZipline && dir*p.z>=64);
  }
});

test('Ren uses a katana, spends guard once and respects unlocks and cooldowns', () => {
  const g=match('ren'), p=g.player;
  assert.ok(g.isMeleeHero());
  assert.equal(g.castChainLightning(),false);
  assert.equal(g.castOccultStorm(),false);
  p.level=2;
  assert.ok(g.castChainLightning());
  assert.ok(p.ward>0 && p.meleeEmpower>0);
  assert.equal(g.castChainLightning(),false);
  assert.ok(g.fireRevolver());
  assert.equal(p.meleeEmpower,0);
  assert.equal(p.ammo,p.maxAmmo);
  assert.equal(g.fireRevolver(),false);
});

test('Ren cuts forward with Q and surrounds himself with R, ignoring allies', () => {
  const g=match('ren'), p=g.player;
  p.level=5;
  const target=(z,team=-1)=>({x:p.x,z:p.z+z,hp:500,team});
  const front=target(3),back=target(-3),friend=target(1,1);
  g.creeps=[front,back,friend,target(20)];
  g.damageCreep=(c,d)=>{ c.hp-=d; };
  assert.ok(g.castPyromancy());
  assert.equal(g.castPyromancy(),false);
  assert.ok(front.hp<500);
  assert.equal(back.hp,500);
  assert.ok(g.castOccultStorm());
  assert.equal(g.castOccultStorm(),false);
  assert.ok(back.hp<500 && back.slowTimer>0);
  assert.equal(friend.hp,500);
  assert.equal(g.creeps[3].hp,500);
});

test('Brass Bridge flood follows the street grade and preserves independent blast damage',()=>{
  const g=match(), road=g.road;
  assert.equal(road.bed(0,0),-1);
  assert.equal(road.bed(0,6),-.5);
  for(const z of [-9,-7,-3,0,3,7,9]){
    assert.equal(road.bed(2,z),road.bed(2,-z));
    assert.equal(g.interiors.getGroundHeight(2,z,0),road.bed(2,z));
  }
  road.impact(0,0,2,1,[1,.5,.1]);
  assert.ok(road.height(0,0)<-.2);
  assert.equal(road.bed(0,0),-1);
  g.setDistrict('jazz_abyss');
  assert.equal(g.road.bed(0,0),-1);
  assert.equal(g.road.wading({x:0,z:0,y:-1}),1);
});

test('Walking across the basin slows at waist depth and recovers on either bank',()=>{
  for (const dir of [-1,1]) {
    const g=match('sister_sulfur'), p=g.player;
    Object.assign(p,{x:1,z:-13*dir,y:0,yaw:dir===1?0:Math.PI,vx:0,vz:0,vy:0});
    g.keys.KeyW=true;
    let deep=false;
    for(let i=0;i<420 && p.z*dir<13;i++){
      g.updatePlayer(1/60);
      assert.ok(Math.abs(p.y-g.road.bed(p.x,p.z))<.002);
      if(Math.abs(p.z)<1){
        deep=true;
        assert.ok(Math.abs(Math.abs(p.vz)/p.moveSpeed-.8)<.015);
        assert.equal(g.road.wading({...p,onZipline:true}),0);
        assert.equal(g.road.wading({...p,y:.5}),0);
      }
    }
    assert.ok(deep && p.z*dir>=13);
    assert.ok(Math.abs(p.vz)/p.moveSpeed>.99);
  }
});

test('Bridge runoff builds with rain and continues briefly after a storm',()=>{
  const simulate=fps=>{
    const road=match().road;
    road.updateRunoff(0,0);
    for(let i=0;i<5*fps;i++) road.updateRunoff(1/fps,1.15);
    const peak=road.runoff;
    assert.ok(peak>.8 && peak<1);
    for(let i=0;i<5*fps;i++) road.updateRunoff(1/fps,0);
    assert.ok(road.runoff<peak && road.runoff>.5);
    return road.runoff;
  };
  assert.ok(Math.abs(simulate(30)-simulate(120))<1e-6);
});
