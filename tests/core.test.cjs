const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function match(hero) {
  const events = {};
  const window = {addEventListener(key, fn) { events[key] = fn; }};
  const scope = vm.createContext({window, document:window, CursedApple3D: class {}});
  for (const file of ['lore_data.js','game.js']) vm.runInContext(fs.readFileSync(file,'utf8'), scope);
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
    p.ammo = 2;
    g.creeps = [{x:0,z:p.z+5,hp:500,team:-1}];
    g.damageCreep = () => {};
    assert.ok(g.castChainLightning());
    if (id === 'maestro_noir') assert.equal(p.ammo,3);
    else {
      assert.equal(p.ward,160);
      for(let i=0;i<81;i++) g.updatePlayer(.05);
      assert.equal(p.ward,0);
    }
  }
});

test('Storm heals its caster inside the radius', () => {
  const g = match('sister_sulfur');
  g.player.hp = 100;
  g.castOccultStorm();
  g.updateStormsAndEffects(.06);
  assert.equal(g.player.hp,116);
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
