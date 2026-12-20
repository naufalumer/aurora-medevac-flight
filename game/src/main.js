// Aurora Medevac — game loop, arcade flight model, objective logic,
// cameras, menus and deterministic screenshot staging (?shot=...).
// Fly the Sable-2 through supply rings, parachute crates to stranded
// camps, and land on the Port Sable ice runway. Three sorties:
// dawn supply, canyon crosswind, night aurora medevac.
import * as THREE from '../vendor/three.module.min.js';
import { MISSIONS, CONTROLS, FLIGHT, WORLD } from './config.js';
import { buildWorld, buildRing, buildDropTarget, terrainHeight } from './world.js';
import { buildAircraft, buildCrate } from './aircraft.js';
import { RescueAudio } from './audio.js';
import { Hud } from './hud.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false; // instanced coast + swiftshader friendly
renderer.domElement.className = 'webgl';
document.getElementById('scene').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 8000);
const world = buildWorld(scene);
const aircraft = buildAircraft();
scene.add(aircraft.group);
scene.add(aircraft.trail);
const hud = new Hud();
const audio = new RescueAudio();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------------- state ----------------
const S = {
  mode: 'menu',            // menu | flying | paused | result
  missionIndex: 0,
  objectiveIndex: 0,
  pos: new THREE.Vector3(0, 170, 900),
  heading: Math.PI, pitch: 0, roll: 0,
  speed: 52, throttle: FLIGHT.cruiseThrottle,
  fuel: 100, hull: 100, score: 0, combo: 1,
  timeLeft: 150, elapsed: 0,
  cameraMode: 0,           // 0 chase, 1 cockpit, 2 tower
  grounded: false, crashed: false, stalled: false,
  crate: null, crateReadyAt: 0,
  breakdown: [], shake: 0, menuAngle: 0,
  windPhase: 0, lastRingAt: -99,
};
const keys = new Set();
let objectiveMeshes = [];
let dropMesh = null;
const clock = new THREE.Clock();
let simTime = 0;

function mission() { return MISSIONS[S.missionIndex]; }
function objective() { return mission().objectives[S.objectiveIndex]; }

function headingDeg() { return ((S.heading * 180 / Math.PI) % 360 + 360) % 360; }
function forwardVector() {
  const cp = Math.cos(S.pitch);
  return new THREE.Vector3(
    Math.sin(S.heading) * cp, Math.sin(S.pitch), -Math.cos(S.heading) * cp);
}
function bearingTo(x, z) {
  return ((Math.atan2(x - S.pos.x, -(z - S.pos.z)) * 180 / Math.PI) + 360) % 360;
}
function aimHeadingAt(x, z) { return Math.atan2(x - S.pos.x, -(z - S.pos.z)); }

// ---------------- objective scenery ----------------
function clearObjectives() {
  for (const m of objectiveMeshes) scene.remove(m);
  objectiveMeshes = [];
  if (dropMesh) { scene.remove(dropMesh); dropMesh = null; }
  if (S.crate) { scene.remove(S.crate.mesh); S.crate = null; }
}

function buildObjectives() {
  clearObjectives();
  const m = mission();
  let prev = new THREE.Vector3(m.start.x, m.start.y, m.start.z);
  m.objectives.forEach((obj, i) => {
    if (obj.kind === 'ring') {
      const ring = buildRing(obj.r, i === S.objectiveIndex);
      ring.position.set(obj.x, obj.y, obj.z);
      ring.lookAt(prev.x, obj.y, prev.z); // face the approaching pilot
      ring.userData.objectiveIndex = i;
      scene.add(ring);
      objectiveMeshes.push(ring);
      prev = new THREE.Vector3(obj.x, obj.y, obj.z);
    } else if (obj.kind === 'drop') {
      const target = buildDropTarget(obj.r);
      target.position.set(obj.x, terrainHeight(obj.x, obj.z), obj.z);
      target.userData.objectiveIndex = i;
      scene.add(target);
      objectiveMeshes.push(target);
      prev = new THREE.Vector3(obj.x, 160, obj.z);
    }
  });
}

