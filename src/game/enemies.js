import { clamp, normalize3, rayVsAABB, resolveCylinderAABB } from '../engine/math.js';
import { ARENA_HALF_SIZE, getArenaSupportHeight } from './arena.js';

export const DIFFICULTY_PRESETS = {
  operative: { label: 'OPERATIVE', hpMult: 0.85, dmgMult: 0.78, speedMult: 0.92, countBonus: 0 },
  veteran: { label: 'VETERAN', hpMult: 1.0, dmgMult: 1.0, speedMult: 1.0, countBonus: 1 },
  nightmare: { label: 'NIGHTMARE', hpMult: 1.28, dmgMult: 1.35, speedMult: 1.12, countBonus: 2 },
};

export const ENEMY_TYPES = {
  drone: {
    id: 'drone',
    name: 'VEX-1 SKIRMISHER',
    hp: 55,
    speed: 6.8,
    radius: 0.52,
    height: 1.9,
    headOffsetY: 1.55,
    headRadius: 0.36,
    score: 120,
    attackRange: 26,
    fireCooldown: 1.45,
    projectileSpeed: 24,
    damage: 10,
    flying: true,
    color: [0.22, 0.28, 0.38],
    accent: [0.15, 0.9, 1.0],
  },
  trooper: {
    id: 'trooper',
    name: 'STRIKER UNIT',
    hp: 95,
    speed: 5.1,
    radius: 0.52,
    height: 1.95,
    headOffsetY: 1.68,
    headRadius: 0.28,
    score: 160,
    attackRange: 30,
    fireCooldown: 1.25,
    projectileSpeed: 28,
    damage: 12,
    flying: false,
    color: [0.26, 0.31, 0.39],
    accent: [1.0, 0.25, 0.38],
  },
  stalker: {
    id: 'stalker',
    name: 'BLITZ STALKER',
    hp: 75,
    speed: 8.8,
    radius: 0.48,
    height: 1.65,
    headOffsetY: 1.35,
    headRadius: 0.28,
    score: 185,
    attackRange: 2.3,
    fireCooldown: 0.85,
    projectileSpeed: 0,
    damage: 18,
    flying: false,
    color: [0.18, 0.16, 0.24],
    accent: [1.0, 0.18, 0.48],
  },
  juggernaut: {
    id: 'juggernaut',
    name: 'AEGIS JUGGERNAUT',
    hp: 340,
    speed: 3.3,
    radius: 0.85,
    height: 2.6,
    headOffsetY: 2.22,
    headRadius: 0.42,
    score: 450,
    attackRange: 28,
    fireCooldown: 1.85,
    projectileSpeed: 21,
    damage: 16,
    flying: false,
    color: [0.32, 0.25, 0.22],
    accent: [1.0, 0.56, 0.12],
  },
};

let nextEnemyId = 1;

export function spawnEnemy(typeId, spawnPos, wave = 1, difficultyKey = 'veteran') {
  const def = ENEMY_TYPES[typeId];
  const diff = DIFFICULTY_PRESETS[difficultyKey] || DIFFICULTY_PRESETS.veteran;
  const waveScale = 1 + (wave - 1) * 0.12;
  const maxHp = Math.round(def.hp * diff.hpMult * waveScale);

  return {
    uid: nextEnemyId++,
    type: typeId,
    name: def.name,
    pos: { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    hp: maxHp,
    maxHp,
    speed: def.speed * diff.speedMult,
    damage: Math.round(def.damage * diff.dmgMult),
    radius: def.radius,
    height: def.height,
    headOffsetY: def.headOffsetY,
    headRadius: def.headRadius,
    score: def.score,
    attackRange: def.attackRange,
    fireCooldown: 0.6 + Math.random() * def.fireCooldown,
    baseFireCooldown: def.fireCooldown,
    projectileSpeed: def.projectileSpeed,
    flying: def.flying,
    alive: true,
    hitFlash: 0,
    strafeDir: Math.random() < 0.5 ? -1 : 1,
    strafeTimer: 1.2 + Math.random() * 1.8,
    animPhase: Math.random() * Math.PI * 2,
    attackAnim: 0,
  };
}

export function buildWaveQueue(wave, difficultyKey = 'veteran') {
  const diff = DIFFICULTY_PRESETS[difficultyKey] || DIFFICULTY_PRESETS.veteran;
  const total = 5 + wave * 2 + diff.countBonus;
  const queue = [];

  for (let i = 0; i < total; i++) {
    if (wave >= 3 && i === total - 1) {
      queue.push('juggernaut');
    } else if (wave >= 5 && i === Math.floor(total / 2)) {
      queue.push('juggernaut');
    } else if (wave >= 2 && i % 4 === 2) {
      queue.push('stalker');
    } else if (i % 3 === 0) {
      queue.push('drone');
    } else {
      queue.push('trooper');
    }
  }
  return queue;
}

export function hasLineOfSight(origin, target, layout) {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dz = target.z - origin.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.05) return true;
  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  for (const b of layout.blocks) {
    if (!b.collidable) continue;
    const hit = rayVsAABB(origin, dir, b.min, b.max, dist - 0.1);
    if (hit) return false;
  }
  return true;
}

