const test=require('node:test'),assert=require('node:assert/strict');
const scope={window:{CAVisuals:{}}};
require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../visuals/lifts.js'),'utf8'),scope);
require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../visuals/rooftops.js'),'utf8'),scope);
const l=scope.window.CAVisuals.Lifts;
const rt=scope.window.CAVisuals.Rooftops;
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
test('real elevator allows entering cab at ground, moving inside cab, and animates gates',()=>{
  l.reset();
  const p={x:12.6,z:l.stop,y:0,vy:0};
  assert.equal(l.constrain(p),true);
  assert.ok(p.x>=12.0 && p.x<=13.52);
  assert.ok(l.cars[1].gateStreet>0.9);
  assert.ok(l.cars[1].gateRoof<0.1);
  assert.ok(l.use(p));
  // Mid-ride: floor tracks moving cab height and player stays inside closed gates
  l.tick(p,1);
  const midY=l.cars[1].y;
  assert.ok(midY>1 && midY<19);
  assert.equal(l.floor(11.5,l.stop,midY),midY);
  assert.equal(p.y,midY);
  // Trying to walk out of closed gates while moving is clamped inside cab
  p.x=9.5;l.constrain(p);assert.ok(p.x>=9.85);
  // Finish ride: roof gate opens
  l.tick(p,3);
  for(let i=0;i<20;i++)l.tick(p,0.1);
  assert.equal(l.cars[1].y,20);
  assert.ok(l.cars[1].gateRoof>0.9);
  assert.ok(l.cars[1].gateStreet<0.1);
});
test('rooftop ramps, mid-lane skywalk, steam vents, and ledge mantling',()=>{
  rt.reset();
  // Every flight must meet its upper landing without being buried inside it.
  for(const ramp of rt.ramps){
    const x=(ramp.xMin+ramp.xMax)/2;
    const y=(ramp.y0+ramp.y1)/2;
    assert.ok(Math.abs(rt.floor(x,(ramp.z0+ramp.z1)/2,y)-y)<1e-6);
    const top=rt.decks.find(d=>x>d.xMin && x<d.xMax && d.y===Math.max(ramp.y0,ramp.y1)
      && d.zMax>ramp.z0-.01 && d.zMin<ramp.z1+.01);
    assert.ok(top,ramp.id);
    assert.equal(ramp.y1>ramp.y0 ? top.zMin : top.zMax,ramp.y1>ramp.y0 ? ramp.z1 : ramp.z0);
  }
  // Mid-lane skywalk supports player at y=22.2, not street at y=0
  assert.equal(rt.floor(0,-26,0),undefined);
  assert.equal(rt.floor(0,-26,22.2),22.2);
  // Steam vent boosts player upward
  const p={x:18.4,y:22.2,z:-49.2,vx:0,vy:0,vz:0};
  rt.update(p,0.016,null);
  assert.ok(p.vy>10);
  // Automatic ledge mantle lifts airborne player onto slightly higher roof edge
  const m={x:16,y:24.8,z:-46.6,vx:0,vy:1.0,vz:4.0};
  rt.update(m,0.016,null);
  assert.equal(m.y,26.4);
  assert.equal(m.vy,0);
  // Seamless transition from Lift Roof -> West Facade Catwalk -> Mid-Lane Skywalk (no invisible wall at z=-60.8)
  const w={x:-17,y:20,z:-61.0,vy:0};
  assert.equal(l.constrain(w),false);
  assert.equal(rt.constrain(w),true);
  assert.equal(w.z,-61.0);
  const w2={x:-12,y:20,z:-40.0,vy:0};
  assert.equal(rt.floor(w2.x,w2.z,w2.y),20.0);
  assert.equal(rt.constrain(w2),true);
  // Rooftop-to-rooftop zipline: grab at West Lift Roof (-15.6, 20, -63) and fly cleanly to East Sniper Roof (15.6, 26.4, -40)
  const zp={x:-15.6,y:20,z:-63.0,vx:0,vy:0,vz:0,onZipline:false};
  assert.equal(rt.useZipline(zp),true);
  assert.equal(zp.onZipline,true);
  for(let i=0;i<60 && zp.onZipline;i++) rt.tickZipline(zp,0.05,null);
  assert.equal(zp.onZipline,false);
  assert.equal(zp.y,26.4);
  assert.ok(zp.x>14 && zp.z>-42);
});
