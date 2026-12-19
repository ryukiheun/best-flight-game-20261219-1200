// The island heightfield: one analytic function gives the height anywhere, so
// rendering, collision and object placement all agree. A volcanic dome with a
// north-west peak, a river carved down to the east coast, flattened ground for
// Sunhaven town and its airstrip, and a shallow coral shelf around the shore.

import { ISLAND } from './config.js';
import { clamp, fbm, hash2, lerp } from './random.js';

// The river runs from the Cinder foothills to the sea by the harbour.
const RIVER = [
  [80, 1420], [430, 1080], [820, 820], [1180, 760],
  [1420, 430], [1560, 60], [1620, -420], [1660, -880],
];

function distanceToRiver(x, z) {
  let best = Infinity;
  for (let i = 0; i < RIVER.length - 1; i += 1) {
    const [ax, az] = RIVER[i];
    const [bx, bz] = RIVER[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const px = ax + dx * t - x;
    const pz = az + dz * t - z;
    const d = Math.sqrt(px * px + pz * pz);
    if (d < best) best = d;
  }
  return best;
}

/** Signed distance along/across the runway centreline, in runway space. */
export function runwaySpace(x, z) {
  const r = ISLAND.runway;
  const dx = x - r.x;
  const dz = z - r.z;
  const sin = Math.sin(r.heading);
  const cos = Math.cos(r.heading);
  return { along: dx * sin + dz * cos, across: dx * cos - dz * sin };
}

export function onRunway(x, z, margin = 0) {
  const r = ISLAND.runway;
  const s = runwaySpace(x, z);
  return Math.abs(s.along) <= r.length / 2 + margin && Math.abs(s.across) <= r.width / 2 + margin;
}

/** Terrain height in metres above sea level (negative under water). */
export function heightAt(x, z) {
  const dist = Math.sqrt(x * x + z * z);
  // Island dome with a wobbly coastline.
  const coast = ISLAND.radius * (0.86 + fbm(x * 0.6 + 4000, z * 0.6 - 4000) * 0.34);
  const dome = Math.pow(clamp(1 - dist / coast, 0, 1), 1.35) * 300;
  // Mount Cinder and a secondary shoulder.
  const peak = ISLAND.peak;
  const pd = Math.sqrt((x - peak.x) ** 2 + (z - peak.z) ** 2);
  const volcano = Math.exp(-(pd * pd) / (2 * 620 * 620)) * peak.height;
  const sd = Math.sqrt((x + 260) ** 2 + (z - 420) ** 2);
  const shoulder = Math.exp(-(sd * sd) / (2 * 780 * 780)) * 150;
  // Rolling detail, stronger where the land is already high.
  const detail = (fbm(x, z) - 0.5) * (46 + dome * 0.55 + volcano * 0.35);
  let h = dome + volcano + shoulder + detail - 26;
  // Seabed falls away from the shelf.
  if (h < 0) h = Math.max(h, -70 - (dist - coast) * 0.05);

  // River valley: carve a channel whose bed stays just above the sea.
  const riverDist = distanceToRiver(x, z);
  if (riverDist < 210 && h > 2) {
    const carve = clamp(1 - riverDist / 210, 0, 1);
    h = lerp(h, 3 + riverDist * 0.05, carve * carve * 0.92);
  }
  // Town plateau and the airstrip are graded flat.
  const townDist = Math.sqrt((x - ISLAND.town.x) ** 2 + (z - ISLAND.town.z) ** 2);
  if (townDist < ISLAND.town.radius + 190) {
    const t = clamp(1 - (townDist - ISLAND.town.radius) / 190, 0, 1);
    h = lerp(h, 26, t * t * (3 - 2 * t));
  }
  const rs = runwaySpace(x, z);
  const runwayBlend = clamp(
    1 - Math.max(Math.abs(rs.along) - ISLAND.runway.length / 2, Math.abs(rs.across) - ISLAND.runway.width / 2 - 60) / 170,
    0, 1,
  );
  if (runwayBlend > 0) h = lerp(h, 14, runwayBlend * runwayBlend * (3 - 2 * runwayBlend));
  return h;
}

/** Slope estimate (rise over run) from finite differences. */
export function slopeAt(x, z) {
  const e = 26;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

// Dusk fields: amber wheat and deep green pasture under the low sun.
const FIELD_COLORS = ['#4d8a3d', '#c99a3f', '#7fae3e', '#3d7a44', '#d9b04c', '#5d9440'];

/**
 * Flat-shaded colour for one terrain cell. `cellX/cellZ` are grid indices so
 * farmland reads as a patchwork of fields; `shade` is the sun-facing factor.
 */
export function terrainColor(x, z, h, slope, cellX, cellZ, shade, time) {
  let rgb;
  if (h < -14) rgb = [16, 52, 96];                         // deep dusk water
  else if (h < -2) rgb = [24, 92, 128];                    // shallow water
  else if (h < 3.5) rgb = [38, 128, 140];                  // coral shelf
  else if (h < 9) rgb = [232, 190, 138];                   // beach sand, sun-warmed
  else if (slope > 1.7) rgb = [140, 104, 92];              // cliff rock in evening light
  else if (h > 400) rgb = [255, 214, 196];                 // snow cap catching alpenglow
  else if (h > 315) rgb = [128, 104, 104];                 // bare summit rock, mauve in shade
  else if (h > 215) rgb = [74, 112, 66];                   // high pasture
  else if (h > 120) rgb = [42, 102, 56];                   // pine forest floor
  else {
    // Lowland patchwork: fields, meadows and the odd ploughed plot.
    const pick = hash2(Math.floor(cellX / 3), Math.floor(cellZ / 3));
    const hex = FIELD_COLORS[Math.floor(pick * FIELD_COLORS.length)];
    rgb = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    const townDist = Math.sqrt((x - ISLAND.town.x) ** 2 + (z - ISLAND.town.z) ** 2);
    if (townDist < ISLAND.town.radius) rgb = [168, 148, 128];   // town ground
  }
  // River water mirrors the sunset sky.
  if (h >= 3.5 && h < 12 && distanceToRiver(x, z) < 46) rgb = [196, 110, 84];
  // Animated sparkle on water cells: most glints are pale, some catch the
  // sun and flash copper.
  let sparkle = 1;
  if (h < 3.5) {
    const tw = hash2(cellX * 7 + Math.floor(time * 2), cellZ * 7);
    if (tw > 0.965) rgb = [255, 166, 84];
    else if (tw > 0.9) rgb = [120, 190, 214];
    sparkle = 0.95 + tw * 0.1;
  }
  return [
    Math.min(255, rgb[0] * shade[0] * sparkle),
    Math.min(255, rgb[1] * shade[1] * sparkle),
    Math.min(255, rgb[2] * shade[2] * sparkle),
  ];
}

/**
 * Sun-facing shade for a cell from its height gradient. The sun sits low in
 * the west-north-west (SUN in config.js), so west faces glow amber and east
 * faces fall into blue-mauve shadow: strong raking light, long contrast.
 * Returns [r, g, b] multipliers — shadow is tinted, not just darker.
 */
export function cellShade(hEast, hWest, hNorth, hSouth, cell) {
  const nx = (hEast - hWest) / (2 * cell);
  const nz = (hNorth - hSouth) / (2 * cell);
  // Surface normal (-nx, 1, -nz) against the low WNW sun direction.
  const dot = (nx * 0.8 - nz * 0.45 + 0.32) / Math.sqrt(nx * nx + nz * nz + 1);
  const lit = clamp(0.5 + dot * 0.85, 0.34, 1.22);
  // Warm the lit side, cool the shadow side.
  const warm = clamp(dot, 0, 1);
  return [lit * (0.92 + warm * 0.22), lit * (0.94 + warm * 0.06), lit * (1.1 - warm * 0.24)];
}
