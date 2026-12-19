const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadDestructionEnv(opts) {
  const o = opts || {};
  const scope = {
    window: {},
    Math,
    console,
    Float32Array,
    Map,
    Set,
  };
  scope.window = scope;
  for (const f of [
    'visuals/debris-physics.js',
    'visuals/destruction-vfx.js',
    'visuals/impact-decals.js',
    'visuals/destructible-props.js',
    'visuals/destruction.js',
    'visuals/destructible-glass.js',
  ]) {
    vm.runInNewContext(fs.readFileSync(require.resolve('../' + f), 'utf8'), scope);
  }

  const events = { soulOrbs: [], sounds: [], creepDmg: [], guardianDmg: [], shakes: [] };
  const game = {
    time: 0,
    menuMode: false,
    selectedHeroId: 'maestro_noir',
    player: { x: 0, y: 0, z: -58, vx: 0, vy: 0, vz: 0, yaw: 0, hp: 500, maxHp: 750, ward: 0, onZipline: false, onLadder: false },
    creeps: [],
    pillars: o.pillars || [{ x: 0, z: -30, r: 1.4 }],
    guardian: { alive: true, x: 0, y: 0, z: 68 },
    streetLamps: [
      { x: -11.4, z: -64, broken: false }, // outside combat corridor -> must remain intact
      { x: -11.4, z: -20, broken: false }, // destructible corridor lamp
      { x:  11.4, z:  10, broken: false }, // destructible corridor lamp
    ],
    audio: {
      playPropBreak(kind, pos) { events.sounds.push({ kind, pos }); },
      playThunder(pos) { events.sounds.push({ kind: 'explosion', pos }); },
    },
    combatFeel: { addShake(a) { events.shakes.push(a); } },
    spawnSoulOrb(x, y, z, val) { events.soulOrbs.push({ x, y, z, val }); },
    damageCreep(c, d) { c.hp -= d; events.creepDmg.push({ id: c.id, d }); },
    damageGuardian(d) { events.guardianDmg.push(d); },
    tripCreep(c) { c.trip = true; },
    addFloatingText() {},
  };

  const dm = new scope.CAVisuals.DestructionManager(game);
  game.destruction = dm;
  const glass = new scope.DestructibleGlass(game);
  glass.registerPane({ id: 'pane_1', roomId: 'room_1', x: -10.8, y: 1.6, z: -16, w: 3.4, h: 2.8, normalX: 1 });
  game.interiors = { glass, getGroundHeight: () => 0 };

  return { scope, game, dm, glass, events };
}

test('Quality presets strictly enforce LOW/MEDIUM/HIGH debris and VFX budgets', () => {
  const { dm } = loadDestructionEnv();
  for (const [preset, maxD, maxV] of [['low', 40, 80], ['medium', 100, 220], ['high', 200, 500]]) {
    dm.setQuality(preset);
    for (let i = 0; i < 600; i++) {
      dm.debris.spawn({ material: 'concrete', x: 0, y: 2, z: 0, vx: 1, vy: 2, vz: 1 });
      dm.vfx.spawnSmoke(0, 1, 0, 4);
    }
    dm.update(1 / 60);
    const st = dm.getStats();
    assert.ok(st.activeDebris <= maxD, `${preset} debris ${st.activeDebris} <= ${maxD}`);
    assert.ok(st.activeVFX <= maxV, `${preset} vfx ${st.activeVFX} <= ${maxV}`);
  }
});

test('Single bullet impacts on concrete/brick/metal spawn normal-aligned decals, debris and VFX', () => {
  const { dm } = loadDestructionEnv();
  dm.hit({ material: 'concrete', point: [4, 1.5, -10], normal: [-1, 0, 0], dir: [1, 0, 0] });
  dm.hit({ material: 'brick', point: [-4, 2.0, -10], normal: [1, 0, 0], dir: [-1, 0, 0] });
  dm.hit({ material: 'metal', point: [2, 1.2, -12], normal: [0, 0, -1], dir: [0, 0, 1] });
  dm.update(1 / 60);
  const st = dm.getStats();
  assert.equal(st.activeDecals, 3);
  assert.ok(st.activeDebris >= 10, 'material chips spawned: ' + st.activeDebris);
  assert.ok(st.activeVFX >= 12, 'dust and metal sparks spawned: ' + st.activeVFX);
});

