import { clamp, damp, fpsForward, fpsRight, resolveCylinderAABB } from '../engine/math.js';
import { ARENA_HALF_SIZE, getArenaSupportHeight } from './arena.js';

export const PLAYER_EYE_HEIGHT = 1.66;
export const PLAYER_CROUCH_EYE = 1.12;
export const PLAYER_RADIUS = 0.45;
export const PLAYER_HEIGHT = 1.82;

export function createPlayerState(spawn = { x: 0, y: 0.05, z: 18.5, yaw: 0 }) {
  return {
    pos: { x: spawn.x, y: spawn.y, z: spawn.z },
    vel: { x: 0, y: 0, z: 0 },
    yaw: spawn.yaw || 0,
    pitch: 0,
    roll: 0,
    grounded: true,
    coyoteTimer: 0,
    jumpBuffer: 0,
    crouching: false,
    sprinting: false,
    eyeHeight: PLAYER_EYE_HEIGHT,

    // Vitals
    hp: 100,
    maxHp: 100,
    armor: 50,
    maxArmor: 100,
    alive: true,

    // Dash ability (2 charges)
    dashCharges: 2,
    maxDashCharges: 2,
    dashCooldown: 0,
    dashRechargeTime: 2.5,
    dashActiveTimer: 0,

    // Overdrive buff
    overdriveTimer: 0,

    // View juice
    recoilPitch: 0,
    recoilYaw: 0,
    bobPhase: 0,
    bobAmount: 0,
    landDip: 0,
    damageFlash: 0,
  };
}

export function applyDamageToPlayer(player, rawAmount) {
  if (!player.alive || rawAmount <= 0) return { hpLost: 0, armorLost: 0, shieldBroken: false };
  let armorLost = 0;
  let hpLost = rawAmount;
  let shieldBroken = false;

  if (player.armor > 0) {
    const absorbed = Math.min(player.armor, rawAmount * 0.65);
    player.armor = Math.max(0, player.armor - absorbed);
    armorLost = absorbed;
    hpLost = rawAmount - absorbed;
    if (player.armor <= 0.01) {
      player.armor = 0;
      shieldBroken = true;
    }
  }

  player.hp = Math.max(0, player.hp - hpLost);
  player.damageFlash = 1.0;
  if (player.hp <= 0) {
    player.alive = false;
  }
  return { hpLost, armorLost, shieldBroken };
}

export function triggerDash(player, moveForward, moveRight) {
  if (!player.alive || player.dashCharges <= 0 || player.dashActiveTimer > 0.05) return false;
  const fwd = fpsForward(player.yaw, 0);
  const rgt = fpsRight(player.yaw);

  let dx = fwd.x * moveForward + rgt.x * moveRight;
  let dz = fwd.z * moveForward + rgt.z * moveRight;
  const len = Math.hypot(dx, dz);
  if (len < 0.01) {
    dx = fwd.x;
    dz = fwd.z;
  } else {
    dx /= len;
    dz /= len;
  }

  const dashSpeed = 23.5;
  player.vel.x = dx * dashSpeed;
  player.vel.z = dz * dashSpeed;
  player.vel.y = Math.max(player.vel.y, 1.8);
  player.dashCharges -= 1;
  player.dashActiveTimer = 0.2;
  return true;
}

/**
 * Advance FPS player physics, ramp elevation, and arena AABB collision.
 */
