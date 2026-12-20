// The Shattered Coast: analytic terrain (one height function drives both
// the mesh and collision), sea ice, sky dome with aurora ribbons, the
// Port Sable village, pine forest, skerries and the ice runway.
import * as THREE from '../vendor/three.module.min.js';
import { WORLD, PALETTE } from './config.js';

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Deterministic pseudo-random from a seed, so every load builds the
// same coast and screenshots stage identically.
export function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Terrain height in metres. Rolling snowfields, a mountain wall to the
// north and east, Skerry Canyon carved along x≈560, and flat pads for
// the runway and village so landings and houses sit level.
export function terrainHeight(x, z) {
  let h = 14
    + 10 * Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013)
    + 7 * Math.sin(x * 0.0042) * Math.sin(z * 0.0037 + 0.6)
    + 3.5 * Math.sin(x * 0.011 + z * 0.006);
  // Mountain walls: north (z < -900) and east (x > 950).
  h += 260 * Math.pow(smoothstep(-850, -1900, z), 1.6);
  h += 230 * Math.pow(smoothstep(900, 1950, x), 1.6);
  h += 150 * Math.pow(smoothstep(-1150, -2000, x), 1.7); // glacier shoulder west
  // Skerry Canyon: a winding channel the second sortie threads.
  const canyonX = 560 + 130 * Math.sin(z * 0.0022);
  const canyonDist = Math.abs(x - canyonX);
  const canyonMask = smoothstep(700, 300, z) * smoothstep(-1050, -700, z);
  h += canyonMask * 95 * smoothstep(90, 340, canyonDist);
  h -= canyonMask * 26 * smoothstep(160, 0, canyonDist);
  // Frozen lake basin west.
  const lake = Math.hypot(x + 700, z - 250);
  h = h * (1 - 0.75 * smoothstep(420, 180, lake)) + 3 * smoothstep(420, 180, lake);
  // Flat pads: runway strip and village.
  const rw = WORLD.runway;
  const runwayMask = smoothstep(rw.width * 2.6, rw.width * 0.9, Math.abs(x - rw.x))
    * smoothstep(rw.length * 0.72, rw.length * 0.52, Math.abs(z - rw.z));
  h = h * (1 - runwayMask) + 6 * runwayMask;
  const vd = Math.hypot(x - WORLD.village.x, z - WORLD.village.z);
  const villageMask = smoothstep(300, 130, vd);
  h = h * (1 - villageMask) + 9 * villageMask;
  return h;
}

function buildTerrain() {
  const seg = 150;
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const snow = new THREE.Color(PALETTE.snow);
  const ice = new THREE.Color(PALETTE.ice);
  const rock = new THREE.Color(PALETTE.rock);
  const tundra = new THREE.Color(0x8fa3a0);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const slope = Math.abs(terrainHeight(x + 14, z) - h) + Math.abs(terrainHeight(x, z + 14) - h);
    c.copy(snow);
    if (h < 7) c.lerp(ice, 0.75);                       // sea-ice shelf
    else if (h < 20) c.lerp(tundra, 0.35);
    if (slope > 9) c.lerp(rock, Math.min(0.85, (slope - 9) / 16));
    if (h > 150) c.lerp(new THREE.Color(0xffffff), 0.5); // high snowfields
    const jitter = 0.985 + 0.025 * Math.sin(x * 0.35 + z * 0.21);
    colors[i * 3] = c.r * jitter; colors[i * 3 + 1] = c.g * jitter; colors[i * 3 + 2] = c.b * jitter;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function buildSea() {
  const geo = new THREE.CircleGeometry(3400, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1b4d6b, roughness: 0.32, metalness: 0.1,
    transparent: true, opacity: 0.92,
  });
  const sea = new THREE.Mesh(geo, mat);
  sea.position.y = 1.2;
  return sea;
}

