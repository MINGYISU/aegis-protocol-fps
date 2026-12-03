/**
 * Procedural Web Audio synthesizer for crisp FPS sound design.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.volume = 0.65;
    this.muted = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 1s white noise buffer
    const sampleRate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, sampleRate, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < sampleRate; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  _ready() {
    if (!this.ctx || !this.masterGain || this.muted || this.volume <= 0.001) return false;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return true;
  }

  _noise(duration, filterFreq, filterType = 'bandpass', q = 1.2, gainVal = 0.3, delay = 0) {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  _tone(type, startFreq, endFreq, duration, gainVal = 0.25, delay = 0) {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  playShot(weaponId) {
    if (!this._ready()) return;
    if (weaponId === 'rifle') {
      this._tone('sawtooth', 240, 62, 0.085, 0.24);
      this._tone('triangle', 120, 45, 0.09, 0.22);
      this._noise(0.09, 1850, 'bandpass', 0.9, 0.28);
      this._noise(0.04, 4200, 'highpass', 1.0, 0.14);
    } else if (weaponId === 'shotgun') {
      this._tone('sawtooth', 165, 34, 0.22, 0.42);
      this._tone('sine', 110, 28, 0.24, 0.45);
      this._noise(0.22, 920, 'lowpass', 0.7, 0.5);
      this._noise(0.14, 2400, 'bandpass', 0.8, 0.28);
      // Crisp pump click
      this._noise(0.045, 3200, 'bandpass', 3.0, 0.14, 0.26);
    } else if (weaponId === 'railgun') {
      this._tone('sawtooth', 1480, 140, 0.28, 0.34);
      this._tone('sine', 620, 52, 0.34, 0.38);
      this._noise(0.18, 3600, 'highpass', 1.2, 0.3);
      this._tone('square', 2200, 880, 0.12, 0.12);
    }
  }

  playEmpty() {
    if (!this._ready()) return;
    this._tone('square', 780, 520, 0.035, 0.1);
  }

  playReload(stage = 'start') {
    if (!this._ready()) return;
    if (stage === 'start') {
      this._noise(0.04, 2800, 'bandpass', 3.5, 0.16);
      this._tone('triangle', 520, 290, 0.05, 0.12);
    } else {
      this._tone('triangle', 420, 860, 0.06, 0.16);
      this._noise(0.05, 3800, 'bandpass', 2.8, 0.18, 0.05);
    }
  }

  playHitmarker(isHeadshot = false, isKill = false) {
    if (!this._ready()) return;
    if (isHeadshot) {
      this._tone('sine', 2100, 2600, 0.075, 0.24);
      this._tone('triangle', 3150, 3400, 0.09, 0.16, 0.02);
    } else {
      this._tone('triangle', 1450, 980, 0.045, 0.16);
    }
    if (isKill) {
      this._tone('sine', 340, 110, 0.14, 0.24, 0.03);
    }
  }

  playDash() {
    if (!this._ready()) return;
    this._noise(0.18, 1200, 'bandpass', 0.8, 0.22);
    this._tone('sine', 280, 620, 0.14, 0.14);
  }

  playJump() {
    if (!this._ready()) return;
    this._tone('sine', 160, 310, 0.08, 0.11);
  }

  playEnemyFire(heavy = false) {
    if (!this._ready()) return;
    if (heavy) {
      this._tone('sawtooth', 320, 95, 0.16, 0.18);
      this._noise(0.12, 850, 'bandpass', 1.4, 0.12);
    } else {
      this._tone('sawtooth', 760, 260, 0.09, 0.1);
    }
  }

  playPlayerHit(shieldActive = false) {
    if (!this._ready()) return;
    if (shieldActive) {
      this._tone('sine', 1100, 420, 0.11, 0.22);
      this._noise(0.08, 3200, 'highpass', 1.5, 0.15);
    } else {
      this._tone('sawtooth', 140, 55, 0.16, 0.3);
      this._noise(0.12, 650, 'lowpass', 1.0, 0.25);
    }
  }

  playExplosion() {
    if (!this._ready()) return;
    this._tone('sine', 120, 26, 0.42, 0.42);
    this._noise(0.38, 480, 'lowpass', 0.6, 0.44);
  }

  playPickup() {
    if (!this._ready()) return;
    this._tone('sine', 587, 880, 0.09, 0.16);
    this._tone('sine', 880, 1175, 0.12, 0.16, 0.07);
  }

  playWaveStart() {
    if (!this._ready()) return;
    this._tone('triangle', 220, 330, 0.18, 0.16);
    this._tone('triangle', 330, 440, 0.22, 0.16, 0.14);
    this._tone('sine', 660, 660, 0.3, 0.14, 0.28);
  }
}