function refreshObjectiveHighlight() {
  for (const mesh of objectiveMeshes) {
    const active = mesh.userData.objectiveIndex === S.objectiveIndex;
    mesh.visible = mesh.userData.objectiveIndex >= S.objectiveIndex;
    if (mesh.userData.torus) {
      const color = active ? 0x53ffd8 : 0xffc94d;
      mesh.userData.torus.material.color.setHex(color);
      mesh.userData.torus.material.emissive.setHex(color);
      mesh.userData.torus.material.emissiveIntensity = active ? 1.6 : 0.6;
    }
  }
}

// ---------------- sortie flow ----------------
function startMission(index) {
  S.missionIndex = index;
  const m = mission();
  S.mode = 'flying';
  S.objectiveIndex = 0;
  S.pos.set(m.start.x, m.start.y, m.start.z);
  S.heading = m.start.heading;
  S.pitch = 0; S.roll = 0;
  S.speed = m.start.speed;
  S.throttle = FLIGHT.cruiseThrottle;
  S.fuel = m.fuel; S.hull = 100;
  S.score = 0; S.combo = 1; S.elapsed = 0; S.timeLeft = m.par;
  S.grounded = false; S.crashed = false; S.breakdown = [];
  S.crate = null; S.crateReadyAt = 0; S.shake = 0;
  world.setMood(m.sky);
  buildObjectives();
  refreshObjectiveHighlight();
  document.getElementById('title-screen').classList.add('hidden');
  document.getElementById('result-screen').classList.add('hidden');
  document.getElementById('pause-screen').classList.add('hidden');
  hud.show(true);
  hud.callout(m.name, 3);
  audio.ensure(); audio.click();
  snapCamera();
}

function addScore(label, points) {
  S.score += points;
  S.breakdown.push([label, points]);
}

function advanceObjective() {
  S.objectiveIndex++;
  refreshObjectiveHighlight();
  const obj = objective();
  if (obj) hud.callout(obj.label, 2.6);
}

function finishSortie(reason) {
  S.mode = 'result';
  const m = mission();
  const timeBonus = reason === 'landed' ? Math.max(0, Math.round(S.timeLeft)) * 4 : 0;
  const hullBonus = reason === 'landed' ? Math.round(S.hull) * 2 : 0;
  if (timeBonus) addScore('Time bonus', timeBonus);
  if (hullBonus) addScore('Hull preserved', hullBonus);
  const ratio = S.score / (m.objectives.length * 190);
  const grade = reason !== 'landed' ? '—'
    : ratio > 1.25 ? 'S' : ratio > 0.95 ? 'A' : ratio > 0.7 ? 'B' : 'C';
  const bestKey = 'aurora-medevac-best-' + m.id;
  const prevBest = Number(localStorage.getItem(bestKey) || 0);
  if (S.score > prevBest) localStorage.setItem(bestKey, String(S.score));
  document.getElementById('result-kicker').textContent =
    reason === 'landed' ? m.name + ' · complete'
      : reason === 'crashed' ? m.name + ' · aircraft down'
        : m.name + ' · sortie over';
  document.getElementById('result-grade').textContent = grade;
  const rows = S.breakdown.map(([label, pts]) =>
    `<div><span>${label}</span><b>+${pts}</b></div>`).join('')
    + `<div><span>Total</span><b>${S.score.toLocaleString('en-US')}</b></div>`
    + `<div><span>Best on this sortie</span><b>${Math.max(prevBest, S.score).toLocaleString('en-US')}</b></div>`;
  document.getElementById('result-rows').innerHTML = rows;
  document.getElementById('result-next').textContent =
    S.missionIndex < MISSIONS.length - 1 ? 'Next sortie' : 'Fly sortie 1 again';
  document.getElementById('result-screen').classList.remove('hidden');
  hud.show(false);
  if (reason === 'landed') audio.successFigure();
}

function crash(reason) {
  if (S.crashed) return;
  S.crashed = true;
  S.hull = 0; S.shake = 1.4;
  audio.crash();
  hud.callout(reason, 3);
  setTimeout(() => { if (S.mode === 'flying') finishSortie('crashed'); }, 1500);
}

// ---------------- cargo ----------------
function dropCrate() {
  const obj = objective();
  if (!obj || obj.kind !== 'drop' || S.crate || simTime < S.crateReadyAt) return;
  const mesh = buildCrate();
  mesh.position.copy(S.pos).add(new THREE.Vector3(0, -3, 0));
  scene.add(mesh);
  const vel = forwardVector().multiplyScalar(S.speed * 0.92);
  S.crate = { mesh, vel, spin: 0 };
  audio.dropWhistle();
  hud.callout('Crate away!', 1.6);
}

