// Flight model and race rules: throttle, bank-to-turn steering, the 12-ring
// course with combo scoring, thermal columns that carry you up for free,
// a water-skim bonus for flying low over the bay, gentle water/runway
// touchdowns (she is a seaplane), terrain crashes, and the final landing
// that ends the run.

import { COURSE, FLIGHT, RINGS, START, THERMALS } from './config.js';
import { heightAt, onRunway } from './terrain.js';
import { clamp, wrapAngle } from './random.js';

export const PHASE = { TITLE: 'title', FLYING: 'flying', PAUSED: 'paused', FINISHED: 'finished', CRASHED: 'crashed' };

export function createRun() {
  return {
    phase: PHASE.TITLE,
    pos: { x: START.x, y: START.y, z: START.z },
    heading: START.heading,
    pitch: 0,
    bank: 0,
    speed: START.speed,
    throttle: 0.72,
    verticalSpeed: 0,
    ringIndex: 0,
    ringsCleared: 0,
    score: 0,
    combo: 0,
    comboTimer: 0,
    time: 0,
    bestCombo: 0,
    centreHits: 0,
    topSpeed: 0,
    inThermal: false,      // inside a thermal column right now
    thermalLift: 0,        // current lift in m/s (HUD + audio read this)
    thermalGrace: 0,       // seconds of exit grace left (boundary hysteresis)
    thermalCooldown: 0,    // seconds before a re-entry may announce itself
    thermalsRidden: [],    // labels of columns already paid their bonus
    skimTime: 0,           // seconds spent skimming the water this run
    skimming: false,       // low over the bay right now
    skimScoreFrac: 0,      // fractional skim points not yet banked
    skimScoreTotal: 0,     // skim points banked this run (capped, see config)
    skimMessageTimer: 0,
    message: '',
    messageTimer: 0,
    banner: '',
    bannerTimer: 0,
    landed: false,
    landedOn: '',
    crashReason: '',
    finishStats: null,
    events: [],            // 'ring' | 'centre' | 'thermal' | 'skim' | 'crash' | 'splash' | 'touchdown' | 'finish' | 'stall'
    prevRingSide: null,
    missedTimer: 0,        // >0 just after flying past a ring without threading it
    smoke: [],             // wingtip trail particles {x,y,z,age}
    spray: [],             // water spray particles
    burst: [],             // ring-pass celebration particles {x,y,z,vx,vy,vz,age,life,size}
    flashes: [],           // expanding ring-pass flash discs {x,y,z,age,centre}
    shake: 0,
  };
}

export function startRun(run) {
  const fresh = createRun();
  Object.assign(run, fresh);
  run.phase = PHASE.FLYING;
  say(run, 'Through the gold rings — ride the golden thermals for free lift, then land at Sunhaven Strip', 4.5);
  banner(run, 'RING 1 · SOUTH APPROACH');
}

export function say(run, text, seconds = 3) {
  run.message = text;
  run.messageTimer = seconds;
}

export function banner(run, text) {
  run.banner = text;
  run.bannerTimer = 2.6;
}

export function nextRing(run) {
  return run.ringIndex < RINGS.length ? RINGS[run.ringIndex] : null;
}

export function distanceToNext(run) {
  const ring = nextRing(run);
  if (!ring) return 0;
  return Math.hypot(ring.x - run.pos.x, ring.y - run.pos.y, ring.z - run.pos.z);
}

/** Bearing (rad) from the plane to a world point, relative to the nose. */
export function relativeBearing(run, x, z) {
  return wrapAngle(Math.atan2(x - run.pos.x, z - run.pos.z) - run.heading);
}

/**
 * Thermal lift at the plane's position: the strongest column whose spiral
 * the plane is inside, fading with distance from the core and with altitude
 * near the column top. Returns {lift, thermal} or null in still air.
 */
export function thermalLiftAt(pos) {
  let best = null;
  for (const thermal of THERMALS) {
    if (pos.y > thermal.top) continue;
    const dist = Math.hypot(pos.x - thermal.x, pos.z - thermal.z);
    if (dist > thermal.radius) continue;
    const core = 1 - (dist / thermal.radius) ** 2;
    const ceilingFade = clamp((thermal.top - pos.y) / 140, 0, 1);
    const lift = thermal.strength * core * ceilingFade;
    if (lift > 1.2 && (!best || lift > best.lift)) best = { lift, thermal };
  }
  return best;
}

