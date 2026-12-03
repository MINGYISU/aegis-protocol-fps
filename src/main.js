import { SoundEngine } from './engine/audio.js';
import { clamp, fpsForward, lerp, mat4Multiply, mat4Perspective, mat4ViewFPS, rayVsAABB } from './engine/math.js';
import { WebGLRenderer } from './engine/renderer.js';
import { buildArenaLayout } from './game/arena.js';
import { buildWaveQueue, damageEnemy, ENEMY_TYPES, spawnEnemy, stepEnemies } from './game/enemies.js';
import { applyDamageToPlayer, createPlayerState, stepPlayerPhysics, triggerDash } from './game/player.js';
import {
  createWeaponInventory,
  fireActiveWeapon,
  startReload,
  startWeaponSwitch,
  stepWeaponTimers,
  WEAPON_ORDER,
  WEAPONS,
} from './game/weapons.js';
import { WorldRenderer } from './game/worldRenderer.js';
import { TacticalHUD } from './ui/hud.js';

const HIGHSCORE_KEY = 'aegis_protocol_highscore_v1';

class AegisGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new WebGLRenderer(this.canvas);
    this.layout = buildArenaLayout();
    this.worldRenderer = new WorldRenderer(this.renderer, this.layout);
    this.sound = new SoundEngine();
    this.hud = new TacticalHUD();

    this.mode = 'title'; // 'title' | 'playing' | 'paused' | 'gameover'
    this.difficulty = 'veteran';
    this.settings = {
      sensitivity: 1.0,
      fov: 82,
      volume: 0.65,
    };

    this.highScore = Number(localStorage.getItem(HIGHSCORE_KEY) || 0);
    this.keys = new Set();
    this.mouseDown = { left: false, right: false };
    this.lookDelta = { x: 0, y: 0 };
    this.jumpQueued = false;
    this.dashQueued = false;
    this.firePressedThisFrame = false;

    this.state = this._createMatchState();
    this.lastTime = performance.now();
    this.elapsed = 0;
    this.fps = 60;
    this.wasPointerLocked = false;
    this.viewMatrix = new Float32Array(16);
    this.projMatrix = new Float32Array(16);
    this.viewProjMatrix = new Float32Array(16);

    this._bindUI();
    this._bindInput();
    this._onResize();

    window.__AEGIS__ = this;
    requestAnimationFrame((t) => this._loop(t));
  }

  _createMatchState() {
    const player = createPlayerState(this.layout.playerSpawn);
    return {
      layout: this.layout,
      player,
      weapons: createWeaponInventory(),
      enemies: [],
      enemyProjectiles: [],
      tracers: [],
      particles: [],
      flashLights: [],
      pickups: this.layout.pickupDefs.map((p) => ({
        ...p,
        active: true,
        respawnTimer: 0,
      })),
      wave: 0,
      spawnQueue: [],
      spawnTimer: 0,
      interWaveTimer: 0.6,
      score: 0,
      combo: 1,
      comboTimer: 0,
      kills: 0,
      headshots: 0,
      shotsFired: 0,
      shotsHit: 0,
      screenShake: 0,
    };
  }

  _bindUI() {
    const elTitle = document.getElementById('title-overlay');
    const elPause = document.getElementById('pause-overlay');
    const elOver = document.getElementById('gameover-overlay');
    const elHud = document.getElementById('hud');

    document.getElementById('title-highscore').textContent = this.highScore.toLocaleString();

    // Difficulty buttons
    document.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.diff-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.difficulty = btn.dataset.diff;
      });
    });

    // Sync sliders between Title & Pause menus
    const bindSlider = (idA, idB, readA, readB, fmt, key, onChange) => {
      const sA = document.getElementById(idA);
      const sB = document.getElementById(idB);
      const rA = document.getElementById(readA);
      const rB = document.getElementById(readB);
      const apply = (val) => {
        const num = Number(val);
        this.settings[key] = num;
        sA.value = String(num);
        sB.value = String(num);
        rA.textContent = fmt(num);
        rB.textContent = fmt(num);
        if (onChange) onChange(num);
      };
      sA.addEventListener('input', (e) => apply(e.target.value));
      sB.addEventListener('input', (e) => apply(e.target.value));
    };

    bindSlider('sens-slider', 'pause-sens-slider', 'sens-readout', 'pause-sens-readout', (v) => `${v.toFixed(2).replace(/0$/, '')}×`, 'sensitivity');
    bindSlider('fov-slider', 'pause-fov-slider', 'fov-readout', 'pause-fov-readout', (v) => `${Math.round(v)}°`, 'fov');
    bindSlider('vol-slider', 'pause-vol-slider', 'vol-readout', 'pause-vol-readout', (v) => `${Math.round(v * 100)}%`, 'volume', (v) => {
      this.sound.setVolume(v);
    });

    const startMatch = () => {
      this.sound.init();
      this.sound.setVolume(this.settings.volume);
      this.state = this._createMatchState();
      this.mode = 'playing';
      elTitle.classList.add('hidden');
      elPause.classList.add('hidden');
      elOver.classList.add('hidden');
      elHud.classList.remove('hidden');
      this.hud.showBanner('SYSTEMS ONLINE', 'PREPARE FOR WAVE 01', 2.0);
      this._requestLock();
    };

    document.getElementById('deploy-btn').addEventListener('click', startMatch);
    document.getElementById('retry-btn').addEventListener('click', startMatch);
    document.getElementById('restart-btn').addEventListener('click', startMatch);

    document.getElementById('resume-btn').addEventListener('click', () => {
      this.sound.init();
      this.mode = 'playing';
      elPause.classList.add('hidden');
      elHud.classList.remove('hidden');
      this._requestLock();
    });

    document.getElementById('menu-btn').addEventListener('click', () => {
      this.mode = 'title';
      elOver.classList.add('hidden');
      elPause.classList.add('hidden');
      elHud.classList.add('hidden');
      elTitle.classList.remove('hidden');
      document.getElementById('title-highscore').textContent = this.highScore.toLocaleString();
    });
  }

  _requestLock() {
    try {
      this.canvas.requestPointerLock?.();
    } catch {
      // Fallback: mouse drag/keyboard look still works if pointer lock is unavailable
    }
  }

  _pauseMatch() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.keys.clear();
    this.mouseDown.left = false;
    this.mouseDown.right = false;
    document.getElementById('pause-overlay').classList.remove('hidden');
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  _bindInput() {
    window.addEventListener('resize', () => this._onResize());

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (locked) {
        this.wasPointerLocked = true;
      } else if (this.wasPointerLocked) {
        this.wasPointerLocked = false;
        if (this.mode === 'playing') {
          this._pauseMatch();
        }
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.mode === 'playing') {
          this._pauseMatch();
        } else if (this.mode === 'paused') {
          this.mode = 'playing';
          document.getElementById('pause-overlay').classList.add('hidden');
          this._requestLock();
        }
        return;
      }

      if (this.mode !== 'playing') return;
      this.keys.add(e.code);

      if (e.code === 'Space') {
        e.preventDefault();
        this.jumpQueued = true;
      }
      if (e.code === 'KeyQ' || e.code === 'KeyF') {
        this.dashQueued = true;
      }
      if (e.code === 'KeyR') {
        if (startReload(this.state.weapons)) {
          this.sound.playReload('start');
        }
      }
      if (e.code === 'Digit1') startWeaponSwitch(this.state.weapons, 'rifle');
      if (e.code === 'Digit2') startWeaponSwitch(this.state.weapons, 'shotgun');
      if (e.code === 'Digit3') startWeaponSwitch(this.state.weapons, 'railgun');
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.mode !== 'playing') return;
      this.sound.init();
      if (document.pointerLockElement !== this.canvas) {
        this._requestLock();
      }
      if (e.button === 0) {
        this.mouseDown.left = true;
        this.firePressedThisFrame = true;
      } else if (e.button === 2) {
        this.mouseDown.right = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown.left = false;
      if (e.button === 2) this.mouseDown.right = false;
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (this.mode !== 'playing') return;
      if (document.pointerLockElement === this.canvas || this.mouseDown.left || this.mouseDown.right) {
        this.lookDelta.x += e.movementX || 0;
        this.lookDelta.y += e.movementY || 0;
      }
    });

    window.addEventListener('wheel', (e) => {
      if (this.mode !== 'playing') return;
      const curIdx = WEAPON_ORDER.indexOf(this.state.weapons.activeId);
      const nextIdx = (curIdx + (e.deltaY > 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
      startWeaponSwitch(this.state.weapons, WEAPON_ORDER[nextIdx]);
    });
  }

  _onResize() {
    this.renderer.resize(window.innerWidth, window.innerHeight);
  }

  _loop(now) {
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;
    if (rawDt > 0.0001) {
      this.fps = lerp(this.fps, 1 / rawDt, 0.08);
    }

    if (this.mode === 'playing') {
      this._stepPlaying(dt);
    }

    this._renderScene();
    requestAnimationFrame((t) => this._loop(t));
  }

  _stepPlaying(dt) {
    const s = this.state;
    const p = s.player;
    const inv = s.weapons;

    // 1. Mouse & fallback keyboard aim
    const adsZoomScale = lerp(1.0, 0.55, inv.adsBlend);
    const sens = 0.0021 * this.settings.sensitivity * adsZoomScale;

    let arrowYaw = 0;
    let arrowPitch = 0;
    if (this.keys.has('ArrowLeft')) arrowYaw += 2.1 * dt;
    if (this.keys.has('ArrowRight')) arrowYaw -= 2.1 * dt;
    if (this.keys.has('ArrowUp')) arrowPitch += 1.5 * dt;
    if (this.keys.has('ArrowDown')) arrowPitch -= 1.5 * dt;

    p.yaw -= this.lookDelta.x * sens - arrowYaw;
    p.pitch = clamp(p.pitch - this.lookDelta.y * sens + arrowPitch, -1.48, 1.48);

    const frameDeltaX = this.lookDelta.x;
    const frameDeltaY = this.lookDelta.y;
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;

    // 2. Movement input
    const forward = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const right = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const crouch = this.keys.has('KeyC') || this.keys.has('ControlLeft');
    const ads = this.mouseDown.right;

    if (this.dashQueued) {
      this.dashQueued = false;
      if (triggerDash(p, forward, right)) {
        this.sound.playDash();
        s.screenShake = Math.max(s.screenShake, 0.015);
      }
    }

    const physEv = stepPlayerPhysics(
      p,
      {
        forward,
        right,
        sprint,
        crouch,
        ads,
        jumpPressed: this.jumpQueued,
      },
      this.layout,
      dt
    );
    this.jumpQueued = false;
    if (physEv.jumped) this.sound.playJump();

    // 3. Weapon timers & firing
    const wEv = stepWeaponTimers(
      inv,
      { ads, lookDeltaX: frameDeltaX, lookDeltaY: frameDeltaY },
      p,
      dt
    );
    if (wEv.reloadFinished) this.sound.playReload('end');

    const activeDef = WEAPONS[inv.activeId];
    const wantFire = activeDef.automatic ? this.mouseDown.left : this.firePressedThisFrame;
    this.firePressedThisFrame = false;

    if (wantFire && p.alive) {
      const camPos = this._getCameraPos();
      const camDir = fpsForward(p.yaw + p.recoilYaw, clamp(p.pitch + p.recoilPitch, -1.52, 1.52));
      const shot = fireActiveWeapon(inv, p, camPos, camDir, this.layout, s.enemies);

      if (shot.status === 'empty') {
        this.sound.playEmpty();
        if (startReload(inv)) this.sound.playReload('start');
      } else if (shot.status === 'fired') {
        this.sound.playShot(shot.weapon.id);
        s.shotsFired += 1;
        s.screenShake = Math.max(
          s.screenShake,
          shot.weapon.id === 'rifle' ? 0.008 : shot.weapon.id === 'shotgun' ? 0.025 : 0.03
        );

        let anyHit = false;
        let anyHead = false;
        let anyKill = false;

        // Muzzle world origin approximation slightly below-right of camera
        const muzzleFrom = {
          x: camPos.x + camDir.x * 0.55 + Math.cos(p.yaw) * 0.14 * (1 - inv.adsBlend * 0.8),
          y: camPos.y + camDir.y * 0.55 - 0.12 * (1 - inv.adsBlend * 0.6),
          z: camPos.z + camDir.z * 0.55 - Math.sin(p.yaw) * 0.14 * (1 - inv.adsBlend * 0.8),
        };

        for (const r of shot.rays) {
          s.tracers.push({
            from: muzzleFrom,
            to: r.endPoint,
            color: shot.weapon.tracerColor,
            width: shot.weapon.tracerWidth,
            life: shot.weapon.id === 'railgun' ? 0.24 : 0.075,
            maxLife: shot.weapon.id === 'railgun' ? 0.24 : 0.075,
          });

          if (r.wallHit) {
            this._spawnParticles(r.wallHit.point, 5, [1.0, 0.72, 0.28], 5.5, 0.24);
          }

          for (const h of r.hits) {
            anyHit = true;
            if (h.headshot) anyHead = true;
            const dmg = shot.weapon.damage * (h.headshot ? shot.weapon.headMult : 1.0);
            const res = damageEnemy(h.enemy, dmg, h.headshot);
            this._spawnParticles(
              h.point,
              h.headshot ? 10 : 6,
              h.headshot ? [1.0, 0.92, 0.25] : [0.2, 0.95, 1.0],
              7.0,
              0.32
            );

            if (res.killed) {
              anyKill = true;
              this._onEnemyKilled(h.enemy, h.headshot);
            }
          }
        }

        if (anyHit) {
          s.shotsHit += 1;
          this.sound.playHitmarker(anyHead, anyKill);
          this.hud.triggerHitmarker(anyHead, anyKill);
        }

        if (shot.autoReload && startReload(inv)) {
          this.sound.playReload('start');
        }
      }
    }

    // 4. Combo decay
    if (s.comboTimer > 0) {
      s.comboTimer -= dt;
      if (s.comboTimer <= 0) s.combo = 1;
    }

    // 5. Wave Director & Enemy Spawning
    this._stepWaveDirector(dt);

    // 6. Enemy AI & Projectiles
    const aiEv = stepEnemies(s.enemies, p, this.layout, dt);
    if (aiEv.spawnedProjectiles.length > 0) {
      this.sound.playEnemyFire(aiEv.spawnedProjectiles.length > 1);
      s.enemyProjectiles.push(...aiEv.spawnedProjectiles);
    }

    for (const mh of aiEv.meleeHits) {
      this._damagePlayer(mh.damage, mh.enemy.pos);
    }

    this._stepEnemyProjectiles(dt);
    this._stepPickups(dt);
    this._stepEffects(dt);

    // 7. Update HUD
    const fov = this._getCurrentFov();
    this._computeViewMatrices(fov);
    this.hud.update(s, this.viewProjMatrix, window.innerWidth, window.innerHeight, this.fps, dt);

    // 8. Check death
    if (!p.alive) {
      this._triggerGameOver();
    }
  }

  _onEnemyKilled(enemy, headshot) {
    const s = this.state;
    s.kills += 1;
    if (headshot) s.headshots += 1;

    s.combo = Math.min(6, s.comboTimer > 0 ? s.combo + 1 : 1);
    s.comboTimer = 4.5;

    const pts = Math.round(enemy.score * s.combo * (headshot ? 1.5 : 1.0));
    s.score += pts;

    const def = ENEMY_TYPES[enemy.type];
    this.sound.playExplosion();
    this._spawnParticles(
      { x: enemy.pos.x, y: enemy.pos.y + enemy.height * 0.5, z: enemy.pos.z },
      18,
      def.accent,
      9.5,
      0.55
    );
    s.flashLights.push({
      x: enemy.pos.x,
      y: enemy.pos.y + 1.2,
      z: enemy.pos.z,
      r: def.accent[0] * 2.4,
      g: def.accent[1] * 2.4,
      b: def.accent[2] * 2.4,
      radius: 11,
      life: 0.25,
    });

    const tag = headshot ? ' [CRIT]' : '';
    this.hud.pushKillfeed(`${def.name}${tag} +${pts}`, headshot ? 'amber' : 'cyan');
  }

  _damagePlayer(amount, attackerPos) {
    const p = this.state.player;
    if (!p.alive) return;
    const res = applyDamageToPlayer(p, amount);
    this.sound.playPlayerHit(res.armorLost > 0 || res.shieldBroken);
    this.state.screenShake = Math.max(this.state.screenShake, 0.032);
    if (attackerPos) {
      this.hud.triggerDirectionalHit(p.pos, p.yaw, attackerPos);
    }
    if (res.shieldBroken) {
      this.hud.pushKillfeed('SHIELD DEPLETED', 'crimson');
    }
  }

  _stepWaveDirector(dt) {
    const s = this.state;
    const aliveCount = s.enemies.reduce((acc, e) => acc + (e.alive ? 1 : 0), 0);

    // Clean up dead enemies array occasionally
    if (s.enemies.length > 24) {
      s.enemies = s.enemies.filter((e) => e.alive);
    }

    if (s.spawnQueue.length > 0) {
      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0 && aliveCount < 10) {
        const nextType = s.spawnQueue.shift();
        // Pick spawn furthest from player
        let bestSpawn = this.layout.enemySpawns[0];
        let bestDist = -1;
        for (const sp of this.layout.enemySpawns) {
          const d = Math.hypot(sp.x - s.player.pos.x, sp.z - s.player.pos.z);
          if (d > bestDist - Math.random() * 12) {
            bestDist = d;
            bestSpawn = sp;
          }
        }
        const jitter = {
          x: bestSpawn.x + (Math.random() - 0.5) * 2.5,
          y: bestSpawn.y,
          z: bestSpawn.z + (Math.random() - 0.5) * 2.5,
        };
        s.enemies.push(spawnEnemy(nextType, jitter, s.wave, this.difficulty));
        s.spawnTimer = Math.max(0.45, 1.35 - s.wave * 0.08);
      }
      return;
    }

    if (aliveCount === 0) {
      if (s.interWaveTimer <= 0) {
        if (s.wave > 0) {
          const bonus = s.wave * 250;
          s.score += bonus;
          s.player.armor = Math.min(s.player.maxArmor, s.player.armor + 25);
          this.hud.pushKillfeed(`WAVE ${s.wave} CLEARED +${bonus}`, 'green');
        }
        s.interWaveTimer = s.wave === 0 ? 1.0 : 3.8;
      } else {
        s.interWaveTimer -= dt;
        if (s.interWaveTimer <= 0) {
          s.wave += 1;
          s.spawnQueue = buildWaveQueue(s.wave, this.difficulty);
          s.spawnTimer = 0.2;
          this.sound.playWaveStart();
          this.hud.showBanner(
            `WAVE ${String(s.wave).padStart(2, '0')} ENGAGED`,
            `${s.spawnQueue.length} HOSTILE SIGNATURES DETECTED`,
            2.4
          );
        }
      }
    }
  }

  _stepEnemyProjectiles(dt) {
    const s = this.state;
    const p = s.player;
    const pCenter = { x: p.pos.x, y: p.pos.y + p.eyeHeight * 0.65, z: p.pos.z };

    for (let i = s.enemyProjectiles.length - 1; i >= 0; i--) {
      const pr = s.enemyProjectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        s.enemyProjectiles.splice(i, 1);
        continue;
      }

      const stepDist = Math.hypot(pr.vel.x * dt, pr.vel.y * dt, pr.vel.z * dt);
      const dir = {
        x: (pr.vel.x * dt) / (stepDist || 1),
        y: (pr.vel.y * dt) / (stepDist || 1),
        z: (pr.vel.z * dt) / (stepDist || 1),
      };

      // Check block hit
      let hitWall = false;
      for (const b of this.layout.blocks) {
        if (!b.collidable) continue;
        if (rayVsAABB(pr.pos, dir, b.min, b.max, stepDist)) {
          this._spawnParticles(pr.pos, 5, [1.0, 0.3, 0.4], 4.0, 0.2);
          hitWall = true;
          break;
        }
      }
      if (hitWall || pr.pos.y < 0.05) {
        s.enemyProjectiles.splice(i, 1);
        continue;
      }

      pr.pos.x += pr.vel.x * dt;
      pr.pos.y += pr.vel.y * dt;
      pr.pos.z += pr.vel.z * dt;

      // Player sphere-ish proximity hit
      const d = Math.hypot(pr.pos.x - pCenter.x, (pr.pos.y - pCenter.y) * 0.7, pr.pos.z - pCenter.z);
      if (d <= 0.62 + pr.radius) {
        this._damagePlayer(pr.damage, pr.ownerPos);
        s.enemyProjectiles.splice(i, 1);
      }
    }
  }

  _stepPickups(dt) {
    const s = this.state;
    const p = s.player;

    for (const pk of s.pickups) {
      if (!pk.active) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) pk.active = true;
        continue;
      }

      const dist = Math.hypot(pk.x - p.pos.x, pk.z - p.pos.z);
      if (dist < 1.35 && Math.abs(pk.y - (p.pos.y + 0.8)) < 1.8) {
        let consumed = false;
        if (pk.type === 'medkit' && p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + 38);
          this.hud.pushKillfeed('MEDKIT +38 VIT', 'green');
          consumed = true;
        } else if (pk.type === 'shield' && p.armor < p.maxArmor) {
          p.armor = Math.min(p.maxArmor, p.armor + 40);
          this.hud.pushKillfeed('SHIELD CELL +40 SHD', 'cyan');
          consumed = true;
        } else if (pk.type === 'ammo') {
          for (const id of WEAPON_ORDER) {
            const def = WEAPONS[id];
            const st = s.weapons.states[id];
            st.reserve = Math.min(def.maxReserve, st.reserve + Math.ceil(def.magSize * 1.5));
          }
          this.hud.pushKillfeed('AMMO CACHE RESUPPLIED', 'amber');
          consumed = true;
        } else if (pk.type === 'overdrive') {
          p.overdriveTimer = 8.0;
          this.hud.pushKillfeed('OVERDRIVE ENGAGED (8s)', 'amber');
          consumed = true;
        }

        if (consumed) {
          pk.active = false;
          pk.respawnTimer = 14.0;
          this.sound.playPickup();
        }
      }
    }
  }

  _spawnParticles(origin, count, color, speed, life) {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.3) * Math.PI;
      const sp = speed * (0.4 + Math.random() * 0.7);
      this.state.particles.push({
        pos: { x: origin.x, y: origin.y, z: origin.z },
        vel: {
          x: Math.cos(theta) * Math.cos(phi) * sp,
          y: Math.sin(phi) * sp + 1.5,
          z: Math.sin(theta) * Math.cos(phi) * sp,
        },
        color,
        size: 0.08 + Math.random() * 0.08,
        rot: Math.random() * 6.28,
        life: life * (0.7 + Math.random() * 0.5),
        maxLife: life,
      });
    }
  }

  _stepEffects(dt) {
    const s = this.state;
    s.screenShake = Math.max(0, s.screenShake - dt * 0.14);

    for (let i = s.tracers.length - 1; i >= 0; i--) {
      s.tracers[i].life -= dt;
      if (s.tracers[i].life <= 0) s.tracers.splice(i, 1);
    }

    for (let i = s.particles.length - 1; i >= 0; i--) {
      const pt = s.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        s.particles.splice(i, 1);
        continue;
      }
      pt.vel.y -= 14 * dt;
      pt.pos.x += pt.vel.x * dt;
      pt.pos.y = Math.max(0.05, pt.pos.y + pt.vel.y * dt);
      pt.pos.z += pt.vel.z * dt;
      pt.rot += dt * 8;
    }

    for (let i = s.flashLights.length - 1; i >= 0; i--) {
      s.flashLights[i].life -= dt;
      if (s.flashLights[i].life <= 0) s.flashLights.splice(i, 1);
    }
  }

  _triggerGameOver() {
    this.mode = 'gameover';
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
    const s = this.state;
    if (s.score > this.highScore) {
      this.highScore = s.score;
      localStorage.setItem(HIGHSCORE_KEY, String(this.highScore));
    }

    const acc = s.shotsFired > 0 ? Math.round((s.shotsHit / s.shotsFired) * 100) : 0;
    document.getElementById('go-score').textContent = s.score.toLocaleString();
    document.getElementById('go-wave').textContent = String(s.wave);
    document.getElementById('go-kills').textContent = String(s.kills);
    document.getElementById('go-headshots').textContent = String(s.headshots);
    document.getElementById('go-accuracy').textContent = `${acc}%`;
    document.getElementById('go-best').textContent = this.highScore.toLocaleString();

    document.getElementById('hud').classList.add('hidden');
    document.getElementById('gameover-overlay').classList.remove('hidden');
  }

  _getCurrentFov() {
    const inv = this.state.weapons;
    const def = WEAPONS[inv.activeId];
    const baseFov = this.settings.fov + (this.state.player.sprinting ? 4 : 0) + (this.state.player.dashActiveTimer > 0 ? 7 : 0);
    return lerp(baseFov, def.adsFov, inv.adsBlend);
  }

  _getCameraPos() {
    const p = this.state.player;
    const bobY = Math.sin(p.bobPhase) * 0.045 * p.bobAmount * (1 - this.state.weapons.adsBlend * 0.7);
    const shake = this.state.screenShake;
    return {
      x: p.pos.x + (Math.random() - 0.5) * shake,
      y: p.pos.y + p.eyeHeight - p.landDip + bobY + (Math.random() - 0.5) * shake,
      z: p.pos.z + (Math.random() - 0.5) * shake,
    };
  }

  _computeViewMatrices(fovDeg) {
    const p = this.state.player;
    const camPos = this._getCameraPos();
    const totalPitch = clamp(p.pitch + p.recoilPitch, -1.52, 1.52);
    const totalYaw = p.yaw + p.recoilYaw;
    mat4ViewFPS(camPos, totalYaw, totalPitch, p.roll, this.viewMatrix);
    mat4Perspective((fovDeg * Math.PI) / 180, this.renderer.aspect || 16 / 9, 0.08, 160, this.projMatrix);
    mat4Multiply(this.projMatrix, this.viewMatrix, this.viewProjMatrix);
    return camPos;
  }

  _renderScene() {
    if (this.mode === 'title') {
      // Dramatic orbital camera flyover on title screen
      const angle = this.elapsed * 0.22;
      const radius = 22.5;
      const camPos = {
        x: Math.sin(angle) * radius,
        y: 8.5 + Math.sin(this.elapsed * 0.5) * 1.2,
        z: Math.cos(angle) * radius,
      };
      const yaw = angle;
      const pitch = -0.28;
      mat4ViewFPS(camPos, yaw, pitch, 0, this.viewMatrix);
      this.worldRenderer.renderWorld(this.state, this.viewMatrix, camPos, 74, this.elapsed);
      return;
    }

    const fov = this._getCurrentFov();
    const camPos = this._computeViewMatrices(fov);
    this.worldRenderer.renderWorld(this.state, this.viewMatrix, camPos, fov, this.elapsed);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new AegisGame();
});
