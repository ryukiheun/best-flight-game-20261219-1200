// Deterministic screenshot scenes (?shot=cover|cockpit|saddle|runway). Each one
// poses the real game mid-flight at golden hour — real terrain, real HUD,
// real scoring state — at a fixed clock, so the same URL always renders the
// same frame. These are the frames in screenshots/; nothing is composited
// or retouched, and every staged state is one real play can reach: scores
// are sums the scoring rules can actually pay, the thermal lift is read
// back from the flight model at the posed position, and the skim pose
// satisfies the same water/height/speed test the bonus uses.

import { RINGS } from './config.js';
import { PHASE, banner, say, thermalLiftAt } from './flight.js';
import { heightAt } from './terrain.js';

/** Place the plane `back` metres before a ring, flying its facing heading. */
function approach(run, ringIndex, back, altitudeOffset = 0) {
  const ring = RINGS[ringIndex];
  run.pos = {
    x: ring.x - Math.sin(ring.face) * back,
    y: ring.y + altitudeOffset,
    z: ring.z - Math.cos(ring.face) * back,
  };
  run.heading = ring.face;
  run.ringIndex = ringIndex;
  run.ringsCleared = ringIndex;
}

/** Spray shed from both floats, arcing astern — the skim rooster tail. */
function seedSprayTrail(run, count = 64) {
  run.spray = [];
  const fx = Math.sin(run.heading);
  const fz = Math.cos(run.heading);
  const rx = Math.cos(run.heading);
  const rz = -Math.sin(run.heading);
  for (let i = 0; i < count; i += 1) {
    const t = i / count;
    const back = 2 + t * 17;
    const sideSign = i % 2 === 0 ? -1 : 1;
    const jitter = Math.sin(i * 12.9898) * 43758.5453;
    const frac = jitter - Math.floor(jitter);
    const lat = sideSign * (2.7 + back * 0.085) + (frac - 0.5) * 3.2;
    run.spray.push({
      x: run.pos.x - fx * back + rx * lat,
      y: 0.8 + Math.sin(Math.min(t * 1.6, 1) * Math.PI) * (3.5 + frac * 5),
      z: run.pos.z - fz * back + rz * lat,
      vy: 2 - t * 6,
      age: Math.min(back / Math.max(run.speed, 1), 1.05),
    });
  }
}

const SCENES = {
  // Cover: skimming the bay into the harbour mouth at golden hour —
  // floats nearly touching the water, spray streaming astern, the gold
  // ring and Sunhaven ahead, the sun going down over the island. Two
  // centre-hit rings banked (990 + 1,237 at combo ×2), the combo since
  // expired on the skim detour, 480 skim points of the 900 cap.
  cover(run) {
    run.pos = { x: 2240, y: 11, z: -1380 };
    // Crab a touch left of the ring so the sun and town share the frame.
    run.heading = Math.atan2(RINGS[2].x - run.pos.x, RINGS[2].z - run.pos.z) - 0.12;
    run.bank = 0.3;
    run.pitch = 0.09;
    run.speed = 74;
    run.throttle = 0.9;
    run.ringIndex = 2;
    run.ringsCleared = 2;
    run.score = 2710;
    run.combo = 0;
    run.comboTimer = 0;
    run.centreHits = 2;
    run.thermalsRidden = [];
    run.skimming = heightAt(run.pos.x, run.pos.z) <= 0.5 && run.pos.y < 15 && run.speed > 42;
    run.skimTime = 8;
    run.skimScoreTotal = 480;
    run.verticalSpeed = Math.sin(run.pitch) * run.speed;
    run.time = 48.4;
    banner(run, 'RING 3 · HARBOUR MOUTH');
    seedSprayTrail(run);
    return { camera: 'chase', time: 14.2 };
  },
  // Cockpit: lamp-lit steam gauges and the prop disc, low past the town
  // toward Lighthouse Point, twin beams sweeping the dusk sea. Four rings
  // (three centre hits, combos ×1–×4), two thermals, a short skim: about
  // 4,680 + 300 + 200. The last ring paid 980 — a plain clear at combo
  // ×4 and 65 m/s, exactly what the scoring rule gives.
  cockpit(run) {
    approach(run, 4, 330, -12);
    run.bank = -0.3;
    run.pitch = 0.03;
    run.speed = 66;
    run.throttle = 0.8;
    run.score = 5180;
    run.combo = 4;
    run.comboTimer = 11;
    run.centreHits = 3;
    run.thermalsRidden = ['Harbour Thermal', 'Rooftop Thermal'];
    run.skimScoreTotal = 200;
    run.verticalSpeed = Math.sin(run.pitch) * run.speed;
    run.time = 63.8;
    banner(run, 'RING 5 · LIGHTHOUSE POINT');
    say(run, 'RING CLEAR · SUNHAVEN ROOFS  +980', 3);
    return { camera: 'cockpit', time: 22.6 };
  },
  // Saddle: inside the Cinder Thermal, riding its lift toward ring 7
  // with the sun ahead over the ridge. The pose sits within the column's
  // radius and the lift is the flight model's own number for that spot;
  // Cinder is the fourth thermal ridden, which is what the +150 says.
  saddle(run) {
    run.pos = { x: 630, y: 340, z: 1055 };
    run.heading = Math.atan2(RINGS[6].x - run.pos.x, RINGS[6].z - run.pos.z);
    run.bank = -0.4;
    run.pitch = 0.02;
    run.speed = 68;
    run.throttle = 0.62;
    run.ringIndex = 6;
    run.ringsCleared = 6;
    run.score = 9860;
    run.combo = 5;
    run.comboTimer = 12.4;
    run.centreHits = 4;
    run.thermalsRidden = ['Harbour Thermal', 'Rooftop Thermal', 'Riverbend Thermal', 'Cinder Thermal'];
    const lift = thermalLiftAt(run.pos);
    run.inThermal = Boolean(lift);
    run.thermalLift = lift ? lift.lift : 0;
    run.verticalSpeed = Math.sin(run.pitch) * run.speed + run.thermalLift;
    run.time = 91.7;
    banner(run, 'RING 7 · CINDER SADDLE');
    say(run, 'THERMAL LIFT · CINDER THERMAL  +150', 3);
    return { camera: 'chase', time: 40.8 };
  },
  // Finale: all 12 rings clear, on final approach to Sunhaven Strip with
  // the edge lights, approach flashers, hangars and lit town in frame.
  runway(run) {
    run.pos = { x: 372, y: 152, z: -1508 };
    run.heading = 0.6;
    run.bank = 0.24;
    run.pitch = -0.085;
    run.speed = 47;
    run.throttle = 0.44;
    run.ringIndex = 12;
    run.ringsCleared = 12;
    run.score = 14900;
    run.combo = 0;
    run.centreHits = 5;
    run.thermalsRidden = ['Harbour Thermal', 'Rooftop Thermal', 'Riverbend Thermal', 'Cinder Thermal'];
    run.verticalSpeed = Math.sin(run.pitch) * run.speed;
    run.time = 141.6;
    banner(run, 'COURSE CLEAR — LAND AT SUNHAVEN STRIP');
    say(run, 'All 12 rings clear! Put her down gently to finish', 4);
    return { camera: 'chase', time: 31.4 };
  },
};

/** Apply a named scene to a fresh run; returns the view to render it with. */
export function applyShot(run, name) {
  const scene = SCENES[name] ?? SCENES.cover;
  run.phase = PHASE.FLYING;
  return scene(run);
}

export const SHOT_NAMES = Object.keys(SCENES);
