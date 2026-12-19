// Full-screen overlays drawn over the live scene: the title card, help,
// pause, the finish debrief and the crash report. The island keeps flying
// behind every one of them.

import { KEYS_HELP, PALETTE } from './config.js';
import { formatTime } from './hud.js';

export function createScreens(canvas) {
  const ctx = canvas.getContext('2d');

  function panel(x, y, w, h, radius = 20) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = 'rgba(28, 18, 46, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 190, 120, 0.65)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  function text(str, x, y, size, colour = '#ffffff', align = 'center', weight = 700) {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour;
    ctx.fillText(str, x, y);
  }

  function sunBadge(cx, cy, r) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#ffd23e';
    for (let i = 0; i < 12; i += 1) {
      ctx.rotate(Math.PI / 6);
      ctx.beginPath();
      ctx.moveTo(-r * 0.13, -r * 0.72);
      ctx.lineTo(0, -r * 1.18);
      ctx.lineTo(r * 0.13, -r * 0.72);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb02e';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = '#ff7a1a';
    ctx.fill();
    // Tiny plane silhouette across the sun.
    ctx.fillStyle = '#14456e';
    ctx.beginPath();
    ctx.moveTo(-r * 0.62, r * 0.1);
    ctx.lineTo(r * 0.62, -r * 0.16);
    ctx.lineTo(r * 0.5, r * 0.02);
    ctx.lineTo(r * 0.16, r * 0.1);
    ctx.lineTo(r * 0.3, r * 0.34);
    ctx.lineTo(r * 0.1, r * 0.34);
    ctx.lineTo(-r * 0.04, r * 0.16);
    ctx.lineTo(-r * 0.5, r * 0.26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawTitle(W, H, time) {
    const w = Math.min(620, W * 0.86);
    const x = 44;
    const y = H / 2 - 252;
    panel(x, y, w, 504, 24);
    sunBadge(x + 84, y + 88, 46);
    text('SUNHAVEN', x + 148, y + 66, 54, '#ffffff', 'left', 800);
    text('SKIMMER', x + 148, y + 118, 54, PALETTE.accent, 'left', 800);
    text('Twelve gold rings at golden hour — then land her before dark.', x + 40, y + 172, 18.5, PALETTE.hudInk, 'left', 600);
    const lines = [
      ['✈', 'Thread each gold ring — centre hits multiply the score'],
      ['▲', 'Ride the golden thermal spirals for free lift and bonus'],
      ['≈', 'Skim low over the bay, floats nearly touching, for points'],
      ['⚓', 'She floats: gentle splashdowns are landings'],
    ];
    lines.forEach(([icon, line], i) => {
      text(icon, x + 52, y + 222 + i * 40, 21, PALETTE.ringNext, 'center', 800);
      text(line, x + 82, y + 222 + i * 40, 17, '#eaf6ff', 'left', 600);
    });
    // One line of controls on the card itself: a first-time pilot should
    // not need the help screen to get airborne.
    text('Mouse steers · W/S climb & dive · +/− throttle · Shift boost · C camera',
      x + w / 2, y + 372, 15.5, PALETTE.hudDim, 'center', 700);
    const pulse = 0.82 + Math.sin(time * 3.4) * 0.18;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.roundRect(x + 40, y + 402, w - 80, 62, 16);
    ctx.fillStyle = '#ff7a1a';
    ctx.fill();
    text('CLICK OR PRESS ENTER TO FLY', x + w / 2, y + 434, 24, '#ffffff', 'center', 800);
    ctx.restore();
    text('H help · M mute · best with keyboard + mouse', x + w / 2, y + 484, 14.5, PALETTE.hudDim, 'center', 600);
  }

  function drawHelp(W, H) {
    const w = 560;
    const h = 120 + KEYS_HELP.length * 36;
    const x = W / 2 - w / 2;
    const y = H / 2 - h / 2;
    ctx.fillStyle = 'rgba(4, 18, 34, 0.45)';
    ctx.fillRect(0, 0, W, H);
    panel(x, y, w, h, 20);
    text('CONTROLS', W / 2, y + 44, 30, PALETTE.accent, 'center', 800);
    KEYS_HELP.forEach(([key, what], i) => {
      const rowY = y + 96 + i * 36;
      ctx.beginPath();
      ctx.roundRect(x + 44, rowY - 14, 168, 28, 8);
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      ctx.fill();
      text(key, x + 128, rowY + 1, 15.5, '#ffffff', 'center', 800);
      text(what, x + 236, rowY + 1, 16.5, PALETTE.hudInk, 'left', 600);
    });
    text('Press H or click to close', W / 2, y + h - 26, 15, PALETTE.hudDim, 'center', 600);
  }

  function drawPaused(W, H) {
    ctx.fillStyle = 'rgba(4, 18, 34, 0.42)';
    ctx.fillRect(0, 0, W, H);
    panel(W / 2 - 230, H / 2 - 104, 460, 208, 20);
    text('PAUSED', W / 2, H / 2 - 44, 42, '#ffffff', 'center', 800);
    text('The island waits. P to resume · R to restart', W / 2, H / 2 + 12, 17, PALETTE.hudInk, 'center', 600);
    text('H for controls', W / 2, H / 2 + 48, 15, PALETTE.hudDim, 'center', 600);
  }

  function statRow(x, y, w, label, value, colour = '#ffffff') {
    text(label, x, y, 17, PALETTE.hudDim, 'left', 700);
    text(value, x + w, y, 19, colour, 'right', 800);
  }

  function drawFinished(W, H, run, time) {
    const stats = run.finishStats;
    if (!stats) return;
    const w = 600;
    const h = 584;
    const x = W / 2 - w / 2;
    const y = H / 2 - h / 2;
    ctx.fillStyle = 'rgba(4, 18, 34, 0.30)';
    ctx.fillRect(0, 0, W, H);
    panel(x, y, w, h, 24);
    sunBadge(x + w / 2, y + 74, 40);
    text('COURSE COMPLETE', W / 2, y + 146, 38, '#ffffff', 'center', 800);
    text(`Landed at ${stats.where} · grade ${stats.grade}`, W / 2, y + 186, 18, PALETTE.ringNext, 'center', 700);
    const rows = [
      ['Final score', stats.score.toLocaleString('en-US'), PALETTE.accent],
      ['Time', formatTime(stats.time), '#ffffff'],
      ['Time bonus', `+${stats.timeBonus.toLocaleString('en-US')}`, PALETTE.good],
      ['Rings cleared', `${stats.rings} / 12`, '#ffffff'],
      ['Centre hits', String(stats.centreHits), '#ffffff'],
      ['Best combo', `×${stats.bestCombo}`, '#ffffff'],
      ['Thermals ridden', `${stats.thermals} / 6`, PALETTE.thermal],
      ['Water skim', `${stats.skimSeconds.toFixed(1)} s`, '#7cc4ff'],
      ['Top speed', `${stats.topSpeedKnots} knots`, '#ffffff'],
    ];
    rows.forEach(([label, value, colour], i) => {
      statRow(x + 70, y + 238 + i * 34, w - 140, label, value, colour);
    });
    const pulse = 0.82 + Math.sin(time * 3.4) * 0.18;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.roundRect(x + 70, y + h - 76, w - 140, 52, 14);
    ctx.fillStyle = '#ff7a1a';
    ctx.fill();
    text('FLY AGAIN — ENTER OR CLICK', W / 2, y + h - 49, 21, '#ffffff', 'center', 800);
    ctx.restore();
  }

  function drawCrashed(W, H, run, time) {
    const w = 600;
    const h = 372;
    const x = W / 2 - w / 2;
    const y = H / 2 - h / 2;
    ctx.fillStyle = 'rgba(40, 8, 8, 0.34)';
    ctx.fillRect(0, 0, W, H);
    panel(x, y, w, h, 24);
    text('✈  DOWN SHE GOES', W / 2, y + 62, 36, PALETTE.danger, 'center', 800);
    text(run.crashReason, W / 2, y + 112, 17.5, PALETTE.hudInk, 'center', 600);
    statRow(x + 80, y + 168, w - 160, 'Rings cleared', `${run.ringsCleared} / 12`);
    statRow(x + 80, y + 204, w - 160, 'Score banked', run.score.toLocaleString('en-US'), PALETTE.accent);
    statRow(x + 80, y + 240, w - 160, 'Time aloft', formatTime(run.time));
    const pulse = 0.82 + Math.sin(time * 3.4) * 0.18;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.roundRect(x + 80, y + h - 80, w - 160, 54, 14);
    ctx.fillStyle = '#ff7a1a';
    ctx.fill();
    text('BACK TO THE SKY — ENTER OR CLICK', W / 2, y + h - 52, 20, '#ffffff', 'center', 800);
    ctx.restore();
  }

  return { drawTitle, drawHelp, drawPaused, drawFinished, drawCrashed };
}
