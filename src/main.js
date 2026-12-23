import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { TILE, generateMaze, toTile, centre, distances, collide, lineOfSight, isWall } from './maze.js';
import { buildWorld, makeKey, makeDoor } from './world.js';
import { BEAM, makeArm, aimForearm, makeDust } from './arms.js';
import { Monster } from './monster.js';
import { Sound } from './audio.js';

const EYE = 1.65, RADIUS = 0.3, KEYS = 3;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.xr.enabled = true;
renderer.xr.setFoveation(1); // saves power at the edges of the lenses on Quest
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x000000, 0.07);
// Almost nothing: without the flashlight you barely see a thing.
scene.add(new THREE.HemisphereLight(0x33415e, 0x0a0806, 0.09));

const rig = new THREE.Group(); // the player's body; moving it moves you in VR
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.04, 60);
camera.position.y = EYE;
rig.add(camera);
scene.add(rig);

const grid = generateMaze(10);
buildWorld(scene, grid);
const monster = new Monster(scene, grid);
const sound = new Sound();
const dust = makeDust();
scene.add(dust);

// ---- Where things go ----
const start = { x: centre(1), z: centre(1) };
const fromStart = distances(grid, 1, 1);
const floors = [];
grid.forEach((row, z) => row.forEach((v, x) => v === 0 && floors.push([x, z])));
const byDistance = [...floors].sort((a, b) => fromStart[b[1]][b[0]] - fromStart[a[1]][a[0]]);

// Exit: the far end of the maze, set against a wall.
const exit = byDistance.find(([x, z]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => isWall(grid, x + dx, z + dz)));
const exitSide = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dz]) => isWall(grid, exit[0] + dx, exit[1] + dz));
const door = makeDoor();
door.position.set(centre(exit[0]) + exitSide[0] * (TILE / 2 - 0.1), 0, centre(exit[1]) + exitSide[1] * (TILE / 2 - 0.1));
door.rotation.y = Math.atan2(-exitSide[0], -exitSide[1]);
scene.add(door);

// Keys: spread as far from each other as possible.
const keys = [];
const taken = [[1, 1], exit];
for (let i = 0; i < KEYS; i++) {
  const score = ([x, z]) => Math.min(...taken.map(([a, b]) => Math.hypot(a - x, b - z))) + Math.random() * 2;
  const best = floors.map((t) => [score(t), t]).sort((a, b) => b[0] - a[0])[0][1];
  taken.push(best);
  const key = makeKey();
  key.position.set(centre(best[0]), 1.05, centre(best[1]));
  scene.add(key);
  keys.push(key);
}

// ---- Hands ----
const torchArm = makeArm(1, true);
const freeArm = makeArm(-1, false);
const hands = [];
for (let i = 0; i < 2; i++) {
  const grip = renderer.xr.getControllerGrip(i);
  const aim = renderer.xr.getController(i);
  rig.add(grip, aim);
  aim.addEventListener('connected', (e) => {
    const arm = e.data.handedness === 'left' ? freeArm : torchArm;
    hands[i] = { source: e.data, arm, grip, pressed: [] };
    arm.root.position.set(0, 0, 0);
    arm.root.rotation.set(-0.6, 0, 0); // tilt so the beam goes where you point
    grip.add(arm.root);
  });
  aim.addEventListener('disconnected', () => { hands[i] = undefined; });
}

function deskHands() {
  camera.add(torchArm.root, freeArm.root);
  torchArm.root.position.set(0.2, -0.2, -0.46);
  torchArm.root.rotation.set(0.04, 0.06, 0);
  freeArm.root.position.set(-0.3, -0.34, -0.45);
  freeArm.root.rotation.set(0.25, -0.15, 0);
}
deskHands();

// Lights up its face when it catches you. Always in the scene, just off.
const faceLight = new THREE.PointLight(0xffc9b0, 0, 2.5, 2);
scene.add(faceLight);

// ---- Messages shown inside the game ----
const hudCanvas = document.createElement('canvas');
hudCanvas.width = 1024;
hudCanvas.height = 256;
const hudTexture = new THREE.CanvasTexture(hudCanvas);
hudTexture.colorSpace = THREE.SRGBColorSpace;
const hud = new THREE.Mesh(
  new THREE.PlaneGeometry(0.8, 0.2),
  new THREE.MeshBasicMaterial({ map: hudTexture, transparent: true, depthTest: false, fog: false, toneMapped: false }),
);
hud.position.set(0, -0.2, -1);
hud.renderOrder = 10;
hud.visible = false;
camera.add(hud);
let hudTime = 0;