function addScore(run, points, label) {
  run.score += points;
  say(run, `${label}  +${points.toLocaleString('en-US')}`, 2.4);
}

function clearRing(run, offsetRatio) {
  const ring = RINGS[run.ringIndex];
  run.ringsCleared += 1;
  run.combo = run.comboTimer > 0 ? run.combo + 1 : 1;
  run.bestCombo = Math.max(run.bestCombo, run.combo);
  run.comboTimer = COURSE.comboWindow;
  const centre = offsetRatio < 0.32;
  if (centre) run.centreHits += 1;
  const speedBonus = Math.round(Math.max(0, run.speed - 55) * 6);
  const points = Math.round(
    (COURSE.ringBaseScore + (centre ? COURSE.centreBonus : 0) + speedBonus) *
      (1 + (run.combo - 1) * 0.25),
  );
  addScore(run, points, centre ? `CENTRE HIT · ${ring.label}` : `RING CLEAR · ${ring.label}`);
  run.events.push(centre ? 'centre' : 'ring');
  run.missedTimer = 0;
  spawnRingBurst(run, ring, centre);
  run.ringIndex += 1;
  run.prevRingSide = null;
  const next = nextRing(run);
  if (next) banner(run, `RING ${run.ringIndex + 1} · ${next.label.toUpperCase()}`);
  else {
    banner(run, 'COURSE CLEAR — LAND AT SUNHAVEN STRIP');
    say(run, 'All 12 rings clear! Put her down gently on the strip (or the bay) to finish', 5);
  }
}

function checkRingPass(run) {
  const ring = nextRing(run);
  if (!ring) return;
  // Signed distance to the ring's plane, along the direction it faces.
  const nx = Math.sin(ring.face);
  const nz = Math.cos(ring.face);
  const side = (run.pos.x - ring.x) * nx + (run.pos.z - ring.z) * nz;
  if (run.prevRingSide !== null && run.prevRingSide < 0 && side >= 0) {
    // Lateral offset inside the ring plane at the crossing.
    const rx = Math.cos(ring.face);
    const rz = -Math.sin(ring.face);
    const lateral = (run.pos.x - ring.x) * rx + (run.pos.z - ring.z) * rz;
    const vertical = run.pos.y - ring.y;
    const offset = Math.hypot(lateral, vertical);
    if (offset <= COURSE.ringRadius) clearRing(run, offset / COURSE.ringRadius);
    else if (offset <= COURSE.ringRadius * 3) {
      // Crossed the ring's plane beside/above/below it: a clear miss, not a
      // silent fly-past. (Farther out than 3 radii the plane is just sky.)
      run.missedTimer = 4;
      say(run, 'MISSED — turn back and thread the gold ring', 3);
    }
  }
  run.prevRingSide = side;
}

/** Gold burst + expanding flash where the ring was threaded; bigger centred. */
function spawnRingBurst(run, ring, centre) {
  const rx = Math.cos(ring.face);
  const rz = -Math.sin(ring.face);
  const count = centre ? 110 : 60;
  const speed = centre ? 34 : 24;
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    run.burst.push({
      x: ring.x, y: ring.y, z: ring.z,
      vx: rx * Math.cos(a) * v + Math.sin(ring.face) * 9,
      vy: Math.sin(a) * v,
      vz: rz * Math.cos(a) * v + Math.cos(ring.face) * 9,
      age: 0,
      life: 0.85 + Math.random() * 0.7,
      size: (centre ? 0.38 : 0.3) * (0.6 + Math.random() * 0.9),
    });
  }
  if (run.burst.length > 320) run.burst.splice(0, run.burst.length - 320);
  run.flashes.push({ x: ring.x, y: ring.y, z: ring.z, age: 0, centre });
}

