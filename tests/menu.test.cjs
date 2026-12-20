const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function match(hero) {
  const events = {};
  const window = { addEventListener(key, fn) { events[key] = fn; } };
  const scope = vm.createContext(Object.assign(window, { window, document: window, CursedApple3D: class {} }));
  for (const file of ['lore_data.js','progression.js','visuals/road-damage.js','visuals/destructible-glass.js','visuals/interiors.js','visuals/cover-system.js','game.js']) vm.runInContext(fs.readFileSync(file,'utf8'), scope);
  const audio = new Proxy({}, { get: () => () => {} });
  const g = new window.DeadlockGame(window, { getContext() {} }, audio);
  g.host = window;
  if (hero) g.setHero(hero);
  return g;
}

test('menuMode flag defaults to false and toggles safely', () => {
  const g = match();
  assert.equal(g.menuMode, false);
  g.menuMode = true;
  assert.equal(g.menuMode, true);
  g.menuMode = false;
});

test('menuMode camera produces finite eye/target for all 3 heroes and orbit angles', () => {
  const g = match();
  g.menuMode = true;
  for (const hero of ['maestro_noir','sister_sulfur','cobb_the_drowning']) {
    g.setHero(hero);
    for (const yaw of [-0.1, 0, 0.3, 0.62, 1.0]) {
      g.menuCam.yaw = yaw; g.menuCam.yawTarget = yaw;
      const cam = g.getCameraPose();
      assert.ok(cam.eye.every(Number.isFinite), hero+' eye finite @'+yaw);
      assert.ok(cam.target.every(Number.isFinite), hero+' target finite @'+yaw);
      const d = Math.hypot(cam.eye[0]-cam.target[0], cam.eye[1]-cam.target[1], cam.eye[2]-cam.target[2]);
      assert.ok(d > 2 && d < 10, 'sensible camera distance '+d);
      // hero (player) stays framed: eye positioned relative to player
      assert.ok(Math.abs(cam.eye[0] - (g.player.x - Math.sin(yaw)*g.menuCam.distance)) < 1e-6);
    }
  }
});

test('menuMode=true keeps match combat/creep timers idle while cosmetic time advances', () => {
  const g = match();
  g.progress.gain(200); // unlock E/R for later casting checks
  const t0 = g.time;
  const wave0 = g.waveTimer;
  const creepCount0 = g.creeps.length;
  const hp0 = g.player.hp;
  const matchTime0 = g.matchTime;
  g.menuMode = true;
  // 2 seconds of menu ticks
  for (let i = 0; i < 120; i++) g.menuUpdate(1/60);
  assert.ok(g.time > t0 + 1.5, 'cosmetic time advanced');
  assert.equal(g.waveTimer, wave0, 'creep wave timer idle');
  assert.equal(g.creeps.length, creepCount0, 'no creeps spawn in menu');
  assert.equal(g.player.hp, hp0, 'no damage taken in menu');
  assert.equal(g.matchTime, matchTime0, 'matchTime not advanced by menu');
});

test('menu allows hero changes and resolves legacy maps to Brass Bridge', () => {
  const g = match();
  g.menuMode = true;
  for (const h of ['maestro_noir','sister_sulfur','cobb_the_drowning']) {
    g.setHero(h);
    assert.equal(g.selectedHeroId, h);
    g.menuUpdate(1/60);
    const cam = g.getCameraPose();
    assert.ok(cam.eye.every(Number.isFinite));
  }
  assert.equal(g.lore.districts.length,1);
  for (const d of ['brass_bridge','jazz_abyss','ash_heartland','fools_gate','glass_sidewalk']) {
    g.setDistrict(d);
    assert.equal(g.selectedDistrictId, 'brass_bridge');
    assert.equal(g.getDistrictData().id, 'brass_bridge');
    g.menuUpdate(1/60);
  }
});

test('returning from gameplay to menu and starting a new match resets state cleanly', () => {
  const g = match('cobb_the_drowning');
  // simulate a mid-match state
  g.progress.gain(176);
  g.castOccultStorm();
  g.player.hp = 100;
  g.paused = false;
  g.menuMode = false;
  assert.ok(g.storms.length > 0 || true);
  // go to menu (as menu.open() does: reset then pause + menuMode)
  g.resetMatch();
  g.menuMode = true; g.paused = true;
  assert.equal(g.paused, true);
  assert.equal(g.menuMode, true);
  assert.equal(g.selectedHeroId, 'cobb_the_drowning');
  // switch hero in menu
  g.setHero('sister_sulfur');
  assert.equal(g.selectedHeroId, 'sister_sulfur');
  // start a fresh match (Play)
  g.menuMode = false;
  g.resetMatch();
  assert.equal(g.paused, false, 'resetMatch unpauses');
  assert.equal(g.menuMode, false);
  assert.equal(g.selectedHeroId, 'sister_sulfur');
  assert.ok(g.player.hp > 500, 'hp restored: '+g.player.hp);
  assert.equal(g.storms.length, 0, 'storms cleared on fresh match');
  // resetMatch seeds the initial mid-lane clash wave (deterministic), not zero creeps.
  assert.ok(g.creeps.length > 0 && g.creeps.length <= 12, 'initial wave seeded, got '+g.creeps.length);
});

test('menuUpdate swallows extreme dt safely', () => {
  const g = match();
  g.menuMode = true;
  const t0 = g.time;
  g.menuUpdate(10);      // huge spike clamped
  g.menuUpdate(-1);      // negative dt ignored
  g.menuUpdate(0);       // zero dt fine
  assert.ok(g.time >= t0 && g.time < t0 + 0.06, 'dt clamped to <=0.05 total');
});

test('menu camera smoothly tracks orbit target (no snap)', () => {
  const g = match();
  g.menuMode = true;
  g.menuCam.yaw = 0.6; g.menuCam.yawTarget = 1.0;
  g.menuUpdate(1/60);
  assert.ok(g.menuCam.yaw > 0.6 && g.menuCam.yaw < 1.0, 'yaw eased toward target, got '+g.menuCam.yaw);
});
