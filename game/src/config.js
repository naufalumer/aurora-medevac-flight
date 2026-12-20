// Aurora Medevac — mission table, palette and flight tuning.
// A polar rescue twin-prop flying supply and medevac sorties over the
// Shattered Coast: dawn supply drops, a crosswind canyon run, and a
// night landing under the aurora on the ice runway at Port Sable.

export const WORLD = {
  size: 4200,          // terrain plane edge, metres
  seaLevel: 0,
  runway: { x: 0, z: 620, heading: 0, length: 420, width: 34 },
  village: { x: -260, z: 300 },
};

export const FLIGHT = {
  maxSpeed: 92,        // m/s at full throttle, level
  minSpeed: 16,        // below this the wing stalls
  cruiseThrottle: 0.62,
  turnRate: 0.85,      // rad/s at full bank
  pitchRate: 0.9,
  rollRate: 2.6,
  gravityPull: 26,     // speed traded for climb / dive
  fuelBurn: 0.55,      // units per second at full throttle
};

export const PALETTE = {
  dawnSkyTop: 0x27497e, dawnSkyLow: 0xe9b083,
  daySkyTop: 0x2e6fb7, daySkyLow: 0xcfe8f5,
  nightSkyTop: 0x050914, nightSkyLow: 0x123a4a,
  snow: 0xeaf2f8, ice: 0xbfe3ef, rock: 0x5b6a7a, pine: 0x1e4d3a,
  rescueRed: 0xd9382b, rescueWhite: 0xf7f4ec, brass: 0xc98f3d,
  ring: 0xffc94d, ringNext: 0x53ffd8, target: 0xff5a4d,
};

// Objective kinds: "ring" fly through, "drop" release a crate over the
// target (Space), "land" touch down on the ice runway and stop.
export const MISSIONS = [
  {
    id: 'first-light',
    name: 'Sortie 1 · First Light Supply',
    brief: 'Dawn over Port Sable. Thread the supply rings, drop medicine to the fishing camp, then land on the ice.',
    sky: 'dawn', wind: 0.0, fuel: 100, par: 150,
    start: { x: 0, y: 150, z: 1180, heading: 0, speed: 52 },
    objectives: [
      { kind: 'ring', x: 0, y: 150, z: 760, r: 34, label: 'Supply ring over the harbour' },
      { kind: 'ring', x: -240, y: 170, z: 380, r: 32, label: 'Ring above the village roofs' },
      { kind: 'ring', x: -520, y: 140, z: -40, r: 30, label: 'Ring at the fishing camp' },
      { kind: 'drop', x: -560, z: -220, r: 46, label: 'Drop the medicine crate (Space)' },
      { kind: 'land', label: 'Land on the Port Sable ice runway' },
    ],
  },
  {
    id: 'canyon-crosswind',
    name: 'Sortie 2 · Canyon Crosswind',
    brief: 'A supply run through Skerry Canyon. Gusts shove the airframe sideways — bank into the wind and keep the gates centred.',
    sky: 'day', wind: 7.5, fuel: 92, par: 170,
    start: { x: 620, y: 210, z: 980, heading: -0.23, speed: 58 },
    objectives: [
      { kind: 'ring', x: 520, y: 200, z: 560, r: 30, label: 'Canyon mouth gate' },
      { kind: 'ring', x: 640, y: 175, z: 180, r: 28, label: 'Gate between the skerries' },
      { kind: 'ring', x: 470, y: 195, z: -180, r: 28, label: 'Gate under the ice arch' },
      { kind: 'ring', x: 620, y: 160, z: -540, r: 27, label: 'Last canyon gate' },
      { kind: 'drop', x: 300, z: -820, r: 44, label: 'Drop supplies to the weather station (Space)' },
      { kind: 'land', label: 'Bring her home to the ice runway' },
    ],
  },
  {
    id: 'aurora-medevac',
    name: 'Sortie 3 · Aurora Medevac',
    brief: 'Night. A climber waits on the glacier with a flare. Follow the lit rings, drop the rescue kit, and land by runway lights alone.',
    sky: 'night', wind: 3.5, fuel: 78, par: 190,
    start: { x: -760, y: 240, z: 900, heading: 0.28, speed: 56 },
    objectives: [
      { kind: 'ring', x: -620, y: 230, z: 420, r: 32, label: 'Lit ring over the frozen lake' },
      { kind: 'ring', x: -880, y: 260, z: -60, r: 30, label: 'Ring on the glacier shoulder' },
      { kind: 'drop', x: -820, z: -430, r: 48, label: 'Drop the rescue kit by the flare (Space)' },
      { kind: 'ring', x: -420, y: 210, z: -640, r: 30, label: 'Turn for home — ring over the headland' },
      { kind: 'land', label: 'Night landing on the lit ice runway' },
    ],
  },
];

export const CONTROLS = [
  ['W / S or ↑ / ↓', 'pitch down / up (stick)'],
  ['A / D or ← / →', 'bank left / right'],
  ['Q / E', 'rudder'],
  ['Shift / Ctrl', 'throttle up / down'],
  ['Space', 'drop cargo crate'],
  ['C', 'camera: chase / cockpit / tower'],
  ['P or Esc', 'pause'],
  ['R', 'restart sortie'],
  ['M', 'mute'],
];
