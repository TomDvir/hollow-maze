// The thing that hunts you: its body and its brain.
import * as THREE from 'three';
import { TILE, toTile, centre, isWall, findPath, distances, lineOfSight } from './maze.js';

import { fleshTextures } from './textures.js';
import { bake } from './bake.js';

const UP = new THREE.Vector3(0, 1, 0);
const flesh = new THREE.MeshStandardMaterial({ ...fleshTextures() });
const dark = new THREE.MeshStandardMaterial({ color: 0x0c0505, roughness: 0.3 });
const bone = new THREE.MeshStandardMaterial({ color: 0xbfae88, roughness: 0.4 });
const eye = new THREE.MeshBasicMaterial({ color: 0xffd9c0 });

// Knobbly tapered limb hanging from the origin to `end`.
function limb(end, r1, r2) {
  const v = new THREE.Vector3(...end);
  const len = v.length();
  const geo = new THREE.CylinderGeometry(r2, r1, len, 9, 8);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = 1 + 0.25 * Math.sin(y * 31 + p.getX(i) * 90) + (Math.abs(y) > len * 0.45 ? 0.45 : 0);
    p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, flesh);
  m.position.copy(v).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, v.normalize());
  m.castShadow = true;
  return m;
}

function joint(parent, x, y, z) {
  const g = new THREE.Group();
  g.userData.joint = true;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function ball(parent, r, sx, sy, sz, x, y, z, mat = flesh) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

// The model faces +Z.
export function makeMonsterModel() {
  const root = new THREE.Group();
  const hips = joint(root, 0, 1.15, 0);
  ball(hips, 0.13, 1.2, 0.8, 0.8, 0, 0, 0);

  const legs = [-1, 1].map((s) => {
    const hip = joint(hips, s * 0.11, 0, 0);
    hip.add(limb([s * 0.04, -0.58, 0.08], 0.075, 0.04));
    const knee = joint(hip, s * 0.04, -0.58, 0.08);
    knee.add(limb([0, -0.55, -0.1], 0.045, 0.028));
    knee.add(limb([0, -0.0, 0], 0.04, 0.04));
    ball(knee, 0.06, 0.9, 0.45, 2, 0, -0.55, -0.02);
    return { hip, knee };
  });

  const spine = joint(hips, 0, 0, 0);
  spine.rotation.x = 0.35;
  spine.add(limb([0, 0.75, 0], 0.07, 0.11));
  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.15 - Math.abs(i - 3) * 0.012, 0.017, 6, 24, Math.PI * 1.7), flesh);
    rib.position.set(0, 0.34 + i * 0.075, 0.02);
    rib.rotation.set(Math.PI / 2, 0, Math.PI * 0.65);
    rib.scale.y = 0.75;
    rib.castShadow = true;
    spine.add(rib);
    ball(spine, 0.035, 1, 1, 1.3, 0, 0.3 + i * 0.09, -0.11);
  }

  const arms = [-1, 1].map((s) => {
    const shoulder = joint(spine, s * 0.22, 0.73, 0);
    ball(shoulder, 0.07, 1, 1, 1, 0, 0, 0);
    shoulder.add(limb([s * 0.1, -0.55, -0.02], 0.055, 0.032));
    const elbow = joint(shoulder, s * 0.1, -0.55, -0.02);
    elbow.add(limb([0, -0.55, 0.14], 0.04, 0.022));
    const hand = joint(elbow, 0, -0.55, 0.14);
    for (let f = -1.5; f <= 1.5; f++) {
      hand.add(limb([f * 0.035, -0.23, 0.07 - Math.abs(f) * 0.02], 0.016, 0.004));
    }
    return { shoulder, elbow };
  });

  spine.add(limb([0, 0.93, 0.06], 0.06, 0.045));
  const head = joint(spine, 0, 0.98, 0.1);
  head.rotation.x = -0.3;
  ball(head, 0.14, 0.82, 1.15, 0.95, 0, 0.06, 0);
  for (const s of [-1, 1]) {
    ball(head, 0.038, 1, 1.2, 0.6, s * 0.048, 0.07, 0.117, dark);
    ball(head, 0.009, 1, 1, 1, s * 0.048, 0.068, 0.142, eye);
  }
  ball(head, 0.07, 0.85, 1.25, 0.5, 0, -0.085, 0.092, dark);
  const jaw = joint(head, 0, -0.1, 0.02);
  ball(jaw, 0.08, 0.85, 0.35, 1.1, 0, -0.075, 0.055);
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 0.012, len = 0.025 + (i % 3) * 0.012, z = 0.135 - Math.abs(i - 4) * 0.005;
    for (const [parent, y, flip] of [[head, -0.02, Math.PI], [jaw, -0.055, 0]]) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.0055, len, 5), bone);
      tooth.position.set(x, y + (flip ? -len / 2 : len / 2), z);
      tooth.rotation.x = flip;
      parent.add(tooth);
    }
  }
  bake(root);
  root.scale.setScalar(1.12);
  return { root, hips, spine, head, jaw, legs, arms };
}

export class Monster {
  constructor(scene, grid) {
    this.grid = grid;
    this.model = makeMonsterModel();
    scene.add(this.model.root);
    this.pos = this.model.root.position;
    this.floors = [];
    grid.forEach((row, z) => row.forEach((v, x) => v === 0 && this.floors.push([x, z])));
  }

