// The rescue twin-prop "Sable-2": built from primitives — white fuselage
// with red cheatline and rescue crosses, high wing, twin nacelles with
// spinning three-blade props, glass cockpit, skis for the ice runway,
// blinking nav lights and a soft exhaust trail.
import * as THREE from '../vendor/three.module.min.js';
import { PALETTE } from './config.js';

const MAT = {
  white: new THREE.MeshStandardMaterial({ color: PALETTE.rescueWhite, roughness: 0.42, metalness: 0.12 }),
  red: new THREE.MeshStandardMaterial({ color: PALETTE.rescueRed, roughness: 0.45, metalness: 0.1 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x232a31, roughness: 0.6, metalness: 0.3 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0x9fd4e8, roughness: 0.12, metalness: 0.55,
    emissive: 0x2a4a5e, emissiveIntensity: 0.55,
  }),
  brass: new THREE.MeshStandardMaterial({ color: PALETTE.brass, roughness: 0.35, metalness: 0.7 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.9 }),
};

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}
function cyl(r1, r2, len, mat, x = 0, y = 0, z = 0, seg = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, seg), mat);
  m.position.set(x, y, z);
  return m;
}

// A red rescue cross standing proud of a surface, from two thin boxes.
function rescueCross(size) {
  const g = new THREE.Group();
  g.add(box(size, size * 0.34, 0.14, MAT.red));
  g.add(box(size * 0.34, size, 0.14, MAT.red));
  return g;
}

function buildPropeller() {
  const g = new THREE.Group();
  const hub = cyl(0.42, 0.55, 1.1, MAT.brass);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  for (let i = 0; i < 3; i++) {
    const blade = box(0.34, 3.1, 0.1, MAT.dark, 0, 1.85, 0);
    const tip = box(0.36, 0.55, 0.11,
      new THREE.MeshStandardMaterial({ color: 0xffc94d, roughness: 0.5 }), 0, 3.25, 0);
    const arm = new THREE.Group();
    arm.add(blade, tip);
    arm.rotation.z = (i / 3) * Math.PI * 2;
    g.add(arm);
  }
  // Translucent blur disc so a spinning prop reads at speed.
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.55, 28),
    new THREE.MeshBasicMaterial({
      color: 0xdfe9ee, transparent: true, opacity: 0.16,
      side: THREE.DoubleSide, depthWrite: false,
    }));
  g.add(disc);
  g.userData.disc = disc;
  return g;
}