// Gradient sky dome + stars; uniforms re-tinted per sortie (dawn/day/night).
function buildSky() {
  const uniforms = {
    topColor: { value: new THREE.Color(PALETTE.dawnSkyTop) },
    lowColor: { value: new THREE.Color(PALETTE.dawnSkyLow) },
    sunDir: { value: new THREE.Vector3(-0.55, 0.18, -0.8).normalize() },
    sunColor: { value: new THREE.Color(0xffb36b) },
    starAmount: { value: 0.25 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 topColor; uniform vec3 lowColor;
      uniform vec3 sunDir; uniform vec3 sunColor; uniform float starAmount;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
      void main() {
        float t = clamp(vDir.y * 1.6 + 0.22, 0.0, 1.0);
        vec3 col = mix(lowColor, topColor, pow(t, 0.72));
        float sun = pow(max(dot(normalize(vDir), sunDir), 0.0), 220.0);
        float glow = pow(max(dot(normalize(vDir), sunDir), 0.0), 6.0);
        col += sunColor * (sun * 1.15 + glow * 0.22);
        vec3 cell = floor(normalize(vDir) * 160.0);
        float star = step(0.997, hash(cell)) * starAmount * smoothstep(0.05, 0.45, vDir.y);
        col += vec3(star);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return { mesh: new THREE.Mesh(new THREE.SphereGeometry(3600, 32, 18), mat), uniforms };
}

// Aurora: three translucent ribbons with a travelling sine shimmer.
function buildAurora() {
  const group = new THREE.Group();
  const ribbons = [];
  for (let i = 0; i < 3; i++) {
    const uniforms = {
      uTime: { value: 0 }, uStrength: { value: 0.0 },
      uHue: { value: i * 0.35 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `
        varying vec2 vUv; uniform float uTime;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.y += sin(uv.x * 14.0 + uTime * 0.35) * 46.0;
          p.z += cos(uv.x * 9.0 + uTime * 0.22) * 70.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime; uniform float uStrength; uniform float uHue;
        void main() {
          float bands = 0.55 + 0.45 * sin(vUv.x * 60.0 + uTime * 0.8 + sin(vUv.x * 13.0) * 3.0);
          float fade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
          float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          vec3 green = vec3(0.15, 1.0, 0.55);
          vec3 violet = vec3(0.55, 0.3, 1.0);
          vec3 col = mix(green, violet, clamp(vUv.y + uHue - 0.3, 0.0, 1.0));
          gl_FragColor = vec4(col, bands * fade * edge * uStrength);
        }`,
    });
    const geo = new THREE.PlaneGeometry(3400, 420, 96, 1);
    const ribbon = new THREE.Mesh(geo, mat);
    ribbon.position.set(-200 + i * 260, 780 + i * 130, -1500 - i * 220);
    ribbon.rotation.set(0.32, 0.12 * (i - 1), 0.05);
    group.add(ribbon);
    ribbons.push(uniforms);
  }
  return { group, ribbons };
}

function instanced(geo, mat, transforms) {
  const mesh = new THREE.InstancedMesh(geo, mat, transforms.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  transforms.forEach((t, i) => {
    e.set(t.rx || 0, t.ry || 0, t.rz || 0); q.setFromEuler(e);
    m.compose(new THREE.Vector3(t.x, t.y, t.z), q,
      new THREE.Vector3(t.sx || t.s || 1, t.sy || t.s || 1, t.sz || t.s || 1));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function buildForest(rand) {
  const spots = [];
  for (let i = 0; i < 2600 && spots.length < 850; i++) {
    const x = (rand() - 0.5) * 3400, z = (rand() - 0.5) * 3400;
    const h = terrainHeight(x, z);
    if (h < 10 || h > 95) continue;
    if (Math.hypot(x - WORLD.village.x, z - WORLD.village.z) < 190) continue;
    if (Math.abs(x) < 90 && Math.abs(z - WORLD.runway.z) < 330) continue;
    spots.push({ x, z, h, s: 0.75 + rand() * 0.9, ry: rand() * Math.PI * 2 });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.55, 3.4, 5);
  const crownGeo = new THREE.ConeGeometry(3.1, 11, 7);
  const snowGeo = new THREE.ConeGeometry(2.0, 6.5, 7);
  const trunks = instanced(trunkGeo,
    new THREE.MeshStandardMaterial({ color: 0x4a3423, roughness: 1 }),
    spots.map(p => ({ x: p.x, y: p.h + 1.6 * p.s, z: p.z, s: p.s, ry: p.ry })));
  const crowns = instanced(crownGeo,
    new THREE.MeshStandardMaterial({ color: PALETTE.pine, roughness: 0.95 }),
    spots.map(p => ({ x: p.x, y: p.h + 8 * p.s, z: p.z, s: p.s, ry: p.ry })));
  const caps = instanced(snowGeo,
    new THREE.MeshStandardMaterial({ color: 0xf4f9fc, roughness: 0.9 }),
    spots.map(p => ({ x: p.x, y: p.h + 11.4 * p.s, z: p.z, s: p.s, ry: p.ry })));
  const g = new THREE.Group();
  g.add(trunks, crowns, caps);
  return g;
}

function buildVillage(rand) {
  const g = new THREE.Group();
  const wallColors = [0xb8452f, 0xd9a441, 0x3f6d8e, 0xe8e0d0, 0x7a4a63, 0x4d7a52];
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf2f6f9, roughness: 0.9 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xffc46b, emissive: 0xff9d2e, emissiveIntensity: 1.6,
  });
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2, d = 30 + rand() * 165;
    const x = WORLD.village.x + Math.cos(a) * d;
    const z = WORLD.village.z + Math.sin(a) * d * 0.8;
    const h = terrainHeight(x, z);
    const w = 9 + rand() * 7, dep = 8 + rand() * 6, ht = 5.5 + rand() * 3.5;
    const house = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, ht, dep),
      new THREE.MeshStandardMaterial({ color: wallColors[i % wallColors.length], roughness: 0.85 }));
    walls.position.y = ht / 2;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, dep) * 0.78, 4.2, 4), roofMat);
    roof.position.y = ht + 2.1; roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / Math.max(w, dep), 1, dep / Math.max(w, dep));
    house.add(walls, roof);
    for (let k = 0; k < 3; k++) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.6), windowMat);
      win.position.set(-w / 3 + k * w / 3, ht * 0.55, dep / 2 + 0.06);
      house.add(win);
    }
    house.position.set(x, h, z);
    house.rotation.y = rand() * Math.PI;
    g.add(house);
  }
  // Lighthouse on the harbour point, with a rotating beam cone.
  const lh = new THREE.Group();
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 30, 10),
    new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.8 }));
  tower.position.y = 15;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 4.0, 7, 10),
    new THREE.MeshStandardMaterial({ color: PALETTE.rescueRed, roughness: 0.8 }));
  stripe.position.y = 19;
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffc94d, emissiveIntensity: 2.4 }));
  lamp.position.y = 31.5;
  const beam = new THREE.Mesh(new THREE.ConeGeometry(9, 150, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffe9a8, transparent: true, opacity: 0.13,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
  beam.rotation.z = Math.PI / 2; beam.position.set(75, 31.5, 0);
  const beamPivot = new THREE.Group();
  beamPivot.add(beam);
  lh.add(tower, stripe, lamp, beamPivot);
  lh.position.set(-90, terrainHeight(-90, 90), 90);
  g.add(lh);
  g.userData.beamPivot = beamPivot;
  return g;
}

function buildRunway() {
  const g = new THREE.Group();
  const rw = WORLD.runway;
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(rw.width, rw.length),
    new THREE.MeshStandardMaterial({ color: 0x9fc9d8, roughness: 0.35 }));
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(rw.x, 6.25, rw.z);
  g.add(strip);
  // Centreline dashes and threshold bars, painted on the ice.
  const paint = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (let i = 0; i < 11; i++) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 16), paint);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(rw.x, 6.4, rw.z - rw.length / 2 + 30 + i * 36);
    g.add(dash);
  }
  for (const end of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(3, 22), paint);
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(rw.x + i * 6, 6.4, rw.z + end * (rw.length / 2 - 16));
      g.add(bar);
    }
  }
  // Edge lights: amber posts down both sides — the night landing picture.
  const lightGeo = new THREE.SphereGeometry(0.85, 8, 6);
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xffc46b, emissive: 0xffa02e, emissiveIntensity: 2.2,
  });
  const posts = [];
  for (let i = 0; i <= 14; i++) {
    const z = rw.z - rw.length / 2 + i * (rw.length / 14);
    posts.push({ x: rw.x - rw.width / 2 - 3, y: 7.6, z });
    posts.push({ x: rw.x + rw.width / 2 + 3, y: 7.6, z });
  }
  g.add(instanced(lightGeo, lightMat, posts));
  // Two hangars and a fuel shed beside the strip.
  const hangarMat = new THREE.MeshStandardMaterial({ color: 0x74655a, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xeef4f8, roughness: 0.85 });
  for (const [hx, hz, ry] of [[-72, 520, 0.2], [-78, 700, -0.15], [66, 640, 0.1]]) {
    const hangar = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(34, 13, 26), hangarMat);
    body.position.y = 6.5;
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 34, 12, 1, false, 0, Math.PI), roofMat);
    roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2;
    roof.position.y = 13; roof.scale.set(1, 1, 0.55);
    hangar.add(body, roof);
    hangar.position.set(hx, 6, hz); hangar.rotation.y = ry;
    g.add(hangar);
  }
  return g;
}

