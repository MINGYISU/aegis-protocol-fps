import {
  createBoxGeometry,
  createCylinderGeometry,
  createDiscGeometry,
  createRampGeometry,
  createSphereGeometry,
} from '../engine/geometry.js';
import { clamp, lerp, mat4Compose, normalize3 } from '../engine/math.js';
import {
  generateCrateTexture,
  generateFloorTexture,
  generateHazardTexture,
  generateShadowBlobTexture,
  generateWallTexture,
  generateWhiteTexture,
} from '../engine/textures.js';
import { ARENA_HALF_SIZE } from './arena.js';
import { ENEMY_TYPES } from './enemies.js';

export class WorldRenderer {
  constructor(renderer, layout) {
    this.r = renderer;
    this.layout = layout;
    this.m = new Float32Array(16);

    // Meshes
    this.boxMesh = renderer.createMesh(createBoxGeometry(1, 1, 1, 1));
    this.floorMesh = renderer.createMesh(createBoxGeometry(1, 1, 1, 0.25));
    this.wallMesh = renderer.createMesh(createBoxGeometry(1, 1, 1, 0.22));
    this.crateMesh = renderer.createMesh(createBoxGeometry(1, 1, 1, 0.5));
    this.rampMesh = renderer.createMesh(createRampGeometry(1, 1, 1));
    this.cylMesh = renderer.createMesh(createCylinderGeometry(0.5, 0.5, 1, 16));
    this.coneMesh = renderer.createMesh(createCylinderGeometry(0.18, 0.5, 1, 14));
    this.sphereMesh = renderer.createMesh(createSphereGeometry(0.5, 16, 12));
    this.discMesh = renderer.createMesh(createDiscGeometry(0.5, 18));

    // Textures
    this.tex = {
      floor: renderer.createTexture(generateFloorTexture(), true),
      wall: renderer.createTexture(generateWallTexture(), true),
      hazard: renderer.createTexture(generateHazardTexture(), true),
      crate: renderer.createTexture(generateCrateTexture(), true),
      shadow: renderer.createTexture(generateShadowBlobTexture(), false),
      white: renderer.createTexture(generateWhiteTexture(), false),
    };
  }

  _drawBox(x, y, z, rx, ry, rz, sx, sy, sz, mesh, opts) {
    mat4Compose(x, y, z, rx, ry, rz, sx, sy, sz, this.m);
    this.r.drawLit(mesh, this.m, opts);
  }

