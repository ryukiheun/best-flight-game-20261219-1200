// Sunhaven Skimmer — shared constants: island layout, course, flight envelope, palette.
// Golden hour over the harbour: the whole game is lit by one low sun in the
// west-north-west, so every colour below is chosen for that light.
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
  thermalBonus: 150,     // first ride of each thermal column
  skimPointsPerSecond: 60, // low over the water, floats nearly touching
  skimMaxScore: 900,     // skim points banked per run, so circling the bay
                         // cannot outscore threading the rings
};

// The low sun, west-north-west over Mount Cinder. Renderer, terrain shading
// and the sea-glitter path all read this one direction.
export const SUN = { x: -0.8, y: 0.13, z: 0.45 };

// Thermal columns: visible spirals of rising golden air over the sun-warmed
// town roofs, the harbour, the river bend and the Cinder slopes. Fly into
// one and it carries you up — free altitude and speed, no throttle needed —
// and the first ride of each column pays a bonus. `top` is where the lift
// fades out; `strength` is peak lift in m/s at the core.
export const THERMALS = [
  { x: 1500, z: -1180, radius: 130, top: 560, strength: 17, label: 'Harbour Thermal' },
  { x: 1020, z: -330, radius: 120, top: 600, strength: 18, label: 'Rooftop Thermal' },
  { x: 1240, z: 640, radius: 125, top: 640, strength: 18, label: 'Riverbend Thermal' },
  { x: 560, z: 1120, radius: 135, top: 780, strength: 20, label: 'Cinder Thermal' },
  { x: -1380, z: 1180, radius: 130, top: 860, strength: 20, label: 'Peak Thermal' },
  { x: -980, z: -640, radius: 120, top: 560, strength: 16, label: 'Pine Flats Thermal' },
];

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
  // Dusk sky: indigo overhead, magenta mid-band, molten orange at the horizon.
  skyTop: '#232a5e',
  skyUpper: '#4b3a7d',
  skyMid: '#a04a7d',
  skyLow: '#e86a4e',
  skyHorizon: '#ffb347',
  sun: '#fff0b8',
  sunCore: '#fffbe8',
  waterDeep: '#123a63',
  waterShallow: '#1d6a8a',
  hudInk: '#fff3e0',
  hudDim: '#f0c9a0',
  hudPanel: 'rgba(26, 16, 44, 0.72)',
  hudEdge: 'rgba(255, 178, 102, 0.55)',
  accent: '#ffb02e',
  good: '#53e0a0',
  danger: '#ff5d5d',
  ringNext: '#ffd23e',
  ringLater: 'rgba(150, 220, 255, 0.8)',
  ringDone: 'rgba(83, 224, 160, 0.55)',
  thermal: '#ffd98a',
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