function buildClouds(rand) {
  const spots = [];
  for (let i = 0; i < 46; i++) {
    const cx = (rand() - 0.5) * 3800, cy = 640 + rand() * 320, cz = (rand() - 0.5) * 3800;
    for (let puff = 0; puff < 4; puff++) {
      spots.push({
        x: cx + (rand() - 0.5) * 150, y: cy + (rand() - 0.5) * 26,
        z: cz + (rand() - 0.5) * 80,
        sx: 46 + rand() * 62, sy: 17 + rand() * 15, sz: 34 + rand() * 40,
        ry: rand() * Math.PI,
      });
    }
  }
  const mat = new THREE.MeshBasicMaterial({
    color: 0xf7fafc, transparent: true, opacity: 0.1, depthWrite: false,
  });
  return instanced(new THREE.SphereGeometry(1, 10, 7), mat, spots);
}

export function buildWorld(scene) {
  const rand = seededRandom(20261220);
  const sky = buildSky();
  scene.add(sky.mesh);
  const aurora = buildAurora();
  scene.add(aurora.group);
  scene.add(buildTerrain());
  scene.add(buildSea());
  scene.add(buildForest(rand));
  const village = buildVillage(rand);
  scene.add(village);
  scene.add(buildRunway());
  scene.add(buildClouds(rand));
  scene.fog = new THREE.Fog(0xd8e6ee, 900, 3400);

  const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x5a6a72, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd9a8, 2.1);
  sun.position.set(-900, 520, -1300);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x8fb8dd, 0.35);
  fill.position.set(800, 400, 900);
  scene.add(fill);

  const moods = {
    dawn: {
      top: PALETTE.dawnSkyTop, low: PALETTE.dawnSkyLow, sun: 0xffb36b,
      sunPos: [-900, 300, -1300], sunI: 2.0, hemiI: 0.8, fog: 0xe8c9a8,
      stars: 0.3, aurora: 0.22,
    },
    day: {
      top: PALETTE.daySkyTop, low: PALETTE.daySkyLow, sun: 0xfff2d8,
      sunPos: [-500, 1100, -700], sunI: 2.5, hemiI: 1.05, fog: 0xd8e6ee,
      stars: 0.0, aurora: 0.0,
    },
    night: {
      top: PALETTE.nightSkyTop, low: PALETTE.nightSkyLow, sun: 0x9fc4ff,
      sunPos: [700, 800, -500], sunI: 0.34, hemiI: 0.2, fog: 0x0a1a28,
      stars: 1.0, aurora: 0.85,
    },
  };

  return {
    setMood(name) {
      const m = moods[name] || moods.day;
      sky.uniforms.topColor.value.setHex(m.top);
      sky.uniforms.lowColor.value.setHex(m.low);
      sky.uniforms.sunColor.value.setHex(m.sun);
      sky.uniforms.sunDir.value.set(...m.sunPos).normalize();
      sky.uniforms.starAmount.value = m.stars;
      sun.color.setHex(m.sun);
      sun.position.set(...m.sunPos);
      sun.intensity = m.sunI;
      hemi.intensity = m.hemiI;
      scene.fog.color.setHex(m.fog);
      aurora.ribbons.forEach(u => { u.uStrength.value = m.aurora; });
    },
    tick(t) {
      aurora.ribbons.forEach(u => { u.uTime.value = t; });
      if (village.userData.beamPivot) village.userData.beamPivot.rotation.y = t * 0.45;
    },
  };
}