export function stepPlayerPhysics(player, input, layout, dt) {
  if (!player.alive) return { jumped: false, landed: false };

  // Timers
  if (player.overdriveTimer > 0) player.overdriveTimer = Math.max(0, player.overdriveTimer - dt);
  if (player.dashActiveTimer > 0) player.dashActiveTimer = Math.max(0, player.dashActiveTimer - dt);
  if (player.damageFlash > 0) player.damageFlash = Math.max(0, player.damageFlash - dt * 2.8);

  if (player.dashCharges < player.maxDashCharges) {
    player.dashCooldown += dt;
    if (player.dashCooldown >= player.dashRechargeTime) {
      player.dashCooldown -= player.dashRechargeTime;
      player.dashCharges += 1;
    }
  } else {
    player.dashCooldown = 0;
  }

  // Crouch & Sprint
  player.crouching = Boolean(input.crouch);
  const wantSprint = Boolean(input.sprint) && !player.crouching && !input.ads && input.forward > 0.1;
  player.sprinting = wantSprint;

  const targetEye = player.crouching ? PLAYER_CROUCH_EYE : PLAYER_EYE_HEIGHT;
  player.eyeHeight = damp(player.eyeHeight, targetEye, 16, dt);

  // Horizontal desired velocity
  const fwd = fpsForward(player.yaw, 0);
  const rgt = fpsRight(player.yaw);
  let wishX = fwd.x * input.forward + rgt.x * input.right;
  let wishZ = fwd.z * input.forward + rgt.z * input.right;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1e-4) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  let maxSpeed = 8.4;
  if (player.crouching) maxSpeed = 4.6;
  else if (player.sprinting) maxSpeed = 12.2;
  else if (input.ads) maxSpeed = 5.8;
  if (player.overdriveTimer > 0) maxSpeed *= 1.2;

  if (player.dashActiveTimer <= 0) {
    const accel = player.grounded ? 15.0 : 5.5;
    player.vel.x = damp(player.vel.x, wishX * maxSpeed, accel, dt);
    player.vel.z = damp(player.vel.z, wishZ * maxSpeed, accel, dt);
  }

  // Subtle strafe camera roll
  const targetRoll = -input.right * 0.022;
  player.roll = damp(player.roll, targetRoll, 12, dt);

  // Coyote time & jump buffering
  if (player.grounded) player.coyoteTimer = 0.12;
  else player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);

  if (input.jumpPressed) player.jumpBuffer = 0.12;
  else player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);

  let jumped = false;
  if (player.jumpBuffer > 0 && player.coyoteTimer > 0) {
    player.vel.y = 8.9;
    player.grounded = false;
    player.coyoteTimer = 0;
    player.jumpBuffer = 0;
    jumped = true;
  }

  // Gravity
  player.vel.y -= 23.5 * dt;

  // Integrate position
  const prevGrounded = player.grounded;
  const prevVy = player.vel.y;
  player.pos.x += player.vel.x * dt;
  player.pos.y += player.vel.y * dt;
  player.pos.z += player.vel.z * dt;

  // Arena bounds clamp
  const bound = ARENA_HALF_SIZE - PLAYER_RADIUS - 0.05;
  player.pos.x = clamp(player.pos.x, -bound, bound);
  player.pos.z = clamp(player.pos.z, -bound, bound);

  // Resolve AABB collisions (2 iterations for corners)
  const curHeight = player.crouching ? 1.28 : PLAYER_HEIGHT;
  for (let iter = 0; iter < 2; iter++) {
    for (const box of layout.blocks) {
      if (!box.collidable) continue;
      resolveCylinderAABB(player.pos, player.vel, PLAYER_RADIUS, curHeight, box);
    }
  }

  // Floor & Ramp support height
  const supportY = getArenaSupportHeight(layout, player.pos.x, player.pos.z, player.pos.y);
  if (player.pos.y <= supportY + 0.001 && player.vel.y <= 0.1) {
    player.pos.y = supportY;
    player.vel.y = 0;
    player.grounded = true;
  } else {
    player.grounded = false;
  }

  const landed = !prevGrounded && player.grounded && prevVy < -4.0;
  if (landed) {
    player.landDip = clamp(-prevVy * 0.012, 0.04, 0.14);
  }
  player.landDip = damp(player.landDip, 0, 14, dt);

  // Recoil recovery
  player.recoilPitch = damp(player.recoilPitch, 0, 14, dt);
  player.recoilYaw = damp(player.recoilYaw, 0, 14, dt);

  // Head/Weapon bobbing
  const horizSpeed = Math.hypot(player.vel.x, player.vel.z);
  if (player.grounded && horizSpeed > 0.8) {
    player.bobPhase += dt * (player.sprinting ? 14.5 : 10.5);
    player.bobAmount = damp(player.bobAmount, clamp(horizSpeed / 10, 0, 1), 10, dt);
  } else {
    player.bobAmount = damp(player.bobAmount, 0, 10, dt);
  }

  return { jumped, landed };
}
