import { clamp, damp, normalize3, rayVsAABB, rayVsSphere } from '../engine/math.js';

export const WEAPON_DEFS = {
  rifle: {
    id: 'rifle',
    slot: 1,
    name: 'VX-9 PULSE',
    subtitle: 'TACTICAL CARBINE',
    automatic: true,
    fireRate: 10.5, // shots/sec
    damage: 24,
    headMult: 2.0,
    pellets: 1,
    magSize: 30,
    startReserve: 150,
    maxReserve: 240,
    reloadTime: 1.35,
    hipSpread: 0.015,
    adsSpread: 0.0025,
    recoilPitch: 0.022,
    recoilYaw: 0.009,
    adsFov: 56,
    pierce: false,
    tracerColor: [0.18, 0.92, 1.0, 0.95],
    tracerWidth: 0.032,
    accentColor: [0.13, 0.83, 0.93],
  },
  shotgun: {
    id: 'shotgun',
    slot: 2,
    name: 'SG-4 BREACHER',
    subtitle: 'COMBAT SCATTERGUN',
    automatic: false,
    fireRate: 1.5,
    damage: 18,
    headMult: 1.6,
    pellets: 8,
    magSize: 8,
    startReserve: 40,
    maxReserve: 64,
    reloadTime: 1.65,
    hipSpread: 0.068,
    adsSpread: 0.042,
    recoilPitch: 0.075,
    recoilYaw: 0.022,
    adsFov: 64,
    pierce: false,
    tracerColor: [1.0, 0.62, 0.18, 0.95],
    tracerWidth: 0.026,
    accentColor: [1.0, 0.55, 0.12],
  },
  railgun: {
    id: 'railgun',
    slot: 3,
    name: 'XR-77 RAIL LANCE',
    subtitle: 'PIERCING ION RIFLE',
    automatic: false,
    fireRate: 0.95,
    damage: 105,
    headMult: 2.2,
    pellets: 1,
    magSize: 5,
    startReserve: 25,
    maxReserve: 45,
    reloadTime: 1.9,
    hipSpread: 0.008,
    adsSpread: 0.0005,
    recoilPitch: 0.095,
    recoilYaw: 0.014,
    adsFov: 40,
    pierce: true,
    tracerColor: [0.35, 0.98, 1.0, 1.0],
    tracerWidth: 0.085,
    accentColor: [0.4, 0.96, 1.0],
  },
};

export const WEAPON_ORDER = ['rifle', 'shotgun', 'railgun'];

export function createWeaponInventory() {
  const states = {};
  for (const id of WEAPON_ORDER) {
    const def = WEAPONS[id];
    states[id] = {
      mag: def.magSize,
      reserve: def.startReserve,
    };
  }
  return {
    activeId: 'rifle',
    states,
    fireCooldown: 0,
    reloadTimer: 0,
    reloading: false,
    switchTimer: 0,
    adsBlend: 0,
    bloom: 0,
    kickBack: 0,
    kickPitch: 0,
    muzzleFlashTimer: 0,
    swayX: 0,
    swayY: 0,
  };
}

export const WEAPONS = WEAPON_DEFS;

export function startWeaponSwitch(inv, targetId) {
  if (!WEAPONS[targetId] || inv.activeId === targetId) return false;
  inv.activeId = targetId;
  inv.reloading = false;
  inv.reloadTimer = 0;
  inv.switchTimer = 0.22;
  inv.fireCooldown = Math.max(inv.fireCooldown, 0.16);
  return true;
}

export function startReload(inv) {
  const def = WEAPONS[inv.activeId];
  const st = inv.states[inv.activeId];
  if (inv.reloading || inv.switchTimer > 0) return false;
  if (st.mag >= def.magSize || st.reserve <= 0) return false;
  inv.reloading = true;
  inv.reloadTimer = def.reloadTime;
  return true;
}

export function stepWeaponTimers(inv, input, player, dt) {
  const def = WEAPONS[inv.activeId];
  const st = inv.states[inv.activeId];

  if (inv.fireCooldown > 0) inv.fireCooldown = Math.max(0, inv.fireCooldown - dt);
  if (inv.switchTimer > 0) inv.switchTimer = Math.max(0, inv.switchTimer - dt);
  if (inv.muzzleFlashTimer > 0) inv.muzzleFlashTimer = Math.max(0, inv.muzzleFlashTimer - dt);

  inv.bloom = damp(inv.bloom, 0, 9, dt);
  inv.kickBack = damp(inv.kickBack, 0, 18, dt);
  inv.kickPitch = damp(inv.kickPitch, 0, 16, dt);

  const wantAds = Boolean(input.ads) && !inv.reloading && inv.switchTimer <= 0 && !player.sprinting;
  inv.adsBlend = damp(inv.adsBlend, wantAds ? 1 : 0, 15, dt);

  inv.swayX = damp(inv.swayX, clamp(-input.lookDeltaX * 0.0018, -0.04, 0.04), 12, dt);
  inv.swayY = damp(inv.swayY, clamp(-input.lookDeltaY * 0.0018, -0.04, 0.04), 12, dt);

  let reloadFinished = false;
  if (inv.reloading) {
    inv.reloadTimer -= dt;
    if (inv.reloadTimer <= 0) {
      const needed = def.magSize - st.mag;
      const take = Math.min(needed, st.reserve);
      st.mag += take;
      st.reserve -= take;
      inv.reloading = false;
      inv.reloadTimer = 0;
      reloadFinished = true;
    }
  }

  return { reloadFinished };
}