function say(title, sub = '', seconds = 3, colour = '#d8d0c0') {
  const g = hudCanvas.getContext('2d');
  g.clearRect(0, 0, 1024, 256);
  g.textAlign = 'center';
  g.shadowColor = '#000';
  g.shadowBlur = 12;
  g.fillStyle = colour;
  g.font = 'bold 64px Georgia, serif';
  g.fillText(title, 512, 110);
  g.font = '36px Georgia, serif';
  g.fillText(sub, 512, 180);
  hudTexture.needsUpdate = true;
  hud.visible = true;
  hudTime = seconds;
}

// ---- Game state ----
let mode = 'menu'; // menu | playing | dead | won
let found = 0, lightOn = true, endTime = 0, stamina = 1, stepDistance = 0, snapReady = true, lockedWait = 0;
let yaw = 0, pitch = 0;
const held = new Set();

const head = new THREE.Vector3(), forward = new THREE.Vector3(), tmp = new THREE.Vector3();
const lightPos = new THREE.Vector3(), lightDir = new THREE.Vector3(), q = new THREE.Quaternion();

function placePlayer(x, z) {
  camera.getWorldPosition(head);
  rig.position.x += x - head.x;
  rig.position.z += z - head.z;
}

function restart() {
  found = 0;
  stamina = 1;
  setLight(true);
  faceLight.intensity = 0;
  keys.forEach((k) => (k.visible = true));
  // Face down the first open corridor.
  yaw = isWall(grid, 2, 1) ? Math.PI : -Math.PI / 2;
  pitch = 0;
  rig.rotation.y = renderer.xr.isPresenting ? 0 : yaw;
  if (!renderer.xr.isPresenting) camera.rotation.set(0, 0, 0);
  rig.updateMatrixWorld(true);
  placePlayer(start.x, start.z);
  monster.reset(start.x, start.z);
  mode = 'playing';
  say('FIND 3 KEYS', 'Then find the door. Do not let it catch you.', 6);
}

function setLight(on) {
  lightOn = on;
  torchArm.light.intensity = on ? BEAM : 0;
  torchArm.spill.intensity = on ? 0.07 : 0;
  torchArm.lens.material.color.set(on ? 0xfff1d0 : 0x14120f);
}
function toggleLight() {
  if (mode !== 'playing') return;
  setLight(!lightOn);
  sound.click();
}

