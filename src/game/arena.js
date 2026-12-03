import { clamp } from '../engine/math.js';

/**
 * Pure arena layout & collision builder (usable in both browser renderer and Node unit tests).
 * Arena size: 64m x 64m (x, z in [-32, 32]).
 */
export const ARENA_HALF_SIZE = 32;

export function buildArenaLayout() {
  const blocks = []; // Renderable & collidable AABBs: { x, y, z, w, h, d, min, max, material, color, emissive }
  const ramps = [];  // Walkable ramps: { x, z, w, h, d, dir: 'N'|'S'|'E'|'W', min, max }
  const trimStrips = []; // Visual-only neon trim accents (no collision)

  const addBlock = (x, centerY, z, w, h, d, material = 'wall', color = [0.85, 0.9, 0.96], emissive = [0, 0, 0], collidable = true) => {
    const min = { x: x - w * 0.5, y: centerY - h * 0.5, z: z - d * 0.5 };
    const max = { x: x + w * 0.5, y: centerY + h * 0.5, z: z + d * 0.5 };
    const entry = { x, y: centerY, z, w, h, d, min, max, material, color, emissive, collidable };
    blocks.push(entry);
    return entry;
  };

  const addTrim = (x, y, z, w, h, d, color = [0.13, 0.83, 0.93]) => {
    trimStrips.push({ x, y, z, w, h, d, color });
  };

  // Perimeter Walls (64m x 64m, 8m tall)
  const wallH = 8.0;
  const wallT = 2.0;
  const S = ARENA_HALF_SIZE;
  addBlock(0, wallH * 0.5, -S - wallT * 0.5, S * 2 + wallT * 2, wallH, wallT, 'wall', [0.75, 0.82, 0.9]);
  addBlock(0, wallH * 0.5, S + wallT * 0.5, S * 2 + wallT * 2, wallH, wallT, 'wall', [0.75, 0.82, 0.9]);
  addBlock(-S - wallT * 0.5, wallH * 0.5, 0, wallT, wallH, S * 2, 'wall', [0.75, 0.82, 0.9]);
  addBlock(S + wallT * 0.5, wallH * 0.5, 0, wallT, wallH, S * 2, 'wall', [0.75, 0.82, 0.9]);

  // Glowing perimeter horizon strips
  addTrim(0, 3.6, -S + 0.05, S * 2, 0.14, 0.08, [0.13, 0.83, 0.93]);
  addTrim(0, 3.6, S - 0.05, S * 2, 0.14, 0.08, [0.13, 0.83, 0.93]);
  addTrim(-S + 0.05, 3.6, 0, 0.08, 0.14, S * 2, [1.0, 0.55, 0.15]);
  addTrim(S - 0.05, 3.6, 0, 0.08, 0.14, S * 2, [1.0, 0.55, 0.15]);

  // Central Reactor Platform (10m x 10m, height 1.6m)
  addBlock(0, 0.8, 0, 10, 1.6, 10, 'hazard', [0.85, 0.85, 0.9]);
  addBlock(0, 1.66, 0, 9.2, 0.12, 9.2, 'floor', [0.8, 0.9, 1.0]);
  addTrim(0, 1.65, 4.95, 9.6, 0.1, 0.12, [0.13, 0.83, 0.93]);
  addTrim(0, 1.65, -4.95, 9.6, 0.1, 0.12, [0.13, 0.83, 0.93]);

  // Central Energy Spire Base (blocks straight cross-map sniping through exact center, creates rotating cover)
  addBlock(0, 3.1, 0, 1.8, 3.0, 1.8, 'wall', [0.45, 0.55, 0.72], [0.04, 0.14, 0.2]);

  // 4 Ramps onto Central Platform (N, S, E, W)
  // Ramp rising toward -Z (South approach at z = +7.5 -> +5.0)
  const addRamp = (x, z, w, h, d, dir) => {
    ramps.push({
      x, z, w, h, d, dir,
      min: { x: x - w * 0.5, y: 0, z: z - d * 0.5 },
      max: { x: x + w * 0.5, y: h, z: z + d * 0.5 },
    });
  };
  addRamp(0, 7.2, 3.4, 1.6, 4.4, 'N');   // climbs going -Z
  addRamp(0, -7.2, 3.4, 1.6, 4.4, 'S');  // climbs going +Z
  addRamp(7.2, 0, 4.4, 1.6, 3.4, 'W');   // climbs going -X
  addRamp(-7.2, 0, 4.4, 1.6, 3.4, 'E');  // climbs going +X

  // East & West Elevated Catwalk Bridges (high ground at y = 2.4m)
  addBlock(-21, 1.2, 0, 5.0, 2.4, 14.0, 'wall', [0.7, 0.78, 0.88]);
  addBlock(21, 1.2, 0, 5.0, 2.4, 14.0, 'wall', [0.7, 0.78, 0.88]);
  addTrim(-18.45, 2.35, 0, 0.1, 0.12, 13.8, [1.0, 0.55, 0.15]);
  addTrim(18.45, 2.35, 0, 0.1, 0.12, 13.8, [1.0, 0.55, 0.15]);

  // Ramps up to East & West Catwalks
  addRamp(-21, -10.5, 4.2, 2.4, 7.0, 'S');
  addRamp(-21, 10.5, 4.2, 2.4, 7.0, 'N');
  addRamp(21, -10.5, 4.2, 2.4, 7.0, 'S');
  addRamp(21, 10.5, 4.2, 2.4, 7.0, 'N');

  // 4 Structural Pillars around mid-ring
  const pillarOffsets = [
    [-12.5, -12.5],
    [12.5, -12.5],
    [-12.5, 12.5],
    [12.5, 12.5],
  ];
  for (const [px, pz] of pillarOffsets) {
    addBlock(px, 3.2, pz, 2.6, 6.4, 2.6, 'wall', [0.72, 0.78, 0.88]);
    addTrim(px, 2.4, pz, 2.72, 0.16, 2.72, [0.13, 0.83, 0.93]);
  }

  // Waist-high Tactical Cover Barriers (North & South lanes)
  addBlock(-5.5, 0.65, -15.0, 4.4, 1.3, 1.2, 'hazard', [0.9, 0.9, 0.9]);
  addBlock(5.5, 0.65, -15.0, 4.4, 1.3, 1.2, 'hazard', [0.9, 0.9, 0.9]);
  addBlock(-5.5, 0.65, 15.0, 4.4, 1.3, 1.2, 'hazard', [0.9, 0.9, 0.9]);
  addBlock(5.5, 0.65, 15.0, 4.4, 1.3, 1.2, 'hazard', [0.9, 0.9, 0.9]);

  // Industrial Crates & Stacks for cover & jump-up spots
  const crates = [
    [-11.5, 1.0, 0, 2.2, 2.0, 2.2],
    [11.5, 1.0, 0, 2.2, 2.0, 2.2],
    [0, 1.0, -22.5, 3.4, 2.0, 2.4],
    [0, 1.0, 22.5, 3.4, 2.0, 2.4],
    [-24.5, 1.0, -21.0, 2.6, 2.0, 2.6],
    [24.5, 1.0, -21.0, 2.6, 2.0, 2.6],
    [-24.5, 1.0, 21.0, 2.6, 2.0, 2.6],
    [24.5, 1.0, 21.0, 2.6, 2.0, 2.6],
    // Stacked smaller crates
    [-15.5, 0.75, -20.5, 1.8, 1.5, 1.8],
    [15.5, 0.75, 20.5, 1.8, 1.5, 1.8],
  ];
  for (const [cx, cy, cz, cw, ch, cd] of crates) {
    addBlock(cx, cy, cz, cw, ch, cd, 'crate', [0.88, 0.92, 0.98]);
  }

  // Spawn points for enemies (4 outer bays + 2 flank bays)
  const enemySpawns = [
    { x: -26, y: 0, z: -26 },
    { x: 26, y: 0, z: -26 },
    { x: -26, y: 0, z: 26 },
    { x: 26, y: 0, z: 26 },
    { x: 0, y: 0, z: -28 },
    { x: 0, y: 0, z: 28 },
  ];

  // Player spawn (facing center reactor)
  const playerSpawn = { x: 0, y: 0.05, z: 18.5, yaw: 0 };

  // Tactical Pickup nodes
  const pickupDefs = [
    { id: 'med-w', type: 'medkit', x: -15.5, y: 0.75, z: 0 },
    { id: 'shd-e', type: 'shield', x: 15.5, y: 0.75, z: 0 },
    { id: 'amm-n', type: 'ammo', x: 0, y: 0.75, z: -18.0 },
    { id: 'ovd-c', type: 'overdrive', x: 0, y: 2.45, z: 3.2 },
  ];

  return { blocks, ramps, trimStrips, enemySpawns, playerSpawn, pickupDefs };
}

