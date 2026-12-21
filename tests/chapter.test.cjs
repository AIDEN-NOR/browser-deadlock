const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function match(hero) {
  const events = {};
  const window = {addEventListener(key, fn) { events[key] = fn; }};
  const scope = vm.createContext(Object.assign(window, {window, document:window, CursedApple3D: class {}}));
  for (const file of ['lore_data.js','visuals/ren.js','progression.js','visuals/road-damage.js','visuals/destructible-glass.js','visuals/interiors.js','visuals/cover-system.js','chapter.js','game.js']) vm.runInContext(fs.readFileSync(file,'utf8'), scope);
  const audio = new Proxy({}, {get: () => () => {}});
  const g = new window.DeadlockGame(window, {getContext() {}}, audio);
  g.host = window;
  if (hero) g.setHero(hero);
  g.press = code => events.keydown({code});
  return g;
}

for(const choice of ['KeyH','KeyJ'])test('First district · '+choice,()=>{
  const g=match();
  g.storyMode=true;
  g.resetMatch();
  const p=g.player,q=g.chapter;
  const near=()=>Object.assign(p,{x:q.target.x,z:q.target.z,y:0});
  assert.equal(g.objective,undefined);
  assert.equal(g.creeps.length,0);
  g.press('KeyH');
  assert.equal(q.index,0);
  g.damageGuardian(5000);
  assert.equal(g.guardian.hp,1800);
  near();g.press('KeyH');g.press('KeyH');
  assert.equal(q.index,1);
  near();g.press('KeyH');
  assert.equal(q.index,2);
  assert.equal(g.creeps.length,3);
  near();g.press('KeyH');
  assert.equal(q.index,2);
  for(const c of g.creeps)g.damageCreep(c,900,true,false);
  q.update();
  assert.equal(q.index,3);
  near();g.press('KeyH');
  near();g.press(choice);
  assert.equal(q.choice,choice==='KeyH'?'metro':'hospital');
  near();g.press('KeyH');
  assert.equal(g.guardian.shielded,false);
  assert.equal(q.entries.length,6);
  assert.equal(q.ending[0],choice==='KeyH'?'Последний поезд':'Свет в окнах');
  for(let i=0;i<20;i++)g.damageGuardian(100);
  assert.equal(g.victory,true);
  g.press('Enter');
  assert.equal(g.chapter.index,0);
  g.storyMode=false;
  g.resetMatch();
  assert.equal(g.chapter,null);
  assert.equal(g.outposts.length,2);
  assert.equal(g.creeps.length,8);
  assert.ok(g.getNavigationObstacles().pillars.every(p=>Math.abs(p.x)>8 && p.z>60));
});
