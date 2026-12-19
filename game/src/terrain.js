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

const FIELD_COLORS = ['#7ec850', '#a8d94e', '#e8cf6a', '#5fb84a', '#c9e26b', '#8fd45e'];

/**
 * Flat-shaded colour for one terrain cell. `cellX/cellZ` are grid indices so
 * farmland reads as a patchwork of fields; `shade` is the sun-facing factor.
 */
export function terrainColor(x, z, h, slope, cellX, cellZ, shade, time) {
  let rgb;
  if (h < -14) rgb = [18, 88, 138];                        // deep water
  else if (h < -2) rgb = [34, 138, 184];                   // shallow water
  else if (h < 3.5) rgb = [47, 176, 199];                  // coral shelf
  else if (h < 9) rgb = [240, 217, 160];                   // beach sand
  else if (slope > 1.7) rgb = [158, 136, 110];            // cliff rock
  else if (h > 400) rgb = [244, 248, 252];                 // snow cap
  else if (h > 315) rgb = [146, 138, 130];                 // bare summit rock
  else if (h > 215) rgb = [96, 138, 84];                   // high pasture
  else if (h > 120) rgb = [62, 150, 74];                   // pine forest floor
  else {
    // Lowland patchwork: fields, meadows and the odd ploughed plot.
    const pick = hash2(Math.floor(cellX / 3), Math.floor(cellZ / 3));
    const hex = FIELD_COLORS[Math.floor(pick * FIELD_COLORS.length)];
    rgb = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    const townDist = Math.sqrt((x - ISLAND.town.x) ** 2 + (z - ISLAND.town.z) ** 2);
    if (townDist < ISLAND.town.radius) rgb = [196, 188, 168];   // town ground
  }
  // River water glints brighter than the sea.
  if (h >= 3.5 && h < 12 && distanceToRiver(x, z) < 46) rgb = [64, 186, 214];
  // Animated sparkle on water cells.
  let sparkle = 1;
  if (h < 3.5) {
    const tw = hash2(cellX * 7 + Math.floor(time * 2), cellZ * 7);
    sparkle = tw > 0.93 ? 1.22 : 0.97 + tw * 0.06;
  }
  const f = shade * sparkle;
  return [Math.min(255, rgb[0] * f), Math.min(255, rgb[1] * f), Math.min(255, rgb[2] * f)];
}

/** Sun-facing shade for a cell from its height gradient (sun from the south-east). */
export function cellShade(hEast, hWest, hNorth, hSouth, cell) {
  const nx = (hEast - hWest) / (2 * cell);
  const nz = (hNorth - hSouth) / (2 * cell);
  // Light direction points from the south-east, fairly high.
  const dot = (-nx * 0.55 + nz * 0.35 + 1) / Math.sqrt(nx * nx + nz * nz + 1);
  return clamp(0.74 + dot * 0.34, 0.68, 1.08);
}