/**
 * Compute supporting floor elevation under (x, z) given current foot elevation y.
 */
export function getArenaSupportHeight(layout, x, z, footY = 0) {
  let maxFloor = 0;

  // Check walkable tops of blocks
  for (const b of layout.blocks) {
    if (!b.collidable) continue;
    if (x >= b.min.x - 0.2 && x <= b.max.x + 0.2 && z >= b.min.z - 0.2 && z <= b.max.z + 0.2) {
      if (b.max.y <= footY + 0.52 && b.max.y > maxFloor) {
        maxFloor = b.max.y;
      }
    }
  }

  // Check ramps
  for (const r of layout.ramps) {
    if (x >= r.min.x - 0.2 && x <= r.max.x + 0.2 && z >= r.min.z - 0.2 && z <= r.max.z + 0.2) {
      let t = 0;
      if (r.dir === 'N') t = (r.max.z - z) / r.d;
      else if (r.dir === 'S') t = (z - r.min.z) / r.d;
      else if (r.dir === 'W') t = (r.max.x - x) / r.w;
      else if (r.dir === 'E') t = (x - r.min.x) / r.w;
      const rampY = clamp(t, 0, 1) * r.h;
      if (rampY <= footY + 0.65 && rampY > maxFloor) {
        maxFloor = rampY;
      }
    }
  }

  return maxFloor;
}
