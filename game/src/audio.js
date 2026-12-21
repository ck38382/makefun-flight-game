// audio.js — engine hum and event chimes, synthesised with WebAudio so the
// game ships no sound files and loads nothing from the network.

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
  }

  /** Browsers only allow audio after a gesture; call from the first key/click. */
  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    // Propeller drone: two detuned saws through a low-pass, pitch follows throttle.
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 62;
    const sub = this.ctx.createOscillator();
    sub.type = 'triangle'; sub.frequency.value = 31;
    this.engineOsc.connect(filter); sub.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start(); sub.start();
    this.subOsc = sub;
    // Wind: looped filtered noise, loudness follows airspeed.
    const noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = this.ctx.createBufferSource();
    source.buffer = noise; source.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 900; band.Q.value = 0.6;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0;
    source.connect(band); band.connect(this.windGain); this.windGain.connect(this.ctx.destination);
    source.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      if (this.muted) this.ctx.suspend(); else this.ctx.resume();
    }
    return this.muted;
  }

  /** Continuous engine/wind levels from the flight state, eased to avoid clicks. */
  update(f, flying) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = flying && f.fuel > 0 ? 52 + f.throttle * 78 : 0;
    this.engineOsc.frequency.setTargetAtTime(Math.max(30, rpm), t, 0.12);
    this.subOsc.frequency.setTargetAtTime(Math.max(15, rpm / 2), t, 0.12);
    this.engineGain.gain.setTargetAtTime(flying && f.fuel > 0 ? 0.035 + f.throttle * 0.05 : 0, t, 0.15);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.05, f.speed / 2400) : 0, t, 0.2);
  }

  tone(freq, seconds, type = 'sine', gain = 0.12, when = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(amp); amp.connect(this.ctx.destination);
    osc.start(t); osc.stop(t + seconds + 0.02);
  }

  ringChime() { this.tone(880, 0.22); this.tone(1318, 0.34, 'sine', 0.12, 0.09); }
  landingThump() { this.tone(72, 0.3, 'triangle', 0.22); this.tone(523, 0.25, 'sine', 0.08, 0.12); }
  crashNoise() { this.tone(48, 0.8, 'sawtooth', 0.2); this.tone(96, 0.6, 'square', 0.1, 0.05); }
  fanfare() { [523, 659, 784, 1046].forEach((n, i) => this.tone(n, 0.4, 'triangle', 0.13, i * 0.13)); }
  stallHorn() { this.tone(392, 0.16, 'square', 0.045); }
  /** Soft radio click when a new objective takes over the marker. */
  objectiveClick() { this.tone(1568, 0.05, 'square', 0.03); this.tone(1046, 0.07, 'square', 0.03, 0.06); }
}
