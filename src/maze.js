// Pure maze logic: no graphics here, so it can be tested with plain node.

export const TILE = 2.2;   // metres per grid square
export const HEIGHT = 3.0; // wall height in metres

// 1 = wall, 0 = floor. Size is (2*cells+1) squared.
export function generateMaze(cells = 10, braid = 0.55, rand = Math.random) {
  const n = cells * 2 + 1;
  const g = Array.from({ length: n }, () => new Array(n).fill(1));
  const stack = [[1, 1]];
  g[1][1] = 0;
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length) {
    const [x, z] = stack[stack.length - 1];
    const open = dirs.filter(([dx, dz]) => g[z + dz]?.[x + dx] === 1);
    if (!open.length) { stack.pop(); continue; }
    const [dx, dz] = open[Math.floor(rand() * open.length)];
    g[z + dz / 2][x + dx / 2] = 0;
    g[z + dz][x + dx] = 0;
    stack.push([x + dx, z + dz]);
  }
  // Open up most dead ends so there are loops to escape the hunter through.
  for (let z = 1; z < n; z += 2) {
    for (let x = 1; x < n; x += 2) {
      const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const walls = sides.filter(([dx, dz]) => g[z + dz][x + dx] === 1);
      if (walls.length !== 3 || rand() > braid) continue;
      const inner = walls.filter(([dx, dz]) => g[z + dz * 2]?.[x + dx * 2] === 0);
      if (!inner.length) continue;
      const [dx, dz] = inner[Math.floor(rand() * inner.length)];
      g[z + dz][x + dx] = 0;
    }
  }
  return g;
}

export const isWall = (g, x, z) => g[z]?.[x] !== 0;
export const toTile = (v) => Math.floor(v / TILE);
export const centre = (t) => (t + 0.5) * TILE;

// Breadth-first distances from one tile to every reachable floor tile.
export function distances(g, sx, sz) {
  const d = g.map((row) => row.map(() => -1));
  if (isWall(g, sx, sz)) return d;
  d[sz][sx] = 0;
  const q = [[sx, sz]];
  for (let i = 0; i < q.length; i++) {
    const [x, z] = q[i];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (!isWall(g, nx, nz) && d[nz][nx] < 0) {
        d[nz][nx] = d[z][x] + 1;
        q.push([nx, nz]);
      }
    }
  }
  return d;
}

// List of tiles from start (not included) to goal (included).
export function findPath(g, sx, sz, gx, gz) {
  const d = distances(g, gx, gz);
  if (d[sz]?.[sx] === undefined || d[sz][sx] < 0) return [];
  const path = [];
  let x = sx, z = sz;
  while (d[z][x] > 0) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (d[z + dz]?.[x + dx] === d[z][x] - 1) { x += dx; z += dz; break; }
    }
    path.push([x, z]);
  }
  return path;
}

// Is there a clear straight line between two world points?
export function lineOfSight(g, ax, az, bx, bz) {
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isWall(g, toTile(ax + (bx - ax) * t), toTile(az + (bz - az) * t))) return false;
  }
  return true;
}

// Push a circle (the player) out of any wall it overlaps.
export function collide(g, x, z, r) {
  // Already deep inside a wall (walked through it in real life): go to the nearest floor.
  if (isWall(g, toTile(x), toTile(z))) {
    let best = null;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = toTile(x) + dx, tz = toTile(z) + dz;
        if (isWall(g, tx, tz)) continue;
        const px = Math.min(Math.max(x, tx * TILE + r), (tx + 1) * TILE - r);
        const pz = Math.min(Math.max(z, tz * TILE + r), (tz + 1) * TILE - r);
        const d = Math.hypot(px - x, pz - z);
        if (!best || d < best.d) best = { x: px, z: pz, d };
      }
    }
    if (best) return { x: best.x, z: best.z };
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let tz = toTile(z - r); tz <= toTile(z + r); tz++) {
      for (let tx = toTile(x - r); tx <= toTile(x + r); tx++) {
        if (!isWall(g, tx, tz)) continue;
        const cx = Math.min(Math.max(x, tx * TILE), (tx + 1) * TILE);
        const cz = Math.min(Math.max(z, tz * TILE), (tz + 1) * TILE);
        const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
        if (d > 0 && d < r) { x = cx + (dx / d) * r; z = cz + (dz / d) * r; }
      }
    }
  }
  return { x, z };
}
