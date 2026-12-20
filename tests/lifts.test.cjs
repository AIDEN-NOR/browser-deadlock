const test=require('node:test'),assert=require('node:assert/strict');
const scope={window:{CAVisuals:{}}};
require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../visuals/lifts.js'),'utf8'),scope);
const l=scope.window.CAVisuals.Lifts;
test('street passes under skywalk and lift controls stay local',()=>{
  assert.equal(l.floor(0,l.span,0),undefined);
  assert.equal(l.floor(0,l.span,21),20);
  assert.equal(l.use({x:0,z:l.stop,y:0}),false);
});
test('ride up, call empty car across the street, ride down',()=>{
  l.reset();
  const p={x:10,z:l.stop,y:0};
  assert.ok(l.use(p));
  l.tick(p,2);assert.equal(p.y,10);
  l.tick(p,2);assert.equal(p.y,20);
  p.x=-13.8;l.guard(p,-14.5);assert.equal(p.x,-14.4);
  assert.ok(l.use(p));assert.equal(l.tick(p,4),false);
  assert.equal(p.x,-14.4);
  p.x=-12;assert.ok(l.use(p));l.tick(p,4);
  assert.equal(p.y,0);assert.equal(p._peakY,0);
  l.reset();assert.ok(l.cars.every(c=>!c.moving && c.y===0));
});