test('Debris physics falls under gravity, bounces on ground, and transitions to sleeping', () => {
  const { dm } = loadDestructionEnv();
  const frag = dm.debris.spawn({ material: 'wood', x: 0, y: 1.5, z: -55, vx: 0.4, vy: 0, vz: 0.2, maxAge: 8 });
  for (let i = 0; i < 180; i++) dm.update(1 / 60);
  assert.ok(frag.y <= 0.1, 'fragment settled on ground: ' + frag.y);
  assert.equal(frag.sleeping, true, 'settled fragment sleeps to save CPU');
  assert.ok(dm.getStats().sleepingDebris >= 1);
});

test('Wooden crates break with one-time reward and stop blocking movement & raycasts', () => {
  const { dm, game, events } = loadDestructionEnv();
  const crate = dm.props.props.find(p => p.kind === 'crate' && p.reward === 'soul');
  assert.ok(crate, 'soul reward crate exists');

  // Intact crate blocks player movement
  game.player.x = crate.x + 0.4;
  game.player.z = crate.z;
  dm.resolvePlayerCollision(game.player);
  assert.ok(Math.hypot(game.player.x - crate.x, game.player.z - crate.z) >= crate.radius + 0.50);

  // Raycast hits intact crate
  const hit = dm.raycast({ ox: crate.x + 4, oy: crate.y, oz: crate.z, dx: -1, dy: 0, dz: 0 }, 20);
  assert.ok(hit && hit.prop === crate);

  // Partial damage -> damaged state, not yet destroyed
  dm.hit({ prop: crate, damage: 15, point: [crate.x, crate.y, crate.z], dir: [-1, 0, 0] });
  assert.equal(crate.state, 'damaged');
  assert.equal(events.soulOrbs.length, 0);

  // Fatal damage -> destroyed, reward granted ONCE
  dm.hit({ prop: crate, damage: 30, point: [crate.x, crate.y, crate.z], dir: [-1, 0, 0] });
  assert.equal(crate.state, 'destroyed');
  assert.equal(events.soulOrbs.length, 1, 'soul reward granted once');

  // Repeated hits on destroyed crate must NOT farm rewards
  dm.hit({ prop: crate, damage: 100, point: [crate.x, crate.y, crate.z], dir: [-1, 0, 0] });
  assert.equal(events.soulOrbs.length, 1, 'no infinite reward farming');

  // Destroyed crate no longer blocks raycast or movement
  assert.equal(dm.raycast({ ox: crate.x + 4, oy: crate.y, oz: crate.z, dx: -1, dy: 0, dz: 0 }, 20), null);
  game.player.x = crate.x; game.player.z = crate.z;
  dm.resolvePlayerCollision(game.player);
  assert.equal(game.player.x, crate.x);
});

test('Explosive barrels: safe from spawn, LOS-checked blast, chain reaction, no double detonation', () => {
  const { dm, game, events } = loadDestructionEnv({ pillars: [{ x: -7.4, z: -32.5, r: 1.4 }] });
  const barrels = dm.props.props.filter(p => p.kind === 'barrel');
  assert.ok(barrels.length >= 6);

  // No barrel placed dangerously close to player spawn (z = -58)
  for (const b of barrels) {
    assert.ok(Math.hypot(b.x - 0, b.z - (-58)) > 15, 'barrel safe from spawn: ' + b.z);
  }

  // Pair 1 at (-7.4, -36) and (-6.1, -34.6)
  const b1 = barrels[0];
  const b2 = barrels[1];
  // Place one enemy exposed and one shielded behind the pillar at (-7.4, -32.5)
  const exposed = { id: 1, x: b1.x, z: b1.z - 3.0, hp: 200, maxHp: 200, team: -1 };
  const shielded = { id: 2, x: b1.x, z: b1.z + 5.0, hp: 200, maxHp: 200, team: -1 };
  game.creeps = [exposed, shielded];

  // Heavy damage detonates b1 immediately and ignites b2 with chain fuse
  dm.hit({ prop: b1, damage: 80, point: [b1.x, b1.y, b1.z], dir: [0, 0, 1], source: 'ability' });
  assert.equal(b1.exploded, true);
  assert.equal(b1.state, 'destroyed');
  assert.ok(exposed.hp < 200, 'exposed enemy took blast damage');
  assert.equal(shielded.hp, 200, 'enemy behind pillar shielded by LOS check');
  assert.equal(b2.state, 'burning', 'adjacent barrel ignited for delayed chain reaction');
  assert.equal(b2.exploded, false, 'chain barrel waits for fuse');

  // Advance fuse -> b2 detonates
  for (let i = 0; i < 30; i++) dm.update(1 / 60);
  assert.equal(b2.exploded, true, 'chain reaction detonated second barrel');
  assert.ok(dm.props.fires.length >= 1, 'temporary fire patch spawned');

  // Calling damage again must not re-detonate
  const soundCount = events.sounds.length;
  dm.hit({ prop: b1, damage: 200, point: [b1.x, b1.y, b1.z], dir: [0, 0, 1] });
  assert.equal(events.sounds.length, soundCount, 'no repeated detonation events');
});