/**
 * Compute world ray for a shot with spread, evaluate wall occlusion & enemy head/body hits.
 */
export function resolveWeaponRay(origin, baseDir, spread, layout, enemies, rng = Math.random, pierce = false) {
  let dir = baseDir;
  if (spread > 0) {
    // Orthonormal basis around baseDir
    const upRef = Math.abs(baseDir.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    const rx = baseDir.y * upRef.z - baseDir.z * upRef.y;
    const ry = baseDir.z * upRef.x - baseDir.x * upRef.z;
    const rz = baseDir.x * upRef.y - baseDir.y * upRef.x;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    const right = { x: rx / rLen, y: ry / rLen, z: rz / rLen };
    const up = {
      x: right.y * baseDir.z - right.z * baseDir.y,
      y: right.z * baseDir.x - right.x * baseDir.z,
      z: right.x * baseDir.y - right.y * baseDir.x,
    };

    const angle = rng() * Math.PI * 2;
    const radius = Math.sqrt(rng()) * spread;
    const ox = Math.cos(angle) * radius;
    const oy = Math.sin(angle) * radius;
    dir = normalize3({
      x: baseDir.x + right.x * ox + up.x * oy,
      y: baseDir.y + right.y * ox + up.y * oy,
      z: baseDir.z + right.z * ox + up.z * oy,
    });
  }

  // Find closest arena block hit
  let wallDist = 140;
  let wallHit = null;
  for (const b of layout.blocks) {
    if (!b.collidable) continue;
    const hit = rayVsAABB(origin, dir, b.min, b.max, wallDist);
    if (hit && hit.t < wallDist) {
      wallDist = hit.t;
      wallHit = hit;
    }
  }

  // Check enemies within wallDist
  const enemyHits = [];
  for (const e of enemies) {
    if (!e.alive) continue;

    // Head/weakpoint sphere test first (never occluded by body box)
    const headCenter = { x: e.pos.x, y: e.pos.y + e.headOffsetY, z: e.pos.z };
    const headHit = rayVsSphere(origin, dir, headCenter, e.headRadius, wallDist);

    // Body AABB (from feet up to shoulders/neck)
    const bodyTop = Math.max(e.pos.y + e.height * 0.72, e.pos.y + e.headOffsetY - e.headRadius * 0.5);
    const bodyMin = { x: e.pos.x - e.radius, y: e.pos.y, z: e.pos.z - e.radius };
    const bodyMax = { x: e.pos.x + e.radius, y: bodyTop, z: e.pos.z + e.radius };
    const bodyHit = rayVsAABB(origin, dir, bodyMin, bodyMax, wallDist);

    if (headHit) {
      enemyHits.push({ enemy: e, t: headHit.t, point: headHit.point, headshot: true });
    } else if (bodyHit) {
      enemyHits.push({ enemy: e, t: bodyHit.t, point: bodyHit.point, headshot: false });
    }
  }

  enemyHits.sort((a, b) => a.t - b.t);

  const hits = pierce ? enemyHits : enemyHits.slice(0, 1);
  const endPoint =
    !pierce && hits.length > 0
      ? hits[0].point
      : wallHit
        ? wallHit.point
        : {
            x: origin.x + dir.x * 140,
            y: origin.y + dir.y * 140,
            z: origin.z + dir.z * 140,
          };

  return {
    dir,
    hits,
    wallHit: !pierce && hits.length > 0 ? null : wallHit,
    endPoint,
  };
}

/**
 * Attempt to fire the active weapon. Returns shot telemetry or null if on cooldown/empty.
 */
export function fireActiveWeapon(inv, player, origin, lookDir, layout, enemies, rng = Math.random) {
  const def = WEAPONS[inv.activeId];
  const st = inv.states[inv.activeId];

  if (inv.reloading || inv.switchTimer > 0 || inv.fireCooldown > 0) {
    return { status: 'cooldown' };
  }
  if (st.mag <= 0) {
    return { status: 'empty' };
  }

  const overdrive = player.overdriveTimer > 0;
  if (!overdrive) {
    st.mag -= 1;
  }

  const rateMult = overdrive ? 1.45 : 1.0;
  inv.fireCooldown = 1 / (def.fireRate * rateMult);
  inv.kickBack = def.id === 'rifle' ? 0.055 : def.id === 'shotgun' ? 0.14 : 0.16;
  inv.kickPitch = def.id === 'rifle' ? 0.04 : def.id === 'shotgun' ? 0.15 : 0.17;
  inv.muzzleFlashTimer = 0.055;

  const adsFactor = 1 - inv.adsBlend;
  const moveFactor = Math.hypot(player.vel.x, player.vel.z) * 0.0018;
  const spread =
    (def.adsSpread + (def.hipSpread - def.adsSpread) * adsFactor) +
    inv.bloom * (0.4 + 0.6 * adsFactor) +
    moveFactor * adsFactor;

  inv.bloom = clamp(inv.bloom + (def.id === 'rifle' ? 0.011 : 0.025), 0, 0.05);

  // Camera recoil kick
  const recoilScale = 1 - inv.adsBlend * 0.32;
  player.recoilPitch += def.recoilPitch * recoilScale;
  player.recoilYaw += (rng() - 0.5) * 2 * def.recoilYaw * recoilScale;

  const rays = [];
  for (let p = 0; p < def.pellets; p++) {
    rays.push(resolveWeaponRay(origin, lookDir, spread, layout, enemies, rng, def.pierce));
  }

  return {
    status: 'fired',
    weapon: def,
    rays,
    autoReload: st.mag === 0 && st.reserve > 0,
  };
}