// ---- Desktop controls ----
const overlay = document.getElementById('overlay');
function playDesktop() {
  overlay.hidden = true;
  sound.start();
  renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  if (mode === 'menu') restart();
}
document.getElementById('desktop').addEventListener('click', playDesktop);
renderer.domElement.addEventListener('click', () => {
  if (mode === 'dead' || mode === 'won') restart();
  else if (mode === 'playing') renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
});
addEventListener('mousemove', (e) => {
  if (!document.pointerLockElement && !(e.buttons & 1)) return;
  if (mode !== 'playing' || renderer.xr.isPresenting) return;
  yaw -= e.movementX * 0.0023;
  pitch = Math.min(1.3, Math.max(-1.3, pitch - e.movementY * 0.0023));
});
addEventListener('keydown', (e) => {
  held.add(e.code);
  if (e.code === 'KeyF' && !e.repeat) toggleLight();
  if (e.code === 'Enter' && (mode === 'dead' || mode === 'won')) restart();
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
addEventListener('resize', () => {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---- VR ----
const vrButton = VRButton.createButton(renderer);
document.body.appendChild(vrButton);
// The headset only allows sound that starts from a real button press.
vrButton.addEventListener('click', () => sound.start());
navigator.xr?.isSessionSupported('immersive-vr').then((ok) => (vrButton.hidden = !ok)) ?? (vrButton.hidden = true);
renderer.xr.addEventListener('sessionstart', () => {
  overlay.hidden = true;
  sound.start();
  rig.add(camera);
  camera.remove(torchArm.root, freeArm.root);
  hands.forEach((h) => h && h.grip.add(h.arm.root));
  setTimeout(restart, 500); // wait for the headset to report where your head is
});
renderer.xr.addEventListener('sessionend', () => {
  mode = 'menu';
  overlay.hidden = false;
  sound.setActive(false);
  rig.position.set(0, 0, 0);
  rig.rotation.set(0, 0, 0);
  camera.position.set(0, EYE, 0);
  deskHands();
});

// Returns the movement wish for this frame and handles VR buttons.
function input() {
  let x = 0, z = 0, run = false;
  if (renderer.xr.isPresenting) {
    for (const h of hands) {
      const pad = h?.source.gamepad;
      if (!pad) continue;
      const ax = pad.axes[2] ?? 0, ay = pad.axes[3] ?? 0;
      const down = pad.buttons.map((b) => b.pressed);
      const tapped = (i) => down[i] && !h.pressed[i];
      if (h.source.handedness === 'left') {
        if (Math.hypot(ax, ay) > 0.18) { x = ax; z = ay; }
        run ||= down[1] || down[3];
      } else {
        if (snapReady && Math.abs(ax) > 0.7) { snapTurn(-Math.sign(ax) * Math.PI / 6); snapReady = false; }
        if (Math.abs(ax) < 0.3) snapReady = true;
        if (tapped(0)) mode === 'playing' ? toggleLight() : restart();
      }
      h.pressed = down;
    }
  } else {
    z = (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0) - (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0);
    x = (held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0);
    run = held.has('ShiftLeft') || held.has('ShiftRight');
    if (held.has('ArrowLeft')) yaw += 0.035;
    if (held.has('ArrowRight')) yaw -= 0.035;
  }
  return { x, z, run };
}

function snapTurn(angle) {
  // Turn around your own head, not around the middle of the play space.
  camera.getWorldPosition(head);
  const x = head.x, z = head.z;
  rig.rotation.y += angle;
  rig.updateMatrixWorld(true);
  placePlayer(x, z);
}

function movePlayer(dt) {
  const { x, z, run } = input();
  if (mode !== 'playing') return { noisy: false };
  const moving = x !== 0 || z !== 0;
  const running = run && moving && stamina > 0.05;
  stamina = Math.min(1, Math.max(0, stamina + (running ? -dt / 5 : dt / 9)));

  if (!renderer.xr.isPresenting) {
    rig.rotation.y = yaw;
    camera.rotation.x = pitch;
  }
  rig.updateMatrixWorld(true);
  camera.getWorldPosition(head);
  let px = head.x, pz = head.z;
  if (moving) {
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const speed = (running ? 3.5 : 1.9) * dt / Math.max(1, Math.hypot(x, z));
    px += (-forward.z * x - forward.x * z) * speed;
    pz += (forward.x * x - forward.z * z) * speed;
    stepDistance += (running ? 3.5 : 1.9) * dt;
    if (stepDistance > (running ? 1.1 : 0.8)) { sound.footstep(running); stepDistance = 0; }
  }
  // This also stops you leaning or walking through walls for real.
  const c = collide(grid, px, pz, RADIUS);
  rig.position.x += c.x - head.x;
  rig.position.z += c.z - head.z;
  if (!renderer.xr.isPresenting) {
    camera.position.y = EYE + (moving ? Math.sin(performance.now() / (running ? 70 : 110)) * 0.025 : 0);
  }
  return { x: c.x, z: c.z, noisy: running };
}

// Is the beam actually falling on the hunter?
function beamHitsMonster() {
  if (!lightOn) return false;
  tmp.set(monster.pos.x, 1.5, monster.pos.z).sub(lightPos);
  const d = tmp.length();
  return d < 14 && tmp.normalize().dot(lightDir) > 0.92 && lineOfSight(grid, lightPos.x, lightPos.z, monster.pos.x, monster.pos.z);
}

function die() {
  mode = 'dead';
  endTime = 0;
  sound.scream();
  setLight(true);
  pitch = 0;
  camera.rotation.x = renderer.xr.isPresenting ? camera.rotation.x : 0;
  faceLight.intensity = 0.9;
  say('IT GOT YOU', renderer.xr.isPresenting ? 'Pull the trigger to try again' : 'Click to try again', 1e9, '#ff3b2f');
}

function updateGame(dt, player) {
  torchArm.light.getWorldPosition(lightPos);
  torchArm.light.target.getWorldPosition(tmp);
  lightDir.copy(tmp).sub(lightPos).normalize();

  if (mode === 'playing') {
    const e = monster.update(dt, { ...player, lightOn }, beamHitsMonster(), found);
    if (e.step) sound.monsterStep();
    if (e.spotted) sound.sting();
    // The torch stutters when it is close.
    if (lightOn) torchArm.light.intensity = e.dist < 7 && Math.random() < (7 - e.dist) * 0.03 ? BEAM * 0.15 : BEAM;
    if (e.caught) die();

    for (const k of keys) {
      if (k.visible && Math.hypot(k.position.x - player.x, k.position.z - player.z) < 0.75) {
        k.visible = false;
        found++;
        sound.key();
        if (found === KEYS) {
          door.userData.unlock();
          say('THE DOOR IS OPEN', 'Find the green light. Run.', 5, '#7dff9b');
        } else say(`KEY ${found} OF ${KEYS}`, 'It heard that.', 3, '#ffd36b');
        // Picking up a key draws it toward you.
        monster.state = 'search';
        monster.lastSeen = { x: player.x, z: player.z };
        monster.repath = 0;
      }
    }

    lockedWait -= dt;
    if (mode === 'playing' && Math.hypot(door.position.x - player.x, door.position.z - player.z) < 1.2) {
      if (found === KEYS) {
        mode = 'won';
        sound.win();
        say('YOU ESCAPED', renderer.xr.isPresenting ? 'Pull the trigger to play again' : 'Click to play again', 1e9, '#7dff9b');
      } else if (lockedWait <= 0) {
        sound.locked();
        say('LOCKED', `You need ${KEYS - found} more`, 2);
        lockedWait = 3;
      }
    }
  } else if (mode === 'dead') {
    // Its face, right in yours, shaking.
    endTime += dt;
    camera.getWorldPosition(head);
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const m = monster.model;
    m.root.position.set(head.x, 0, head.z);
    m.root.rotation.y = Math.atan2(-forward.x, -forward.z);
    m.root.updateMatrixWorld(true);
    m.head.getWorldPosition(tmp);
    // Move the whole body so that its face ends up just in front of yours.
    m.root.position.x += head.x + forward.x * 0.55 - tmp.x;
    m.root.position.y += head.y - tmp.y - 0.04;
    m.root.position.z += head.z + forward.z * 0.55 - tmp.z;
    faceLight.position.set(head.x + forward.x * 0.15, head.y - 0.3, head.z + forward.z * 0.15);
    m.head.rotation.z = Math.sin(endTime * 55) * 0.25 * Math.max(0, 1 - endTime / 2);
    m.jaw.rotation.x = 0.8;
  }
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const player = movePlayer(dt);
  rig.updateMatrixWorld(true);
  if (renderer.xr.isPresenting) hands.forEach((h) => h && aimForearm(h.arm, camera));
  updateGame(dt, player);

  const now = clock.elapsedTime;
  keys.forEach((k, i) => {
    k.rotation.y = now * 1.2 + i;
    k.position.y = 1.05 + Math.sin(now * 2 + i) * 0.05;
  });
  dust.material.uniforms.time.value = now;
  dust.material.uniforms.origin.value.copy(lightPos);
  dust.material.uniforms.dir.value.copy(lightDir);
  dust.material.uniforms.power.value = lightOn ? 1 : 0;

  if (hud.visible && (hudTime -= dt) <= 0) hud.visible = false;
  camera.getWorldPosition(head);
  camera.getWorldDirection(forward);
  if (monster.lastSeen !== undefined && mode !== 'menu') {
    sound.update(dt, camera, head, forward, monster.pos, mode === 'playing' ? Math.hypot(head.x - monster.pos.x, head.z - monster.pos.z) : 99);
  }
  renderer.render(scene, camera);
});

// Menu backdrop: stand at the start, looking down a corridor.
yaw = isWall(grid, 2, 1) ? Math.PI : -Math.PI / 2;
rig.rotation.y = yaw;
rig.position.set(start.x, 0, start.z);
monster.reset(start.x, start.z);

// Handy for testing from the browser console.
window.game = { THREE, renderer, scene, camera, rig, monster, keys, door, grid, restart, get mode() { return mode; } };
