// Your arms, hands and the flashlight.
// Local space matches a VR controller grip: -Z is forward, +Y is up.
import * as THREE from 'three';
import { beamCookie } from './textures.js';
import { bake } from './bake.js';

const skin = new THREE.MeshStandardMaterial({ color: 0xa8745a, roughness: 0.65 });
const sleeve = new THREE.MeshStandardMaterial({ color: 0x23261f, roughness: 0.95 });
const metal = new THREE.MeshStandardMaterial({ color: 0x25262a, metalness: 0.85, roughness: 0.35 });
export const BEAM = 110;
const UP = new THREE.Vector3(0, 1, 0);

// A rounded, tapered limb between two points.
function limb(a, b, r1, r2, mat) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const g = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, dir.length(), 14, 1, true), mat);
  tube.position.copy(from).addScaledVector(dir, 0.5);
  tube.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
  const capA = new THREE.Mesh(new THREE.SphereGeometry(r1, 14, 10), mat);
  capA.position.copy(from);
  const capB = new THREE.Mesh(new THREE.SphereGeometry(r2, 14, 10), mat);
  capB.position.copy(to);
  g.add(tube, capA, capB);
  return g;
}

function makeHand(side) {
  const hand = new THREE.Group();
  const s = side; // +1 right, -1 left
  // Palm sits on the outer side of the grip, fingers wrap round it.
  hand.add(limb([s * 0.03, -0.012, 0.07], [s * 0.028, -0.005, -0.01], 0.026, 0.033, skin));
  for (let i = 0; i < 4; i++) {
    const z = -0.038 + i * 0.022;
    const r = 0.0105 - (i === 0 ? 0.001 : 0);
    hand.add(limb([s * 0.03, 0.012, z], [s * 0.012, -0.033, z], 0.012, r, skin));
    hand.add(limb([s * 0.012, -0.033, z], [s * -0.022, -0.022, z], r, 0.0095, skin));
    hand.add(limb([s * -0.022, -0.022, z], [s * -0.027, 0.002, z], 0.0095, 0.0085, skin));
  }
  hand.add(limb([s * 0.02, 0.008, 0.045], [s * -0.004, 0.032, 0.006], 0.017, 0.012, skin));
  hand.add(limb([s * -0.004, 0.032, 0.006], [s * -0.012, 0.028, -0.03], 0.012, 0.009, skin));
  bake(hand);
  return hand;
}

// Forearm that can be aimed from the wrist back toward the shoulder.
function makeForearm() {
  const f = new THREE.Group();
  f.add(limb([0, 0, 0], [0, 0.09, 0], 0.027, 0.033, skin));
  f.add(limb([0, 0.08, 0], [0, 0.34, 0], 0.043, 0.058, sleeve));
  bake(f);
  return f;
}

function makeTorch() {
  const t = new THREE.Group();
  const cyl = (r1, r2, len, z, mat) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 24), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.z = z;
    t.add(m);
    return m;
  };
  cyl(0.019, 0.019, 0.17, 0, metal);
  cyl(0.033, 0.02, 0.05, -0.108, metal);
  cyl(0.034, 0.034, 0.018, -0.14, metal);
  cyl(0.021, 0.021, 0.02, 0.09, metal);
  for (let i = 0; i < 7; i++) cyl(0.0205, 0.0205, 0.004, -0.045 + i * 0.015, metal);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.029, 24), new THREE.MeshBasicMaterial({ color: 0xfff1d0 }));
  lens.position.z = -0.1495;
  lens.rotation.y = Math.PI;
  lens.userData.keep = true;
  t.add(lens);
  bake(t);
  return { group: t, lens };
}

export function makeArm(side, withTorch) {
  const root = new THREE.Group();
  const hand = makeHand(side);
  const forearm = makeForearm();
  forearm.position.set(side * 0.028, -0.014, 0.072);
  root.add(hand, forearm);

  const arm = { root, forearm, side };
  // Default aim: back, down and outward.
  forearm.quaternion.setFromUnitVectors(UP, new THREE.Vector3(side * 0.25, -0.35, 1).normalize());

  if (withTorch) {
    const { group, lens } = makeTorch();
    root.add(group);
    const light = new THREE.SpotLight(0xfff0d6, BEAM, 24, 0.6, 0.6, 1.5);
    light.map = beamCookie();
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.1;
    light.shadow.camera.far = 24;
    light.shadow.bias = -0.0005;
    light.shadow.normalBias = 0.02;
    light.position.set(0, 0, -0.16);
    light.target.position.set(0, 0, -3);
    root.add(light, light.target);
    // A little spill so you can see your own hand.
    const spill = new THREE.PointLight(0xffe2b8, 0.07, 1.4, 2);
    spill.position.set(-side * 0.12, 0.14, -0.02);
    root.add(spill);
    Object.assign(arm, { light, spill, lens });
  }
  return arm;
}

// Point the forearm at where the shoulder roughly is (VR only).
const head = new THREE.Vector3(), shoulder = new THREE.Vector3(), wrist = new THREE.Vector3();
const right = new THREE.Vector3(), q = new THREE.Quaternion();
export function aimForearm(arm, camera) {
  camera.getWorldPosition(head);
  right.set(1, 0, 0).applyQuaternion(camera.getWorldQuaternion(q));
  right.y = 0;
  right.normalize();
  shoulder.copy(head).addScaledVector(right, arm.side * 0.2);
  shoulder.y -= 0.28;
  arm.forearm.getWorldPosition(wrist);
  shoulder.sub(wrist).normalize();
  shoulder.applyQuaternion(arm.root.getWorldQuaternion(q).invert());
  arm.forearm.quaternion.setFromUnitVectors(UP, shoulder);
}

// Dust floating in the beam.
export function makeDust(count = 500) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = Math.random() * 6;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      origin: { value: new THREE.Vector3() },
      dir: { value: new THREE.Vector3(0, 0, -1) },
      power: { value: 1 },
      time: { value: 0 },
    },
    vertexShader: `
      uniform vec3 origin, dir; uniform float time, power; varying float a;
      void main() {
        vec3 drift = vec3(sin(time * 0.21 + position.y * 3.0), -time * 0.03, cos(time * 0.17 + position.x * 3.0)) * 0.3;
        // Keep a 6 metre box of dust wrapped around the torch.
        vec3 p = mod(position + drift - origin + 3.0, 6.0) - 3.0 + origin;
        vec3 v = p - origin; float d = length(v);
        a = smoothstep(0.85, 0.96, dot(v / max(d, 0.001), dir)) * (1.0 - smoothstep(1.0, 3.0, d)) * smoothstep(0.25, 0.7, d) * power;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(7.0 / -mv.z, 1.0, 5.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float a;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(1.0, 0.92, 0.75, a * 0.45 * smoothstep(0.5, 0.1, r));
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}
