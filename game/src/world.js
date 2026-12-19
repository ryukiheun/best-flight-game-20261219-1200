// Everything standing on the island, placed once from a fixed seed: Sunhaven's
// houses and harbour, pine forest, the wind farm, the lighthouse, boats, clouds
// and birds. Renderers draw these; nothing here moves except what `time` animates.

import { ISLAND } from './config.js';
import { heightAt, onRunway, slopeAt } from './terrain.js';
import { makeRng } from './random.js';

const ROOFS = ['#c94a28', '#b83f26', '#d98a34', '#b04040', '#cc7430', '#9c4626'];
const WALLS = ['#f7e8d2', '#f2d9b8', '#ecd2ae', '#fbf2e2', '#f3dfc2', '#eed0a2'];
const TREE_GREENS = ['#14532e', '#1a6338', '#0f4526', '#1f7040', '#2a7a44'];

function buildTown(rng) {
  const houses = [];
  const { x: cx, z: cz, radius } = ISLAND.town;
  // Two streets of houses along the shore road, plus a denser old town core.
  for (let i = 0; i < 150; i += 1) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.pow(rng(), 0.6) * radius * 0.92;
    const x = cx + Math.cos(angle) * dist;
    const z = cz + Math.sin(angle) * dist * 0.82;
    if (heightAt(x, z) < 10 || onRunway(x, z, 90)) continue;
    const tall = dist < radius * 0.34 && rng() < 0.3;
    houses.push({
      x, z, y: heightAt(x, z),
      w: 15 + rng() * 13, d: 14 + rng() * 12,
      h: tall ? 30 + rng() * 24 : 10 + rng() * 10,
      rot: Math.floor(rng() * 4) * (Math.PI / 2) + (rng() - 0.5) * 0.24,
      wall: WALLS[Math.floor(rng() * WALLS.length)],
      roof: ROOFS[Math.floor(rng() * ROOFS.length)],
      litSeed: rng(),   // which windows are lit for the evening
    });
  }
  // The church tower and the harbour warehouse anchor the skyline.
  houses.push({ x: cx - 60, z: cz + 40, y: heightAt(cx - 60, cz + 40), w: 24, d: 24, h: 72, rot: 0.2, wall: '#fffaf0', roof: '#2e6f8e', tower: true });
  houses.push({ x: cx + 250, z: cz - 210, y: heightAt(cx + 250, cz - 210), w: 90, d: 44, h: 26, rot: -0.5, wall: '#e8dcc4', roof: '#8a5a3b' });
  return houses;
}

function buildForest(rng) {
  const trees = [];
  for (let i = 0; i < 5200 && trees.length < 1150; i += 1) {
    const x = (rng() * 2 - 1) * 2500;
    const z = (rng() * 2 - 1) * 2500;
    const h = heightAt(x, z);
    if (h < 16 || h > 330) continue;
    if (slopeAt(x, z) > 0.62) continue;
    const townDist = Math.hypot(x - ISLAND.town.x, z - ISLAND.town.z);
    if (townDist < ISLAND.town.radius + 40 || onRunway(x, z, 70)) continue;
    // Forest thickens with altitude; lowland keeps scattered shade trees.
    if (rng() > 0.25 + h / 300) continue;
    trees.push({
      x, z, y: h,
      size: 13 + rng() * 15,
      color: TREE_GREENS[Math.floor(rng() * TREE_GREENS.length)],
      palm: h < 26 && rng() < 0.5,
    });
  }
  return trees;
}

function buildWindFarm(rng) {
  const turbines = [];
  for (let i = 0; i < 7; i += 1) {
    const x = ISLAND.windFarm.x + (i - 3) * 210 + (rng() - 0.5) * 60;
    const z = ISLAND.windFarm.z + Math.sin(i * 1.3) * 150;
    turbines.push({ x, z, y: heightAt(x, z), phase: rng() * Math.PI * 2, height: 92 });
  }
  return turbines;
}

