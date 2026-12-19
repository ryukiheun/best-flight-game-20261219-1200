// Keyboard + mouse controls. Mouse position relative to the screen centre
// steers (right = bank right, up = climb); keys add on top and agree with
// the mouse (W / ArrowUp climbs, S / ArrowDown dives). One-shot actions
// (start, pause, camera…) are queued for the main loop to consume.

import { clamp } from './random.js';

export function createInput(canvas) {
  const keys = new Set();
  const actions = [];
  const mouse = { x: 0, y: 0, active: false, down: false };

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    keys.add(event.code);
    const action = {
      Enter: 'start', NumpadEnter: 'start', KeyP: 'pause', Escape: 'pause',
      KeyC: 'camera', KeyH: 'help', KeyM: 'mute', KeyR: 'restart',
    }[event.code];
    if (action) actions.push(action);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    mouse.y = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    mouse.active = true;
  });
  canvas.addEventListener('pointerdown', () => { mouse.down = true; actions.push('click'); });
  window.addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('pointerleave', () => { mouse.active = false; });

  const held = (...codes) => codes.some((code) => keys.has(code));

  return {
    /** Current continuous controls for the flight model. */
    controls() {
      let roll = 0;
      let pitch = 0;
      if (held('KeyA', 'ArrowLeft')) roll -= 1;
      if (held('KeyD', 'ArrowRight')) roll += 1;
      if (held('KeyW', 'ArrowUp')) pitch += 1;    // climb, same sense as mouse up
      if (held('KeyS', 'ArrowDown')) pitch -= 1;  // dive, same sense as mouse down
      if (mouse.active && roll === 0) {
        const dead = 0.08;
        roll = Math.abs(mouse.x) < dead ? 0 : clamp((mouse.x - Math.sign(mouse.x) * dead) * 1.5, -1, 1);
      }
      if (mouse.active && pitch === 0) {
        const dead = 0.08;
        pitch = Math.abs(mouse.y) < dead ? 0 : clamp((-mouse.y - Math.sign(-mouse.y) * dead) * 1.35, -1, 1);
      }
      let throttle = 0;
      if (held('Equal', 'NumpadAdd')) throttle += 1;
      if (held('Minus', 'NumpadSubtract')) throttle -= 1;
      return {
        roll: clamp(roll, -1, 1),
        pitch: clamp(pitch, -1, 1),
        throttle,
        boost: held('ShiftLeft', 'ShiftRight') || mouse.down,
        brake: held('Space'),
      };
    },
    /** Drain queued one-shot actions. */
    takeActions() {
      return actions.splice(0, actions.length);
    },
  };
}
