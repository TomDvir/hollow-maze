// Builds the visible dungeon from the grid.
import * as THREE from 'three';
import { TILE, HEIGHT, isWall, centre } from './maze.js';
import { wallTextures, floorTextures, ceilingTextures } from './textures.js';

export function buildWorld(scene, grid) {
  const n = grid.length;
  const size = n * TILE;
  const group = new THREE.Group();
  scene.add(group);

  // One quad for every wall face that touches floor.
  const face = new THREE.PlaneGeometry(TILE, HEIGHT);
  const uv = face.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * (HEIGHT / TILE));
  const faces = [];
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      if (isWall(grid, x, z)) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!isWall(grid, x + dx, z + dz)) continue;
        const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dx, -dz));
        m.setPosition(centre(x) + dx * TILE / 2, HEIGHT / 2, centre(z) + dz * TILE / 2);
        faces.push(m);
      }
    }
  }
  const wallMat = new THREE.MeshStandardMaterial({ ...wallTextures(), normalScale: new THREE.Vector2(1.4, 1.4) });
  const walls = new THREE.InstancedMesh(face, wallMat, faces.length);
  faces.forEach((m, i) => walls.setMatrixAt(i, m));
  walls.receiveShadow = walls.castShadow = true;
  walls.computeBoundingSphere();
  group.add(walls);

  const flat = (textures, y, rx) => {
    for (const t of Object.values(textures)) t.repeat.set(n, n);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial(textures));
    mesh.rotation.x = rx;
    mesh.position.set(size / 2, y, size / 2);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  flat(floorTextures(), 0, -Math.PI / 2);
  flat(ceilingTextures(), HEIGHT, Math.PI / 2);

  // Scattered bones and rubble.
  const floors = [];
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) if (!isWall(grid, x, z)) floors.push([x, z]);
  const scatter = (geo, mat, count, lift) => {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const [x, z] = floors[Math.floor(Math.random() * floors.length)];
      const side = Math.random() < 0.5 ? -1 : 1;
      const near = side * (TILE * 0.38), along = (Math.random() - 0.5) * TILE * 0.8;
      const alongX = isWall(grid, x, z + side);
      o.position.set(centre(x) + (alongX ? along : near), lift, centre(z) + (alongX ? near : along));
      o.rotation.set(Math.random() * 0.3, Math.random() * Math.PI * 2, Math.PI / 2 + Math.random() * 0.2);
      o.scale.setScalar(0.5 + Math.random());
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.receiveShadow = mesh.castShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };
  scatter(new THREE.CapsuleGeometry(0.022, 0.3, 3, 8), new THREE.MeshStandardMaterial({ color: 0x9a8e74, roughness: 0.8 }), 90, 0.025);
  scatter(new THREE.DodecahedronGeometry(0.08, 0), new THREE.MeshStandardMaterial({ color: 0x4a433a, roughness: 1, flatShading: true }), 220, 0.04);

  return group;
}

export function makeKey() {
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a83c, metalness: 0.8, roughness: 0.3, emissive: 0x3a2500 });
  const key = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 10, 24), gold);
  ring.position.y = 0.1;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.18, 10), gold);
  shaft.position.y = -0.05;
  key.add(ring, shaft);
  for (const y of [-0.13, -0.09]) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.022, 0.015), gold);
    tooth.position.set(0.03, y, 0);
    key.add(tooth);
  }
  return key;
}

export function makeDoor() {
  const door = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x3b2a20, metalness: 0.7, roughness: 0.55 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(TILE * 0.8, HEIGHT * 0.85, 0.12), iron);
  slab.position.y = HEIGHT * 0.425;
  slab.castShadow = slab.receiveShadow = true;
  door.add(slab);
  for (const y of [0.4, 1.3, 2.2]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(TILE * 0.84, 0.09, 0.17), iron);
    bar.position.y = y;
    door.add(bar);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff2010 }));
  lamp.position.set(0, HEIGHT * 0.91, 0.08);
  const glow = new THREE.PointLight(0xff2010, 0.8, 4, 2);
  glow.position.set(0, HEIGHT * 0.88, 0.35);
  door.add(lamp, glow);
  door.userData.unlock = () => {
    lamp.material.color.set(0x20ff60);
    glow.color.set(0x20ff60);
  };
  return door;
}