function finishRun(run, where) {
  run.skimming = false;
  run.inThermal = false;
  run.thermalLift = 0;
  const timeBonus = Math.max(0, Math.round((COURSE.parSeconds - run.time) * 22));
  run.score += COURSE.landingBonus + timeBonus;
  run.phase = PHASE.FINISHED;
  run.events.push('finish');
  const grade =
    run.score >= 15000 ? 'S — Island Ace' :
    run.score >= 11500 ? 'A — Harbour Hero' :
    run.score >= 8500 ? 'B — Bay Runner' :
    run.score >= 5500 ? 'C — Sunday Pilot' : 'D — Still Afloat';
  run.finishStats = {
    where, timeBonus, grade,
    time: run.time, score: run.score,
    rings: run.ringsCleared, centreHits: run.centreHits,
    bestCombo: run.bestCombo, topSpeedKnots: Math.round(run.topSpeed * 1.944),
    thermals: run.thermalsRidden.length, skimSeconds: run.skimTime,
  };
}

function crash(run, reason) {
  run.skimming = false;
  run.inThermal = false;
  run.thermalLift = 0;
  run.phase = PHASE.CRASHED;
  run.crashReason = reason;
  run.shake = 1;
  run.events.push('crash');
}

/**
 * Advance the run by dt seconds. `controls` is {pitch, roll, throttle, boost,
 * brake} with pitch/roll in [-1, 1] (positive pitch = climb, positive roll =
 * bank right) and throttle in [-1, 1] as a rate.
 */
