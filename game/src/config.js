// Sunhaven Skimmer — shared constants: island layout, course, flight envelope, palette.
// World units are metres. x = east, z = north, y = up. Heading 0 faces north (+z).

export const ISLAND = {
  radius: 2700,          // coastline roughly inside this
  peak: { x: -1150, z: 950, height: 430 },   // Mount Cinder, north-west
  town: { x: 1180, z: -520, radius: 430 },   // Sunhaven town, south-east coast
  runway: { x: 760, z: -1180, heading: 0.62, length: 640, width: 46 },
  lighthouse: { x: 1980, z: 260 },
  windFarm: { x: -420, z: 1560 },
  harbor: { x: 1620, z: -980 },
};

export const FLIGHT = {
  minSpeed: 26,          // m/s, stall warning below 34
  cruiseSpeed: 58,
  maxSpeed: 104,         // with boost
  boostAccel: 26,
  throttleAccel: 15,
  turnRate: 0.85,        // rad/s at full bank
  pitchRate: 0.62,       // rad/s
  maxPitch: 0.72,
  maxBank: 1.05,
  gravitySink: 4.2,      // m/s of sink traded against speed in a climb
  ceiling: 980,
};

export const COURSE = {
  ringRadius: 34,
  parSeconds: 165,
  comboWindow: 14,       // seconds to reach the next ring and keep the combo
  ringBaseScore: 500,
  centreBonus: 400,
  landingBonus: 2500,
};

// The 12-ring tour of the island: sea approach, coast, river valley, town,
// lighthouse, mountain saddle, wind farm, harbour, then home to the strip.
// `y` is altitude above sea level; `face` is the heading the ring faces.
export const RINGS = [
  { x: 420,   z: -2150, y: 150, face: 0.15, label: 'South Approach' },
  { x: 900,   z: -1620, y: 170, face: 0.75, label: 'Coral Bay' },
  { x: 1420,  z: -1010, y: 185, face: 0.55, label: 'Harbour Mouth' },
  { x: 1240,  z: -430,  y: 215, face: -0.25, label: 'Sunhaven Roofs' },
  { x: 1720,  z: 120,   y: 200, face: 0.85, label: 'Lighthouse Point' },
  { x: 1180,  z: 760,   y: 250, face: -0.85, label: 'Riverbend' },
  { x: 430,   z: 1080,  y: 340, face: -1.25, label: 'Cinder Saddle' },
  { x: -330,  z: 1500,  y: 360, face: -1.65, label: 'Wind Farm' },
  { x: -1550, z: 650,   y: 505, face: -2.5, label: 'Peak Shoulder' },
  { x: -1620, z: 260,   y: 375, face: 2.95, label: 'West Cliffs' },
  { x: -1050, z: -760,  y: 215, face: 2.25, label: 'Pine Flats' },
  { x: 60,    z: -1520, y: 165, face: 1.35, label: 'Final Gate' },
];

export const START = { x: 180, z: -2620, y: 175, heading: 0.12, speed: 60 };

export const PALETTE = {
  skyTop: '#2e7fd9',
  skyMid: '#79b8ec',
  skyHorizon: '#dff2fb',
  sun: '#fff3c4',
  waterDeep: '#14608f',
  waterShallow: '#2fa3c7',
  hudInk: '#eaf6ff',
  hudDim: '#9fd0ee',
  hudPanel: 'rgba(8, 32, 54, 0.74)',
  hudEdge: 'rgba(140, 210, 255, 0.55)',
  accent: '#ffb02e',
  good: '#53e0a0',
  danger: '#ff5d5d',
  ringNext: '#ffd23e',
  ringLater: 'rgba(120, 220, 255, 0.75)',
  ringDone: 'rgba(83, 224, 160, 0.55)',
};

export const KEYS_HELP = [
  ['Mouse', 'steer (move to bank & climb)'],
  ['A / D or ← →', 'bank left / right'],
  ['W / S or ↑ ↓', 'climb / dive'],
  ['+ / −', 'throttle up / down'],
  ['Shift', 'boost'],
  ['Space', 'air brake'],
  ['C', 'chase / cockpit camera'],
  ['P', 'pause'],
  ['H', 'help'],
  ['M', 'mute'],
  ['R', 'restart run'],
];