// A glowing objective ring: torus + inner disc shimmer + corner pylons.
export function buildRing(radius, active) {
  const g = new THREE.Group();
  const color = active ? PALETTE.ringNext : PALETTE.ring;
  const torus = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 1.7, 10, 44),
    new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: active ? 1.5 : 0.65,
      roughness: 0.4,
    }));
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(radius - 1, 36),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: active ? 0.13 : 0.05,
      side: THREE.DoubleSide, depthWrite: false,
    }));
  g.add(torus, disc);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.7, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: color, emissiveIntensity: 2 }));
    bulb.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
    g.add(bulb);
  }
  g.userData.torus = torus;
  return g;
}

// Drop target: concentric painted rings on the snow plus a flare beacon.
export function buildDropTarget(radius) {
  const g = new THREE.Group();
  const rings = [
    [radius, PALETTE.target], [radius * 0.66, 0xffffff], [radius * 0.36, PALETTE.target],
  ];
  rings.forEach(([r, color], i) => {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 36),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.82 - i * 0.12 }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.35 + i * 0.22;
    g.add(disc);
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 3.2, 130, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xff7a4d, transparent: true, opacity: 0.28,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
  beacon.position.y = 65;
  g.add(beacon);
  const flare = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffd9a8, emissive: 0xff8a3d, emissiveIntensity: 3 }));
  flare.position.y = 3;
  g.add(flare);
  g.userData.beacon = beacon;
  return g;
}