function updateCrate(dt) {
  if (!S.crate) return;
  const c = S.crate;
  // Parachute: horizontal speed bleeds off, descent settles near 7 m/s.
  c.vel.x *= Math.pow(0.45, dt);
  c.vel.z *= Math.pow(0.45, dt);
  c.vel.y += (-11 - c.vel.y) * Math.min(1, dt * 1.6);
  c.mesh.position.addScaledVector(c.vel, dt);
  c.spin += dt;
  c.mesh.rotation.y = Math.sin(c.spin * 0.9) * 0.35;
  c.mesh.rotation.z = Math.sin(c.spin * 1.3) * 0.14;
  const ground = terrainHeight(c.mesh.position.x, c.mesh.position.z);
  if (c.mesh.position.y <= ground + 1) {
    c.mesh.position.y = ground + 1;
    const obj = objective();
    const dist = Math.hypot(c.mesh.position.x - obj.x, c.mesh.position.z - obj.z);
    const hit = dist <= obj.r;
    audio.crateThud(hit);
    if (hit) {
      const pts = Math.round(150 + 250 * (1 - dist / obj.r));
      addScore('Crate drop (' + Math.round(dist) + ' m from centre)', pts);
      hud.callout(dist < obj.r * 0.35 ? 'Bullseye drop! +' + pts : 'Supplies delivered! +' + pts, 2.6);
      scene.remove(c.mesh); S.crate = null;
      advanceObjective();
    } else {
      hud.callout('Crate missed by ' + Math.round(dist - obj.r) + ' m — another is rigged', 2.8);
      S.combo = 1;
      scene.remove(c.mesh); S.crate = null;
      S.crateReadyAt = simTime + 3;
    }
  }
}

// ---------------- flight model ----------------
function updateFlight(dt) {
  const m = mission();
  const pitchIn = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)
    - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  const rollIn = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
    - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const rudder = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) S.throttle += dt * 0.55;
  if (keys.has('ControlLeft') || keys.has('ControlRight')) S.throttle -= dt * 0.55;
  S.throttle = Math.max(0, Math.min(1, S.throttle));
  if (S.fuel <= 0) S.throttle = Math.max(0, S.throttle - dt * 0.4);

  if (S.grounded) {
    // Roll-out / take-off run on the ice.
    S.roll *= Math.pow(0.02, dt);
    S.pitch *= Math.pow(0.02, dt);
    S.heading += rudder * dt * 0.35 * Math.min(1, S.speed / 18);
    const target = S.throttle * FLIGHT.maxSpeed;
    S.speed += (target - S.speed) * dt * (S.throttle > 0.55 ? 0.32 : 0.55);
    S.pos.addScaledVector(forwardVector(), S.speed * dt);
    S.pos.y = terrainHeight(S.pos.x, S.pos.z) + 2.7;
    if (S.speed > 34 && pitchIn > 0) {
      S.grounded = false;
      S.pitch = 0.16;
      hud.callout('Airborne', 1.4);
    }
    const obj = objective();
    if (obj && obj.kind === 'land' && S.speed < 4) finishSortie('landed');
    return;
  }

  // Bank and pitch with gentle auto-level, so the aircraft feels
  // stable hands-off but answers instantly.
  const targetRoll = rollIn * 1.05;
  S.roll += (targetRoll - S.roll) * Math.min(1, dt * FLIGHT.rollRate);
  S.pitch += pitchIn * FLIGHT.pitchRate * dt;
  S.pitch *= Math.pow(0.55, dt);                    // stick spring
  S.pitch = Math.max(-0.62, Math.min(0.55, S.pitch));

  S.stalled = S.speed < FLIGHT.minSpeed + 4;
  if (S.stalled) S.pitch -= dt * 0.55;              // nose drops in a stall

  const turnAuthority = Math.min(1.15, S.speed / 46);
  S.heading += (Math.sin(S.roll) * FLIGHT.turnRate * turnAuthority + rudder * 0.22) * dt;

  // Speed: throttle pulls toward its setting, climb/dive trades energy.
  const targetSpeed = 14 + S.throttle * (FLIGHT.maxSpeed - 14);
  S.speed += ((targetSpeed - S.speed) * 0.34 - Math.sin(S.pitch) * FLIGHT.gravityPull) * dt;
  S.speed = Math.max(7, Math.min(118, S.speed));

  const vel = forwardVector().multiplyScalar(S.speed);
  if (S.stalled) vel.y -= (FLIGHT.minSpeed + 4 - S.speed) * 0.55;
  // Crosswind with gusts, strongest on the canyon sortie.
  S.windPhase += dt;
  if (m.wind > 0) {
    const gust = m.wind * (0.65 + 0.55 * Math.sin(S.windPhase * 0.7)
      + 0.3 * Math.sin(S.windPhase * 2.3));
    vel.x += gust;
    S.roll += Math.sin(S.windPhase * 1.9) * dt * m.wind * 0.012;
  }
  S.pos.addScaledVector(vel, dt);
  S.vspeed = vel.y;
  S.fuel = Math.max(0, S.fuel - FLIGHT.fuelBurn * (0.25 + S.throttle) * dt);
  S.elapsed += dt;
  S.timeLeft = m.par - S.elapsed;

  // Soft world edge: a warning, then a gentle turn back.
  const edge = Math.max(Math.abs(S.pos.x), Math.abs(S.pos.z));
  if (edge > 1750) {
    hud.warn('TURN BACK — EDGE OF THE CHART');
    S.heading += dt * 0.5;
  } else if (!S.stalled) hud.warn(S.fuel < 14 ? 'LOW FUEL' : '');
  if (S.stalled) hud.warn('STALL — NOSE DOWN, ADD POWER');

  checkObjectives(dt);
  checkTerrainContact(vel);
}