export function updateFlight(run, controls, dt) {
  run.messageTimer = Math.max(0, run.messageTimer - dt);
  run.bannerTimer = Math.max(0, run.bannerTimer - dt);
  run.missedTimer = Math.max(0, run.missedTimer - dt);
  run.shake = Math.max(0, run.shake - dt * 1.6);
  for (const p of run.smoke) p.age += dt;
  run.smoke = run.smoke.filter((p) => p.age < 2.6);
  for (const p of run.spray) { p.age += dt; p.y += p.vy * dt; p.vy -= 22 * dt; }
  run.spray = run.spray.filter((p) => p.age < 1.1);
  for (const p of run.burst) {
    p.age += dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 14 * dt;
    const drag = Math.pow(0.35, dt);
    p.vx *= drag; p.vy *= drag; p.vz *= drag;
  }
  run.burst = run.burst.filter((p) => p.age < p.life);
  for (const f of run.flashes) f.age += dt;
  run.flashes = run.flashes.filter((f) => f.age < 0.55);
  if (run.phase !== PHASE.FLYING) return;

  run.time += dt;
  run.comboTimer = Math.max(0, run.comboTimer - dt);
  if (run.comboTimer === 0) run.combo = 0;

  // --- Controls shape the attitude; the attitude shapes the path. ---
  run.throttle = clamp(run.throttle + controls.throttle * dt * 0.85, 0, 1);
  const targetBank = controls.roll * FLIGHT.maxBank;
  run.bank += clamp(targetBank - run.bank, -dt * 2.6, dt * 2.6);
  const targetPitch = controls.pitch * FLIGHT.maxPitch;
  run.pitch += clamp(targetPitch - run.pitch, -dt * FLIGHT.pitchRate * 2.2, dt * FLIGHT.pitchRate * 2.2);
  if (Math.abs(controls.roll) < 0.04) run.bank *= Math.pow(0.4, dt); // wings level themselves

  run.heading = wrapAngle(run.heading + Math.sin(run.bank) * FLIGHT.turnRate * dt * (58 / Math.max(run.speed, 30)));

  // --- Speed: throttle and boost push, climbs and drag bleed. ---
  const thrust = (run.throttle - 0.52) * FLIGHT.throttleAccel + (controls.boost ? FLIGHT.boostAccel : 0);
  const drag = (run.speed - 52) * 0.16 + (controls.brake ? 26 : 0);
  const climbCost = Math.sin(run.pitch) * FLIGHT.gravitySink * 3.4;
  run.speed = clamp(run.speed + (thrust - drag - climbCost) * dt, 14, FLIGHT.maxSpeed);
  run.topSpeed = Math.max(run.topSpeed, run.speed);
  if (run.speed < 34 && !run.landed) run.events.push('stall');

  if (run.landed) {
    // On the surface the airborne state flags must not linger: no skim
    // points, no thermal lift, no stale HUD pill while she rolls/floats.
    run.skimming = false;
    run.inThermal = false;
    run.thermalLift = 0;
    run.thermalGrace = 0;
    // Rolling / skimming: steering is gentle, throttle lifts her off again.
    run.pitch *= Math.pow(0.02, dt);
    run.bank *= Math.pow(0.02, dt);
    run.heading = wrapAngle(run.heading + controls.roll * 0.35 * dt);
    run.pos.x += Math.sin(run.heading) * run.speed * dt;
    run.pos.z += Math.cos(run.heading) * run.speed * dt;
    run.pos.y = Math.max(heightAt(run.pos.x, run.pos.z), 0) + 3.2;
    run.verticalSpeed = 0;
    if (run.landedOn === 'water' && run.speed > 12) spawnSpray(run, 3);
    if (run.speed > 44 && controls.pitch > 0.25) {
      run.landed = false;
      run.pitch = 0.24;
      say(run, 'Airborne again', 1.6);
    }
    return;
  }

  // --- Thermal columns: rising golden air carries her up for free. ---
  // Hysteresis on the boundary: clipping the edge of a column must not
  // flicker the lift, the HUD pill and the chime on and off every frame.
  // Leaving starts a short grace in which the lift decays smoothly;
  // re-entering inside the cooldown applies lift silently, no re-announce.
  const thermalNow = thermalLiftAt(run.pos);
  run.thermalCooldown = Math.max(0, run.thermalCooldown - dt);
  if (thermalNow) {
    run.thermalLift = thermalNow.lift;
    run.thermalGrace = 0.9;
    if (!run.inThermal && run.thermalCooldown === 0) {
      run.events.push('thermal');
      if (!run.thermalsRidden.includes(thermalNow.thermal.label)) {
        run.thermalsRidden.push(thermalNow.thermal.label);
        addScore(run, COURSE.thermalBonus, `THERMAL LIFT · ${thermalNow.thermal.label.toUpperCase()}`);
      } else {
        say(run, `THERMAL LIFT · ${thermalNow.thermal.label.toUpperCase()}`, 2);
      }
    }
    run.inThermal = true;
  } else if (run.inThermal) {
    run.thermalGrace -= dt;
    run.thermalLift *= Math.pow(0.015, dt); // ease out, do not snap off
    if (run.thermalGrace <= 0) {
      run.inThermal = false;
      run.thermalLift = 0;
      run.thermalCooldown = 1.4;
    }
  } else {
    run.thermalLift = 0;
  }
  // Riding the column also feeds a little speed: climb without the bleed.
  if (thermalNow) run.speed = clamp(run.speed + thermalNow.lift * 0.16 * dt, 14, FLIGHT.maxSpeed);

  run.verticalSpeed = Math.sin(run.pitch) * run.speed - (run.speed < 36 ? (36 - run.speed) * 0.55 : 0)
    + run.thermalLift;
  run.pos.x += Math.sin(run.heading) * Math.cos(run.pitch) * run.speed * dt;
  run.pos.z += Math.cos(run.heading) * Math.cos(run.pitch) * run.speed * dt;
  run.pos.y += run.verticalSpeed * dt;

  // --- Water skim: floats nearly touching the bay at speed pays by the
  // second, and throws up a rooster tail of spray. ---
  run.skimMessageTimer = Math.max(0, run.skimMessageTimer - dt);
  const overWater = heightAt(run.pos.x, run.pos.z) <= 0.5;
  run.skimming = overWater && run.pos.y < 15 && run.speed > 42;
  if (run.skimming) {
    run.skimTime += dt;
    // Points bank only up to the per-run cap; the spray and the fun are
    // uncapped, the farming is not.
    if (run.skimScoreTotal < COURSE.skimMaxScore) {
      run.skimScoreFrac += COURSE.skimPointsPerSecond * dt;
      const whole = Math.min(
        Math.floor(run.skimScoreFrac),
        COURSE.skimMaxScore - run.skimScoreTotal,
      );
      if (whole > 0) {
        run.score += whole;
        run.skimScoreTotal += whole;
        run.skimScoreFrac -= whole;
      }
    }
    spawnSpray(run, 2);
    if (run.skimMessageTimer === 0) {
      say(run, run.skimScoreTotal >= COURSE.skimMaxScore
        ? 'WATER SKIM — bonus maxed, back to the rings'
        : 'WATER SKIM — hold her low for bonus points', 2.2);
      run.events.push('skim');
      run.skimMessageTimer = 6;
    }
  }
  if (run.pos.y > FLIGHT.ceiling) { run.pos.y = FLIGHT.ceiling; run.pitch = Math.min(run.pitch, 0); }

  // Wingtip smoke trail while boosting or pulling hard through a turn.
  if (controls.boost || Math.abs(run.bank) > 0.62) {
    const rx = Math.cos(run.heading);
    const rz = -Math.sin(run.heading);
    for (const sideSign of [-1, 1]) {
      run.smoke.push({
        x: run.pos.x + rx * sideSign * 11, y: run.pos.y - 0.5, z: run.pos.z + rz * sideSign * 11, age: 0,
      });
    }
    if (run.smoke.length > 260) run.smoke.splice(0, run.smoke.length - 260);
  }

  checkRingPass(run);

  // --- Touchdown, splashdown or crash. ---
  // The surface is sampled at the post-move position: sampling before the
  // move (or only while descending) let a fast climb tunnel through a
  // mountainside that rose into the flight path during the step.
  const groundHere = heightAt(run.pos.x, run.pos.z);
  const surfaceY = Math.max(groundHere, 0);
  const buried = run.pos.y < surfaceY + 1;
  if (buried || (run.pos.y <= surfaceY + 3.2 && run.verticalSpeed <= 2)) {
    const gentle = !buried && run.verticalSpeed > -11 && Math.abs(run.bank) < 0.34;
    const onStrip = onRunway(run.pos.x, run.pos.z, 6) && groundHere > 2;
    const onWater = groundHere <= 0.5;
    if (gentle && (onStrip || onWater)) {
      run.pos.y = surfaceY + 3.2;
      run.skimming = false;
      run.inThermal = false;
      run.thermalLift = 0;
      run.landed = true;
      run.landedOn = onStrip ? 'runway' : 'water';
      run.events.push(onStrip ? 'touchdown' : 'splash');
      if (onWater) spawnSpray(run, 26);
      if (!nextRing(run)) { finishRun(run, onStrip ? 'Sunhaven Strip' : 'the bay'); return; }
      say(run, onStrip ? 'Touchdown! Throttle up (+) and climb (W) to take off' : 'Splashdown! She floats — throttle up (+) to skim off', 3.4);
    } else {
      crash(run, onWater ? 'You hit the water too hard — flare before touchdown.'
        : onStrip ? 'Heavy arrival on the strip — wings level, gentle sink.'
        : 'You flew into the island. The rings are the safe way round.');
    }
  }
}

function spawnSpray(run, count) {
  for (let i = 0; i < count; i += 1) {
    run.spray.push({
      x: run.pos.x + (Math.random() - 0.5) * 14,
      y: 1, z: run.pos.z + (Math.random() - 0.5) * 14,
      vy: 6 + Math.random() * 9, age: Math.random() * 0.2,
    });
  }
}

/** Gentle autopilot used behind the title screen: a slow orbit of the island. */
export function titleOrbit(run, time) {
  const radius = 1980;
  const angle = time * 0.045 - 0.9;
  run.pos.x = Math.cos(angle) * radius;
  run.pos.z = Math.sin(angle) * radius;
  run.pos.y = 470 + Math.sin(time * 0.11) * 40;
  run.heading = wrapAngle(Math.atan2(-Math.sin(angle), Math.cos(angle)) + Math.PI / 2 + Math.PI);
  // Face along the orbit tangent.
  const vx = -Math.sin(angle);
  const vz = Math.cos(angle);
  run.heading = Math.atan2(vx, vz);
  run.bank = 0.42;
  run.pitch = Math.cos(time * 0.11) * 0.05;
  run.speed = 62;
  run.throttle = 0.7;
}
