// The flight HUD: speed and altitude tapes, a compass strip, score / rings /
// timer, a live island minimap with the thermal columns marked, round
// steam-gauges with lit faces, a target arrow to the next ring, thermal-lift
// and water-skim indicators, and the banner/message lines. Slim panels, so
// the golden-hour scene stays the picture and the instruments stay readable.

import { COURSE, ISLAND, PALETTE, RINGS, THERMALS } from './config.js';
import { distanceToNext, nextRing, relativeBearing } from './flight.js';
import { heightAt } from './terrain.js';
import { clamp } from './random.js';

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

export function headingDegrees(run) {
  return ((run.heading * 180) / Math.PI % 360 + 360) % 360;
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');

  // Island outline for the minimap, traced once from the heightfield.
  const islandOutline = [];
  for (let i = 0; i < 72; i += 1) {
    const a = (i / 72) * Math.PI * 2;
    let lo = 200;
    let hi = 3400;
    for (let step = 0; step < 18; step += 1) {
      const mid = (lo + hi) / 2;
      if (heightAt(Math.cos(a) * mid, Math.sin(a) * mid) > 2) lo = mid;
      else hi = mid;
    }
    islandOutline.push({ x: Math.cos(a) * lo, z: Math.sin(a) * lo });
  }

  function panel(x, y, w, h, radius = 12) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudEdge;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  function text(str, x, y, size, colour = PALETTE.hudInk, align = 'left', weight = 700) {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour;
    ctx.fillText(str, x, y);
  }

  /** Centred label on a dark pill, so it reads over bright terrain/sky. */
  function pillText(str, x, y, size, colour = '#ffffff', edge = PALETTE.ringNext) {
    ctx.font = `800 ${size}px system-ui, sans-serif`;
    const w = ctx.measureText(str).width + 26;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - size * 0.82, w, size * 1.64, size * 0.82);
    ctx.fillStyle = 'rgba(30,18,40,0.88)';
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    text(str, x, y + 0.5, size, colour, 'center', 800);
  }

  function drawCompass(W, run) {
    const w = Math.min(400, W * 0.38);
    const x = W / 2 - w / 2;
    const y = 12;
    panel(x, y, w, 40);
    const heading = headingDegrees(run);
    const pxPerDeg = w / 110;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 3, w - 6, 34, 9);
    ctx.clip();
    for (let deg = -60; deg <= 60; deg += 5) {
      const world = ((Math.round((heading + deg) / 5) * 5) % 360 + 360) % 360;
      const offset = ((world - heading + 540) % 360) - 180;
      const sx = W / 2 + offset * pxPerDeg;
      if (sx < x + 6 || sx > x + w - 6) continue;
      const major = world % 45 === 0;
      ctx.strokeStyle = major ? PALETTE.accent : PALETTE.hudDim;
      ctx.lineWidth = major ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.moveTo(sx, y + 28);
      ctx.lineTo(sx, y + (major ? 15 : 21));
      ctx.stroke();
      if (major) text(COMPASS_POINTS[world / 45], sx, y + 10, 13, PALETTE.accent, 'center', 800);
      else if (world % 30 === 0) text(String(world / 10).padStart(2, '0'), sx, y + 10.5, 10.5, PALETTE.hudDim, 'center', 600);
    }
    ctx.restore();
    // Centre caret + digital heading.
    ctx.beginPath();
    ctx.moveTo(W / 2 - 8, y + 40);
    ctx.lineTo(W / 2 + 8, y + 40);
    ctx.lineTo(W / 2, y + 51);
    ctx.closePath();
    ctx.fillStyle = PALETTE.accent;
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + w - 72, y + 6, 64, 28, 7);
    ctx.fillStyle = 'rgba(26,16,44,0.92)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    text(`${String(Math.round(heading)).padStart(3, '0')}°`, x + w - 40, y + 21, 16, '#ffffff', 'center', 800);
  }

  function drawScoreBlock(run) {
    panel(14, 12, 236, 84);
    text('SCORE', 29, 31, 13, PALETTE.hudDim, 'left', 800);
    text(run.score.toLocaleString('en-US'), 29, 57, 33, '#ffffff', 'left', 800);
    if (run.combo > 1) {
      text(`COMBO ×${run.combo}`, 142, 33, 16, PALETTE.accent, 'left', 800);
      // Combo fuse bar.
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(142, 45, 94, 6);
      ctx.fillStyle = PALETTE.accent;
      ctx.fillRect(142, 45, 94 * clamp(run.comboTimer / COURSE.comboWindow, 0, 1), 6);
    }
    text(`CENTRE HITS ${run.centreHits} · THERMALS ${run.thermalsRidden.length}/${THERMALS.length}`,
      29, 83, 12.5, PALETTE.hudDim, 'left', 700);
  }

  function drawProgressBlock(W, run) {
    const x = W - 250;
    panel(x, 12, 236, 84);
    text('RINGS', x + 15, 31, 13, PALETTE.hudDim, 'left', 800);
    text(`${run.ringsCleared} / ${RINGS.length}`, x + 15, 57, 33, '#ffffff', 'left', 800);
    text('TIME', x + 138, 31, 13, PALETTE.hudDim, 'left', 800);
    text(formatTime(run.time), x + 138, 57, 26, run.time > COURSE.parSeconds ? PALETTE.danger : '#ffffff', 'left', 800);
    // Ring pips.
    for (let i = 0; i < RINGS.length; i += 1) {
      const px = x + 19 + i * 17.6;
      ctx.beginPath();
      ctx.arc(px, 83, 6.2, 0, Math.PI * 2);
      ctx.fillStyle = i < run.ringsCleared ? PALETTE.good : i === run.ringIndex ? PALETTE.ringNext : 'rgba(255,255,255,0.28)';
      ctx.fill();
      if (i === run.ringIndex) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }

  function drawTape(x, y, h, value, step, label, unit, colour) {
    panel(x, y, 76, h);
    const pxPerUnit = h / (step * 6);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 3, 70, h - 6, 9);
    ctx.clip();
    const base = Math.round(value / step) * step;
    for (let v = base - step * 4; v <= base + step * 4; v += step) {
      const sy = y + h / 2 - (v - value) * pxPerUnit;
      if (sy < y + 8 || sy > y + h - 8 || v < 0 || Math.abs(sy - (y + h / 2)) < 25) continue;
      ctx.strokeStyle = PALETTE.hudDim;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 7, sy);
      ctx.lineTo(x + 21, sy);
      ctx.stroke();
      text(String(v), x + 26, sy, 13.5, PALETTE.hudInk, 'left', 700);
    }
    ctx.restore();
    // Current value window.
    ctx.beginPath();
    ctx.roundRect(x + 5, y + h / 2 - 19, 66, 38, 8);
    ctx.fillStyle = 'rgba(26,16,44,0.92)';
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(String(Math.round(value)), x + 38, y + h / 2 - 2, 23, '#ffffff', 'center', 800);
    text(unit, x + 38, y + h / 2 + 13.5, 10, colour, 'center', 800);
    text(label, x + 38, y - 13, 12.5, '#ffffff', 'center', 800);
  }

  function gauge(cx, cy, r, label, fraction, valueText, colour) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#1c1430';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,120,0.85)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // Lamp-lit face gradient.
    const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
    face.addColorStop(0, 'rgba(255,196,110,0.34)');
    face.addColorStop(1, 'rgba(255,196,110,0)');
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
    ctx.fillStyle = face;
    ctx.fill();
    for (let i = 0; i <= 10; i += 1) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      const inner = i % 5 === 0 ? r * 0.72 : r * 0.82;
      ctx.strokeStyle = PALETTE.hudDim;
      ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    const needle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needle) * r * 0.8, cy + Math.sin(needle) * r * 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
    ctx.fillStyle = '#eaf6ff';
    ctx.fill();
    text(label, cx, cy + r * 0.52, Math.max(9.5, r * 0.24), PALETTE.hudDim, 'center', 800);
    text(valueText, cx, cy - r * 0.48, Math.max(11, r * 0.3), '#ffffff', 'center', 800);
  }

  function attitudeBall(cx, cy, r, run) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-run.bank);
    const pitchPx = Math.sin(run.pitch) * r * 1.5;
    ctx.fillStyle = '#a04a7d';
    ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
    ctx.fillStyle = '#5d4030';
    ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-r * 1.6, pitchPx - 1.4, r * 3.2, 2.8);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(160,215,255,0.8)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // Fixed aircraft symbol.
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy);
    ctx.lineTo(cx - r * 0.2, cy);
    ctx.lineTo(cx, cy + r * 0.14);
    ctx.lineTo(cx + r * 0.2, cy);
    ctx.lineTo(cx + r * 0.62, cy);
    ctx.stroke();
    text('ATTITUDE', cx, cy + r * 0.68, Math.max(9.5, r * 0.22), PALETTE.hudDim, 'center', 800);
  }

  function drawInstruments(x, y, run, big = false) {
    const r = big ? 56 : 41;
    const gap = big ? 128 : 96;
    const knots = run.speed * 1.944;
    const feet = run.pos.y * 3.281;
    gauge(x, y, r, 'AIRSPEED', knots / 220, `${Math.round(knots)}`, PALETTE.accent);
    attitudeBall(x + gap, y, r, run);
    gauge(x + gap * 2, y, r, 'ALTIMETER', feet / 3200, `${Math.round(feet)}`, PALETTE.good);
    gauge(x + gap * 3, y, r, 'RPM', 0.25 + run.throttle * 0.72, `${Math.round(900 + run.throttle * 1500)}`, '#7cc4ff');
    // Throttle bar under the cluster.
    const barW = gap * 3 + r * 2;
    const barX = x - r;
    const barY = y + r + 14;
    text('THROTTLE', barX, barY + 1, 11.5, PALETTE.hudDim, 'left', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.roundRect(barX + 86, barY - 6, barW - 150, 13, 6);
    ctx.fill();
    ctx.fillStyle = run.throttle > 0.92 ? PALETTE.danger : PALETTE.accent;
    ctx.beginPath();
    ctx.roundRect(barX + 86, barY - 6, (barW - 150) * run.throttle, 13, 6);
    ctx.fill();
    text(`${Math.round(run.throttle * 100)}%`, barX + barW - 4, barY + 1, 14, '#ffffff', 'right', 800);
  }

  function drawMinimap(W, H, run, time) {
    const r = 84;
    const cx = W - r - 20;
    const cy = H - r - 30;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudEdge;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#173a63';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const scale = r / 3050;
    const map = (x, z) => ({ x: cx + x * scale, y: cy - z * scale });
    // Island.
    ctx.beginPath();
    islandOutline.forEach((p, i) => {
      const s = map(p.x, p.z);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    ctx.fillStyle = '#3d7a44';
    ctx.fill();
    ctx.strokeStyle = '#e8be8a';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Mount Cinder + town.
    let s = map(ISLAND.peak.x, ISLAND.peak.z);
    ctx.beginPath();
    ctx.moveTo(s.x - 13, s.y + 9);
    ctx.lineTo(s.x, s.y - 13);
    ctx.lineTo(s.x + 13, s.y + 9);
    ctx.closePath();
    ctx.fillStyle = '#8d8578';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(s.x - 4.5, s.y - 5.5);
    ctx.lineTo(s.x, s.y - 13);
    ctx.lineTo(s.x + 4.5, s.y - 5.5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    s = map(ISLAND.town.x, ISLAND.town.z);
    ctx.fillStyle = '#f2a03d';
    ctx.fillRect(s.x - 8, s.y - 6, 16, 12);
    // Runway.
    const rw = ISLAND.runway;
    const a = map(rw.x - Math.sin(rw.heading) * rw.length / 2, rw.z - Math.cos(rw.heading) * rw.length / 2);
    const b = map(rw.x + Math.sin(rw.heading) * rw.length / 2, rw.z + Math.cos(rw.heading) * rw.length / 2);
    ctx.strokeStyle = '#2c3944';
    ctx.lineWidth = 4.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    // Course line + rings.
    ctx.strokeStyle = 'rgba(255,210,62,0.55)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    RINGS.forEach((ring, i) => {
      const p = map(ring.x, ring.z);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    RINGS.forEach((ring, i) => {
      const p = map(ring.x, ring.z);
      ctx.beginPath();
      ctx.arc(p.x, p.y, i === run.ringIndex ? 6 + Math.sin(time * 5) * 1.4 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = i < run.ringsCleared ? PALETTE.good : i === run.ringIndex ? PALETTE.ringNext : 'rgba(255,255,255,0.85)';
      ctx.fill();
    });
    // Thermal columns: gold spirals to aim for when you need height.
    for (const thermal of THERMALS) {
      const p = map(thermal.x, thermal.z);
      ctx.strokeStyle = PALETTE.thermal;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      for (let i = 0; i <= 20; i += 1) {
        const a = (i / 20) * Math.PI * 4 + time * 2.4;
        const rr = 1 + (i / 20) * 5.4;
        const sx = p.x + Math.cos(a) * rr;
        const sy = p.y + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }
    // The plane.
    const plane = map(run.pos.x, run.pos.z);
    ctx.save();
    ctx.translate(plane.x, plane.y);
    ctx.rotate(run.heading);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.6);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fillStyle = '#ff7a1a';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    text('N', cx, cy - r - 1, 14, PALETTE.accent, 'center', 800);
    text('SUNHAVEN ISLE', cx, cy + r - 13, 10.5, 'rgba(255,255,255,0.9)', 'center', 800);
  }

  function drawTargetMarker(W, H, run, projectWorld, time) {
    const ring = nextRing(run);
    // Centre reticle.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W / 2 - 30, H / 2); ctx.lineTo(W / 2 - 21, H / 2);
    ctx.moveTo(W / 2 + 21, H / 2); ctx.lineTo(W / 2 + 30, H / 2);
    ctx.moveTo(W / 2, H / 2 - 30); ctx.lineTo(W / 2, H / 2 - 21);
    ctx.moveTo(W / 2, H / 2 + 21); ctx.lineTo(W / 2, H / 2 + 30);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.accent;
    ctx.fill();

    if (!ring) {
      // Point home to the strip: diamond on it when visible, arrow otherwise.
      const dist = Math.round(Math.hypot(ISLAND.runway.x - run.pos.x, ISLAND.runway.z - run.pos.z));
      const projected = projectWorld ? projectWorld({ x: ISLAND.runway.x, y: 16, z: ISLAND.runway.z }) : null;
      if (projected && projected.x > 70 && projected.x < W - 70 && projected.y > 90 && projected.y < H - 90) {
        const bob = Math.sin(time * 4) * 3;
        ctx.save();
        ctx.translate(projected.x, projected.y - 34 + bob);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = PALETTE.good;
        ctx.fillRect(-8, -8, 16, 16);
        ctx.strokeStyle = '#0b4d33';
        ctx.lineWidth = 2;
        ctx.strokeRect(-8, -8, 16, 16);
        ctx.restore();
        pillText(`SUNHAVEN STRIP · ${dist} m`, projected.x, projected.y - 58 + bob, 16, '#ffffff', PALETTE.good);
      } else {
        drawArrow(W, H, relativeBearing(run, ISLAND.runway.x, ISLAND.runway.z), `SUNHAVEN STRIP · ${dist} m`);
      }
      return;
    }
    const projected = projectWorld ? projectWorld(ring) : null;
    const dist = Math.round(distanceToNext(run));
    if (run.missedTimer > 0) {
      // Just flew past it: a big pulsing turn-back arrow, wherever the ring is.
      drawArrow(W, H, relativeBearing(run, ring.x, ring.z),
        `MISSED — TURN BACK · ${dist} m`, true, time);
    } else if (projected && projected.x > 70 && projected.x < W - 70 && projected.y > 90 && projected.y < H - 90) {
      // Diamond marker + distance pill on the ring itself, nudged down
      // out of the banner/message stack when the ring rides high.
      const bob = Math.sin(time * 4) * 3;
      const markerY = Math.max(projected.y, run.bannerTimer > 0 ? 248 : 160);
      ctx.save();
      ctx.translate(projected.x, markerY - 46 + bob);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = PALETTE.ringNext;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.strokeStyle = '#7a5200';
      ctx.lineWidth = 2;
      ctx.strokeRect(-8, -8, 16, 16);
      ctx.restore();
      pillText(`${dist} m`, projected.x, markerY - 74 + bob, 18);
    } else {
      drawArrow(W, H, relativeBearing(run, ring.x, ring.z), `${ring.label.toUpperCase()} · ${dist} m`);
    }
  }

  function drawArrow(W, H, bearing, label, emphasised = false, time = 0) {
    const cx = W / 2;
    const cy = H / 2;
    const radius = Math.min(W, H) * 0.31;
    const x = cx + Math.sin(bearing) * radius;
    const y = cy - Math.cos(bearing) * radius * 0.72;
    const scale = emphasised ? 1.7 + Math.sin(time * 7) * 0.18 : 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(bearing);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(13, 12);
    ctx.lineTo(0, 5);
    ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fillStyle = emphasised ? PALETTE.danger : PALETTE.ringNext;
    ctx.fill();
    ctx.strokeStyle = emphasised ? '#ffffff' : '#7a5200';
    ctx.lineWidth = emphasised ? 2.6 : 2;
    ctx.stroke();
    ctx.restore();
    pillText(label, x, y + (emphasised ? 52 : 34), emphasised ? 17 : 15,
      '#ffffff', emphasised ? PALETTE.danger : PALETTE.ringNext);
  }

  function drawBanners(W, H, run, time, camera) {
    // Banner and message sit tight under the compass as one compact
    // stack; the thermal label and distance pill live out in the world,
    // so the centre column never grows past these two lines.
    if (run.bannerTimer > 0) {
      const alpha = clamp(run.bannerTimer / 0.5, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 27px system-ui, sans-serif';
      const w = ctx.measureText(run.banner).width + 50;
      panel(W / 2 - w / 2, 96, w, 44, 13);
      text(run.banner, W / 2, 119, 27, PALETTE.ringNext, 'center', 800);
      ctx.restore();
    }
    if (run.messageTimer > 0) {
      const alpha = clamp(run.messageTimer / 0.5, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '700 17.5px system-ui, sans-serif';
      const w = ctx.measureText(run.message).width + 40;
      panel(W / 2 - w / 2, 148, w, 36, 11);
      text(run.message, W / 2, 167, 17.5, '#ffffff', 'center', 700);
      ctx.restore();
    }
    // Stall warning.
    if (run.phase === 'flying' && run.speed < 34 && !run.landed && Math.floor(time * 3) % 2 === 0) {
      text('STALL — NOSE DOWN / ADD POWER', W / 2, H * 0.3, 26, PALETTE.danger, 'center', 800);
    }
    // Thermal / skim state pill. Chase: bottom centre, below the plane
    // and clear of the instrument panel and minimap. Cockpit: above the
    // panel, left of the cowling — never across the gauges.
    const pillX = camera === 'cockpit' ? W * 0.27 : W / 2;
    const pillY = camera === 'cockpit' ? H - 190 : H - 54;
    if (run.inThermal) {
      pillText(`▲ THERMAL LIFT +${Math.round(run.thermalLift * 197)} FT/MIN`,
        pillX, pillY, 17, '#ffe9b8', PALETTE.thermal);
    } else if (run.skimming) {
      pillText(run.skimScoreTotal >= COURSE.skimMaxScore
        ? `≈ WATER SKIM · MAX +${COURSE.skimMaxScore}`
        : '≈ WATER SKIM +60/S', pillX, pillY, 17, '#d8f4ff', '#7cc4ff');
    }
    // Objective line under the compass.
    const ring = nextRing(run);
    const objective = ring
      ? `NEXT · ${ring.label.toUpperCase()}`
      : 'LAND AT SUNHAVEN STRIP OR THE BAY';
    if (run.bannerTimer <= 0) text(objective, W / 2, 86, 14.5, 'rgba(255,243,224,0.94)', 'center', 800);
  }

  /** Draw the whole HUD. `view` is {camera, time}; projectWorld may be null. */
  function draw(W, H, run, view, projectWorld) {
    const time = view.time;
    drawCompass(W, run);
    drawScoreBlock(run);
    drawProgressBlock(W, run);
    const tapeH = Math.min(258, H * 0.38);
    // Keep both tapes clear of the minimap (top edge near H-205) and of the
    // instrument panel below-left.
    const tapeY = Math.max(136, Math.min(H / 2 - tapeH / 2 + 24, H - 224 - tapeH));
    drawTape(14, tapeY, tapeH, run.speed * 1.944, 20, 'SPEED', 'KNOTS', PALETTE.accent);
    drawTape(W - 90, tapeY, tapeH, run.pos.y * 3.281, 200, 'ALTITUDE', 'FEET', PALETTE.good);
    if (view.camera === 'cockpit') {
      // Full-width instrument panel along the bottom.
      ctx.fillStyle = 'rgba(24,16,40,0.94)';
      ctx.fillRect(0, H - 156, W, 156);
      ctx.fillStyle = PALETTE.accent;
      ctx.fillRect(0, H - 156, W, 3);
      drawInstruments(W / 2 - 192, H - 90, run, true);
      text('SUNHAVEN SKIMMER · SK-12', 26, H - 130, 15, PALETTE.hudDim, 'left', 800);
      text(`V/S ${run.verticalSpeed >= 0 ? '+' : ''}${Math.round(run.verticalSpeed * 197)} FT/MIN`, 26, H - 104, 15, '#ffffff', 'left', 700);
      // Right-aligned clear of the minimap (its left edge is W-195).
      text(`HDG ${String(Math.round(headingDegrees(run))).padStart(3, '0')}°`, W - 212, H - 130, 15, PALETTE.hudDim, 'right', 800);
      text(run.landed ? (run.landedOn === 'runway' ? 'ON THE STRIP' : 'ON THE WATER') : 'AIRBORNE',
        W - 212, H - 104, 15, PALETTE.good, 'right', 700);
    } else {
      panel(14, H - 132, 398, 118, 16);
      drawInstruments(66, H - 82, run, false);
    }
    drawMinimap(W, H, run, time);
    drawTargetMarker(W, H, run, projectWorld, time);
    drawBanners(W, H, run, time, view.camera);
  }

  return { draw };
}
