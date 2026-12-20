// Synthesised WebAudio: twin radial engines, slipstream wind, ring
// chimes, crate thud, stall warble and a small success figure.
// No audio files, nothing loads over the network.
export class RescueAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);

    // Engines: two detuned saws through a low-pass, pitch follows throttle.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
    this.oscA.frequency.value = 55; this.oscB.frequency.value = 57.5;
    const gB = ctx.createGain(); gB.gain.value = 0.5;
    this.oscA.connect(this.engineFilter);
    this.oscB.connect(gB).connect(this.engineFilter);
    this.oscA.start(); this.oscB.start();

    // Prop beat: amplitude wobble at blade-pass rate.
    this.beat = ctx.createOscillator(); this.beat.type = 'sine';
    this.beat.frequency.value = 24;
    this.beatGain = ctx.createGain(); this.beatGain.gain.value = 0.0;
    this.beat.connect(this.beatGain).connect(this.engineGain.gain);
    this.beat.start();

    // Wind: filtered noise, level follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;      // soften into a rumble
      data[i] = last * 1.8;
    }
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = buffer; this.windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 640; this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.0;
    this.windSource.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.windSource.start();
  }

  setFlight(throttle, speed, stalled) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 48 + throttle * 74;
    this.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.oscB.frequency.setTargetAtTime(rpm * 1.045, t, 0.08);
    this.beat.frequency.setTargetAtTime(rpm * 0.5, t, 0.1);
    this.beatGain.gain.setTargetAtTime(0.028 + throttle * 0.03, t, 0.1);
    this.engineFilter.frequency.setTargetAtTime(300 + throttle * 750, t, 0.1);
    this.engineGain.gain.setTargetAtTime(0.05 + throttle * 0.13, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.16, speed / 620), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 7, t, 0.15);
    if (stalled) this.warble();
  }

  tone(freq, dur, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  ringChime(combo) {
    const base = 660 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0.34, 'sine', 0.18);
    this.tone(base * 1.5, 0.42, 'sine', 0.12, 0.07);
  }
  dropWhistle() { this.tone(1500, 0.8, 'sine', 0.05, 0, 420); }
  crateThud(good) {
    this.tone(72, 0.28, 'sine', 0.3, 0, 44);
    if (good) { this.tone(880, 0.3, 'triangle', 0.16, 0.1); this.tone(1318, 0.45, 'triangle', 0.14, 0.22); }
  }
  touchdown(smooth) {
    this.tone(58, 0.4, 'sine', smooth ? 0.2 : 0.42, 0, 38);
    if (smooth) this.successFigure();
  }
  crash() {
    this.tone(120, 0.9, 'sawtooth', 0.3, 0, 30);
    this.tone(64, 1.1, 'sine', 0.42, 0, 28);
  }
  successFigure() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.15, i * 0.13));
  }
  warble() {
    const now = performance.now();
    if (this._lastWarble && now - this._lastWarble < 620) return;
    this._lastWarble = now;
    this.tone(980, 0.16, 'square', 0.045);
    this.tone(760, 0.16, 'square', 0.045, 0.18);
  }
  click() { this.tone(840, 0.07, 'triangle', 0.1); }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }
}
