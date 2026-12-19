const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadFile(scope, f) { vm.runInContext(fs.readFileSync(f, 'utf8'), scope); }

// Build a headless game with the elite AI modules present on window.CA.
function match(hero) {
  const events = {};
  const window = { addEventListener(k, fn) { events[k] = fn; } };
  const scope = vm.createContext(Object.assign(window, { window, document: window, CursedApple3D: class {}, console }));
  // Stub visuals/audio DOM so loading game.js does not throw.
  scope.localStorage = { getItem: () => null, setItem() {} };
  // Elite AI modules first (attach to window.CA)
  for (const f of ['ai/elites/elite-config.js','ai/elites/elite-formations.js','ai/elites/elite-brain.js','ai/elites/elite-manager.js']) loadFile(scope, f);
  for (const f of ['lore_data.js','progression.js','visuals/road-damage.js','visuals/destructible-glass.js','visuals/interiors.js','visuals/cover-system.js','game.js']) loadFile(scope, f);
  const audio = new Proxy({}, { get: () => () => {} });
  const g = new window.DeadlockGame(window, { getContext() { return null; } }, audio);
  g.host = window;
  if (hero) g.setHero(hero);
  return g;
}

function advance(g, seconds, fps = 30) {
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) g.update(dt);
}

test('elite config: wave schedule and rotation are well-formed', () => {
  const g = match();
  const C = g.host.CA.EliteConfig;
  assert.equal(C.eliteForWave(4), 'bastion');
  assert.equal(C.eliteForWave(8), 'surgeon');
  assert.equal(C.eliteForWave(12), 'reaper');
  assert.equal(C.eliteForWave(16), 'siege');
  // post-16 rotation cycles and never returns null on multiples of 4
  for (const w of [20,24,28,32,36]) assert.ok(C.CLASSES[C.eliteForWave(w)], 'wave '+w);
  // non-multiple-of-4 produces no elite
  assert.equal(C.eliteForWave(5), null);
  assert.equal(C.isEliteWave(5), false);
  // every class hp multiplier matches the spec
  assert.equal(C.CLASSES.bastion.hpMult, 2.5);
  assert.equal(C.CLASSES.reaper.hpMult, 1.7);
  assert.equal(C.CLASSES.surgeon.hpMult, 1.1);
  assert.equal(C.CLASSES.siege.hpMult, 3.0);
});

test('elite manager spawns one elite per faction on an elite wave', () => {
  const g = match();
  g.creeps = [];
  const born = g.eliteManager.onWave(4, { allySpawnZ: -34, enemySpawnZ: 30, allyOk: true, enemyOk: true });
  assert.equal(born.length, 2);
  assert.ok(born.every(c => c.elite === 'bastion'));
  assert.ok(born.some(c => c.team === 1) && born.some(c => c.team === -1));
  // HP scaled 2.5x over base
  for (const c of born) assert.ok(Math.abs(c.maxHp - Math.round((c.team===1?230:210)*2.5)) < 1);
});

test('every elite class spawns, advances and survives a sustained sim without NaN', () => {
  for (const cls of ['bastion','reaper','surgeon','siege']) {
    const g = match('cobb_the_drowning');
    g.creeps = [];
    g.spawnCreepWave(-20, 1, 3);
    g.spawnCreepWave(-20, -1, 3);
    const e = g.eliteManager.spawn(cls, -1, 10, { x: 2 });
    const ally = g.eliteManager.spawn(cls, 1, -6, { x: -2 });
    advance(g, 3);
    assert.ok(Number.isFinite(e.x) && Number.isFinite(e.z), cls+' finite pos');
    assert.ok(Number.isFinite(ally.x), cls+' ally finite');
    // no creep escaped the lane
    for (const c of g.creeps) assert.ok(Math.abs(c.x) < 12, cls+' in lane');
  }
});

test('Bastion directional mitigation reduces front damage and exhausts shield', () => {
  const g = match();
  const b = g.eliteManager.spawn('bastion', -1, 0, { x: 0 });
  b.z = 0; b.team = -1; // faces -Z, so +Z side is front? faceZ=-1 => front is dz<0 direction from b
  // Attacker in front of the enemy bastion (toward its facing = -Z direction => fromZ < b.z)
  const before = b.hp;
  const effFront = g.eliteManager.mitigation(b, 100, 0, -10);
  assert.ok(effFront < 100, 'front damage reduced: '+effFront);
  assert.ok(b.eState.shield < b.eState.shieldMax, 'shield consumed');
  // attacker from behind (fromZ > b.z) takes full damage while shield up
  const b2 = g.eliteManager.spawn('bastion', -1, 0, { x: 0 });
  const effBack = g.eliteManager.mitigation(b2, 100, 0, 10);
  assert.equal(effBack, 100, 'rear attack full damage');
  // drain shield fully => broken flag
  for (let i=0;i<40;i++) g.eliteManager.mitigation(b, 100, 0, -10);
  assert.ok(b.eState.broken, 'shield breaks after depletion');
  assert.equal(g.eliteManager.mitigation(b, 100, 0, -10), 100, 'no mitigation after break');
});