  renderWorld(state, viewMatrix, cameraPos, fovDeg, time) {
    // Collect dynamic point lights (up to 8)
    const lights = [
      // Central reactor pulsing cyan light
      {
        x: 0,
        y: 5.2,
        z: 0,
        r: 0.2,
        g: 1.5 + Math.sin(time * 3.5) * 0.35,
        b: 2.0 + Math.sin(time * 3.5) * 0.35,
        radius: 22,
      },
    ];

    if (state.weapons.muzzleFlashTimer > 0) {
      const flashF = state.weapons.muzzleFlashTimer / 0.055;
      const isShotgun = state.weapons.activeId === 'shotgun';
      lights.push({
        x: cameraPos.x,
        y: cameraPos.y,
        z: cameraPos.z,
        r: (isShotgun ? 2.6 : 0.6) * flashF,
        g: (isShotgun ? 1.6 : 2.1) * flashF,
        b: (isShotgun ? 0.5 : 2.5) * flashF,
        radius: 14,
      });
    }

    for (const p of state.pickups) {
      if (!p.active || lights.length >= 6) continue;
      const c = this._pickupColor(p.type);
      lights.push({
        x: p.x,
        y: p.y + 0.6,
        z: p.z,
        r: c[0] * 1.1,
        g: c[1] * 1.1,
        b: c[2] * 1.1,
        radius: 8,
      });
    }

    for (const fxLight of state.flashLights) {
      if (lights.length >= 8) break;
      lights.push(fxLight);
    }

    this.r.beginFrame(viewMatrix, cameraPos, fovDeg, lights);

    // 1. Arena Floor
    this._drawBox(
      0, -0.25, 0,
      0, 0, 0,
      ARENA_HALF_SIZE * 2, 0.5, ARENA_HALF_SIZE * 2,
      this.floorMesh,
      { texture: this.tex.floor, color: [0.95, 1.0, 1.08], roughness: 0.45 }
    );

    // 2. Arena Blocks (walls, platforms, pillars, crates, hazard barriers)
    for (const b of this.layout.blocks) {
      const mesh =
        b.material === 'floor' ? this.floorMesh :
        b.material === 'crate' ? this.crateMesh :
        this.wallMesh;
      const texture = this.tex[b.material] || this.tex.wall;
      this._drawBox(
        b.x, b.y, b.z,
        0, 0, 0,
        b.w, b.h, b.d,
        mesh,
        {
          texture,
          color: b.color,
          emissive: b.emissive || [0, 0, 0],
          roughness: b.material === 'crate' ? 0.6 : 0.48,
        }
      );
    }

    // 3. Ramps
    for (const r of this.layout.ramps) {
      let ry = 0;
      let sx = r.w;
      let sz = r.d;
      if (r.dir === 'S') { ry = Math.PI; }
      else if (r.dir === 'W') { ry = Math.PI * 0.5; sx = r.d; sz = r.w; }
      else if (r.dir === 'E') { ry = -Math.PI * 0.5; sx = r.d; sz = r.w; }

      mat4Compose(r.x, 0, r.z, 0, ry, 0, sx, r.h, sz, this.m);
      this.r.drawLit(this.rampMesh, this.m, {
        texture: this.tex.hazard,
        color: [0.85, 0.9, 0.96],
        roughness: 0.55,
      });
    }

    // 4. Emissive Trim Strips & Central Rotating Holographic Reactor Core
    for (const t of this.layout.trimStrips) {
      this._drawBox(
        t.x, t.y, t.z,
        0, 0, 0,
        t.w, t.h, t.d,
        this.boxMesh,
        {
          texture: this.tex.white,
          color: t.color,
          emissive: [t.color[0] * 1.15, t.color[1] * 1.15, t.color[2] * 1.15],
          roughness: 0.2,
        }
      );
    }

    // Central spinning reactor spire crystal & rings
    this._drawBox(
      0, 5.4 + Math.sin(time * 2.4) * 0.16, 0,
      time * 0.9, time * 1.4, 0,
      0.95, 0.95, 0.95,
      this.sphereMesh,
      {
        texture: this.tex.white,
        color: [0.2, 0.95, 1.0],
        emissive: [0.25, 1.2, 1.45],
        roughness: 0.15,
      }
    );
    this._drawBox(
      0, 5.4, 0,
      0.22 * Math.sin(time * 1.8), time * 1.1, 0.22 * Math.cos(time * 1.8),
      2.3, 0.12, 2.3,
      this.cylMesh,
      {
        texture: this.tex.white,
        color: [0.15, 0.75, 0.95],
        emissive: [0.12, 0.65, 0.9],
        roughness: 0.2,
      }
    );

    // 5. Pickups
    for (const p of state.pickups) {
      const c = this._pickupColor(p.type);
      // Pad base
      this._drawBox(
        p.x, p.y - 0.72, p.z,
        0, 0, 0,
        1.3, 0.08, 1.3,
        this.cylMesh,
        {
          texture: this.tex.white,
          color: [0.15, 0.2, 0.28],
          emissive: p.active ? [c[0] * 0.35, c[1] * 0.35, c[2] * 0.35] : [0.05, 0.05, 0.06],
          roughness: 0.4,
        }
      );
      if (!p.active) continue;

      const bobY = p.y + Math.sin(time * 3.2 + p.x) * 0.14;
      const rotY = time * 2.1;
      if (p.type === 'medkit') {
        this._drawBox(p.x, bobY, p.z, 0, rotY, 0, 0.62, 0.22, 0.22, this.boxMesh, {
          texture: this.tex.white, color: c, emissive: [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], roughness: 0.25,
        });
        this._drawBox(p.x, bobY, p.z, 0, rotY, 0, 0.22, 0.62, 0.22, this.boxMesh, {
          texture: this.tex.white, color: c, emissive: [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], roughness: 0.25,
        });
      } else {
        this._drawBox(p.x, bobY, p.z, 0.4, rotY, 0.3, 0.56, 0.56, 0.56, this.boxMesh, {
          texture: this.tex.white,
          color: c,
          emissive: [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75],
          rimStrength: 0.8,
          rimColor: c,
          roughness: 0.2,
        });
      }
    }

    // 6. Enemies
    for (const e of state.enemies) {
      if (!e.alive) continue;
      this._renderEnemy(e, time);
    }

    // 7. Contact Shadow Blobs (alpha pass)
    this.r.beginTransparentPass();
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const shadowScale = e.radius * 2.6;
      this._drawBox(
        e.pos.x, e.pos.y + 0.03, e.pos.z,
        0, 0, 0,
        shadowScale, 1, shadowScale,
        this.discMesh,
        { texture: this.tex.shadow, color: [1, 1, 1], alpha: 0.75, roughness: 1 }
      );
    }

