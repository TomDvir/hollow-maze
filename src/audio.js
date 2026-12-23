// Every sound is synthesised live, so there are no audio files.
import { HORRORS, breath } from './creepy.js';

export class Sound {
  start() {
    if (this.ctx) return this.ctx.resume();
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Low dungeon drone.
    for (const f of [41, 43.5, 62]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f;
      g.gain.value = 0.045;
      o.connect(g).connect(this.master);
      o.start();
    }

    // The hunter's voice, placed in 3D so you can hear where it is.
    this.voice = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'exponential', refDistance: 2, rolloffFactor: 1.3 });
    this.voice.connect(this.master);
    const growl = ctx.createOscillator(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    const wobble = ctx.createOscillator(), depth = ctx.createGain();
    growl.type = 'sawtooth';
    growl.frequency.value = 52;
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    wobble.frequency.value = 13;
    depth.gain.value = 0.25;
    gain.gain.value = 0.35;
    wobble.connect(depth).connect(gain.gain);
    growl.connect(filter).connect(gain).connect(this.voice);
    growl.start();
    wobble.start();
    // Stone-corridor echo.
    const echo = ctx.createConvolver(), tail = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = tail.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    }
    echo.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    echo.connect(wet).connect(this.master);
    this.voice.connect(echo);

    // Where the random horrors come from: a new spot in the dark each time.
    this.far = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 6, rolloffFactor: 0.6 });
    this.far.connect(this.master);
    this.far.connect(echo);

    this.beat = 0;
    this.drip = 2;
    this.horrorIn = 6;
    this.breathIn = 0;
    this.lastHorror = -1;
  }

  burst({ freq, type = 'lowpass', q = 1, gain, time, to = this.master }) {
    if (!this.ctx) return;
    const ctx = this.ctx, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + time);
    src.connect(f).connect(g).connect(to);
    src.start(0, Math.random());
    src.stop(ctx.currentTime + time);
  }

  tone(from, to, time, gain, type = 'sine', delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + time);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + time);
  }

  footstep(running) { this.burst({ freq: 500, gain: running ? 0.5 : 0.2, time: 0.12 }); }
  monsterStep() { this.burst({ freq: 160, gain: 2.2, time: 0.25, to: this.voice }); }
  click() { this.burst({ freq: 3000, type: 'bandpass', q: 4, gain: 0.4, time: 0.04 }); }
  key() { [880, 1318, 1760].forEach((f, i) => this.tone(f, f, 0.6, 0.12, 'triangle', i * 0.1)); }
  locked() { this.tone(110, 80, 0.3, 0.3, 'square'); }
  win() { [262, 330, 392, 523].forEach((f, i) => this.tone(f, f, 1.4, 0.18, 'triangle', i * 0.18)); }
  scream() {
    for (const f of [620, 655, 930]) this.tone(f, f * 0.35, 1.3, 0.22, 'sawtooth');
    this.burst({ freq: 1800, type: 'bandpass', q: 0.7, gain: 0.9, time: 1.2 });
  }
  sting() { for (const f of [196, 208, 415]) this.tone(f, f * 0.9, 1.6, 0.12, 'sawtooth'); }

  horror(position) {
    let i;
    do i = Math.floor(Math.random() * HORRORS.length);
    while (i === this.lastHorror);
    this.lastHorror = i;
    const angle = Math.random() * Math.PI * 2, away = 5 + Math.random() * 7;
    this.far.positionX.value = position.x + Math.cos(angle) * away;
    this.far.positionY.value = 1.5;
    this.far.positionZ.value = position.z + Math.sin(angle) * away;
    HORRORS[i](this.ctx, this.far, this.noise, this.ctx.currentTime + 0.05);
  }

  update(dt, camera, position, direction, monster, dist) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = position.x; l.positionY.value = position.y; l.positionZ.value = position.z;
      l.forwardX.value = direction.x; l.forwardY.value = direction.y; l.forwardZ.value = direction.z;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      l.setPosition(position.x, position.y, position.z);
      l.setOrientation(direction.x, direction.y, direction.z, 0, 1, 0);
    }
    this.voice.positionX.value = monster.x;
    this.voice.positionY.value = 1.8;
    this.voice.positionZ.value = monster.z;

    // Heartbeat speeds up as it gets closer.
    const fear = Math.max(0, 1 - dist / 14);
    this.beat -= dt;
    if (fear > 0 && this.beat <= 0) {
      this.tone(70, 40, 0.14, 0.5 * fear);
      this.tone(60, 35, 0.14, 0.35 * fear, 'sine', 0.17);
      this.beat = 1.25 - fear * 0.85;
    }
    this.horrorIn -= dt;
    if (this.horrorIn <= 0) {
      this.horror(position);
      this.horrorIn = 6 + Math.random() * 9;
    }
    // Close by, you hear it breathing.
    this.breathIn -= dt;
    if (dist < 9 && this.breathIn <= 0) {
      breath(this.ctx, this.voice, this.noise, this.ctx.currentTime);
      this.breathIn = 2.4;
    }
    this.drip -= dt;
    if (this.drip <= 0) {
      this.tone(1400 + Math.random() * 600, 500, 0.12, 0.04);
      this.drip = 1.5 + Math.random() * 5;
    }
  }

  setActive(on) { if (this.ctx) on ? this.ctx.resume() : this.ctx.suspend(); }
}
