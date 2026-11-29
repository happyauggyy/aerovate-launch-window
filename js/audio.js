/*
 * audio.js — every sound is generated in code with the Web Audio API,
 * so the game ships with no audio files to credit or download.
 */

const Sound = {
  ctx: null,
  muted: false,
  engineGain: null,

  /* Browsers only allow sound after the player clicks or presses a key. */
  init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return; // very old browser: play silently
    this.ctx = new AudioCtx();

    // Engine rumble = two seconds of random noise, looped, through a low-pass filter.
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 400;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    noise.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
    noise.start();
  },

  /* Engine volume follows the throttle (0..1). */
  setEngine(level) {
    if (!this.ctx) return;
    const target = this.muted ? 0 : level * 0.25;
    this.engineGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.1);
  },

  /* A short beep: frequency in Hz, length in seconds. */
  beep(freq, length, type = "square", volume = 0.15) {
    if (!this.ctx || this.muted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + length);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + length);
  },

  hit()      { this.beep(110, 0.35, "sawtooth", 0.25); },
  warning()  { this.beep(880, 0.08); },
  countdown(){ this.beep(660, 0.15, "sine", 0.2); },
  success()  { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.beep(f, 0.3, "triangle", 0.2), i * 140)); },
  fail()     { [392, 330, 262].forEach((f, i) => setTimeout(() => this.beep(f, 0.35, "triangle", 0.2), i * 180)); },

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.setEngine(0);
    return this.muted;
  },
};
