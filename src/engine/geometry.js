/**
 * Procedural 3D mesh builders returning { positions, normals, uvs, indices }.
 */

export function createBoxGeometry(w = 1, h = 1, d = 1, uvScale = 1) {
  const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const faces = [
    // +Z front
    { n: [0, 0, 1], verts: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]], u: w, v: h },
    // -Z back
    { n: [0, 0, -1], verts: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]], u: w, v: h },
    // +X right
    { n: [1, 0, 0], verts: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]], u: d, v: h },
    // -X left
    { n: [-1, 0, 0], verts: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]], u: d, v: h },
    // +Y top
    { n: [0, 1, 0], verts: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]], u: w, v: d },
    // -Y bottom
    { n: [0, -1, 0], verts: [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]], u: w, v: d },
  ];

  let vOffset = 0;
  for (const f of faces) {
    const us = f.u * uvScale;
    const vs = f.v * uvScale;
    const faceUvs = [[0, 0], [us, 0], [us, vs], [0, vs]];
    for (let i = 0; i < 4; i++) {
      positions.push(...f.verts[i]);
      normals.push(...f.n);
      uvs.push(...faceUvs[i]);
    }
    indices.push(vOffset, vOffset + 1, vOffset + 2, vOffset, vOffset + 2, vOffset + 3);
    vOffset += 4;
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

export function createCylinderGeometry(radiusTop = 0.5, radiusBottom = 0.5, height = 1, segments = 16) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const hh = height * 0.5;
  const slope = (radiusBottom - radiusTop) / height;

  // Side ring
  for (let yIdx = 0; yIdx <= 1; yIdx++) {
    const y = yIdx === 0 ? -hh : hh;
    const r = yIdx === 0 ? radiusBottom : radiusTop;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      positions.push(r * cosT, y, r * sinT);
      const len = Math.hypot(cosT, slope, sinT);
      normals.push(cosT / len, slope / len, sinT / len);
      uvs.push(u, yIdx);
    }
  }

  const stride = segments + 1;
  for (let i = 0; i < segments; i++) {
    const a = i;
    const b = i + 1;
    const c = i + stride;
    const d = i + 1 + stride;
    indices.push(a, c, b, b, c, d);
  }

  // Top cap
  if (radiusTop > 1e-4) {
    const centerIdx = positions.length / 3;
    positions.push(0, hh, 0);
    normals.push(0, 1, 0);
    uvs.push(0.5, 0.5);
    const startIdx = positions.length / 3;
    for (let i = 0; i <= segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      positions.push(radiusTop * cosT, hh, radiusTop * sinT);
      normals.push(0, 1, 0);
      uvs.push(0.5 + 0.5 * cosT, 0.5 + 0.5 * sinT);
    }
    for (let i = 0; i < segments; i++) {
      indices.push(centerIdx, startIdx + i + 1, startIdx + i);
    }
  }

  // Bottom cap
  if (radiusBottom > 1e-4) {
    const centerIdx = positions.length / 3;
    positions.push(0, -hh, 0);
    normals.push(0, -1, 0);
    uvs.push(0.5, 0.5);
    const startIdx = positions.length / 3;
    for (let i = 0; i <= segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      positions.push(radiusBottom * cosT, -hh, radiusBottom * sinT);
      normals.push(0, -1, 0);
      uvs.push(0.5 + 0.5 * cosT, 0.5 + 0.5 * sinT);
    }
    for (let i = 0; i < segments; i++) {
      indices.push(centerIdx, startIdx + i, startIdx + i + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

export function createSphereGeometry(radius = 0.5, widthSegs = 16, heightSegs = 12) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let y = 0; y <= heightSegs; y++) {
    const v = y / heightSegs;
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    for (let x = 0; x <= widthSegs; x++) {
      const u = x / widthSegs;
      const theta = u * Math.PI * 2;
      const nx = sinPhi * Math.cos(theta);
      const ny = cosPhi;
      const nz = sinPhi * Math.sin(theta);
      positions.push(radius * nx, radius * ny, radius * nz);
      normals.push(nx, ny, nz);
      uvs.push(u, v);
    }
  }

  const stride = widthSegs + 1;
  for (let y = 0; y < heightSegs; y++) {
    for (let x = 0; x < widthSegs; x++) {
      const a = y * stride + x;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (y !== 0) indices.push(a, b, c);
      if (y !== heightSegs - 1) indices.push(b, d, c);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

/**
 * Ramp wedge rising from y=0 at z=+hd to y=h at z=-hd (oriented along -Z by default).
 */
export function createRampGeometry(w = 4, h = 2, d = 6) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const pushTri = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(0, 0, 1, 0, 1, 1);
    indices.push(base, base + 1, base + 2);
  };

  const pushQuad = (a, b, c, dPt) => {
    pushTri(a, b, c);
    pushTri(a, c, dPt);
  };

  // Slope top
  pushQuad([-hw, 0, hd], [hw, 0, hd], [hw, h, -hd], [-hw, h, -hd]);
  // Back wall (-Z)
  pushQuad([hw, 0, -hd], [-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd]);
  // Bottom
  pushQuad([-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd]);
  // Left side (-X)
  pushTri([-hw, 0, hd], [-hw, h, -hd], [-hw, 0, -hd]);
  // Right side (+X)
  pushTri([hw, 0, hd], [hw, 0, -hd], [hw, h, -hd]);

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

export function createDiscGeometry(radius = 1, segments = 20) {
  const positions = [0, 0, 0];
  const normals = [0, 1, 0];
  const uvs = [0.5, 0.5];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const cx = Math.cos(theta);
    const cz = Math.sin(theta);
    positions.push(radius * cx, 0, radius * cz);
    normals.push(0, 1, 0);
    uvs.push(0.5 + 0.5 * cx, 0.5 + 0.5 * cz);
  }
  for (let i = 1; i <= segments; i++) {
    indices.push(0, i + 1, i);
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}
