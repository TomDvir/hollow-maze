// All textures are painted in code, so there are no image files to download.
import * as THREE from 'three';

const SIZE = 512;

// Tileable value noise.
function makeNoise(seed) {
  const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const value = (u, v, f) => {
    const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y);
    const tx = x - xi, ty = y - yi;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (i, j) => hash((i + f) % f, (j + f) % f);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return a + (b - a) * sy;
  };
  return (u, v, base = 4, octaves = 5) => {
    let sum = 0, amp = 0.5;
    for (let o = 0; o < octaves; o++) {
      sum += value(u, v, base << o) * amp;
      amp *= 0.5;
    }
    return sum;
  };
}

function toTexture(data, srgb) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  c.getContext('2d').putImageData(new ImageData(data, SIZE, SIZE), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// sample(u, v) returns { h: height 0..1, rgb: [r,g,b], rough: 0..1 }
function build(sample, bump) {
  const height = new Float32Array(SIZE * SIZE);
  const col = new Uint8ClampedArray(SIZE * SIZE * 4);
  const rough = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x, s = sample(x / SIZE, y / SIZE);
      height[i] = s.h;
      col.set([s.rgb[0], s.rgb[1], s.rgb[2], 255], i * 4);
      const r = s.rough * 255;
      rough.set([r, r, r, 255], i * 4);
    }
  }
  const nrm = new Uint8ClampedArray(SIZE * SIZE * 4);
  const h = (x, y) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (h(x - 1, y) - h(x + 1, y)) * bump;
      const dy = (h(x, y + 1) - h(x, y - 1)) * bump;
      const l = Math.hypot(dx, dy, 1);
      nrm.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * SIZE + x) * 4);
    }
  }
  return { map: toTexture(col, true), normalMap: toTexture(nrm), roughnessMap: toTexture(rough) };
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v) => Math.min(1, Math.max(0, v));

export function wallTextures() {
  const n = makeNoise(1), grime = makeNoise(2);
  return build((u, v) => {
    const rows = 6, row = Math.floor(v * rows);
    const shift = (row % 2) * 0.17 + n(row / rows, 0.3, 4, 1) * 0.2;
    const bx = (u + shift) * 3, by = v * rows;
    const warp = (n(u, v, 16, 3) - 0.5) * 0.12;
    const edge = Math.min(
      Math.min(bx % 1, 1 - (bx % 1)) / 3,
      Math.min(by % 1, 1 - (by % 1)) / rows,
    ) + warp * 0.08;
    const stone = clamp((edge - 0.006) * 60);
    const grain = n(u, v, 8, 6);
    const tone = n((Math.floor(bx) % 3) / 3 + 0.05, row / rows + 0.05, 8, 1);
    let rgb = mix([38, 34, 30], mix([74, 68, 60], [128, 117, 100], tone), stone);
    rgb = rgb.map((c) => c * (0.6 + grain * 0.8));
    const moss = clamp((grime(u, v, 5, 5) - 0.5) * 4) * clamp(v * 1.6 - 0.4);
    rgb = mix(rgb, [38, 52, 26], moss * 0.8);
    const drip = clamp((grime(u, v * 0.08, 32, 2) - 0.55) * 5) * clamp(1 - v * 1.3);
    rgb = mix(rgb, [20, 16, 12], drip * 0.7);
    return {
      h: stone * (0.7 + grain * 0.5) + grain * 0.25,
      rgb,
      rough: clamp(0.95 - drip * 0.5),
    };
  }, 5);
}

export function floorTextures() {
  const n = makeNoise(3), wet = makeNoise(4);
  return build((u, v) => {
    const grain = n(u, v, 8, 6);
    const crack = clamp(1 - Math.abs(n(u, v, 4, 5) - 0.5) * 60);
    const puddle = clamp((wet(u, v, 3, 4) - 0.52) * 8);
    let rgb = mix([48, 42, 36], [96, 86, 72], grain);
    rgb = mix(rgb, [12, 10, 8], crack);
    rgb = mix(rgb, [16, 17, 18], puddle * 0.7);
    return {
      h: (grain * 0.8 - crack * 0.5) * (1 - puddle),
      rgb,
      rough: clamp(0.92 - puddle * 0.8),
    };
  }, 4);
}

export function ceilingTextures() {
  const n = makeNoise(5);
  return build((u, v) => {
    const grain = n(u, v, 8, 6), stain = clamp((n(u, v, 3, 5) - 0.5) * 4);
    const rgb = mix(mix([46, 43, 40], [82, 77, 70], grain), [34, 24, 14], stain);
    return { h: grain, rgb, rough: 0.95 };
  }, 4);
}

export function fleshTextures() {
  const n = makeNoise(6);
  return build((u, v) => {
    const blotch = clamp((n(u, v, 4, 5) - 0.45) * 4), grain = n(u, v, 16, 4);
    const vein = clamp(1 - Math.abs(n(u, v, 6, 4) - 0.5) * 30);
    let rgb = mix([98, 90, 80], [52, 34, 32], blotch);
    rgb = mix(rgb, [30, 22, 34], vein * 0.8).map((c) => c * (0.6 + grain * 0.8));
    return { h: grain + vein * 0.4, rgb, rough: clamp(0.65 - blotch * 0.4) };
  }, 4);
}

// The uneven hot spot and rings of a real torch beam.
export function beamCookie() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, v] of [[0, 255], [0.22, 240], [0.3, 150], [0.55, 115], [0.68, 165], [0.74, 80], [1, 0]]) {
    grad.addColorStop(at, `rgb(${v},${v},${Math.round(v * 0.92)})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