function checkObjectives() {
  const obj = objective();
  if (!obj) return;
  if (obj.kind === 'ring') {
    const d = S.pos.distanceTo(new THREE.Vector3(obj.x, obj.y, obj.z));
    if (d < obj.r * 0.94) {
      const centred = d < obj.r * 0.42;
      if (centred) S.combo = Math.min(5, S.combo + 1);
      const pts = (centred ? 150 : 100) * S.combo;
      addScore((centred ? 'Centred ring' : 'Ring') + ' ×' + S.combo, pts);
      audio.ringChime(S.combo);
      hud.callout(centred ? 'Centred! +' + pts : 'Through! +' + pts, 1.8);
      S.lastRingAt = simTime;
      advanceObjective();
    }
  }
}

function checkTerrainContact(vel) {
  const ground = terrainHeight(S.pos.x, S.pos.z);
  const clearance = S.pos.y - ground;
  if (clearance > 2.7) return;
  const rw = WORLD.runway;
  const onRunway = Math.abs(S.pos.x - rw.x) < rw.width * 0.62
    && Math.abs(S.pos.z - rw.z) < rw.length * 0.55;
  const sink = -vel.y;
  const headingErr = Math.min(
    Math.abs(((headingDeg() + 180) % 360) - 180),
    Math.abs(((headingDeg() + 180) % 360) - 0));
  const aligned = headingErr < 26 || headingErr > 334;
  if (onRunway && aligned && sink < 6.5 && Math.abs(S.roll) < 0.42 && S.speed < 72) {
    // Judged touchdown on the ice.
    const smooth = sink < 2.4 && Math.abs(S.roll) < 0.16;
    const centreErr = Math.abs(S.pos.x - rw.x);
    const pts = Math.round(120 + (smooth ? 160 : 60) + Math.max(0, 60 - centreErr * 3));
    const obj = objective();
    if (obj && obj.kind === 'land') addScore(smooth ? 'Feather landing' : 'Firm landing', pts);
    audio.touchdown(smooth);
    hud.callout(smooth ? 'Feather touchdown on the ice' : 'Firm arrival — she holds together', 2.6);
    if (!smooth) S.hull = Math.max(5, S.hull - 14);
    S.grounded = true;
    S.pitch = 0;
    S.pos.y = ground + 2.7;
    S.shake = Math.max(S.shake, smooth ? 0.12 : 0.5);
  } else if (sink < 3.2 && S.speed < 40 && Math.abs(S.roll) < 0.3) {
    // Belly landing in deep snow: survivable, sortie over.
    S.hull = Math.max(0, S.hull - 45);
    S.grounded = true; S.speed = 0;
    audio.touchdown(false);
    hud.callout('Down in the snow — rescue wing notified', 3);
    setTimeout(() => { if (S.mode === 'flying') finishSortie('snow'); }, 1600);
  } else {
    crash(clearance < 2.7 && sink >= 6.5 ? 'Hard impact' : 'Terrain strike');
  }
}

