/**
 * Lightweight 3D vector, matrix, and ray/collision math utilities.
 */

export const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function add3(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(v, s) {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function len3(v) {
  return Math.hypot(v.x, v.y, v.z);
}

export function distSq3(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

export function normalize3(v) {
  const l = Math.hypot(v.x, v.y, v.z);
  if (l < 1e-8) return { x: 0, y: 0, z: 0 };
  const inv = 1 / l;
  return { x: v.x * inv, y: v.y * inv, z: v.z * inv };
}

/**
 * Column-major 4x4 matrix helpers (matching WebGL uniformMatrix4fv).
 */
export function mat4Identity(out = new Float32Array(16)) {
  out.fill(0);
  out[0] = out[5] = out[10] = out[15] = 1;
  return out;
}

export function mat4Perspective(fovRad, aspect, near, far, out = new Float32Array(16)) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function mat4Multiply(a, b, out = new Float32Array(16)) {
  const r = out === a || out === b ? new Float32Array(16) : out;
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    r[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    r[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    r[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    r[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  if (r !== out) out.set(r);
  return out;
}

export function mat4Compose(tx, ty, tz, rx, ry, rz, sx, sy, sz, out = new Float32Array(16)) {
  // Rotation order: Y (yaw) -> X (pitch) -> Z (roll), then scale and translate.
  const cy = Math.cos(ry), syy = Math.sin(ry);
  const cx = Math.cos(rx), sxx = Math.sin(rx);
  const cz = Math.cos(rz), szz = Math.sin(rz);

  const m00 = cy * cz + syy * sxx * szz;
  const m10 = cx * szz;
  const m20 = -syy * cz + cy * sxx * szz;

  const m01 = -cy * szz + syy * sxx * cz;
  const m11 = cx * cz;
  const m21 = syy * szz + cy * sxx * cz;

  const m02 = syy * cx;
  const m12 = -sxx;
  const m22 = cy * cx;

  out[0] = m00 * sx; out[1] = m10 * sx; out[2] = m20 * sx; out[3] = 0;
  out[4] = m01 * sy; out[5] = m11 * sy; out[6] = m21 * sy; out[7] = 0;
  out[8] = m02 * sz; out[9] = m12 * sz; out[10] = m22 * sz; out[11] = 0;
  out[12] = tx;      out[13] = ty;      out[14] = tz;      out[15] = 1;
  return out;
}

export function mat4ViewFPS(pos, yaw, pitch, roll = 0, out = new Float32Array(16)) {
  // Inverse of camera transform: rotate(-roll) * rotate(-pitch) * rotate(-yaw) * translate(-pos)
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  const cz = Math.cos(roll), sz = Math.sin(roll);

  // Camera basis vectors (forward = (-sin(yaw)*cos(pitch), sin(pitch), -cos(yaw)*cos(pitch)))
  // Wait: let's keep standard OpenGL convention: yaw=0 looks down -Z, positive yaw turns left (+X is right when yaw=0).
  // Forward vector f:
  const fx = -sy * cx;
  const fy = sx;
  const fz = -cy * cx;

  // Right vector r (before roll): (cy, 0, -sy)
  let rx = cy;
  let ry = 0;
  let rz = -sy;

  // Up vector u = cross(r, f)
  let ux = ry * fz - rz * fy;
  let uy = rz * fx - rx * fz;
  let uz = rx * fy - ry * fx;

  if (Math.abs(roll) > 1e-6) {
    const rrx = rx * cz + ux * sz;
    const rry = ry * cz + uy * sz;
    const rrz = rz * cz + uz * sz;
    const uux = -rx * sz + ux * cz;
    const uuy = -ry * sz + uy * cz;
    const uuz = -rz * sz + uz * cz;
    rx = rrx; ry = rry; rz = rrz;
    ux = uux; uy = uuy; uz = uuz;
  }

  out[0] = rx;  out[4] = ry;  out[8] = rz;   out[12] = -(rx * pos.x + ry * pos.y + rz * pos.z);
  out[1] = ux;  out[5] = uy;  out[9] = uz;   out[13] = -(ux * pos.x + uy * pos.y + uz * pos.z);
  out[2] = -fx; out[6] = -fy; out[10] = -fz; out[14] = fx * pos.x + fy * pos.y + fz * pos.z;
  out[3] = 0;   out[7] = 0;   out[11] = 0;   out[15] = 1;
  return out;
}

export function fpsForward(yaw, pitch) {
  const cx = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cx,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cx,
  };
}

export function fpsRight(yaw) {
  return {
    x: Math.cos(yaw),
    y: 0,
    z: -Math.sin(yaw),
  };
}

/**
 * Ray-AABB intersection using slab method.
 * @returns {{ t: number, point: {x,y,z}, normal: {x,y,z} } | null}
 */
export function rayVsAABB(origin, dir, min, max, maxDist = Infinity) {
  let tmin = 0;
  let tmax = maxDist;
  let nx = 0, ny = 0, nz = 0;

  const axes = ['x', 'y', 'z'];
  for (let i = 0; i < 3; i++) {
    const a = axes[i];
    const o = origin[a];
    const d = dir[a];
    const bmin = min[a];
    const bmax = max[a];

    if (Math.abs(d) < 1e-8) {
      if (o < bmin || o > bmax) return null;
    } else {
      let t1 = (bmin - o) / d;
      let t2 = (bmax - o) / d;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = i === 0 ? sign : 0;
        ny = i === 1 ? sign : 0;
        nz = i === 2 ? sign : 0;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }

  if (tmin < 0 || tmin > maxDist) return null;
  return {
    t: tmin,
    point: {
      x: origin.x + dir.x * tmin,
      y: origin.y + dir.y * tmin,
      z: origin.z + dir.z * tmin,
    },
    normal: { x: nx, y: ny, z: nz },
  };
}

/**
 * Ray-Sphere intersection for crisp enemy head/core hitboxes.
 */
export function rayVsSphere(origin, dir, center, radius, maxDist = Infinity) {
  const ocx = origin.x - center.x;
  const ocy = origin.y - center.y;
  const ocz = origin.z - center.z;
  const b = ocx * dir.x + ocy * dir.y + ocz * dir.z;
  const c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  let t = -b - sqrtD;
  if (t < 0) t = -b + sqrtD;
  if (t < 0 || t > maxDist) return null;
  return {
    t,
    point: {
      x: origin.x + dir.x * t,
      y: origin.y + dir.y * t,
      z: origin.z + dir.z * t,
    },
  };
}

/**
 * Push a vertical cylinder (x, z, bottomY..topY, radius) out of an AABB horizontally or vertically.
 */
export function resolveCylinderAABB(pos, vel, radius, height, box) {
  const footY = pos.y;
  const headY = pos.y + height;

  // Check vertical overlap first
  if (headY <= box.min.y || footY >= box.max.y) return false;

  // Closest point on AABB XZ to cylinder center
  const cx = clamp(pos.x, box.min.x, box.max.x);
  const cz = clamp(pos.z, box.min.z, box.max.z);
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) return false;

  // Compute vertical penetration vs horizontal penetration
  const stepUp = box.max.y - footY;
  const headHit = headY - box.min.y;

  // Allow smooth step-up onto low ledges (<= 0.45m) or landing on top
  if (stepUp > 0 && stepUp <= 0.48 && vel.y <= 1.5) {
    pos.y = box.max.y;
    if (vel.y < 0) vel.y = 0;
    return 'ground';
  }

  if (headHit > 0 && headHit <= 0.35 && vel.y > 0) {
    pos.y = box.min.y - height;
    vel.y = 0;
    return 'ceiling';
  }

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    const nx = dx / dist;
    const nz = dz / dist;
    pos.x += nx * push;
    pos.z += nz * push;
    const vn = vel.x * nx + vel.z * nz;
    if (vn < 0) {
      vel.x -= vn * nx;
      vel.z -= vn * nz;
    }
  } else {
    // Center is inside box XZ: push along shortest axis
    const left = pos.x - box.min.x;
    const right = box.max.x - pos.x;
    const back = pos.z - box.min.z;
    const front = box.max.z - pos.z;
    const m = Math.min(left, right, back, front);
    if (m === left) { pos.x = box.min.x - radius; if (vel.x > 0) vel.x = 0; }
    else if (m === right) { pos.x = box.max.x + radius; if (vel.x < 0) vel.x = 0; }
    else if (m === back) { pos.z = box.min.z - radius; if (vel.z > 0) vel.z = 0; }
    else { pos.z = box.max.z + radius; if (vel.z < 0) vel.z = 0; }
  }
  return 'wall';
}