    // 8. Additive FX Pass (Tracers, Rail Beams, Enemy Projectiles, Particles)
    this.r.beginAdditiveUnlitPass();

    for (const tr of state.tracers) {
      const alpha = clamp(tr.life / tr.maxLife, 0, 1);
      this._drawBeam(tr.from, tr.to, tr.width, [tr.color[0], tr.color[1], tr.color[2], tr.color[3] * alpha]);
    }

    for (const proj of state.enemyProjectiles) {
      mat4Compose(proj.pos.x, proj.pos.y, proj.pos.z, 0, 0, 0, proj.radius * 2.2, proj.radius * 2.2, proj.radius * 2.2, this.m);
      this.r.drawUnlit(this.sphereMesh, this.m, proj.color);
    }

    for (const pt of state.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      const sz = pt.size * (0.4 + 0.6 * alpha);
      mat4Compose(pt.pos.x, pt.pos.y, pt.pos.z, pt.rot, pt.rot * 0.7, 0, sz, sz, sz, this.m);
      this.r.drawUnlit(this.boxMesh, this.m, [pt.color[0], pt.color[1], pt.color[2], alpha]);
    }

    // 9. First-Person 3D Weapon Viewmodel (depth-cleared pass)
    if (state.player.alive) {
      this._renderViewmodel(state, time);
    }