test('Destructible street lights flicker before failure and deactivate only targeted lamps', () => {
  const { dm, game } = loadDestructionEnv();
  const lamps = dm.props.props.filter(p => p.kind === 'streetlight');
  assert.ok(lamps.length >= 2);
  const target = lamps[0];

  // 1st hit -> flickering
  dm.hit({ prop: target, damage: 15, point: [target.x, target.y, target.z], dir: [-1, 0, 0] });
  assert.equal(target.state, 'flickering');
  assert.equal(target.lampRef.broken, false, 'still flickering before failure');

  // Advance past flickerTimer -> shatters and disables light source
  for (let i = 0; i < 70; i++) dm.update(1 / 60);
  assert.equal(target.state, 'destroyed');
  assert.equal(target.lampRef.broken, true, 'targeted street light deactivated');
  assert.equal(game.streetLamps[0].broken, false, 'unrelated city lamp unaffected');
  assert.equal(lamps[1].lampRef.broken, false, 'other intact corridor lamp unaffected');
});

test('Glass supports partial crack, bullet shatter, melee shatter, and routes shards to DebrisPhysics', () => {
  const { dm, glass } = loadDestructionEnv();
  const pane = glass.panes[0];

  // 1st bullet cracks
  assert.equal(glass.hitByBullet(pane, [pane.x, pane.y, pane.z], [-1, 0, 0]), false);
  assert.equal(pane.state, 'cracked');

  // 2nd bullet shatters into DebrisPhysics triangular shards
  assert.equal(glass.hitByBullet(pane, [pane.x, pane.y, pane.z], [-1, 0, 0]), true);
  assert.equal(pane.state, 'broken');
  dm.update(1 / 60);
  assert.ok(dm.getStats().activeDebris >= 10, 'glass shards routed to DebrisPhysics');

  // Reset + melee shatter
  glass.reset();
  assert.equal(pane.state, 'intact');
  assert.equal(dm.onMelee(pane.x + 1.5, 0, pane.z, -Math.PI / 2, 4.0, 60, 'cobb_the_drowning') >= 1, true);
  assert.equal(pane.state, 'broken', 'melee breaks storefront glass');
});

test('Supernatural abilities trigger distinct hero-specific destruction and VFX', () => {
  const { dm, glass } = loadDestructionEnv();
  // Maestro Noir: sonic pressure breaks nearby glass + golden sparks
  dm.onAbility('maestro_noir', 'Q', -8.0, 0, -18, 0, 6.0);
  assert.equal(glass.panes[0].state, 'broken', 'Maestro sonic pressure shatters nearby glass');

  // Sister Sulfur: spawns corrosion decal + emerald chemical vapor
  const decBefore = dm.getStats().activeDecals;
  dm.onAbility('sister_sulfur', 'R', 0, 0, 0, 0, 8.0);
  dm.update(1 / 60);
  assert.ok(dm.getStats().activeDecals > decBefore, 'Sister Sulfur leaves corrosion decal');

  // Cobb: heavy concrete debris + water spray
  const debBefore = dm.getStats().activeDebris;
  dm.onAbility('cobb_the_drowning', 'R', 0, 0, -50, 0, 8.5);
  dm.update(1 / 60);
  assert.ok(dm.getStats().activeDebris >= debBefore, 'Cobb spawns heavy concrete debris');
});

test('No destruction occurs in main menu and match reset restores everything cleanly', () => {
  const { dm, game } = loadDestructionEnv();
  const barrel = dm.props.props.find(p => p.kind === 'barrel');
  game.menuMode = true;
  dm.hit({ prop: barrel, damage: 100, point: [barrel.x, barrel.y, barrel.z], dir: [0, 0, 1] });
  assert.equal(barrel.state, 'intact', 'menuMode blocks prop destruction');

  game.menuMode = false;
  dm.hit({ prop: barrel, damage: 100, point: [barrel.x, barrel.y, barrel.z], dir: [0, 0, 1], source: 'ability' });
  assert.equal(barrel.state, 'destroyed');

  dm.reset();
  const restored = dm.props.props.find(p => p.kind === 'barrel');
  assert.equal(restored.state, 'intact');
  assert.equal(restored.exploded, false);
  assert.equal(dm.getStats().activeDebris, 0);
  assert.equal(dm.getStats().activeDecals, 0);
  assert.equal(dm.getStats().activeFires, 0);
});
