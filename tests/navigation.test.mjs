import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createNavigation } from '../ai/navigation/index.mjs';

const p = (x,z) => ({x,z});
async function scenario(wasm) {
  const nav = await createNavigation({wasm});
  nav.initialize({width:9,height:7});
  const path = (a,b,options) => nav.findPath(a,b,options);
  const a = p(1,3), b = p(7,3);
  assert.deepEqual(path(a,b), [a,b]);
  for (let z=0;z<7;z++) if (z!==3) nav.addObstacle({id:z,x:4,z});
  assert.deepEqual(path(a,b), [a,b]);
  const narrow = path(a,b,{clearance:1});
  assert.ok(narrow.at(-1).x < 4);
  nav.addObstacle({id:3,x:4,z:3});
  assert.deepEqual(path(a,b).at(-1),p(3,3));
  assert.deepEqual(path(a,p(4,3)).at(-1),p(3,3));
  nav.removeObstacle(0);
  const detour = path(a,b,{unitId:0});
  assert.ok(detour.length > 2);
  assert.deepEqual(detour.at(-1),b);
  const units = Array.from({length:500},(_,id)=>({id,x:id?100+id:1,z:3,team:id?2:1,hp:1}));
  units[1].x=4; units[2].x=6;
  nav.updateUnits(units);
  nav.update(1/60);
  assert.deepEqual(nav.getNextWaypoint(0),detour[1]);
  assert.deepEqual(nav.findNearestEnemy(0),{id:1,distance:3});
  units[1].hp=0; nav.updateUnits(units);
  assert.deepEqual(nav.findNearestEnemy(0),{id:2,distance:5});
  assert.equal(nav.findNearestEnemy(1),null);
  nav.dispose();
  return [detour,narrow];
}
test('cached routes do not consume frame budget; queued agents advance next frame',async()=>{
  const nav = await createNavigation({maxSearchesPerFrame:1});
  nav.initialize({width:8,height:8});
  const a = p(0,0), b = p(7,7);
  nav.findPath(a,b).pop();
  assert.deepEqual(nav.findPath(a,b),[a,b]);
  assert.equal(nav.findPath(a,p(7,0),{unitId:'A'}),null);
  assert.equal(nav.getNextWaypoint('A'),null);
  nav.update(0.016);
  assert.deepEqual(nav.getNextWaypoint('A'),p(7,0));
  nav.updateUnits([{id:'A',...p(7,0),team:1},{id:'B',...p(6,0),team:1}]);
  assert.equal(nav.getNextWaypoint('A'),null);
  assert.deepEqual(nav.findNeighbors('A',1),['B']);
  nav.dispose();
});
test('JS and real Wasm satisfy the same navigation contract',async()=>{
  const js = await scenario();
  const bytes = await readFile(new URL('../ai/navigation/navigation.wasm',import.meta.url));
  assert.deepEqual(await scenario(bytes),js);
});
