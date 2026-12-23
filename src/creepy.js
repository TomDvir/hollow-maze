// The random horrors you hear out in the dark.
// Each one plays into `out` starting at time t, and works in any AudioContext.

const rand = (a, b) => a + Math.random() * (b - a);

// Volume envelope: fade in, then die away.
function envelope(ctx, out, t, peak, attack, length) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  g.connect(out);
  return g;
}

function oscillator(ctx, type, freq, t, length, to) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.connect(to);
  o.start(t);
  o.stop(t + length);
  return o;
}

function filtered(ctx, type, freq, q, to) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.connect(to);
  return f;
}

function hiss(ctx, noise, t, length, to) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  s.connect(to);
  s.start(t, Math.random());
  s.stop(t + length);
}

// Wobbles a setting up and down.
function wobble(ctx, param, speed, amount, t, length) {
  const depth = ctx.createGain();
  depth.gain.value = amount;
  depth.connect(param);
  oscillator(ctx, 'sine', speed, t, length, depth);
}

export function whispers(ctx, out, noise, t) {
  let at = t;
  for (let i = 0; i < 11; i++) {
    const length = rand(0.09, 0.28);
    const g = envelope(ctx, out, at, rand(0.8, 1.6), length * 0.4, length);
    const f = filtered(ctx, 'bandpass', rand(1400, 3800), 7, g);
    f.frequency.exponentialRampToValueAtTime(rand(900, 3000), at + length);
    hiss(ctx, noise, at, length, f);
    at += length * rand(0.7, 1.3);
  }
}

export function farScream(ctx, out, noise, t) {
  const g = envelope(ctx, out, t, 0.22, 0.25, 2.2);
  const f = filtered(ctx, 'bandpass', 1100, 2, g);
  for (const base of [520, 533]) {
    const o = oscillator(ctx, 'sawtooth', base, t, 2.2, f);
    o.frequency.exponentialRampToValueAtTime(base * 1.7, t + 0.5);
    o.frequency.exponentialRampToValueAtTime(base * 0.6, t + 2.2);
    wobble(ctx, o.frequency, rand(7, 10), 28, t, 2.2);
  }
}

export function moan(ctx, out, noise, t) {
  const g = envelope(ctx, out, t, 0.35, 1.1, 3.4);
  const f = filtered(ctx, 'lowpass', 420, 9, g);
  wobble(ctx, f.frequency, 0.7, 180, t, 3.4);
  for (const base of [78, 82.5]) {
    const o = oscillator(ctx, 'sawtooth', base, t, 3.4, f);
    o.frequency.linearRampToValueAtTime(base * 0.75, t + 3.4);
  }
}

export function scrape(ctx, out, noise, t) {
  const g = envelope(ctx, out, t, 2.4, 0.3, 1.8);
  const f = filtered(ctx, 'bandpass', 2300, 18, g);
  f.frequency.linearRampToValueAtTime(3400, t + 1.8);
  wobble(ctx, f.frequency, 23, 500, t, 1.8);
  hiss(ctx, noise, t, 1.8, f);
}

export function knocks(ctx, out, noise, t) {
  for (const delay of [0, 0.55, 1.1]) {
    const at = t + delay;
    const o = oscillator(ctx, 'sine', 130, at, 0.35, envelope(ctx, out, at, 0.8, 0.005, 0.35));
    o.frequency.exponentialRampToValueAtTime(48, at + 0.3);
    hiss(ctx, noise, at, 0.08, filtered(ctx, 'lowpass', 700, 1, envelope(ctx, out, at, 0.5, 0.004, 0.08)));
  }
}

export function creak(ctx, out, noise, t) {
  const g = envelope(ctx, out, t, 1.2, 0.2, 2);
  const f = filtered(ctx, 'bandpass', 900, 6, g);
  const o = oscillator(ctx, 'sawtooth', 38, t, 2, f);
  for (let i = 1; i <= 8; i++) o.frequency.linearRampToValueAtTime(rand(25, 75), t + i * 0.25);
}

export function chains(ctx, out, noise, t) {
  for (let i = 0; i < 16; i++) {
    const at = t + i * 0.08 + rand(0, 0.07);
    const g = envelope(ctx, out, at, rand(0.04, 0.14), 0.004, 0.18);
    const base = rand(1800, 3200);
    for (const k of [1, 1.47, 2.09]) oscillator(ctx, 'triangle', base * k, at, 0.18, g);
  }
}

// A slow music-box tune, slightly out of tune.
export function musicBox(ctx, out, noise, t) {
  [659, 784, 740, 622, 659, 494].forEach((freq, i) => {
    const at = t + i * 0.55 + rand(0, 0.05);
    const g = envelope(ctx, out, at, 0.14, 0.005, 1.4);
    oscillator(ctx, 'sine', freq * rand(0.985, 1.01), at, 1.4, g);
    oscillator(ctx, 'sine', freq * 3.01, at, 0.4, envelope(ctx, out, at, 0.03, 0.003, 0.4));
  });
}

export function breath(ctx, out, noise, t) {
  for (const [delay, freq, peak] of [[0, 800, 0.5], [1.1, 480, 0.8]]) {
    const at = t + delay;
    const g = envelope(ctx, out, at, peak, 0.4, 0.95);
    hiss(ctx, noise, at, 0.95, filtered(ctx, 'bandpass', freq, 3, g));
  }
}

export const HORRORS = [whispers, farScream, moan, scrape, knocks, creak, chains, musicBox];