export function buildAircraft() {
  const plane = new THREE.Group();       // positioned / oriented by physics
  const body = new THREE.Group();        // visual bank & pitch trim
  plane.add(body);

  // Fuselage: tapered tube, nose cone, tail cone. Nose points -Z.
  const fuselage = cyl(1.55, 1.05, 13.5, MAT.white, 0, 0, 0.6, 18);
  fuselage.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.55, 18, 12), MAT.white);
  nose.scale.set(1, 0.94, 1.5); nose.position.set(0, 0, -6.1);
  const tailCone = cyl(1.05, 0.42, 4.6, MAT.white, 0, 0.35, 9.2, 14);
  tailCone.rotation.x = Math.PI / 2 - 0.07;
  body.add(fuselage, nose, tailCone);

  // Red cheatline and belly band.
  const cheat = cyl(1.58, 1.1, 11.5, MAT.red, 0, -0.52, 0.9, 18);
  cheat.rotation.x = Math.PI / 2; cheat.scale.set(1, 1, 0.42);
  body.add(cheat);

  // Cockpit glasshouse and cabin windows (lit from inside).
  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(1.42, 18, 12), MAT.glass);
  cockpit.scale.set(0.92, 0.72, 1.65); cockpit.position.set(0, 0.78, -4.4);
  body.add(cockpit);
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xffe2a8, emissive: 0xffb84d, emissiveIntensity: 1.15, roughness: 0.3,
  });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const win = box(0.1, 0.72, 0.95, windowMat, side * 1.5, 0.55, -1.6 + i * 1.7);
      win.rotation.z = side * -0.18;
      body.add(win);
    }
    const cross = rescueCross(1.9);
    cross.position.set(side * 1.62, -0.15, 3.4);
    cross.rotation.y = side * Math.PI / 2;
    body.add(cross);
  }

  // High wing with red tips and de-ice boots.
  const wing = box(21, 0.34, 3.1, MAT.white, 0, 1.62, -0.7);
  wing.rotation.z = 0.012;
  body.add(wing);
  for (const side of [-1, 1]) {
    body.add(box(2.6, 0.4, 3.14, MAT.red, side * 9.4, 1.66, -0.7));
    body.add(box(0.5, 1.15, 2.4, MAT.red, side * 10.45, 2.1, -0.7)); // winglet
    const cross = rescueCross(1.7);
    cross.rotation.x = -Math.PI / 2;
    cross.position.set(side * 6.4, 1.86, -0.7);
    body.add(cross);
  }

  // Twin nacelles + propellers.
  const props = [];
  for (const side of [-1, 1]) {
    const nacelle = cyl(0.95, 0.78, 5.6, MAT.white, side * 4.6, 1.05, -1.5, 14);
    nacelle.rotation.x = Math.PI / 2;
    const cowl = cyl(0.98, 0.95, 1.1, MAT.red, side * 4.6, 1.05, -4.1, 14);
    cowl.rotation.x = Math.PI / 2;
    const exhaust = cyl(0.16, 0.16, 1.4, MAT.dark, side * 5.35, 0.55, 0.6, 8);
    exhaust.rotation.x = Math.PI / 2;
    body.add(nacelle, cowl, exhaust);
    const prop = buildPropeller();
    prop.position.set(side * 4.6, 1.05, -4.85);
    body.add(prop);
    props.push(prop);
  }

  // Tail: fin with rescue cross, stabiliser, rudder hinge line.
  const fin = box(0.3, 3.6, 3.4, MAT.red, 0, 2.5, 10.6);
  fin.rotation.x = -0.16;
  body.add(fin);
  for (const side of [-1, 1]) {
    const cross = rescueCross(1.5);
    cross.position.set(side * 0.22, 2.7, 10.7);
    cross.rotation.y = side * Math.PI / 2;
    body.add(cross);
  }
  body.add(box(7.6, 0.28, 2.2, MAT.white, 0, 0.95, 11.0));
  body.add(box(1.9, 0.34, 2.24, MAT.red, -3.4, 0.95, 11.0));
  body.add(box(1.9, 0.34, 2.24, MAT.red, 3.4, 0.95, 11.0));

  // Ski undercarriage for the ice, with struts.
  for (const side of [-1, 1]) {
    const ski = box(0.62, 0.18, 6.4, MAT.brass, side * 1.9, -2.55, -0.6);
    const skiTip = box(0.62, 0.16, 1.5, MAT.brass, side * 1.9, -2.32, -4.3);
    skiTip.rotation.x = -0.5;
    body.add(ski, skiTip);
    for (const z of [-2.6, 1.2]) {
      const strut = cyl(0.11, 0.11, 1.9, MAT.dark, side * 1.55, -1.75, z, 8);
      strut.rotation.z = side * 0.42;
      body.add(strut);
    }
  }
  const tailSki = box(0.5, 0.16, 2.6, MAT.brass, 0, -1.15, 9.8);
  body.add(tailSki);

  // Cargo door hint + belly drop rails.
  body.add(box(1.7, 0.16, 3.4, MAT.dark, 0, -1.62, 1.8));

  // Nav lights: red port, green starboard, white tail strobe.
  const lights = {};
  const mkLight = (color, x, y, z) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 3 }));
    s.position.set(x, y, z);
    body.add(s);
    return s;
  };
  lights.port = mkLight(0xff3b30, -10.6, 1.8, -0.7);
  lights.starboard = mkLight(0x2eff7a, 10.6, 1.8, -0.7);
  lights.strobe = mkLight(0xffffff, 0, 4.5, 11.2);
  lights.beacon = mkLight(0xff3b30, 0, 2.05, 2.6);

  // Exhaust vapour: a small pooled sprite trail.
  const trailCount = 90;
  const trailGeo = new THREE.BufferGeometry();
  const trailPos = new Float32Array(trailCount * 3);
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  const puff = document.createElement('canvas');
  puff.width = puff.height = 64;
  const pctx = puff.getContext('2d');
  const grad = pctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  pctx.fillStyle = grad;
  pctx.fillRect(0, 0, 64, 64);
  const trail = new THREE.Points(trailGeo, new THREE.PointsMaterial({
    color: 0xeaf4fa, size: 2.1, map: new THREE.CanvasTexture(puff),
    transparent: true, opacity: 0.2, depthWrite: false,
  }));
  trail.frustumCulled = false;

  return {
    group: plane, body, props, lights, trail,
    trailState: { pos: trailPos, ages: new Float32Array(trailCount).fill(9), head: 0 },
    spinProps(dt, throttle) {
      const rate = 6 + throttle * 46;
      props.forEach((p, i) => {
        p.rotation.z += dt * rate * (i === 0 ? 1 : -1);
        p.userData.disc.material.opacity = 0.05 + throttle * 0.16;
      });
    },
    blinkLights(t) {
      lights.strobe.material.emissiveIntensity = (t % 1.1) < 0.07 ? 6 : 0.15;
      lights.beacon.material.emissiveIntensity = 1.2 + 2.2 * Math.max(0, Math.sin(t * 4.4));
    },
  };
}

// A supply crate with a small parachute, dropped with Space.
export function buildCrate() {
  const g = new THREE.Group();
  const crate = box(1.7, 1.7, 1.7,
    new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9 }));
  const cross = rescueCross(1.15);
  cross.position.set(0, 0, 0.9);
  const chute = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.7, 12, 1, true),
    new THREE.MeshStandardMaterial({
      color: PALETTE.rescueRed, roughness: 0.8, side: THREE.DoubleSide,
    }));
  chute.position.y = 4.6;
  g.add(crate, cross, chute);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const line = cyl(0.03, 0.03, 4.4, MAT.dark, Math.cos(a) * 1.7, 2.4, Math.sin(a) * 1.7, 4);
    line.rotation.z = Math.cos(a) * 0.72;
    line.rotation.x = -Math.sin(a) * 0.72;
    g.add(line);
  }
  return g;
}
