import { clamp } from '../engine/math.js';
import { ARENA_HALF_SIZE } from '../game/arena.js';
import { WEAPON_ORDER, WEAPONS } from '../game/weapons.js';

export class TacticalHUD {
  constructor() {
    this.el = {
      hudRoot: document.getElementById('hud'),
      radarCanvas: document.getElementById('radar-canvas'),
      hpBar: document.getElementById('hp-bar'),
      hpVal: document.getElementById('hp-val'),
      armorBar: document.getElementById('armor-bar'),
      armorVal: document.getElementById('armor-val'),
      dashPips: [document.getElementById('dash-pip-0'), document.getElementById('dash-pip-1')],
      overdriveBadge: document.getElementById('overdrive-badge'),
      weaponName: document.getElementById('weapon-name'),
      weaponSub: document.getElementById('weapon-sub'),
      ammoMag: document.getElementById('ammo-mag'),
      ammoRes: document.getElementById('ammo-res'),
      reloadPill: document.getElementById('reload-pill'),
      reloadFill: document.getElementById('reload-fill'),
      slots: WEAPON_ORDER.map((id) => document.getElementById(`slot-${id}`)),
      waveNum: document.getElementById('wave-num'),
      hostilesLeft: document.getElementById('hostiles-left'),
      scoreVal: document.getElementById('score-val'),
      comboBadge: document.getElementById('combo-badge'),
      crosshair: document.getElementById('crosshair'),
      chTop: document.getElementById('ch-top'),
      chBottom: document.getElementById('ch-bottom'),
      chLeft: document.getElementById('ch-left'),
      chRight: document.getElementById('ch-right'),
      hitmarker: document.getElementById('hitmarker'),
      damageVignette: document.getElementById('damage-vignette'),
      damageIndicator: document.getElementById('damage-indicator'),
      killfeed: document.getElementById('killfeed'),
      waveBanner: document.getElementById('wave-banner'),
      waveBannerTitle: document.getElementById('wave-banner-title'),
      waveBannerSub: document.getElementById('wave-banner-sub'),
      enemyBarsLayer: document.getElementById('enemy-bars-layer'),
      fpsVal: document.getElementById('fps-val'),
    };
    this.radarCtx = this.el.radarCanvas.getContext('2d');
    this.killfeedItems = [];
    this.bannerTimer = 0;
    this.hitmarkerTimer = 0;
    this.hitmarkerCrit = false;
    this.hitmarkerKill = false;
    this.dirHitTimer = 0;
    this.dirHitAngle = 0;
  }

  pushKillfeed(text, accent = 'cyan') {
    this.killfeedItems.unshift({ text, accent, life: 4.5 });
    if (this.killfeedItems.length > 5) this.killfeedItems.pop();
    this._renderKillfeed();
  }

  showBanner(title, subtitle, duration = 2.6) {
    this.el.waveBannerTitle.textContent = title;
    this.el.waveBannerSub.textContent = subtitle;
    this.bannerTimer = duration;
    this.el.waveBanner.classList.add('visible');
  }

  triggerHitmarker(crit = false, kill = false) {
    this.hitmarkerTimer = kill ? 0.22 : 0.14;
    this.hitmarkerCrit = crit;
    this.hitmarkerKill = kill;
  }

  triggerDirectionalHit(playerPos, playerYaw, attackerPos) {
    const dx = attackerPos.x - playerPos.x;
    const dz = attackerPos.z - playerPos.z;
    const worldAngle = Math.atan2(dx, -dz);
    this.dirHitAngle = worldAngle + playerYaw;
    this.dirHitTimer = 0.85;
  }

  _renderKillfeed() {
    this.el.killfeed.innerHTML = this.killfeedItems
      .map((it) => `<div class="kf-item kf-${it.accent}">${it.text}</div>`)
      .join('');
  }