// ---------------- cameras ----------------
const camPos = new THREE.Vector3(0, 190, 1080);
const camLook = new THREE.Vector3();
function snapCamera() {
  const back = forwardVector().multiplyScalar(-34);
  camPos.copy(S.pos).add(back).add(new THREE.Vector3(0, 11, 0));
  camera.position.copy(camPos);
  camera.lookAt(S.pos);
}

function updateCamera(dt) {
  if (S.mode === 'menu') {
    S.menuAngle += dt * 0.07;
    // Autopilot circuit over the village at dawn for the title backdrop.
    const cx = WORLD.village.x + Math.cos(S.menuAngle) * 430;
    const cz = WORLD.village.z + Math.sin(S.menuAngle) * 430;
    S.pos.set(cx, 215 + Math.sin(simTime * 0.3) * 16, cz);
    S.heading = Math.atan2(-Math.sin(S.menuAngle), -Math.cos(S.menuAngle)) + Math.PI;
    S.roll = 0.42; S.pitch = 0.02; S.speed = 54; S.throttle = 0.62;
    const orbit = S.menuAngle + 2.4;
    camera.position.set(
      S.pos.x + Math.cos(orbit) * 46, S.pos.y + 13, S.pos.z + Math.sin(orbit) * 46);
    camera.lookAt(S.pos.x, S.pos.y + 2, S.pos.z);
    camera.fov += (58 - camera.fov) * dt * 2;
    camera.updateProjectionMatrix();
    return;
  }
  const fwd = forwardVector();
  if (S.cameraMode === 1) {
    // Cockpit: just behind the glasshouse, nose and props in frame.
    camera.position.copy(S.pos).addScaledVector(fwd, 2.5).add(new THREE.Vector3(0, 2.1, 0));
    camLook.copy(S.pos).addScaledVector(fwd, 120);
    camera.lookAt(camLook);
    camera.rotateZ(-S.roll * 0.85);
  } else if (S.cameraMode === 2) {
    camera.position.set(WORLD.village.x + 60, 120, WORLD.village.z + 190);
    camera.lookAt(S.pos);
  } else {
    const desired = S.pos.clone().addScaledVector(fwd, -36)
      .add(new THREE.Vector3(0, 11.5, 0));
    camPos.lerp(desired, Math.min(1, dt * 3.4));
    camera.position.copy(camPos);
    camLook.copy(S.pos).addScaledVector(fwd, 46).add(new THREE.Vector3(0, 3, 0));
    camera.lookAt(camLook);
    camera.rotateZ(-S.roll * 0.22);
  }
  if (S.shake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * S.shake * 1.6;
    camera.position.y += (Math.random() - 0.5) * S.shake * 1.6;
    S.shake *= Math.pow(0.12, dt);
  }
  const targetFov = 60 + Math.max(0, S.speed - 55) * 0.22;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 2.5);
  camera.updateProjectionMatrix();
}

// ---------------- presentation sync ----------------
function syncAircraft(dt) {
  aircraft.group.position.copy(S.pos);
  aircraft.group.rotation.set(0, 0, 0);
  aircraft.group.rotateY(-S.heading);
  aircraft.body.rotation.set(S.pitch, 0, -S.roll);
  aircraft.spinProps(dt, S.mode === 'menu' ? 0.62 : S.throttle);
  aircraft.blinkLights(simTime);
  // Exhaust vapour trail behind both nacelles.
  const ts = aircraft.trailState;
  if (S.speed > 24) {
    const back = forwardVector().multiplyScalar(-9);
    for (const side of [-4.6, 4.6]) {
      const right = new THREE.Vector3(Math.cos(S.heading), 0, Math.sin(S.heading));
      const p = S.pos.clone().add(back).addScaledVector(right, side)
        .add(new THREE.Vector3(0, 0.6, 0));
      const i = ts.head; ts.head = (ts.head + 1) % ts.ages.length;
      ts.pos[i * 3] = p.x; ts.pos[i * 3 + 1] = p.y; ts.pos[i * 3 + 2] = p.z;
      ts.ages[i] = 0;
    }
  }
  for (let i = 0; i < ts.ages.length; i++) {
    ts.ages[i] += dt;
    if (ts.ages[i] > 1.6) ts.pos[i * 3 + 1] = -500;
    else ts.pos[i * 3 + 1] += dt * 1.6;
  }
  aircraft.trail.geometry.attributes.position.needsUpdate = true;
  // Active ring pulses so the eye finds it.
  for (const mesh of objectiveMeshes) {
    if (mesh.userData.torus && mesh.userData.objectiveIndex === S.objectiveIndex) {
      const s = 1 + Math.sin(simTime * 3.2) * 0.035;
      mesh.scale.set(s, s, 1);
    }
    if (mesh.userData.beacon) {
      mesh.userData.beacon.material.opacity = 0.2 + 0.14 * Math.sin(simTime * 2.6);
    }
  }
}