function buildBoats(rng) {
  const boats = [];
  const spots = [
    [ISLAND.harbor.x, ISLAND.harbor.z], [ISLAND.harbor.x + 190, ISLAND.harbor.z - 160],
    [ISLAND.harbor.x - 260, ISLAND.harbor.z + 120], [ISLAND.harbor.x + 420, ISLAND.harbor.z - 420],
    [ISLAND.harbor.x - 80, ISLAND.harbor.z - 520], [1420, -1680], [900, -2050], [-1500, -1150],
    [2150, 620], [-2050, 480], [320, 2380], [1980, -420],
  ];
  for (const [x, z] of spots) {
    boats.push({
      x: x + (rng() - 0.5) * 120, z: z + (rng() - 0.5) * 120,
      heading: rng() * Math.PI * 2, sail: rng() < 0.65,
      hull: ['#ffffff', '#e4572e', '#2e6f8e', '#f2a03d'][Math.floor(rng() * 4)],
      bobPhase: rng() * Math.PI * 2,
    });
  }
  return boats;
}

/** Channel buoys guiding boats (and low seaplanes) into Sunhaven harbour. */
function buildBuoys() {
  const buoys = [];
  // Two rows flanking the approach channel, red to port, green to starboard.
  for (let i = 0; i < 6; i += 1) {
    const t = i / 5;
    const cx = 2050 - t * 430;
    const cz = -1620 + t * 640;
    buoys.push({ x: cx - 95, z: cz - 40, colour: '#e23b2e', phase: i * 0.9 });
    buoys.push({ x: cx + 95, z: cz + 40, colour: '#2ee66b', phase: i * 0.9 + 0.45 });
  }
  return buoys;
}

function buildClouds(rng) {
  const clouds = [];
  for (let i = 0; i < 46; i += 1) {
    const puffs = [];
    const n = 4 + Math.floor(rng() * 4);
    for (let p = 0; p < n; p += 1) {
      // Wide, flat banks: puffs spread along x, barely stacked in y.
      puffs.push({ dx: (p - n / 2) * 92 + (rng() - 0.5) * 44, dy: (rng() - 0.5) * 12, r: 34 + rng() * 38 });
    }
    clouds.push({
      x: (rng() * 2 - 1) * 3300, z: (rng() * 2 - 1) * 3300,
      y: 720 + rng() * 340, puffs, drift: 3 + rng() * 4,
    });
  }
  return clouds;
}

function buildBirds(rng) {
  const flocks = [];
  for (let i = 0; i < 5; i += 1) {
    flocks.push({
      cx: (rng() * 2 - 1) * 1500, cz: (rng() * 2 - 1) * 1500,
      y: 240 + rng() * 160, radius: 260 + rng() * 220,
      speed: 0.05 + rng() * 0.04, phase: rng() * Math.PI * 2, count: 7,
    });
  }
  return flocks;
}

/** Build the whole static world. Deterministic for a given seed. */
export function buildWorld(seed = 20261219) {
  const rng = makeRng(seed);
  const lighthouse = {
    ...ISLAND.lighthouse,
    y: Math.max(heightAt(ISLAND.lighthouse.x, ISLAND.lighthouse.z), 4),
    height: 118,
  };
  const hangars = [-170, 0, 170].map((along) => {
    const r = ISLAND.runway;
    const x = r.x + Math.sin(r.heading) * along + Math.cos(r.heading) * 95;
    const z = r.z + Math.cos(r.heading) * along - Math.sin(r.heading) * 95;
    return { x, z, y: heightAt(x, z), rot: r.heading };
  });
  return {
    houses: buildTown(rng),
    trees: buildForest(rng),
    turbines: buildWindFarm(rng),
    boats: buildBoats(rng),
    buoys: buildBuoys(),
    clouds: buildClouds(rng),
    flocks: buildBirds(rng),
    lighthouse,
    hangars,
    windsock: (() => {
      const r = ISLAND.runway;
      const x = r.x - Math.cos(r.heading) * 70;
      const z = r.z + Math.sin(r.heading) * 70;
      return { x, z, y: heightAt(x, z) };
    })(),
  };
}