  update(state, viewProjMatrix, width, height, fps, dt) {
    const p = state.player;
    const inv = state.weapons;
    const def = WEAPONS[inv.activeId];
    const st = inv.states[inv.activeId];

    // Timers
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.el.waveBanner.classList.remove('visible');
    }

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      this.el.hitmarker.classList.add('active');
      this.el.hitmarker.classList.toggle('crit', this.hitmarkerCrit);
      this.el.hitmarker.classList.toggle('kill', this.hitmarkerKill);
    } else {
      this.el.hitmarker.classList.remove('active', 'crit', 'kill');
    }

    if (this.dirHitTimer > 0) {
      this.dirHitTimer -= dt;
      this.el.damageIndicator.style.opacity = String(clamp(this.dirHitTimer / 0.85, 0, 1));
      this.el.damageIndicator.style.transform = `translate(-50%, -50%) rotate(${this.dirHitAngle}rad)`;
    } else {
      this.el.damageIndicator.style.opacity = '0';
    }

    let kfChanged = false;
    for (let i = this.killfeedItems.length - 1; i >= 0; i--) {
      this.killfeedItems[i].life -= dt;
      if (this.killfeedItems[i].life <= 0) {
        this.killfeedItems.splice(i, 1);
        kfChanged = true;
      }
    }
    if (kfChanged) this._renderKillfeed();

    // Vitals
    const hpPct = clamp((p.hp / p.maxHp) * 100, 0, 100);
    const armPct = clamp((p.armor / p.maxArmor) * 100, 0, 100);
    this.el.hpBar.style.width = `${hpPct}%`;
    this.el.hpBar.classList.toggle('low', p.hp <= 30);
    this.el.hpVal.textContent = Math.ceil(p.hp);
    this.el.armorBar.style.width = `${armPct}%`;
    this.el.armorVal.textContent = Math.ceil(p.armor);

    // Dash Pips
    for (let i = 0; i < 2; i++) {
      const pip = this.el.dashPips[i];
      if (i < p.dashCharges) {
        pip.style.setProperty('--fill', '100%');
        pip.classList.add('ready');
      } else if (i === p.dashCharges) {
        const pct = Math.round((p.dashCooldown / p.dashRechargeTime) * 100);
        pip.style.setProperty('--fill', `${pct}%`);
        pip.classList.remove('ready');
      } else {
        pip.style.setProperty('--fill', '0%');
        pip.classList.remove('ready');
      }
    }

    // Overdrive
    if (p.overdriveTimer > 0) {
      this.el.overdriveBadge.classList.add('active');
      this.el.overdriveBadge.textContent = `OVERDRIVE ${p.overdriveTimer.toFixed(1)}s`;
    } else {
      this.el.overdriveBadge.classList.remove('active');
    }

    // Damage vignette
    const lowHpPulse = p.hp <= 30 ? (0.28 + Math.sin(performance.now() * 0.008) * 0.1) : 0;
    const dmgAlpha = Math.max(p.damageFlash * 0.55, lowHpPulse);
    this.el.damageVignette.style.opacity = String(clamp(dmgAlpha, 0, 0.75));

    // Weapon & Ammo
    this.el.weaponName.textContent = def.name;
    this.el.weaponSub.textContent = def.subtitle;
    this.el.ammoMag.textContent = String(st.mag).padStart(2, '0');
    this.el.ammoMag.classList.toggle('low', st.mag <= Math.ceil(def.magSize * 0.25));
    this.el.ammoRes.textContent = String(st.reserve).padStart(3, '0');

    if (inv.reloading) {
      this.el.reloadPill.classList.add('active');
      const prog = clamp(1 - inv.reloadTimer / def.reloadTime, 0, 1);
      this.el.reloadFill.style.width = `${prog * 100}%`;
    } else {
      this.el.reloadPill.classList.remove('active');
    }

    WEAPON_ORDER.forEach((id, idx) => {
      this.el.slots[idx].classList.toggle('active', id === inv.activeId);
    });

    // Wave / Score / Combo
    this.el.waveNum.textContent = `WAVE ${String(state.wave).padStart(2, '0')}`;
    const aliveCount = state.enemies.filter((e) => e.alive).length + state.spawnQueue.length;
    this.el.hostilesLeft.textContent = `${aliveCount} HOSTILE${aliveCount === 1 ? '' : 'S'}`;
    this.el.scoreVal.textContent = state.score.toLocaleString();

    if (state.combo > 1 && state.comboTimer > 0) {
      this.el.comboBadge.classList.add('active');
      this.el.comboBadge.textContent = `×${state.combo} CHAIN`;
    } else {
      this.el.comboBadge.classList.remove('active');
    }

    // Reactive Crosshair
    const speed = Math.hypot(p.vel.x, p.vel.z);
    const gap = clamp(
      (6 + inv.bloom * 340 + speed * 0.65) * (1 - inv.adsBlend * 0.68) + (inv.activeId === 'shotgun' ? 8 : 0),
      4,
      34
    );
    this.el.chTop.style.transform = `translate(-50%, ${-gap - 8}px)`;
    this.el.chBottom.style.transform = `translate(-50%, ${gap}px)`;
    this.el.chLeft.style.transform = `translate(${-gap - 8}px, -50%)`;
    this.el.chRight.style.transform = `translate(${gap}px, -50%)`;
    this.el.crosshair.classList.toggle('ads', inv.adsBlend > 0.55);

    this.el.fpsVal.textContent = `${Math.round(fps)} FPS`;

    // Radar & Projected Enemy Bars
    this._drawRadar(state);
    this._updateEnemyHealthBars(state, viewProjMatrix, width, height);
  }

  _drawRadar(state) {
    const ctx = this.radarCtx;
    const size = this.el.radarCanvas.width;
    const half = size * 0.5;
    const scale = half / ARENA_HALF_SIZE;

    ctx.clearRect(0, 0, size, size);

    // Background rings
    ctx.fillStyle = 'rgba(8, 13, 22, 0.86)';
    ctx.beginPath();
    ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.lineWidth = 1;
    [0.33, 0.66, 0.96].forEach((r) => {
      ctx.beginPath();
      ctx.arc(half, half, half * r, 0, Math.PI * 2);
      ctx.stroke();
    });

    const p = state.player;
    const cos = Math.cos(p.yaw);
    const sin = Math.sin(p.yaw);

    // Transform world (wx, wz) into player-oriented radar coordinates
    const toRadar = (wx, wz) => {
      const dx = wx - p.pos.x;
      const dz = wz - p.pos.z;
      // Player forward is (-sin(yaw), -cos(yaw)); right is (cos(yaw), -sin(yaw))
      const rx = dx * cos - dz * sin;
      const ry = dx * sin + dz * cos;
      return {
        x: half + rx * scale * 1.35,
        y: half + ry * scale * 1.35,
      };
    };

    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Arena obstacles (blocks)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    for (const b of state.layout.blocks) {
      if (!b.collidable || b.w > 40 || b.d > 40) continue;
      const pt = toRadar(b.x, b.z);
      const sz = Math.max(3, Math.min(b.w, b.d) * scale);
      ctx.fillRect(pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz);
    }

    // Pickups
    for (const pk of state.pickups) {
      if (!pk.active) continue;
      const pt = toRadar(pk.x, pk.z);
      ctx.fillStyle = pk.type === 'medkit' ? '#22c55e' : pk.type === 'shield' ? '#22d3ee' : pk.type === 'ammo' ? '#f59e0b' : '#e879f9';
      ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
    }

    // Enemies
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const pt = toRadar(e.pos.x, e.pos.z);
      ctx.fillStyle = e.type === 'juggernaut' ? '#ff8c24' : '#ff2e54';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, e.type === 'juggernaut' ? 4.2 : 2.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // FOV Cone
    ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, half * 0.8, -Math.PI * 0.5 - 0.52, -Math.PI * 0.5 + 0.52);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Player center chevron
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.moveTo(half, half - 5);
    ctx.lineTo(half + 4, half + 4);
    ctx.lineTo(half - 4, half + 4);
    ctx.closePath();
    ctx.fill();
  }

  _updateEnemyHealthBars(state, vp, width, height) {
    let html = '';
    for (const e of state.enemies) {
      if (!e.alive) continue;
      // Show bar when damaged or juggernaut
      if (e.hp >= e.maxHp && e.type !== 'juggernaut') continue;

      const wx = e.pos.x;
      const wy = e.pos.y + e.height + 0.42;
      const wz = e.pos.z;

      const cx = vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12];
      const cy = vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13];
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];

      if (cw <= 0.1) continue;
      const ndcX = cx / cw;
      const ndcY = cy / cw;
      if (ndcX < -0.95 || ndcX > 0.95 || ndcY < -0.95 || ndcY > 0.95) continue;

      const dist = Math.hypot(wx - state.player.pos.x, wz - state.player.pos.z);
      if (dist > 44) continue;

      const sx = (ndcX * 0.5 + 0.5) * width;
      const sy = (-ndcY * 0.5 + 0.5) * height;
      const pct = clamp((e.hp / e.maxHp) * 100, 0, 100);
      const barW = e.type === 'juggernaut' ? 66 : 44;

      html += `<div class="enemy-hp" style="left:${sx.toFixed(1)}px;top:${sy.toFixed(1)}px;width:${barW}px">
        ${e.type === 'juggernaut' ? `<div class="enemy-hp-tag">JUGGERNAUT</div>` : ''}
        <div class="enemy-hp-track"><div class="enemy-hp-fill" style="width:${pct.toFixed(1)}%"></div></div>
      </div>`;
    }
    this.el.enemyBarsLayer.innerHTML = html;
  }
}
