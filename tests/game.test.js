import test from 'node:test';
import assert from 'node:assert/strict';

import { fpsForward, rayVsAABB, rayVsSphere } from '../src/engine/math.js';
import { buildArenaLayout, getArenaSupportHeight } from '../src/game/arena.js';
import { buildWaveQueue, damageEnemy, hasLineOfSight, spawnEnemy, stepEnemies } from '../src/game/enemies.js';
import { applyDamageToPlayer, createPlayerState, stepPlayerPhysics, triggerDash } from '../src/game/player.js';
import {
  createWeaponInventory,
  fireActiveWeapon,
  startReload,
  startWeaponSwitch,
  stepWeaponTimers,
} from '../src/game/weapons.js';

test('rayVsAABB and rayVsSphere hit/miss behavior', () => {
  const boxHit = rayVsAABB(
    { x: 0, y: 1, z: 5 },
    { x: 0, y: 0, z: -1 },
    { x: -1, y: 0, z: -1 },
    { x: 1, y: 2, z: 1 }
  );
  assert.ok(boxHit);
  assert.ok(Math.abs(boxHit.t - 4) < 1e-5);
  assert.equal(boxHit.normal.z, 1);

  const boxMiss = rayVsAABB(
    { x: 5, y: 1, z: 5 },
    { x: 0, y: 0, z: -1 },
    { x: -1, y: 0, z: -1 },
    { x: 1, y: 2, z: 1 }
  );
  assert.equal(boxMiss, null);

  const sphereHit = rayVsSphere(
    { x: 0, y: 1, z: 4 },
    { x: 0, y: 0, z: -1 },
    { x: 0, y: 1, z: 0 },
    0.5
  );
  assert.ok(sphereHit);
  assert.ok(Math.abs(sphereHit.t - 3.5) < 1e-5);
});

test('arena support height handles central platform and ramps', () => {
  const layout = buildArenaLayout();
  assert.equal(getArenaSupportHeight(layout, 0, 20, 0), 0);
  // Central platform top is 1.6m when footY is near 1.6m
  assert.ok(Math.abs(getArenaSupportHeight(layout, 2, 2, 1.6) - 1.6) < 0.15);
  // Midpoint of South ramp (z=7.2, d=4.4, h=1.6) should be ~0.8m
  const midRampY = getArenaSupportHeight(layout, 0, 7.2, 0.8);
  assert.ok(Math.abs(midRampY - 0.8) < 0.05);
});

test('player movement, jump, dash, and armor damage mitigation', () => {
  const layout = buildArenaLayout();
  const player = createPlayerState({ x: 0, y: 0, z: 18, yaw: 0 });

  // Move forward (-Z)
  for (let i = 0; i < 15; i++) {
    stepPlayerPhysics(player, { forward: 1, right: 0, sprint: true, crouch: false, ads: false, jumpPressed: false }, layout, 1 / 60);
  }
  assert.ok(player.pos.z < 17.5);

  // Dash consumes a charge and boosts horizontal velocity
  const dashed = triggerDash(player, 1, 0);
  assert.equal(dashed, true);
  assert.equal(player.dashCharges, 1);
  assert.ok(Math.hypot(player.vel.x, player.vel.z) > 15);

  // Armor absorbs 65% of damage
  const dmgRes = applyDamageToPlayer(player, 40);
  assert.ok(Math.abs(dmgRes.armorLost - 26) < 1e-5);
  assert.ok(Math.abs(dmgRes.hpLost - 14) < 1e-5);
  assert.equal(player.armor, 24);
  assert.equal(player.hp, 86);
});

test('weapons: rifle ammo, reload cycle, headshot vs body, and railgun pierce', () => {
  const layout = buildArenaLayout();
  const player = createPlayerState({ x: 0, y: 0, z: 20, yaw: 0 });
  const inv = createWeaponInventory();
  const origin = { x: 0, y: 1.68, z: 20 };
  const dir = fpsForward(0, 0); // (0, 0, -1)

  const e1 = spawnEnemy('trooper', { x: 0, y: 0, z: 12 }, 1, 'veteran');
  const e2 = spawnEnemy('trooper', { x: 0, y: 0, z: 6 }, 1, 'veteran');
  const enemies = [e1, e2];

  // Rifle hits only the closest enemy (e1) at head height (y=1.68 matches trooper headOffsetY=1.68)
  const shot = fireActiveWeapon(inv, player, origin, dir, layout, enemies, () => 0.5);
  assert.equal(shot.status, 'fired');
  assert.equal(inv.states.rifle.mag, 29);
  assert.equal(shot.rays[0].hits.length, 1);
  assert.equal(shot.rays[0].hits[0].enemy, e1);
  assert.equal(shot.rays[0].hits[0].headshot, true);

  // Switch to railgun and pierce BOTH enemies (note: clear cooldown first)
  startWeaponSwitch(inv, 'railgun');
  inv.switchTimer = 0;
  inv.fireCooldown = 0;
  const railShot = fireActiveWeapon(inv, player, origin, dir, layout, enemies, () => 0.5);
  assert.equal(railShot.status, 'fired');
  assert.equal(railShot.rays[0].hits.length, 2);

  // Apply railgun headshot damage to e1 -> instant kill
  const dmg = railShot.weapon.damage * railShot.weapon.headMult;
  const killRes = damageEnemy(e1, dmg, true);
  assert.equal(killRes.killed, true);
  assert.equal(e1.alive, false);

  // Reload refills railgun mag
  assert.equal(startReload(inv), true);
  stepWeaponTimers(inv, { ads: false, lookDeltaX: 0, lookDeltaY: 0 }, player, 2.5);
  assert.equal(inv.reloading, false);
  assert.equal(inv.states.railgun.mag, 5);
  assert.equal(inv.states.railgun.reserve, 24);
});

test('wave director and enemy LOS occlusion', () => {
  const layout = buildArenaLayout();
  const w1 = buildWaveQueue(1, 'veteran');
  const w3 = buildWaveQueue(3, 'veteran');
  assert.ok(w3.length > w1.length);
  assert.ok(w3.includes('juggernaut'));

  // Line of sight across central spire (x=0, z=0, width=1.8) should be blocked
  const blocked = hasLineOfSight({ x: 0, y: 2.2, z: 6 }, { x: 0, y: 2.2, z: -6 }, layout);
  assert.equal(blocked, false);

  // Open sightline in South lane
  const clear = hasLineOfSight({ x: -10, y: 1.6, z: 18 }, { x: 10, y: 1.6, z: 18 }, layout);
  assert.equal(clear, true);

  // Stalker melee hit when within range
  const player = createPlayerState({ x: 0, y: 0, z: 10, yaw: 0 });
  const stalker = spawnEnemy('stalker', { x: 0, y: 0, z: 11.2 }, 1, 'veteran');
  stalker.fireCooldown = 0;
  const ai = stepEnemies([stalker], player, layout, 0.016);
  assert.equal(ai.meleeHits.length, 1);
});