function syncHud() {
  const obj = objective();
  let dist = null, bearing = null;
  if (obj && obj.kind !== 'land') {
    const oy = obj.kind === 'ring' ? obj.y : terrainHeight(obj.x, obj.z);
    dist = S.pos.distanceTo(new THREE.Vector3(obj.x, oy, obj.z));
    bearing = bearingTo(obj.x, obj.z);
  } else if (obj) {
    dist = Math.hypot(S.pos.x - WORLD.runway.x, S.pos.z - WORLD.runway.z);
    bearing = bearingTo(WORLD.runway.x, WORLD.runway.z);
  }
  const markers = mission().objectives
    .map((o, i) => o.kind === 'land'
      ? { x: WORLD.runway.x, z: WORLD.runway.z, active: i === S.objectiveIndex }
      : { x: o.x, z: o.z, active: i === S.objectiveIndex })
    .filter((_, i) => i >= S.objectiveIndex);
  hud.update({
    headingDeg: headingDeg(),
    speedKmh: S.speed * 3.6,
    altM: Math.max(0, S.pos.y - terrainHeight(S.pos.x, S.pos.z)),
    vspeed: S.vspeed || 0,
    pitch: S.pitch, roll: S.roll,
    fuel: S.fuel, hull: S.hull, throttle: S.throttle,
    score: S.score, combo: S.combo, timeLeft: S.timeLeft,
    missionName: mission().name,
    objectiveLabel: obj ? obj.label : 'Sortie complete',
    objectiveDistM: dist, objectiveBearingDeg: bearing,
    windMs: mission().wind, plane: S.pos, markers,
  });
}

// ---------------- input & menus ----------------
addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  audio.ensure();
  if (S.mode === 'flying') {
    if (e.code === 'Space') dropCrate();
    if (e.code === 'KeyC') {
      S.cameraMode = (S.cameraMode + 1) % 3;
      hud.callout(['Chase camera', 'Cockpit camera', 'Tower camera'][S.cameraMode], 1.3);
      snapCamera();
    }
    if (e.code === 'KeyR') startMission(S.missionIndex);
    if (e.code === 'KeyM') hud.callout(audio.toggleMute() ? 'Muted' : 'Sound on', 1.2);
    if (e.code === 'KeyP' || e.code === 'Escape') pauseGame(true);
  } else if (S.mode === 'paused' && (e.code === 'KeyP' || e.code === 'Escape')) {
    pauseGame(false);
  } else if (S.mode === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
    startMission(0);
  }
});
addEventListener('keyup', e => keys.delete(e.code));

function pauseGame(on) {
  if (on && S.mode === 'flying') {
    S.mode = 'paused';
    document.getElementById('pause-screen').classList.remove('hidden');
  } else if (!on && S.mode === 'paused') {
    S.mode = 'flying';
    document.getElementById('pause-screen').classList.add('hidden');
  }
}

function buildMenus() {
  const list = document.getElementById('mission-list');
  MISSIONS.forEach((m, i) => {
    const best = Number(localStorage.getItem('aurora-medevac-best-' + m.id) || 0);
    const btn = document.createElement('button');
    btn.className = 'mission-btn';
    btn.innerHTML = `<div class="num">SORTIE ${i + 1} · ${m.sky.toUpperCase()}</div>
      <div class="name">${m.name.split('· ')[1]}</div>
      <div class="brief">${m.brief}</div>
      <div class="best">${best ? 'Best score ' + best.toLocaleString('en-US') : 'Not flown yet — the coast is waiting'}</div>`;
    btn.addEventListener('click', () => startMission(i));
    list.appendChild(btn);
  });
  document.getElementById('controls-grid').innerHTML =
    CONTROLS.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('');
  document.getElementById('result-next').addEventListener('click', () =>
    startMission((S.missionIndex + 1) % MISSIONS.length));
  document.getElementById('result-menu').addEventListener('click', showMenu);
  document.getElementById('pause-resume').addEventListener('click', () => pauseGame(false));
  document.getElementById('pause-menu').addEventListener('click', showMenu);
}

