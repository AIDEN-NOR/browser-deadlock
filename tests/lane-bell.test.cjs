const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const window = {};
vm.runInNewContext(fs.readFileSync(require.resolve('../game.js'),'utf8'), {window});
function match() {
  const g = Object.create(window.DeadlockGame.prototype);
  return Object.assign(g, {
    bell: {ally:0, enemy:0, owner:0, goal:4, duration:15, remaining:0},
    player:{souls:0,totalSoulsEarned:0,orbsSecured:0}, time:0,
    progress:{gain(){},train(){}}, audio:{playSoulSecure(){}},
    pushNarrative(){}, addFloatingText(){}, spawnBurstParticles(){},
    waveTimer:10, guardian:{alive:false},updateTrip(){return false},
    resolveUnitCollisions(){},creeps:[],soulOrbs:[]
  });
}
test('intercepts count once, expired red souls go to enemies, neutral gifts do not charge',()=>{
  const g=match(), red={alive:true,side:-1,value:40};
  g.secureSoulOrb(red); g.secureSoulOrb(red);
  g.secureSoulOrb({alive:true,value:50});
  assert.equal(g.bell.ally,1);
  g.soulOrbs=[{...red,alive:true,age:2,maxAge:2}];
  g.updateSoulOrbs(.01);
  assert.equal(g.bell.enemy,1);
});
test('winning wave gets haste for 15 seconds with no charge banking',()=>{
  const g=match();
  for(let i=0;i<4;i++)g.chargeBell(1);
  g.chargeBell(-1);
  assert.equal(g.bell.enemy,0);
  const a={team:1,hp:100,x:0,z:0,shootCd:1}, b={...a,team:-1,z:40};
  g.creeps=[a,b];
  g.updateWavesAndCreeps(.05);
  assert.ok(Math.abs(a.z-.286)<1e-6);
  assert.ok(Math.abs(b.z-39.78)<1e-6);
  b.z=6;
  g.updateWavesAndCreeps(.05);
  assert.equal(a.shootCd,.935);
  assert.equal(b.shootCd,.95);
  g.updateBell(15);
  assert.deepEqual([g.bell.owner,g.bell.ally,g.bell.enemy],[0,0,0]);
  for(let i=0;i<4;i++)g.chargeBell(-1);
  assert.equal(g.bell.owner,-1);
});
