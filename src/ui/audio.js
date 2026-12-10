/**
 * Procedural newsroom sound. No audio files: a low room hum, keyboard clicks,
 * teletype blips, cut whooshes and an on-air sting, all synthesised with the
 * Web Audio API. The context is created lazily after a user gesture.
 */
export class NewsroomAudio {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
    this.ambient = null;
    this.hum = null;
    this.started = false;
    this.tickerTimer = null;
    this.timers = new Set();
    this.noiseBuffer = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.55 : 0;
    this.master.connect(this.ctx.destination);
    this.startAmbience();
    return this.ctx;
  }

  startAmbience() {
    if (!this.ctx || this.started) return;
    this.started = true;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.08;
    bus.connect(this.master);
    this.ambient = bus;

    // Room hum: two detuned low sine waves.
    const humGain = ctx.createGain();
    humGain.gain.value = 0.18;
    humGain.connect(bus);
    for (const [freq, gain] of [[48, 0.6], [96, 0.25], [144.5, 0.08]]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g);
      g.connect(humGain);
      osc.start();
    }

    // Air / tape noise. One shared buffer serves ambience and every sweep.
    const noise = ctx.createBufferSource();
    noise.buffer = this.noise();
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 640;
    filter.Q.value = 0.7;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.028;
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(bus);
    noise.start();

    // Occasional teletype.
    const schedule = () => {
      if (!this.enabled) {
        this.later(schedule, 4000);
        return;
      }
      this.blip({ freq: 1300 + Math.random() * 500, duration: 0.03, gain: 0.016, type: 'square' });
      this.later(schedule, 1800 + Math.random() * 5200);
    };
    this.later(schedule, 1600);
  }

  noise() {
    if (this.noiseBuffer) return this.noiseBuffer;
    const ctx = this.ensure();
    if (!ctx) return null;
    const frames = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    return buffer;
  }

  later(fn, ms) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (this.master) {
      this.master.gain.setTargetAtTime(enabled ? 0.55 : 0, this.ctx.currentTime, 0.05);
    }
    return this.enabled;
  }

  toggle() {
    this.ensure();
    return this.setEnabled(!this.enabled);
  }

  blip({ freq = 880, duration = 0.06, gain = 0.05, type = 'sine', slide = 0 }) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(60, freq + slide), ctx.currentTime + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, ctx.currentTime);
    envelope.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(envelope);
    envelope.connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  }

  click() {
    this.blip({ freq: 720, duration: 0.035, gain: 0.03, type: 'square', slide: -180 });
  }

  type() {
    this.blip({ freq: 1500, duration: 0.02, gain: 0.018, type: 'square' });
  }

  alert() {
    this.blip({ freq: 980, duration: 0.09, gain: 0.06, type: 'triangle' });
    this.later(() => this.blip({ freq: 1320, duration: 0.11, gain: 0.055, type: 'triangle' }), 110);
  }

  sting() {
    const ctx = this.ensure();
    if (!ctx || !this.enabled) return;
    for (const [freq, delay] of [[174.6, 0], [261.6, 0.03], [349.2, 0.06]]) {
      this.later(() => this.blip({ freq, duration: 0.35, gain: 0.045, type: 'sine' }), delay * 1000);
    }
    this.noiseSweep({ duration: 0.3, gain: 0.035, from: 2400, to: 400 });
  }

  noiseSweep({ duration = 0.35, gain = 0.05, from = 3000, to = 300 } = {}) {
    const ctx = this.ensure();
    if (!ctx || !this.enabled) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noise();
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(from, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + duration);
    filter.Q.value = 1.2;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, ctx.currentTime);
    envelope.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(this.master);
    source.start();
    source.stop(ctx.currentTime + duration + 0.02);
  }

  cut() {
    this.noiseSweep({ duration: 0.22, gain: 0.05, from: 4200, to: 500 });
    this.blip({ freq: 320, duration: 0.1, gain: 0.03, type: 'triangle' });
  }

  onAir() {
    this.sting();
  }

  offAir() {
    this.blip({ freq: 260, duration: 0.2, gain: 0.05, type: 'sine', slide: -120 });
    this.noiseSweep({ duration: 0.2, gain: 0.03, from: 900, to: 200 });
  }

  alertBreaking() {
    this.alert();
  }

  dispatch() {
    this.blip({ freq: 620, duration: 0.08, gain: 0.04, type: 'square', slide: 180 });
  }

  verify() {
    this.blip({ freq: 1100, duration: 0.06, gain: 0.03, type: 'triangle' });
    this.later(() => this.blip({ freq: 1650, duration: 0.08, gain: 0.025, type: 'triangle' }), 90);
  }

  dispose() {
    this.enabled = false;
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    this.tickerTimer = null;
    this.noiseBuffer = null;
    this.ctx?.close?.();
    this.ctx = null;
    this.master = null;
    this.ambient = null;
    this.hum = null;
    this.started = false;
  }
}
