// Deterministic screenshot scenes (?shot=cover|cockpit|windfarm|runway). Each one
// poses the real game mid-flight — real terrain, real HUD, real scoring state —
// at a fixed clock, so the same URL always renders the same frame. These are
// the frames in screenshots/; nothing is composited or retouched.

import { RINGS } from './config.js';
import { PHASE, banner, say } from './flight.js';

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

function seedSmokeTrail(run, count = 46) {
  run.smoke = [];
  const rx = Math.cos(run.heading);
  const rz = -Math.sin(run.heading);
  for (let i = 0; i < count; i += 1) {
    const back = 14 + i * 7.5;
    for (const sideSign of [-1, 1]) {
      run.smoke.push({
        x: run.pos.x - Math.sin(run.heading) * back + rx * sideSign * 11,
        y: run.pos.y - 0.5 + Math.sin(i * 0.7) * 1.6,
        z: run.pos.z - Math.cos(run.heading) * back + rz * sideSign * 11,
        age: 0.15 + (i / count) * 2.2,
      });
    }
  }
}

const SCENES = {
  // Cover: banking over Sunhaven's rooftops toward the gold ring, harbour and
  // lighthouse beyond, combo running, score and progress on the HUD.
  cover(run) {
    approach(run, 3, 360, 68);
    run.bank = 0.4;
    run.pitch = -0.045;
    run.speed = 72;
    run.throttle = 0.88;
    run.score = 8450;
    run.combo = 3;
    run.comboTimer = 9.5;
    run.centreHits = 2;
    run.time = 47.3;
    banner(run, 'RING 4 · SUNHAVEN ROOFS');
    say(run, 'CENTRE HIT · HARBOUR MOUTH  +1,240', 3);
    seedSmokeTrail(run);
    return { camera: 'chase', time: 14.2 };
  },
  // Cockpit: lit steam gauges and the prop disc, low past the town toward
  // Lighthouse Point.
  cockpit(run) {
    approach(run, 4, 330, -12);
    run.bank = -0.3;
    run.pitch = 0.03;
    run.speed = 66;
    run.throttle = 0.8;
    run.score = 11200;
    run.combo = 4;
    run.comboTimer = 11;
    run.centreHits = 3;
    run.time = 63.8;
    banner(run, 'RING 5 · LIGHTHOUSE POINT');
    say(run, 'RING CLEAR · SUNHAVEN ROOFS  +980', 3);
    return { camera: 'cockpit', time: 22.6 };
  },
  // Finale: all 12 rings clear, on final approach to Sunhaven Strip with the
  // hangars, windsock and town in frame.
  runway(run) {
    run.pos = { x: 510, y: 128, z: -1530 };
    run.heading = 0.62;
    run.bank = 0.1;
    run.pitch = -0.085;
    run.speed = 47;
    run.throttle = 0.44;
    run.ringIndex = 12;
    run.ringsCleared = 12;
    run.score = 14900;
    run.combo = 0;
    run.centreHits = 5;
    run.time = 141.6;
    banner(run, 'COURSE CLEAR — LAND AT SUNHAVEN STRIP');
    say(run, 'All 12 rings clear! Put her down gently to finish', 4);
    seedSmokeTrail(run, 22);
    return { camera: 'chase', time: 31.4 };
  },
  // High country: banking through the wind farm toward Mount Cinder, the
  // whole island and both coasts spread below.
  windfarm(run) {
    approach(run, 7, 340, 26);
    run.bank = -0.46;
    run.pitch = 0.04;
    run.speed = 76;
    run.throttle = 0.92;
    run.score = 10950;
    run.combo = 5;
    run.comboTimer = 12.4;
    run.centreHits = 4;
    run.time = 91.7;
    banner(run, 'RING 8 · WIND FARM');
    say(run, 'CENTRE HIT · CINDER SADDLE  +1,510', 3);
    seedSmokeTrail(run);
    return { camera: 'chase', time: 40.8 };
  },
};

/** Apply a named scene to a fresh run; returns the view to render it with. */
export function applyShot(run, name) {
  const scene = SCENES[name] ?? SCENES.cover;
  run.phase = PHASE.FLYING;
  return scene(run);
}

export const SHOT_NAMES = Object.keys(SCENES);
