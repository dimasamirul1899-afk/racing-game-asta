// Asta Circuit Rush — synthesised sound.
// No audio files: every sound is built with the Web Audio API, so the game
// ships zero assets and still has an engine note, skid, countdown beeps and
// a finish fanfare. The context starts on the first user gesture.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.skidGain = null;
    this.skidSource = null;
  }

  // Must be called from a user gesture at least once.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this._buildEngineLoop();
    this._buildSkidLoop();
  }

  _buildEngineLoop() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc
      .connect(this.engineFilter)
      .connect(this.engineGain)
      .connect(ctx.destination);
    this.engineOsc.start();
  }

  _buildSkidLoop() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 1;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.skidSource = ctx.createBufferSource();
    this.skidSource.buffer = buffer;
    this.skidSource.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.8;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSource.connect(filter).connect(this.skidGain).connect(ctx.destination);
    this.skidSource.start();
  }

  // Called every frame while racing: speed 0..1, skid 0..1.
  update(speedNorm, skid, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 55 + speedNorm * 165;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(400 + speedNorm * 1400, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + speedNorm * 0.05 : 0, t, 0.1);
    this.skidGain.gain.setTargetAtTime(skid * 0.06, t, 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, t, 0.05);
    }
    return this.muted;
  }

  beep(freq, dur, when = 0, vol = 0.12) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  countdownTick(final) {
    this.beep(final ? 880 : 440, final ? 0.5 : 0.18);
  }

  // Little rising arpeggio when the player takes the chequered flag.
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.28, i * 0.13, 0.14));
  }

  // Short thud when two cars touch.
  thud() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);
  }
}