  reset(playerX, playerZ) {
    const d = distances(this.grid, toTile(playerX), toTile(playerZ));
    const [x, z] = this.floors.reduce((a, b) => (d[b[1]][b[0]] > d[a[1]][a[0]] ? b : a));
    this.pos.set(centre(x), 0, centre(z));
    this.state = 'wander';
    this.path = [];
    this.phase = 0;
    this.lastSeen = null;
    this.time = 0;
    this.repath = 0;
    this.yaw = 0;
    this.grace = 25;
  }

  pathTo(wx, wz) {
    this.path = findPath(this.grid, toTile(this.pos.x), toTile(this.pos.z), toTile(wx), toTile(wz));
  }

  // player: { x, z, lightOn, noisy }. Returns what happened this frame.
  update(dt, player, lit, keysFound) {
    this.time += dt;
    this.grace -= dt;
    const dist = Math.hypot(player.x - this.pos.x, player.z - this.pos.z);
    const clear = dist < 20 && lineOfSight(this.grid, this.pos.x, this.pos.z, player.x, player.z);
    const sees = clear && dist < (player.lightOn ? 13 : 5);
    const hears = player.noisy && dist < 12;
    const events = {};

    if (this.grace <= 0 && (sees || hears || (clear && dist < 2.2))) {
      if (this.state !== 'hunt') events.spotted = true;
      this.state = 'hunt';
      this.lastSeen = { x: player.x, z: player.z };
      this.memory = 4;
    } else if (this.state === 'hunt') {
      this.memory -= dt;
      if (this.memory > 0) this.lastSeen = { x: player.x, z: player.z };
      else this.state = 'search';
    }

    this.repath -= dt;
    if (this.state === 'wander') {
      if (!this.path.length) {
        // Drift toward the player's part of the maze so it is never far for long.
        const near = this.floors.filter(([x, z]) => Math.hypot(centre(x) - player.x, centre(z) - player.z) < 14);
        const pool = near.length && Math.random() < 0.6 ? near : this.floors;
        const [x, z] = pool[Math.floor(Math.random() * pool.length)];
        this.pathTo(centre(x), centre(z));
      }
    } else if (this.repath <= 0) {
      this.pathTo(this.lastSeen.x, this.lastSeen.z);
      this.repath = 0.4;
    }

    let speed = { wander: 0.9, search: 1.5, hunt: 2.35 + keysFound * 0.15 }[this.state];
    if (lit) speed *= 0.6; // It hates the light.

    let target = null;
    if (this.state === 'hunt' && clear && dist < TILE) target = player;
    else if (this.path.length) target = { x: centre(this.path[0][0]), z: centre(this.path[0][1]) };

    let moved = 0;
    if (target && !(this.grace > 15)) {
      const dx = target.x - this.pos.x, dz = target.z - this.pos.z, l = Math.hypot(dx, dz);
      moved = Math.min(speed * dt, l);
      if (l > 0.001) {
        const nx = this.pos.x + (dx / l) * moved, nz = this.pos.z + (dz / l) * moved;
        if (!isWall(this.grid, toTile(nx), toTile(nz))) this.pos.set(nx, 0, nz);
        const want = Math.atan2(dx, dz);
        this.yaw += Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)) * Math.min(1, dt * 8);
      }
      if (l - moved < 0.08 && this.path.length) this.path.shift();
    } else if (this.state === 'search') {
      this.state = 'wander';
    }

    this.animate(moved, dist);
    events.dist = dist;
    events.clear = clear;
    events.caught = this.grace <= 0 && clear && dist < 0.85;
    const before = Math.floor(this.phase / Math.PI);
    this.phase += moved * 3.2;
    events.step = Math.floor(this.phase / Math.PI) !== before;
    return events;
  }

  animate(moved, dist) {
    const m = this.model, s = Math.sin(this.phase), t = this.time;
    m.root.rotation.y = this.yaw;
    const hunting = this.state === 'hunt';
    m.legs.forEach((leg, i) => {
      const k = i ? -s : s;
      leg.hip.rotation.x = k * 0.55;
      leg.knee.rotation.x = Math.max(0, -k) * 0.7;
    });
    m.arms.forEach((arm, i) => {
      const k = i ? s : -s;
      const reach = hunting && dist < 5 ? -1.2 : 0;
      arm.shoulder.rotation.x = k * 0.35 + reach - 0.3;
      arm.elbow.rotation.x = -0.25 - Math.abs(k) * 0.2;
    });
    m.hips.position.y = 1.15 + Math.abs(Math.cos(this.phase)) * 0.05;
    m.spine.rotation.x = (hunting ? 0.55 : 0.3) + Math.sin(t * 1.7) * 0.04;
    // Sudden head twitches.
    const twitch = Math.sin(t * 2.3) * Math.sin(t * 5.1) > 0.7 ? Math.sin(t * 60) * 0.3 : 0;
    m.head.rotation.z = Math.sin(t * 0.8) * 0.25 + twitch;
    m.jaw.rotation.x = hunting ? 0.35 + Math.sin(t * 17) * 0.1 : 0.08;
  }
}
