const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function match(hero) {
  const events = {};
  let data;
  const localStorage={getItem:()=>data,setItem:(_,s)=>{data=s;}};
  const window = {localStorage,addEventListener(key, fn) { events[key] = fn; }};
  const scope = vm.createContext(Object.assign(window, {window, document:window, CursedApple3D: class {}}));
  for (const file of ['lore_data.js','visuals/ren.js','progression.js','visuals/road-damage.js','visuals/destructible-glass.js','visuals/interiors.js','visuals/cover-system.js','campaign-data.js','campaign-save.js','chapter.js','game.js']) vm.runInContext(fs.readFileSync(file,'utf8'), scope);
  const audio = new Proxy({}, {get: () => () => {}});
  const g = new window.DeadlockGame(window, {getContext() {}}, audio);
  g.host = window;
  if (hero) g.setHero(hero);
  g.press = code => events.keydown({code});
  return g;
}

for(const hero of ['maestro_noir','cobb_the_drowning','ren','sister_sulfur']){
  for(const key of ['KeyH','KeyJ'])test('Campaign '+hero+' / '+key,()=>{
    const g=match(hero);
    g.storyMode=true;g.resetMatch();
    const load=()=>{g.resumeCase=g.host.BridgeSave.read();assert.ok(g.resumeCase);g.resetMatch();};
    g.press('KeyH');
    assert.equal(g.chapter.index,0);
    g.damageGuardian(5000);
    assert.equal(g.guardian.hp,1800);
    for(let i=0;i<15;i++){
      const q=g.chapter,p=g.player;
      assert.equal(q.index,i);
      if(q.stage.fight){
        assert(q.enemies.length);
        for(const c of q.enemies){
          if(c.kind==='bell')assert.equal(c.hp,key==='KeyH'?480:750);
          g.damageCreep(c,2000,true);
        }
        q.update();
      }else{
        Object.assign(p,{x:q.stage.x,z:q.stage.z});
        g.press(q.stage.dialog?key:'KeyH');
      }
      if(i===1){
        const power=p.spiritMult;
        g.press('KeyI');g.press('Digit1');
        assert.ok(p.spiritMult<power);
        g.press('Digit1');g.press('KeyI');
        assert.equal(p.spiritMult,power);
        g.press('KeyH');g.press('Digit1');
        const balance=p.souls;
        g.press('Digit1');assert.equal(balance,p.souls);
        g.press('Escape');
      }
      const hp=p.maxHp,level=p.level,coins=p.souls;
      load();
      assert.equal(g.player.level,level);
      assert.equal(g.player.souls,coins);
      assert.equal(g.player.maxHp,hp);
      assert.equal(g.chapter.index,i+1);
      if(i>=1)assert(g.chapter.rooms[0]);
    }
    assert.equal(g.chapter.choice,key==='KeyH'?'metro':'hospital');
    assert.equal(g.chapter.ending[0],key==='KeyH'?'Последний поезд':'Свет в окнах');
    assert.equal(g.guardian.shielded,false);
    for(let i=0;i<20;i++)g.damageGuardian(100);
    assert(g.victory);
    g.press('Enter');assert.equal(g.chapter.index,0);
    g.storyMode=false;g.resetMatch();
    assert.equal(g.chapter,null);
    assert.equal(g.outposts.length,2);
    assert.equal(g.creeps.length,8);
    assert.ok(g.getNavigationObstacles().pillars.every(p=>Math.abs(p.x)>8 && p.z>60));
  });
}
test('Invalid save and blocked storage leave the chapter playable',()=>{
  const g=match();
  g.host.localStorage.setItem('', 'not JSON');
  assert.equal(g.host.BridgeSave.read(),null);
  g.host.localStorage.setItem=()=>{throw Error('disabled')};
  g.storyMode=true;g.resetMatch();
  Object.assign(g.player,{x:-19,z:-54});
  g.press('KeyH');
  assert.equal(g.chapter.saveOK,false);
  assert.equal(g.chapter.index,1);
});
test('Warning zone allows dodging, panels freeze combat, no second purchase',()=>{
  const g=match();
  g.storyMode=true;g.resetMatch();
  const q=g.chapter,p=g.player;
  q.index=5;q.enter();
  const c=q.target;
  c.shootCd=100;
  Object.assign(p,{x:0,z:c.z-4});
  const hp=p.hp;
  c.nextPulse=.01;
  q.attack(c,.02);
  assert.ok(c.wind>0);
  g.press('KeyN');
  const clock=g.time;
  g.update(.04);assert.equal(g.time,clock);
  g.press('KeyN');
  p.x=6;q.attack(c,1.4);
  assert.equal(p.hp,hp);
  q.attack(c,3);q.attack(c,1.4);
  assert(p.hp<hp);
  g.press('KeyU');assert.equal(q.panel,null);
  g.damageCreep(c,3000,true);q.update();
  g.press('KeyU');assert.equal(q.panel,'home');
  p.souls=1000;
  for(let i=1;i<=3;i++){g.press('Digit'+i);g.press('Digit'+i);}
  assert.equal(p.souls,100);
  assert.equal(p.cdMult,.9);
  g.press('KeyH');assert.equal(q.panel,null);
});
