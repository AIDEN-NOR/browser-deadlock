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
