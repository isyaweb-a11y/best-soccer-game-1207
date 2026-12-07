// Volcano Cup — sound: every effect is synthesised with WebAudio, so the
// game ships no audio files and plays with no network request. Sounds are
// created lazily on the first user gesture; until then the game is silent.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.4;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.4;
  }

  _tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(dur, vol, filterFreq) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
  }

  // A soft thump when a foot meets the ball.
  kick(power) {
    this._tone(150, 0.09, 'sine', 0.25 + 0.45 * power, 60);
    this._noise(0.05, 0.12, 900);
  }

  // A short click for a pass.
  pass() {
    this._tone(420, 0.07, 'triangle', 0.2, 260);
  }

  // The referee's whistle: two quick blasts, or one long one at full time.
  whistle(long) {
    this._tone(2350, long ? 0.9 : 0.22, 'square', 0.12);
    if (!long) {
      window.setTimeout(() => this._tone(2350, 0.22, 'square', 0.12), 260);
    }
  }

  // The crowd roars when the ball crosses the line.
  cheer() {
    this._noise(1.6, 0.5, 700);
    this._tone(523, 0.5, 'sine', 0.08, 784);
    this._tone(659, 0.5, 'sine', 0.08, 988);
  }

  // A low horn for a goal, rising with the celebration.
  goalHorn() {
    this._tone(220, 0.7, 'sawtooth', 0.16, 440);
    this._tone(277, 0.7, 'sawtooth', 0.12, 554);
  }

  // A dull bounce when the ball hits the boards.
  bounce() {
    this._tone(120, 0.06, 'sine', 0.14, 70);
  }
}