function showMenu() {
  S.mode = 'menu';
  clearObjectives();
  world.setMood('dawn');
  document.getElementById('title-screen').classList.remove('hidden');
  document.getElementById('result-screen').classList.add('hidden');
  document.getElementById('pause-screen').classList.add('hidden');
  hud.show(false);
  buildMenusRefresh();
}
function buildMenusRefresh() {
  document.getElementById('mission-list').innerHTML = '';
  document.getElementById('controls-grid').innerHTML = '';
  buildMenus();
}

// ---------------- screenshot staging ----------------
// ?shot=cover|drop|canyon|night|title stages a real moment of the game
// with a fixed seed and freezes physics; rendering, props, aurora and
// HUD stay live so the screenshot is the game's own frame.
function stageShot(name) {
  if (name === 'title') { showMenu(); return; }
  const setups = {
    cover: () => {
      startMission(0);
      S.pos.set(72, 164, 1022);
      S.heading = aimHeadingAt(0, 760) + 0.14; S.roll = -0.38; S.pitch = 0.03;
      S.speed = 57; S.score = 450; S.combo = 3; S.fuel = 88;
      hud.callout('Supply ring over the harbour', 9);
    },
    drop: () => {
      startMission(0);
      S.objectiveIndex = 3; refreshObjectiveHighlight();
      S.pos.set(-348, 222, 6);
      S.heading = aimHeadingAt(-560, -220) + 0.1; S.roll = 0.3; S.pitch = -0.02;
      S.speed = 49; S.score = 1250; S.combo = 3; S.fuel = 74;
      dropCrate();
      if (S.crate) {
        S.crate.mesh.position.set(-448, 148, -104);
        S.crate.vel.set(-14, -8, -15);
      }
      hud.callout('Medicine away — watch the chute!', 9);
    },
    canyon: () => {
      startMission(1);
      S.objectiveIndex = 1; refreshObjectiveHighlight();
      S.pos.set(468, 196, 430);
      S.heading = aimHeadingAt(640, 180) - 0.13; S.roll = 0.46; S.pitch = 0.01;
      S.speed = 63; S.score = 600; S.combo = 2; S.fuel = 81;
      hud.callout('Gate between the skerries — mind the gusts', 9);
    },
    night: () => {
      startMission(2);
      S.objectiveIndex = 4; refreshObjectiveHighlight();
      S.pos.set(20, 74, 1042);
      S.heading = aimHeadingAt(0, 620); S.roll = -0.12; S.pitch = -0.07;
      S.speed = 44; S.throttle = 0.38; S.score = 2100; S.combo = 4; S.fuel = 31;
      hud.callout('Final approach — runway lights ahead', 9);
    },
  };
  (setups[name] || setups.cover)();
  S.shotFrozen = true;
  snapCamera();
  // Settle the chase camera into its flying position for the frame.
  for (let i = 0; i < 40; i++) updateCamera(1 / 30);
  syncAircraft(0.016);
  syncHud();
}

// ---------------- main loop ----------------
world.setMood('dawn');
buildMenus();
if (SHOT) stageShot(SHOT);

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  simTime += dt;
  world.tick(simTime);
  if (S.mode === 'flying' && !S.shotFrozen) {
    updateFlight(dt);
    updateCrate(dt);
    audio.setFlight(S.throttle, S.speed, S.stalled && !S.grounded);
  }
  if (S.mode !== 'paused') {
    updateCamera(dt);
    syncAircraft(dt);
  }
  if (S.mode === 'flying' || S.mode === 'paused') syncHud();
  renderer.render(scene, camera);
  if (SHOT && !window.__shotReady) window.__shotReady = true;
}
frame();

// Hooks for automated playtests (not used by the game itself).
window.__game = {
  state: S, startMission, dropCrate,
  objective: () => objective(),
  terrainHeight,
};
