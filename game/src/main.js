// Sunhaven Skimmer — entry point. Wires the world, flight model, renderer,
// HUD, screens, input and synthesised audio into one requestAnimationFrame
// loop. ?shot=cover|cockpit|saddle|runway renders a fixed mid-flight scene
// (the screenshot frames); otherwise the title orbits the island until the
// player takes off.

import { createAudio } from './audio.js';
import { PHASE, createRun, startRun, titleOrbit, updateFlight } from './flight.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createScreens } from './screens.js';
import { applyShot } from './shots.js';
import { buildWorld } from './world.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = buildWorld();
const run = createRun();
const renderer = createRenderer(canvas);
const hud = createHud(canvas);
const screens = createScreens(canvas);
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
let camera = 'chase';
let shotTime = null;
if (shotName) {
  const view = applyShot(run, shotName);
  camera = view.camera;
  shotTime = view.time;
}

let paused = false;
let helpOpen = false;
let clock = shotTime ?? 0;
let lastStamp = null;
let stallCooldown = 0;
let statusTimer = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.resize(window.innerWidth, window.innerHeight, dpr);
}
window.addEventListener('resize', resize);
resize();

function announce(text) {
  status.textContent = text;
}

function handleActions() {
  for (const action of input.takeActions()) {
    if (shotTime !== null) continue;
    audio.unlock();
    if (action === 'mute') {
      audio.setMuted(!audio.isMuted());
      announce(audio.isMuted() ? 'Sound muted' : 'Sound on');
      continue;
    }
    if (action === 'help') { helpOpen = !helpOpen; continue; }
    if (helpOpen && (action === 'click' || action === 'pause')) { helpOpen = false; continue; }
    if (action === 'camera' && run.phase === PHASE.FLYING) {
      camera = camera === 'chase' ? 'cockpit' : 'chase';
      announce(camera === 'cockpit' ? 'Cockpit camera' : 'Chase camera');
      continue;
    }
    if (action === 'pause' && run.phase === PHASE.FLYING) {
      paused = !paused;
      announce(paused ? 'Paused' : 'Resumed');
      continue;
    }
    if (action === 'restart' && run.phase !== PHASE.TITLE) {
      paused = false;
      startRun(run);
      announce('New run started');
      continue;
    }
    if ((action === 'start' || action === 'click') &&
        (run.phase === PHASE.TITLE || run.phase === PHASE.FINISHED || run.phase === PHASE.CRASHED)) {
      paused = false;
      helpOpen = false;
      audio.click();
      startRun(run);
      announce('Takeoff. Thread the gold rings.');
    }
  }
}

function handleEvents(dt) {
  stallCooldown = Math.max(0, stallCooldown - dt);
  for (const event of run.events.splice(0)) {
    if (event === 'ring') audio.ring(false);
    else if (event === 'centre') audio.ring(true);
    else if (event === 'thermal') audio.thermal();
    else if (event === 'skim') audio.skim();
    else if (event === 'splash') audio.splash();
    else if (event === 'touchdown') audio.touchdown();
    else if (event === 'crash') { audio.crash(); announce(`Crashed. ${run.crashReason}`); }
    else if (event === 'finish') { audio.finish(); announce(`Course complete. Score ${run.score}.`); }
    else if (event === 'stall' && stallCooldown === 0) { audio.stall(); stallCooldown = 1.4; }
  }
}

function frame(stamp) {
  requestAnimationFrame(frame);
  if (lastStamp === null) lastStamp = stamp;
  const dt = Math.min((stamp - lastStamp) / 1000, 0.05);
  lastStamp = stamp;
  if (shotTime === null) clock += dt;

  handleActions();

  if (shotTime === null && !paused && !helpOpen) {
    if (run.phase === PHASE.TITLE) {
      titleOrbit(run, clock);
      run.messageTimer = 0;
      run.bannerTimer = 0;
    } else {
      updateFlight(run, input.controls(), dt);
    }
    handleEvents(dt);
  }
  audio.updateFlight(run.throttle, run.speed, run.phase === PHASE.FLYING && !paused);

  const { W, H } = renderer.size();
  const view = { camera, time: clock };
  renderer.draw(run, world, view);
  // HUD/screens are laid out for 1280x720; in a smaller window scale the
  // whole overlay down (virtual size W/uiScale x H/uiScale) instead of
  // letting its fixed-size panels overlap. At 1280x720 uiScale is 1 and
  // rendering is unchanged.
  const uiScale = Math.min(1, W / 1280, H / 720);
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(uiScale, uiScale);
  const vW = W / uiScale;
  const vH = H / uiScale;
  if (run.phase === PHASE.FLYING || shotTime !== null) {
    hud.draw(vW, vH, run, view, (p) => {
      const projected = renderer.projectWorld(p);
      return projected ? { ...projected, x: projected.x / uiScale, y: projected.y / uiScale } : null;
    });
  }
  if (shotTime === null) {
    if (run.phase === PHASE.TITLE) screens.drawTitle(vW, vH, clock);
    else if (run.phase === PHASE.FINISHED) screens.drawFinished(vW, vH, run, clock);
    else if (run.phase === PHASE.CRASHED) screens.drawCrashed(vW, vH, run, clock);
    if (paused && run.phase === PHASE.FLYING) screens.drawPaused(vW, vH);
    if (helpOpen) screens.drawHelp(vW, vH);
  }
  ctx.restore();

  // Keep the screen-reader status fresh without spamming it.
  statusTimer -= dt;
  if (statusTimer <= 0 && run.phase === PHASE.FLYING) {
    statusTimer = 4;
    announce(`Ring ${Math.min(run.ringIndex + 1, 12)} of 12, score ${run.score}, ` +
      `${Math.round(run.speed * 1.944)} knots, ${Math.round(run.pos.y * 3.281)} feet.`);
  }
}

requestAnimationFrame(frame);

// A small handle for automated playtests; harmless in normal play.
window.SunhavenSkimmer = { run, world, startRun: () => startRun(run) };
