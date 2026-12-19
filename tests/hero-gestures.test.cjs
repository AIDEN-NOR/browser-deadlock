const test=require('node:test'), assert=require('node:assert/strict');
const window={};
for(const name of ['hero-gestures','combat-poses'])
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../visuals/'+name+'.js'),'utf8'),{window});
const {HeroGestures:g,CombatPoseController}=window.CAVisuals;
test('taunts expire, respect cooldown and release immediately on movement or attack',()=>{
  const game={time:0,keys:{},player:{hp:10}};
  const p=game.player;
  g.start(game);assert.ok(p.gesture);
  game.keys.KeyW=true;g.tick(game);assert.equal(p.gesture,null);
  game.keys.KeyW=false;g.start(game);assert.equal(p.gesture,null);
  game.time=3;g.start(game);assert.ok(p.gesture);
  game.mouseDown=true;g.tick(game);assert.equal(p.gesture,null);
  game.mouseDown=false;game.time=6;g.start(game);game.time=8.36;g.tick(game);assert.equal(p.gesture,null);
});
test('recoil recovers and melee poses respect gameplay combo steps',()=>{
  const cp=new CombatPoseController('cobb_the_drowning');
  for(const comboStep of [1,2,3]){
    cp.update(.016,{meleeSwing:.18,comboStep});
    assert.equal(cp.combo,comboStep);
    cp.update(.016,{meleeSwing:0});
  }
  assert.equal(g.kick({recoil:0},'maestro_noir'),0);
  assert.ok(g.kick({recoil:.76},'maestro_noir')>g.kick({recoil:.76},'sister_sulfur'));
});
