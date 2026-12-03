/**
 * Procedural 2D canvas textures for crisp cyber-industrial surfaces.
 */

function makeCanvas(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d'), size };
}

export function generateFloorTexture() {
  const { canvas, ctx, size } = makeCanvas(512);
  ctx.fillStyle = '#141a24';
  ctx.fillRect(0, 0, size, size);

  // Subtle brushed noise
  for (let i = 0; i < 3200; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const px = Math.abs(x) * size;
    const py = Math.abs(y) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Tile plates (4x4 per repeat)
  const step = size / 4;
  ctx.strokeStyle = '#0c1017';
  ctx.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0); ctx.lineTo(p, size);
    ctx.moveTo(0, p); ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Cyan technical seam accents
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  // Corner bolts / micro-markers
  ctx.fillStyle = '#243042';
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const bx = gx * step + 10;
      const by = gy * step + 10;
      ctx.fillRect(bx, by, 5, 5);
      ctx.fillRect(bx + step - 25, by + step - 25, 5, 5);
    }
  }

  return canvas;
}

export function generateWallTexture() {
  const { canvas, ctx, size } = makeCanvas(512);
  ctx.fillStyle = '#1b2330';
  ctx.fillRect(0, 0, size, size);

  // Horizontal armor plating bands
  ctx.fillStyle = '#222c3c';
  ctx.fillRect(0, 16, size, size * 0.42);
  ctx.fillStyle = '#171e29';
  ctx.fillRect(0, size * 0.52, size, size * 0.42);

  // Beveled seams
  ctx.strokeStyle = '#0d121a';
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.5); ctx.lineTo(size, size * 0.5);
  ctx.moveTo(size * 0.5, 0); ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  // Subtle amber status strip along mid-seam
  ctx.fillStyle = 'rgba(255, 140, 36, 0.35)';
  ctx.fillRect(16, size * 0.48, size - 32, 4);

  // Rivets
  ctx.fillStyle = '#334155';
  for (let x = 24; x < size; x += 64) {
    ctx.fillRect(x, 24, 6, 6);
    ctx.fillRect(x, size - 30, 6, 6);
  }
  return canvas;
}

export function generateHazardTexture() {
  const { canvas, ctx, size } = makeCanvas(256);
  ctx.fillStyle = '#161b22';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#d97706';
  const stripeW = 32;
  for (let x = -size; x < size * 2; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW - size, size);
    ctx.lineTo(x - size, size);
    ctx.closePath();
    ctx.fill();
  }

  // Dark steel frame top & bottom
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, size, 28);
  ctx.fillRect(0, size - 28, size, 28);
  return canvas;
}

export function generateCrateTexture() {
  const { canvas, ctx, size } = makeCanvas(256);
  ctx.fillStyle = '#252f3f';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, size - 14, size - 14);

  // Diagonal X brace
  ctx.strokeStyle = '#1c2533';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(20, 20); ctx.lineTo(size - 20, size - 20);
  ctx.moveTo(size - 20, 20); ctx.lineTo(20, size - 20);
  ctx.stroke();

  // Inner plate
  ctx.fillStyle = '#2f3c4f';
  ctx.fillRect(46, 46, size - 92, size - 92);
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 3;
  ctx.strokeRect(52, 52, size - 104, size - 104);
  return canvas;
}

export function generateShadowBlobTexture() {
  const { canvas, ctx, size } = makeCanvas(128);
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export function generateWhiteTexture() {
  const { canvas, ctx } = makeCanvas(8);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 8, 8);
  return canvas;
}