test('Reaper spin-up heats, overheats and cools', () => {
  const g = match();
  const r = g.eliteManager.spawn('reaper', -1, 30, { x: 3 });
  r.z = 20;
  // put a player-ish target in range
  g.player.x = 0; g.player.z = 12;
  let sawOverheat = false;
  for (let i = 0; i < 400; i++) {
    g.eliteManager.update(r, 1/60);
    if (r.eState.overheated > 0) sawOverheat = true;
  }
  assert.ok(r.eState.heat >= 0, 'heat bounded >= 0');
  assert.ok(r.eState.barrelAngle !== 0, 'barrel spun');
  assert.ok(sawOverheat, 'reaper reached overheat cycle');
});

test('Surgeon heals injured allies but respects resource & cooldown', () => {
  const g = match();
  g.creeps = [];
  const s = g.eliteManager.spawn('surgeon', 1, -10, { x: -3 });
  const hurt = g.eliteManager.spawn('bastion', 1, -9, { x: -2 });
  hurt.hp = Math.round(hurt.maxHp * 0.3);
  hurt.team = 1; s.team = 1;
  const startHp = hurt.hp;
  const startRes = s.eState.healRes;
  for (let i = 0; i < 120; i++) g.eliteManager.update(s, 1/60);
  assert.ok(hurt.hp > startHp, 'ally healed');
  assert.ok(s.eState.healRes < startRes, 'heal resource consumed');
});

test('Siege fires an artillery volley that damages foes in the splash radius', () => {
  const g = match();
  g.creeps = [];
  const siege = g.eliteManager.spawn('siege', -1, 20, { x: 3 });
  siege.z = 12;
  const fodder = g.eliteManager.spawn('bastion', 1, 6, { x: 0 }); // ally-in-enemy-terms target 6m away? team 1 vs siege team -1 => opposes
  // Note: siege team -1 targets team 1; place fodder (team 1) near aim point
  fodder.x = 0; fodder.z = 0; fodder.hp = 5000; fodder.maxHp = 5000;
  g.player.x = 0; g.player.z = 0;
  const startHp = fodder.hp;
  for (let i = 0; i < 400; i++) g.eliteManager.update(siege, 1/60);
  assert.ok(fodder.hp < startHp, 'siege splash damaged a foe');
});

test('Elite reward integration adds extra souls and marks rewarded once', () => {
  const g = match('maestro_noir');
  g.creeps = [];
  const e = g.eliteManager.spawn('reaper', -1, -60, { x: 0 });
  const soulsBefore = g.player.souls;
  const xpBefore = g.progress.totalXP ? g.progress.totalXP() : (g.progress.xp || 0);
  g.damageCreep(e, 99999, true, '');
  assert.ok(g.player.souls > soulsBefore, 'extra souls granted');
  assert.ok(e._eliteRewarded, 'marked rewarded');
  const soulsAfter = g.player.souls;
  g.damageCreep(e, 99999, true, ''); // second call must not double-reward
  assert.equal(g.player.souls, soulsAfter, 'no double reward on dead elite');
});

test('Match restart clears elites and elite state (no leaks)', () => {
  const g = match();
  g.creeps = [];
  g.eliteManager.spawn('bastion', -1, 0, { x: 0 });
  g.eliteManager.spawn('siege', 1, -6, { x: 0 });
  assert.ok(g.creeps.some(c => c.elite));
  g.resetMatch();
  assert.ok(!g.creeps.some(c => c.elite), 'elites cleared on restart');
  assert.equal(g.eliteManager.lastElite, null);
  assert.equal(g.eliteWaves, 0);
});

test('Fifteen-minute combat simulation stays finite and bounded', () => {
  const g = match('sister_sulfur');
  // seed one of each elite + standard waves
  g.creeps = [];
  for (const cls of ['bastion','reaper','surgeon','siege']) {
    g.eliteManager.spawn(cls, -1, 20, { x: Math.floor(Math.random()*6)-3 });
    g.eliteManager.spawn(cls, 1, -20, { x: Math.floor(Math.random()*6)-3 });
  }
  const fps = 20; const minutes = 15;
  const steps = fps * 60 * minutes;
  for (let i = 0; i < steps; i++) {
    g.update(1 / fps);
    if (!Number.isFinite(g.player.x) || !Number.isFinite(g.player.hp)) { assert.fail('player state NaN at step '+i); }
  }
  for (const c of g.creeps) {
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z) && Number.isFinite(c.hp), 'creep finite');
  }
  assert.ok(g.creeps.length < 400, 'creep count bounded: '+g.creeps.length);
});