export function damageEnemy(enemy, amount, headshot = false) {
  if (!enemy.alive) return { killed: false, actualDamage: 0 };
  const mult = headshot ? 1.0 : 1.0; // Head multiplier already applied by weapon caller
  const actualDamage = amount * mult;
  enemy.hp -= actualDamage;
  enemy.hitFlash = 1.0;
  if (enemy.hp <= 0) {
    enemy.hp = 0;
    enemy.alive = false;
    return { killed: true, actualDamage };
  }
  return { killed: false, actualDamage };
}

/**
 * Update all active enemies: movement, flanking strafe, arena collision, and ranged/melee attacks.
 * Returns events { projectiles: [], meleeHits: [] }.
 */
export function stepEnemies(enemies, player, layout, dt) {
  const spawnedProjectiles = [];
  const meleeHits = [];

  const playerEye = {
    x: player.pos.x,
    y: player.pos.y + player.eyeHeight * 0.8,
    z: player.pos.z,
  };

  for (const e of enemies) {
    if (!e.alive) continue;

    e.animPhase += dt * (e.type === 'stalker' ? 9.5 : 4.5);
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 6.5);
    if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt * 4.0);

    e.strafeTimer -= dt;
    if (e.strafeTimer <= 0) {
      e.strafeTimer = 1.1 + Math.random() * 1.8;
      e.strafeDir *= -1;
    }

    const toPlayerX = player.pos.x - e.pos.x;
    const toPlayerZ = player.pos.z - e.pos.z;
    const horizDist = Math.hypot(toPlayerX, toPlayerZ) || 0.001;
    const dirX = toPlayerX / horizDist;
    const dirZ = toPlayerZ / horizDist;

    e.yaw = Math.atan2(-dirX, -dirZ);

    const enemyEye = { x: e.pos.x, y: e.pos.y + e.headOffsetY * 0.88, z: e.pos.z };
    const los = player.alive && hasLineOfSight(enemyEye, playerEye, layout);

    // Desired movement vector
    let moveX = 0;
    let moveZ = 0;

    if (e.type === 'stalker') {
      // Aggressive rushers weave slightly while closing in
      const weave = horizDist > 4.5 ? 0.35 * e.strafeDir : 0;
      moveX = dirX - dirZ * weave;
      moveZ = dirZ + dirX * weave;
    } else if (!los || horizDist > e.attackRange * 0.72) {
      // Advance + slight flank
      moveX = dirX * 0.85 - dirZ * 0.4 * e.strafeDir;
      moveZ = dirZ * 0.85 + dirX * 0.4 * e.strafeDir;
    } else if (horizDist < 7.5 && e.type !== 'juggernaut') {
      // Backpedal & strafe
      moveX = -dirX * 0.45 - dirZ * 0.85 * e.strafeDir;
      moveZ = -dirZ * 0.45 + dirX * 0.85 * e.strafeDir;
    } else {
      // Pure tactical strafe
      moveX = -dirZ * e.strafeDir;
      moveZ = dirX * e.strafeDir;
    }

    // Soft separation from other enemies
    for (const other of enemies) {
      if (other === e || !other.alive) continue;
      const sx = e.pos.x - other.pos.x;
      const sz = e.pos.z - other.pos.z;
      const d = Math.hypot(sx, sz);
      const minSep = e.radius + other.radius + 0.45;
      if (d > 0.001 && d < minSep) {
        const push = (minSep - d) / minSep;
        moveX += (sx / d) * push * 1.4;
        moveZ += (sz / d) * push * 1.4;
      }
    }

    const mLen = Math.hypot(moveX, moveZ);
    if (mLen > 0.001) {
      e.vel.x = (moveX / mLen) * e.speed;
      e.vel.z = (moveZ / mLen) * e.speed;
    } else {
      e.vel.x = 0;
      e.vel.z = 0;
    }

    if (!e.flying) {
      e.vel.y -= 22 * dt;
    } else {
      const targetHover = getArenaSupportHeight(layout, e.pos.x, e.pos.z, 2.5) + 0.25;
      e.vel.y = (targetHover - e.pos.y) * 3.5;
    }

    e.pos.x += e.vel.x * dt;
    e.pos.y += e.vel.y * dt;
    e.pos.z += e.vel.z * dt;

    const bound = ARENA_HALF_SIZE - e.radius - 0.1;
    e.pos.x = clamp(e.pos.x, -bound, bound);
    e.pos.z = clamp(e.pos.z, -bound, bound);

    for (const b of layout.blocks) {
      if (!b.collidable) continue;
      resolveCylinderAABB(e.pos, e.vel, e.radius, e.height, b);
    }

    if (!e.flying) {
      const floorY = getArenaSupportHeight(layout, e.pos.x, e.pos.z, e.pos.y);
      if (e.pos.y <= floorY) {
        e.pos.y = floorY;
        e.vel.y = 0;
      }
    }

    // Attack logic
    e.fireCooldown -= dt;
    if (player.alive && e.fireCooldown <= 0) {
      if (e.type === 'stalker') {
        if (horizDist <= e.attackRange && Math.abs(player.pos.y - e.pos.y) < 2.2) {
          e.fireCooldown = e.baseFireCooldown;
          e.attackAnim = 1.0;
          meleeHits.push({ enemy: e, damage: e.damage });
        }
      } else if (los && horizDist <= e.attackRange) {
        e.fireCooldown = e.baseFireCooldown * (0.85 + Math.random() * 0.3);
        e.attackAnim = 1.0;

        const aimTarget = {
          x: playerEye.x + (Math.random() - 0.5) * 0.65,
          y: playerEye.y + (Math.random() - 0.5) * 0.35,
          z: playerEye.z + (Math.random() - 0.5) * 0.65,
        };
        const fireDir = normalize3({
          x: aimTarget.x - enemyEye.x,
          y: aimTarget.y - enemyEye.y,
          z: aimTarget.z - enemyEye.z,
        });

        const salvo = e.type === 'juggernaut' ? [-0.08, 0, 0.08] : [0];
        for (const yawOff of salvo) {
          const c = Math.cos(yawOff);
          const s = Math.sin(yawOff);
          const d = {
            x: fireDir.x * c - fireDir.z * s,
            y: fireDir.y,
            z: fireDir.x * s + fireDir.z * c,
          };
          spawnedProjectiles.push({
            pos: { ...enemyEye },
            vel: { x: d.x * e.projectileSpeed, y: d.y * e.projectileSpeed, z: d.z * e.projectileSpeed },
            damage: e.damage,
            life: 2.6,
            color: e.type === 'juggernaut' ? [1.0, 0.55, 0.12, 1.0] : [1.0, 0.2, 0.38, 1.0],
            radius: e.type === 'juggernaut' ? 0.22 : 0.14,
            ownerPos: { ...e.pos },
          });
        }
      }
    }
  }

  return { spawnedProjectiles, meleeHits };
}