    this.r.endFrame();
  }

  _pickupColor(type) {
    if (type === 'medkit') return [0.16, 0.95, 0.48];
    if (type === 'shield') return [0.14, 0.84, 1.0];
    if (type === 'ammo') return [1.0, 0.68, 0.14];
    return [0.92, 0.28, 1.0]; // overdrive
  }

  _drawBeam(from, to, thickness, colorRGBA) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return;

    const dir = normalize3({ x: dx, y: dy, z: dz });
    const yaw = Math.atan2(-dir.x, -dir.z);
    const pitch = Math.asin(clamp(dir.y, -1, 1));
    const mx = (from.x + to.x) * 0.5;
    const my = (from.y + to.y) * 0.5;
    const mz = (from.z + to.z) * 0.5;

    mat4Compose(mx, my, mz, pitch, yaw, 0, thickness, thickness, len, this.m);
    this.r.drawUnlit(this.boxMesh, this.m, colorRGBA);
  }

  _renderEnemy(e, time) {
    const def = ENEMY_TYPES[e.type];
    const flash = e.hitFlash;
    const baseOpts = {
      texture: this.tex.crate,
      color: def.color,
      flashColor: [1.0, 0.92, 0.88],
      flashAmount: flash * 0.85,
      rimStrength: 0.7,
      rimColor: def.accent,
      roughness: 0.35,
    };
    const coreOpts = {
      texture: this.tex.white,
      color: def.accent,
      emissive: [def.accent[0] * 1.15, def.accent[1] * 1.15, def.accent[2] * 1.15],
      flashColor: [1, 1, 1],
      flashAmount: flash,
      roughness: 0.15,
    };

    const x = e.pos.x;
    const y = e.pos.y;
    const z = e.pos.z;
    const yaw = e.yaw;

    if (e.type === 'drone') {
      const hoverY = y + 1.45 + Math.sin(e.animPhase) * 0.16;
      // Central core sphere
      this._drawBox(x, hoverY, z, 0, yaw, 0, 0.72, 0.52, 0.72, this.sphereMesh, baseOpts);
      // Glowing front eye
      const fx = -Math.sin(yaw) * 0.3;
      const fz = -Math.cos(yaw) * 0.3;
      this._drawBox(x + fx, hoverY, z + fz, 0, yaw, 0, 0.28, 0.2, 0.24, this.sphereMesh, coreOpts);
      // Spinning thruster ring blades
      this._drawBox(x, hoverY + 0.08, z, 0, time * 7.5, 0, 1.35, 0.08, 0.24, this.boxMesh, coreOpts);
      this._drawBox(x, hoverY + 0.08, z, 0, time * 7.5 + Math.PI * 0.5, 0, 1.35, 0.08, 0.24, this.boxMesh, baseOpts);
      return;
    }

    const stride = Math.sin(e.animPhase) * 0.16;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    if (e.type === 'trooper') {
      // Legs
      this._drawBox(x - cosY * 0.18, y + 0.42, z + sinY * 0.18, stride, yaw, 0, 0.22, 0.82, 0.24, this.boxMesh, baseOpts);
      this._drawBox(x + cosY * 0.18, y + 0.42, z - sinY * 0.18, -stride, yaw, 0, 0.22, 0.82, 0.24, this.boxMesh, baseOpts);
      // Torso
      this._drawBox(x, y + 1.15, z, 0, yaw, 0, 0.68, 0.72, 0.42, this.boxMesh, baseOpts);
      // Chest core
      this._drawBox(x - sinY * 0.2, y + 1.18, z - cosY * 0.2, 0, yaw, 0, 0.22, 0.22, 0.1, this.boxMesh, coreOpts);
      // Arms + Weapon
      this._drawBox(x + cosY * 0.45 - sinY * 0.18, y + 1.18, z - sinY * 0.45 - cosY * 0.18, -0.35 + e.attackAnim * 0.3, yaw, 0, 0.18, 0.18, 0.65, this.boxMesh, baseOpts);
      // Head + Visor
      this._drawBox(x, y + e.headOffsetY, z, 0, yaw, 0, 0.38, 0.36, 0.38, this.boxMesh, baseOpts);
      this._drawBox(x - sinY * 0.18, y + e.headOffsetY + 0.02, z - cosY * 0.18, 0, yaw, 0, 0.3, 0.12, 0.1, this.boxMesh, coreOpts);
    } else if (e.type === 'stalker') {
      const lean = 0.28;
      // Legs
      this._drawBox(x - cosY * 0.18, y + 0.38, z + sinY * 0.18, stride * 1.4, yaw, 0, 0.18, 0.76, 0.22, this.boxMesh, baseOpts);
      this._drawBox(x + cosY * 0.18, y + 0.38, z - sinY * 0.18, -stride * 1.4, yaw, 0, 0.18, 0.76, 0.22, this.boxMesh, baseOpts);
      // Hunched torso
      this._drawBox(x, y + 0.96, z, -lean, yaw, 0, 0.56, 0.62, 0.38, this.boxMesh, baseOpts);
      // Dual Energy Blade Arms
      const slash = Math.sin(e.animPhase * 1.2) * 0.25 + e.attackAnim * 0.9;
      this._drawBox(x + cosY * 0.42 - sinY * 0.28, y + 0.95, z - sinY * 0.42 - cosY * 0.28, -0.4 + slash, yaw, 0, 0.1, 0.14, 0.85, this.boxMesh, coreOpts);
      this._drawBox(x - cosY * 0.42 - sinY * 0.28, y + 0.95, z + sinY * 0.42 - cosY * 0.28, -0.4 + slash, yaw, 0, 0.1, 0.14, 0.85, this.boxMesh, coreOpts);
      // Predator Head
      this._drawBox(x - sinY * 0.1, y + e.headOffsetY, z - cosY * 0.1, 0, yaw, 0, 0.36, 0.32, 0.4, this.coneMesh, baseOpts);
      this._drawBox(x - sinY * 0.26, y + e.headOffsetY, z - cosY * 0.26, 0, yaw, 0, 0.26, 0.1, 0.12, this.boxMesh, coreOpts);
    } else if (e.type === 'juggernaut') {
      // Heavy Legs
      this._drawBox(x - cosY * 0.34, y + 0.62, z + sinY * 0.34, stride * 0.7, yaw, 0, 0.4, 1.2, 0.44, this.boxMesh, baseOpts);
      this._drawBox(x + cosY * 0.34, y + 0.62, z - sinY * 0.34, -stride * 0.7, yaw, 0, 0.4, 1.2, 0.44, this.boxMesh, baseOpts);
      // Massive Armored Hull
      this._drawBox(x, y + 1.56, z, 0, yaw, 0, 1.25, 1.05, 0.82, this.boxMesh, baseOpts);
      // Glowing Reactor Chest Core
      this._drawBox(x - sinY * 0.42, y + 1.58, z - cosY * 0.42, 0, yaw, 0, 0.44, 0.44, 0.16, this.sphereMesh, coreOpts);
      // Heavy Shoulder Cannon
      this._drawBox(x + cosY * 0.76 - sinY * 0.2, y + 1.85, z - sinY * 0.76 - cosY * 0.2, -e.attackAnim * 0.2, yaw, 0, 0.36, 0.36, 1.15, this.cylMesh, baseOpts);
      this._drawBox(x - cosY * 0.76 - sinY * 0.15, y + 1.55, z + sinY * 0.76 - cosY * 0.15, 0, yaw, 0, 0.36, 0.75, 0.42, this.boxMesh, baseOpts);
      // Armored Helmet + Glowing Visor Weakpoint
      this._drawBox(x, y + e.headOffsetY, z, 0, yaw, 0, 0.56, 0.48, 0.52, this.boxMesh, baseOpts);
      this._drawBox(x - sinY * 0.26, y + e.headOffsetY + 0.04, z - cosY * 0.26, 0, yaw, 0, 0.44, 0.16, 0.12, this.boxMesh, coreOpts);
    }
  }

  _renderViewmodel(state, time) {
    this.r.beginViewmodelPass(62);

    const inv = state.weapons;
    const p = state.player;
    const id = inv.activeId;
    const ads = inv.adsBlend;

    // Reload dip & switch drop
    let reloadDrop = 0;
    let reloadRoll = 0;
    if (inv.reloading) {
      const defDur = id === 'rifle' ? 1.35 : id === 'shotgun' ? 1.65 : 1.9;
      const prog = 1 - clamp(inv.reloadTimer / defDur, 0, 1);
      const arc = Math.sin(prog * Math.PI);
      reloadDrop = arc * 0.16;
      reloadRoll = arc * 0.45;
    }
    const switchDrop = (inv.switchTimer / 0.22) * 0.24;

    const bobX = Math.cos(p.bobPhase * 0.5) * 0.014 * p.bobAmount * (1 - ads * 0.7);
    const bobY = Math.abs(Math.sin(p.bobPhase)) * 0.015 * p.bobAmount * (1 - ads * 0.7);

    // Base position interpolates smoothly from hip to ADS center
    const bx = lerp(0.24, 0.0, ads) + bobX + inv.swayX * (1 - ads * 0.6);
    const by = lerp(-0.22, -0.135, ads) - bobY - p.landDip * 0.35 + inv.swayY * (1 - ads * 0.6) - reloadDrop - switchDrop;
    const bz = lerp(-0.48, -0.36, ads) + inv.kickBack;
    const rx = inv.kickPitch + reloadRoll * 0.4;
    const rz = reloadRoll;

    const gunBodyOpts = {
      texture: this.tex.wall,
      color: [0.34, 0.4, 0.5],
      roughness: 0.32,
      rimStrength: 0.25,
      rimColor: [0.4, 0.65, 0.9],
    };
    const darkMetalOpts = {
      texture: this.tex.crate,
      color: [0.18, 0.22, 0.29],
      roughness: 0.45,
    };

    const drawPart = (ox, oy, oz, sx, sy, sz, mesh, opts, partRx = 0, partRy = 0) => {
      // Compose in local weapon frame around (bx, by, bz)
      const cosX = Math.cos(rx), sinX = Math.sin(rx);
      const y1 = oy * cosX - oz * sinX;
      const z1 = oy * sinX + oz * cosX;
      mat4Compose(bx + ox, by + y1, bz + z1, rx + partRx, partRy, rz, sx, sy, sz, this.m);
      this.r.drawLit(mesh, this.m, opts);
    };

    if (id === 'rifle') {
      const cyanGlow = {
        texture: this.tex.white,
        color: [0.13, 0.85, 1.0],
        emissive: [0.18, 0.95, 1.15],
        roughness: 0.15,
      };
      // Main receiver
      drawPart(0, 0, 0, 0.085, 0.11, 0.46, this.boxMesh, gunBodyOpts);
      // Barrel & shroud
      drawPart(0, 0.015, -0.32, 0.042, 0.042, 0.28, this.cylMesh, darkMetalOpts, Math.PI * 0.5);
      drawPart(0, 0.025, -0.22, 0.065, 0.055, 0.22, this.boxMesh, darkMetalOpts);
      // Top holographic sight frame
      drawPart(0, 0.075, -0.02, 0.052, 0.042, 0.11, this.boxMesh, darkMetalOpts);
      drawPart(0, 0.082, -0.02, 0.022, 0.018, 0.01, this.boxMesh, cyanGlow);
      // Side cyan energy strip
      drawPart(-0.045, 0.015, -0.06, 0.01, 0.02, 0.26, this.boxMesh, cyanGlow);
      // Magazine
      drawPart(0, -0.10, -0.04, 0.045, 0.14, 0.075, this.boxMesh, darkMetalOpts, -0.18);
    } else if (id === 'shotgun') {
      const amberGlow = {
        texture: this.tex.white,
        color: [1.0, 0.56, 0.14],
        emissive: [1.1, 0.55, 0.12],
        roughness: 0.15,
      };
      // Heavy receiver
      drawPart(0, -0.005, 0.02, 0.105, 0.12, 0.42, this.boxMesh, gunBodyOpts);
      // Twin barrels
      drawPart(0, 0.032, -0.32, 0.052, 0.052, 0.38, this.cylMesh, darkMetalOpts, Math.PI * 0.5);
      drawPart(0, -0.015, -0.28, 0.045, 0.045, 0.34, this.cylMesh, darkMetalOpts, Math.PI * 0.5);
      // Pump grip (slides back during kickback)
      const pumpOffset = inv.kickBack * 0.55;
      drawPart(0, -0.032, -0.19 + pumpOffset, 0.088, 0.065, 0.17, this.boxMesh, darkMetalOpts);
      // Heat vents / amber coils
      drawPart(-0.054, 0.02, -0.08, 0.012, 0.028, 0.22, this.boxMesh, amberGlow);
      drawPart(0, 0.068, -0.05, 0.045, 0.026, 0.14, this.boxMesh, amberGlow);
    } else if (id === 'railgun') {
      const ionGlow = {
        texture: this.tex.white,
        color: [0.35, 0.98, 1.0],
        emissive: [0.45, 1.35, 1.45],
        roughness: 0.1,
      };
      // Long chassis
      drawPart(0, -0.01, 0.04, 0.09, 0.115, 0.44, this.boxMesh, gunBodyOpts);
      // Twin magnetic rails
      drawPart(-0.032, 0.018, -0.34, 0.024, 0.048, 0.46, this.boxMesh, darkMetalOpts);
      drawPart(0.032, 0.018, -0.34, 0.024, 0.048, 0.46, this.boxMesh, darkMetalOpts);
      // Glowing plasma channel between rails
      drawPart(0, 0.018, -0.32, 0.018, 0.02, 0.42, this.boxMesh, ionGlow);
      // Precision scope
      drawPart(0, 0.088, -0.02, 0.048, 0.048, 0.2, this.cylMesh, darkMetalOpts, Math.PI * 0.5);
      drawPart(0, 0.088, -0.12, 0.032, 0.032, 0.02, this.boxMesh, ionGlow);
    }

    // Muzzle flash star in viewmodel space
    if (inv.muzzleFlashTimer > 0) {
      const fColor = id === 'shotgun' ? [1.0, 0.72, 0.25] : [0.4, 0.96, 1.0];
      const flashOpts = {
        texture: this.tex.white,
        color: fColor,
        emissive: [fColor[0] * 2.0, fColor[1] * 2.0, fColor[2] * 2.0],
        roughness: 0.1,
      };
      const mzZ = id === 'railgun' ? -0.6 : -0.5;
      drawPart(0, 0.02, mzZ, 0.16, 0.04, 0.04, this.boxMesh, flashOpts);
      drawPart(0, 0.02, mzZ, 0.04, 0.16, 0.04, this.boxMesh, flashOpts);
    }
  }
}
