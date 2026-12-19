// The 3D renderer: a hand-rolled perspective projection over Canvas 2D.
// The island is a heightfield grid of flat-shaded quads; houses with lit
// windows, trees, boats, channel buoys, turbines, rings, thermal spirals
// and clouds join the same painter's-algorithm draw list, sorted far-to-near
// each frame. One low golden-hour sun in the west-north-west lights
// everything: dusk gradient sky, a glitter path on the sea, peach distance
// haze, and a big detailed seaplane in screen space for the chase view.

import { COURSE, ISLAND, PALETTE, RINGS, SUN, THERMALS } from './config.js';
import { cellShade, heightAt, runwaySpace, terrainColor } from './terrain.js';
import { clamp, hash2, lerp } from './random.js';

const CELL = 46;
const GRID = 60;                 // 68x68 cells ≈ 2.9 km patch around the camera
const NEAR = 2.5;
const HAZE = [238, 168, 128];    // peach haze toward the horizon

function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function cross(a, b) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
function norm(a) {
  const len = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}
function rotateAround(v, axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = dot(axis, v) * (1 - c);
  const cr = cross(axis, v);
  return {
    x: v.x * c + cr.x * s + axis.x * d,
    y: v.y * c + cr.y * s + axis.y * d,
    z: v.z * c + cr.z * s + axis.z * d,
  };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 1280;
  let H = 720;
  let cam = null;      // {pos, right, up, fwd, focal, roll}
  let items = [];      // painter's list {d, draw}

  function resize(cssW, cssH, dpr) {
    W = cssW;
    H = cssH;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---- camera -------------------------------------------------------------
  function setCamera(run, view, time) {
    const fwdFlat = { x: Math.sin(run.heading), y: 0, z: Math.cos(run.heading) };
    let pos;
    let look;
    let rollShare;
    if (view.camera === 'cockpit') {
      pos = {
        x: run.pos.x + fwdFlat.x * 3,
        y: run.pos.y + 2.6,
        z: run.pos.z + fwdFlat.z * 3,
      };
      look = {
        x: pos.x + fwdFlat.x * Math.cos(run.pitch) * 100,
        y: pos.y + Math.sin(run.pitch) * 100 - 4,
        z: pos.z + fwdFlat.z * Math.cos(run.pitch) * 100,
      };
      rollShare = 0.92;
    } else {
      // Close, low chase: the seaplane fills the frame, floats and banking
      // wing readable, with the course opening up beyond her nose.
      const dist = 27;
      pos = {
        x: run.pos.x - fwdFlat.x * dist,
        y: run.pos.y + 7.2 - Math.sin(run.pitch) * 8,
        z: run.pos.z - fwdFlat.z * dist,
      };
      // Never let the chase camera dip under the terrain or the sea.
      pos.y = Math.max(pos.y, Math.max(heightAt(pos.x, pos.z), 0) + 4.5);
      look = {
        x: run.pos.x + fwdFlat.x * 86,
        y: run.pos.y + Math.sin(run.pitch) * 46 + 0.5,
        z: run.pos.z + fwdFlat.z * 86,
      };
      rollShare = 0.38;
    }
    if (run.shake > 0) {
      pos.x += (Math.random() - 0.5) * run.shake * 2.4;
      pos.y += (Math.random() - 0.5) * run.shake * 2.4;
    }
    const fwd = norm(sub(look, pos));
    let right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
    let up = cross(right, fwd);
    const roll = -run.bank * rollShare;
    right = rotateAround(right, fwd, roll);
    up = rotateAround(up, fwd, roll);
    cam = { pos, right, up, fwd, focal: (H / 2) / Math.tan(0.54), roll, time };
  }

  function toCam(p) {
    const d = sub(p, cam.pos);
    return { x: dot(d, cam.right), y: dot(d, cam.up), z: dot(d, cam.fwd) };
  }
  function project(c) {
    return { x: W / 2 + (c.x * cam.focal) / c.z, y: H / 2 - (c.y * cam.focal) / c.z };
  }
  /** Project a world point; null when behind the camera. Used by the HUD. */
  function projectWorld(p) {
    const c = toCam(p);
    if (c.z < NEAR) return null;
    const s = project(c);
    return { ...s, depth: c.z, scale: cam.focal / c.z };
  }

  function fogged(rgb, depth) {
    const t = clamp((depth - 900) / 2600, 0, 0.82);
    const r = Math.round(lerp(rgb[0], HAZE[0], t));
    const g = Math.round(lerp(rgb[1], HAZE[1], t));
    const b = Math.round(lerp(rgb[2], HAZE[2], t));
    return `rgb(${r},${g},${b})`;
  }
  function hexRgb(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  /** Queue a world-space polygon (array of {x,y,z}) with near-plane clipping. */
  function poly(points, fill, stroke = null, lineWidth = 1) {
    let clipped = points.map(toCam);
    // Sutherland–Hodgman against z >= NEAR.
    const out = [];
    for (let i = 0; i < clipped.length; i += 1) {
      const a = clipped[i];
      const b = clipped[(i + 1) % clipped.length];
      if (a.z >= NEAR) out.push(a);
      if ((a.z >= NEAR) !== (b.z >= NEAR)) {
        const t = (NEAR - a.z) / (b.z - a.z);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR });
      }
    }
    clipped = out;
    if (clipped.length < 3) return;
    let depth = 0;
    const screen = clipped.map((c) => { depth += c.z; return project(c); });
    depth /= clipped.length;
    if (depth > 4200) return;
    // Cheap off-screen rejection.
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const s of screen) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }
    if (maxX < -60 || minX > W + 60 || maxY < -60 || minY > H + 60) return;
    items.push({
      d: depth,
      draw() {
        ctx.beginPath();
        ctx.moveTo(screen[0].x, screen[0].y);
        for (let i = 1; i < screen.length; i += 1) ctx.lineTo(screen[i].x, screen[i].y);
        ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
      },
    });
  }

  /** Queue a billboard circle (clouds, smoke, spray, lamp glow). */
  function disc(center, radius, fill, depthBias = 0, maxPx = Infinity) {
    const c = toCam(center);
    if (c.z < NEAR || c.z > 5200) return;
    const s = project(c);
    const r = Math.min(maxPx, (radius * cam.focal) / c.z);
    if (s.x < -r || s.x > W + r || s.y < -r || s.y > H + r) return;
    items.push({
      d: c.z + depthBias,
      draw() {
        ctx.beginPath();
        ctx.arc(s.x, s.y, Math.max(r, 0.6), 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
      },
    });
  }

  /** Queue a flat billboard ellipse (cloud banks lie wide, not round). */
  function discEllipse(center, radiusX, radiusY, fill, depthBias = 0) {
    const c = toCam(center);
    if (c.z < NEAR || c.z > 5200) return;
    const s = project(c);
    const rx = (radiusX * cam.focal) / c.z;
    const ry = (radiusY * cam.focal) / c.z;
    if (s.x < -rx || s.x > W + rx || s.y < -ry || s.y > H + ry) return;
    items.push({
      d: c.z + depthBias,
      draw() {
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, Math.max(rx, 0.6), Math.max(ry, 0.4), 0, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
      },
    });
  }

  /** Queue a thick world-space line segment. */
  function segment(a, b, width, stroke, cap = 'round', depthBias = 0, maxPx = Infinity) {
    const ca = toCam(a);
    const cb = toCam(b);
    if (ca.z < NEAR || cb.z < NEAR) return;
    const depth = (ca.z + cb.z) / 2 + depthBias;
    if (depth > 4200) return;
    const sa = project(ca);
    const sb = project(cb);
    const w = Math.min(maxPx, Math.max(0.7, (width * cam.focal) / depth));
    items.push({
      d: depth,
      draw() {
        ctx.beginPath();
        ctx.moveTo(sa.x, sa.y);
        ctx.lineTo(sb.x, sb.y);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = w;
        ctx.lineCap = cap;
        ctx.stroke();
      },
    });
  }

  // ---- sky, sea horizon, sun ---------------------------------------------
  function drawSky(time) {
    // Golden-hour sky: indigo overhead melting through magenta to molten
    // orange at the horizon.
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.34, PALETTE.skyUpper);
    grad.addColorStop(0.58, PALETTE.skyMid);
    grad.addColorStop(0.76, PALETTE.skyLow);
    grad.addColorStop(0.9, PALETTE.skyHorizon);
    grad.addColorStop(1, PALETTE.skyHorizon);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // First stars in the indigo overhead.
    ctx.fillStyle = 'rgba(255,246,224,0.8)';
    for (let i = 0; i < 70; i += 1) {
      const sx = hash2(i, 7717) * W;
      const sy = hash2(i, 31337) * H * 0.3;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.7 + i * 2.3));
      ctx.globalAlpha = tw * (1 - sy / (H * 0.34));
      ctx.fillRect(sx, sy, 1.8, 1.8);
    }
    ctx.globalAlpha = 1;

    // Sea fills everything below the horizon line. The line itself comes
    // from projecting two far points on the water plane, left and right,
    // so its tilt under bank is the camera's own geometry — a rotated
    // rectangle guessed at that tilt and wedged a corner of sea gradient
    // up into the sky whenever the plane banked.
    const horizonDir = norm({ x: cam.fwd.x, y: 0, z: cam.fwd.z });
    const rightFlat = norm({ x: cam.right.x, y: 0, z: cam.right.z });
    const seaEdge = (side) => {
      const p = {
        x: cam.pos.x + horizonDir.x * 3800 + rightFlat.x * side * 3800,
        y: 0,
        z: cam.pos.z + horizonDir.z * 3800 + rightFlat.z * side * 3800,
      };
      const c = toCam(p);
      return project({ x: c.x, y: c.y, z: Math.max(c.z, 1) });
    };
    const seaL = seaEdge(-1);
    const seaR = seaEdge(1);
    const horizonSlope = (seaR.y - seaL.y) / Math.max(seaR.x - seaL.x, 1);
    const horizonY = seaL.y + (W / 2 - seaL.x) * horizonSlope;
    const seaPath = () => {
      ctx.beginPath();
      ctx.moveTo(seaL.x, seaL.y);
      ctx.lineTo(seaR.x, seaR.y);
      ctx.lineTo(W * 1.6, H * 1.9);
      ctx.lineTo(-W * 0.6, H * 1.9);
      ctx.closePath();
    };
    const sea = ctx.createLinearGradient(0, horizonY - 30, 0, H);
    sea.addColorStop(0, '#c96a4a');
    sea.addColorStop(0.12, '#5d4a7d');
    sea.addColorStop(0.4, '#1d4a75');
    sea.addColorStop(1, '#102f52');
    seaPath();
    ctx.fillStyle = sea;
    ctx.fill();

    // The low sun over Mount Cinder, huge with a layered halo.
    const sunDir = norm(SUN);
    const sunPoint = {
      x: cam.pos.x + sunDir.x * 4000, y: cam.pos.y + sunDir.y * 4000, z: cam.pos.z + sunDir.z * 4000,
    };
    const sc = toCam(sunPoint);
    if (sc.z > 0) {
      const s = project(sc);
      const halo = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 340);
      halo.addColorStop(0, 'rgba(255,236,180,0.95)');
      halo.addColorStop(0.22, 'rgba(255,180,90,0.55)');
      halo.addColorStop(0.55, 'rgba(240,110,70,0.22)');
      halo.addColorStop(1, 'rgba(240,110,70,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(s.x - 350, s.y - 350, 700, 700);
      ctx.beginPath();
      ctx.arc(s.x, s.y, 52, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.sun;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s.x, s.y, 40, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.sunCore;
      ctx.fill();

      // Glitter path: broken copper dashes on the sea under the sun,
      // widening and lengthening toward the viewer.
      if (s.x > -80 && s.x < W + 80 && horizonY < H) {
        // Rows run parallel to the true horizon line, clipped to the sea
        // polygon so no dash can stray into the sky under bank.
        const sunHorizonY = seaL.y + (s.x - seaL.x) * horizonSlope;
        ctx.save();
        seaPath();
        ctx.clip();
        ctx.translate(s.x, sunHorizonY);
        ctx.rotate(Math.atan(horizonSlope));
        for (let row = 0; row < 46; row += 1) {
          const t = row / 46;
          const y = 6 + t * t * (H - horizonY);
          if (sunHorizonY + y > H + 40) break;
          const spread = 26 + t * 300;
          const dashes = 3 + Math.floor(t * 7);
          for (let d = 0; d < dashes; d += 1) {
            const h1 = hash2(row * 31 + d, Math.floor(time * 2.4));
            if (h1 < 0.32) continue;
            const x = (hash2(d, row * 17 + Math.floor(time * 1.3)) - 0.5) * 2 * spread;
            const len = 8 + t * 46 * (0.5 + h1);
            ctx.strokeStyle = `rgba(255,${Math.round(150 + h1 * 70)},70,${0.25 + t * 0.55})`;
            ctx.lineWidth = 1.4 + t * 2.6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(x - len / 2, y);
            ctx.lineTo(x + len / 2, y);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }
  }

  // ---- terrain -------------------------------------------------------------
  function queueTerrain(time) {
    const centreX = Math.round((cam.pos.x + cam.fwd.x * 640) / CELL) * CELL;
    const centreZ = Math.round((cam.pos.z + cam.fwd.z * 640) / CELL) * CELL;
    const x0 = centreX - (GRID / 2) * CELL;
    const z0 = centreZ - (GRID / 2) * CELL;
    const heights = new Float32Array((GRID + 1) * (GRID + 1));
    for (let j = 0; j <= GRID; j += 1) {
      for (let i = 0; i <= GRID; i += 1) {
        heights[j * (GRID + 1) + i] = heightAt(x0 + i * CELL, z0 + j * CELL);
      }
    }
    const at = (i, j) => heights[j * (GRID + 1) + i];
    for (let j = 0; j < GRID; j += 1) {
      for (let i = 0; i < GRID; i += 1) {
        const x = x0 + i * CELL;
        const z = z0 + j * CELL;
        const h00 = at(i, j); const h10 = at(i + 1, j);
        const h01 = at(i, j + 1); const h11 = at(i + 1, j + 1);
        const hMid = (h00 + h10 + h01 + h11) / 4;
        const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / CELL;
        const shade = cellShade(at(Math.min(i + 2, GRID), j), at(Math.max(i - 1, 0), j), at(i, Math.min(j + 2, GRID)), at(i, Math.max(j - 1, 0)), CELL);
        const rgb = terrainColor(x + CELL / 2, z + CELL / 2, hMid, slope,
          Math.round(x / CELL), Math.round(z / CELL), shade, time);
        const depth = Math.hypot(x + CELL / 2 - cam.pos.x, z + CELL / 2 - cam.pos.z);
        poly([
          { x, y: Math.max(h00, 0), z },
          { x: x + CELL, y: Math.max(h10, 0), z },
          { x: x + CELL, y: Math.max(h11, 0), z: z + CELL },
          { x, y: Math.max(h01, 0), z: z + CELL },
        ], fogged(rgb, depth));
      }
    }
  }

  // ---- runway ---------------------------------------------------------------
  function queueRunway(time) {
    const r = ISLAND.runway;
    const sin = Math.sin(r.heading);
    const cos = Math.cos(r.heading);
    const point = (along, across, lift = 0.6) => ({
      x: r.x + sin * along + cos * across,
      y: 14 + lift,
      z: r.z + cos * along - sin * across,
    });
    const half = r.length / 2;
    const w = r.width / 2;
    poly([point(-half, -w), point(half, -w), point(half, w), point(-half, w)], '#3c434c');
    poly([point(-half, -w - 7), point(half, -w - 7), point(half, -w), point(-half, -w)], '#d8d2c2');
    poly([point(-half, w), point(half, w), point(half, w + 7), point(-half, w + 7)], '#d8d2c2');
    // Threshold piano keys and centreline dashes.
    for (const end of [-1, 1]) {
      for (let k = -2; k <= 2; k += 1) {
        poly([
          point(end * (half - 26), k * 8 - 2.6, 0.9), point(end * (half - 4), k * 8 - 2.6, 0.9),
          point(end * (half - 4), k * 8 + 2.6, 0.9), point(end * (half - 26), k * 8 + 2.6, 0.9),
        ], '#f4f7fa');
      }
    }
    for (let along = -half + 60; along < half - 40; along += 56) {
      poly([
        point(along, -1.7, 0.9), point(along + 30, -1.7, 0.9),
        point(along + 30, 1.7, 0.9), point(along, 1.7, 0.9),
      ], '#f4f7fa');
    }
    // Edge lights burning bright against the dusk, each with a halo.
    for (let along = -half; along <= half; along += 64) {
      for (const sideSign of [-1, 1]) {
        disc(point(along, sideSign * (w + 3), 1.6), 4.2, 'rgba(255,190,90,0.35)');
        disc(point(along, sideSign * (w + 3), 1.6), 1.7, 'rgba(255,226,150,1)');
      }
    }
    // Approach light rows running out from both thresholds, sequenced
    // flashers chasing toward the strip.
    for (const end of [-1, 1]) {
      for (let k = 1; k <= 6; k += 1) {
        const along = end * (half + k * 42);
        const chase = (Math.floor(time * 2.2) + k) % 6 === 0;
        disc(point(along, 0, 1.8), chase ? 5.2 : 3.4,
          chase ? 'rgba(255,255,240,0.95)' : 'rgba(160,255,190,0.8)');
      }
    }
  }

  // ---- buildings & objects ---------------------------------------------------
  function queueBox(cx, cy, cz, w, d, h, rot, wallHex, roofHex, tower = false, litSeed = 0.5) {
    const sin = Math.sin(rot);
    const cos = Math.cos(rot);
    const corner = (lx, lz, ly) => ({
      x: cx + lx * cos + lz * sin, y: cy + ly, z: cz - lx * sin + lz * cos,
    });
    const hw = w / 2;
    const hd = d / 2;
    const wall = hexRgb(wallHex);
    const depth = Math.hypot(cx - cam.pos.x, cz - cam.pos.z);
    // Raking evening light: sun faces glow, shade faces go blue-mauve.
    const faces = [
      { pts: [corner(-hw, hd, 0), corner(hw, hd, 0), corner(hw, hd, h), corner(-hw, hd, h)], shade: [1.08, 0.94, 0.8] },
      { pts: [corner(hw, -hd, 0), corner(-hw, -hd, 0), corner(-hw, -hd, h), corner(hw, -hd, h)], shade: [0.52, 0.5, 0.66] },
      { pts: [corner(hw, hd, 0), corner(hw, -hd, 0), corner(hw, -hd, h), corner(hw, hd, h)], shade: [0.72, 0.66, 0.74] },
      { pts: [corner(-hw, -hd, 0), corner(-hw, hd, 0), corner(-hw, hd, h), corner(-hw, -hd, h)], shade: [0.94, 0.8, 0.68] },
    ];
    for (const face of faces) {
      poly(face.pts, fogged(wall.map((v, i) => v * face.shade[i]), depth));
    }
    if (tower) {
      // Spire: four triangles to a point.
      const apex = corner(0, 0, h + 34);
      const roof = hexRgb(roofHex);
      const base = [corner(-hw, hd, h), corner(hw, hd, h), corner(hw, -hd, h), corner(-hw, -hd, h)];
      for (let i = 0; i < 4; i += 1) {
        poly([base[i], base[(i + 1) % 4], apex], fogged(roof.map((v) => v * (0.8 + i * 0.07)), depth));
      }
      disc(corner(0, hd + 0.5, h * 0.72), 6.5, 'rgba(255,214,130,0.4)'); // clock glow
      disc(corner(0, hd + 0.5, h * 0.72), 4.6, '#ffe9b0'); // lit clock face
    } else {
      // Pitched roof: two slopes and two gable triangles.
      const roof = hexRgb(roofHex);
      const ridgeY = h + Math.min(w, d) * 0.34;
      poly([corner(-hw - 2, hd + 2, h), corner(hw + 2, hd + 2, h), corner(hw + 2, 0, ridgeY), corner(-hw - 2, 0, ridgeY)],
        fogged(roof.map((v, i) => v * [1.12, 0.95, 0.78][i]), depth));
      poly([corner(hw + 2, -hd - 2, h), corner(-hw - 2, -hd - 2, h), corner(-hw - 2, 0, ridgeY), corner(hw + 2, 0, ridgeY)],
        fogged(roof.map((v, i) => v * [0.55, 0.5, 0.66][i]), depth));
      poly([corner(hw, -hd, h), corner(hw, hd, h), corner(hw, 0, ridgeY)], fogged(wall.map((v) => v * 0.9), depth));
      poly([corner(-hw, hd, h), corner(-hw, -hd, h), corner(-hw, 0, ridgeY)], fogged(wall.map((v) => v * 0.74), depth));
    }
    // Windows on both long faces: most are lit amber for the evening, a
    // few still dark. The whole town glows as you cross the rooftops.
    if (depth < 900 && !tower) {
      const rows = Math.max(1, Math.floor(h / 13));
      const cols = Math.max(2, Math.floor(w / 11));
      for (const faceSign of [-1, 1]) {
        for (let row = 0; row < rows; row += 1) {
          for (let col = 0; col < cols; col += 1) {
            const lx = -hw + (col + 0.5) * (w / cols);
            const ly = 4.5 + row * 11;
            if (ly > h - 4) continue;
            const lz = faceSign * (hd + 0.35);
            const lit = hash2(Math.floor(litSeed * 997) + col * 13 + row * 71, faceSign * 7 + 3);
            const colour = lit < 0.24 ? '#2c2a4a'
              : lit < 0.62 ? '#ffca6a'
                : lit < 0.86 ? '#ffb347' : '#fff0c0';
            poly([
              corner(lx - 1.7, lz, ly), corner(lx + 1.7, lz, ly),
              corner(lx + 1.7, lz, ly + 4.2), corner(lx - 1.7, lz, ly + 4.2),
            ], colour);
          }
        }
      }
    }
  }

  function queueTree(tree) {
    const depth = Math.hypot(tree.x - cam.pos.x, tree.z - cam.pos.z);
    if (depth > 1950) return;
    const right = { x: cam.right.x, y: 0, z: cam.right.z };
    const rl = Math.hypot(right.x, right.z) || 1;
    right.x /= rl; right.z /= rl;
    const at = (side, up) => ({
      x: tree.x + right.x * side, y: tree.y + up, z: tree.z + right.z * side,
    });
    if (tree.palm) {
      const lean = tree.size * 0.34;
      const top = at(lean, tree.size * 1.5);
      segment(at(0, 0), top, 1.1, '#6e5138');
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        segment(top, {
          x: top.x + Math.cos(a) * tree.size * 0.85,
          y: top.y + tree.size * 0.16 - Math.abs(Math.sin(a)) * tree.size * 0.22,
          z: top.z + Math.sin(a) * tree.size * 0.85,
        }, 0.8, '#1f7040');
      }
      return;
    }
    const green = hexRgb(tree.color);
    segment(at(0, 0), at(0, tree.size * 0.42), 1.3, '#543d28');
    const tiers = [[0.62, 0.30], [0.47, 0.58], [0.30, 0.84]];
    tiers.forEach(([halfW, baseY], i) => {
      poly([
        at(-tree.size * halfW, tree.size * baseY),
        at(tree.size * halfW, tree.size * baseY),
        at(0, tree.size * (baseY + 0.52)),
      ], fogged(green.map((v, c) => v * (0.78 + i * 0.14) * [1.15, 0.95, 0.72][c]), depth));
    });
  }

  function queueTurbine(turbine, time) {
    const top = { x: turbine.x, y: turbine.y + turbine.height, z: turbine.z };
    segment({ x: turbine.x, y: turbine.y, z: turbine.z }, top, 3.2, '#e8d8c8');
    // Red aviation beacon on the nacelle, blinking against the dusk.
    if ((time * 0.8 + turbine.phase) % 1.6 < 0.9) {
      disc({ x: top.x, y: top.y + 4, z: top.z }, 3.6, 'rgba(255,70,60,0.4)');
      disc({ x: top.x, y: top.y + 4, z: top.z }, 1.8, '#ff5040');
    }
    const angle = time * 1.5 + turbine.phase;
    // Blades face the sea breeze (from the south-west).
    const face = { x: -0.64, y: 0, z: -0.77 };
    const side = { x: -face.z, y: 0, z: face.x };
    const hub = { x: top.x + face.x * 6, y: top.y, z: top.z + face.z * 6 };
    for (let i = 0; i < 3; i += 1) {
      const a = angle + (i * Math.PI * 2) / 3;
      segment(hub, {
        x: hub.x + side.x * Math.cos(a) * 40,
        y: hub.y + Math.sin(a) * 40,
        z: hub.z + side.z * Math.cos(a) * 40,
      }, 2.0, '#f2e4d2');
    }
    disc(hub, 3.4, '#e8d8c8');
  }

  function queueLighthouse(lh, time) {
    const depth = Math.hypot(lh.x - cam.pos.x, lh.z - cam.pos.z);
    const right = norm({ x: cam.right.x, y: 0, z: cam.right.z });
    const at = (side, up) => ({ x: lh.x + right.x * side, y: lh.y + up, z: lh.z + right.z * side });
    const stripes = 5;
    for (let i = 0; i < stripes; i += 1) {
      const y0 = (lh.height * i) / stripes;
      const y1 = (lh.height * (i + 1)) / stripes;
      const w0 = lerp(15, 9.5, i / stripes);
      const w1 = lerp(15, 9.5, (i + 1) / stripes);
      poly([at(-w0, y0), at(w0, y0), at(w1, y1), at(-w1, y1)],
        fogged(hexRgb(i % 2 === 0 ? '#e23b2e' : '#ffffff'), depth));
    }
    poly([at(-12, lh.height), at(12, lh.height), at(12, lh.height + 5), at(-12, lh.height + 5)], '#2c3944');
    const lampY = lh.height + 13;
    poly([at(-7, lh.height + 5), at(7, lh.height + 5), at(7, lampY + 4), at(-7, lampY + 4)], '#ffe9a3');
    poly([at(-9, lampY + 4), at(9, lampY + 4), at(0, lampY + 15)], '#2c3944');
    // Rotating twin beams sweeping the dusk, bright enough to read from
    // across the island.
    const beamAngle = time * 0.55;
    const lamp = { x: lh.x, y: lh.y + lampY, z: lh.z };
    for (const flip of [1, -1]) {
      const dir = { x: Math.sin(beamAngle) * flip, y: -0.045, z: Math.cos(beamAngle) * flip };
      const end = { x: lamp.x + dir.x * 780, y: lamp.y + dir.y * 780, z: lamp.z + dir.z * 780 };
      const spread = 58;
      poly([
        lamp,
        { x: end.x, y: end.y + spread, z: end.z },
        { x: end.x, y: end.y - spread, z: end.z },
      ], flip > 0 ? 'rgba(255,240,170,0.34)' : 'rgba(255,240,170,0.20)');
      disc(end, 26, 'rgba(255,240,180,0.16)');
    }
    disc(lamp, 17, 'rgba(255,230,160,0.45)');
    disc(lamp, 9, 'rgba(255,248,210,0.95)');
  }

  function queueBoat(boat, time) {
    const bob = Math.sin(time * 1.3 + boat.bobPhase) * 0.7;
    const sin = Math.sin(boat.heading);
    const cos = Math.cos(boat.heading);
    const at = (along, across, up) => ({
      x: boat.x + sin * along + cos * across,
      y: up + bob,
      z: boat.z + cos * along - sin * across,
    });
    const hull = hexRgb(boat.hull);
    const depth = Math.hypot(boat.x - cam.pos.x, boat.z - cam.pos.z);
    poly([at(-17, -5, 1), at(15, -5, 1), at(21, 0, 4.5), at(15, 5, 1), at(-17, 5, 1), at(-20, 0, 4)],
      fogged(hull, depth));
    poly([at(-15, -4.2, 4.4), at(14, -4.2, 4.4), at(18, 0, 4.6), at(14, 4.2, 4.4), at(-15, 4.2, 4.4)],
      fogged([245, 240, 228], depth));
    if (boat.sail) {
      segment(at(2, 0, 4), at(2, 0, 34), 0.8, '#7a5c3e');
      // Sails lit cream and amber by the setting sun.
      poly([at(2, 0, 33), at(2, 0, 7), at(-14, 0, 7)], 'rgba(255,236,205,0.97)');
      poly([at(3.4, 0, 30), at(3.4, 0, 7), at(15, 0, 7)], 'rgba(255,150,60,0.96)');
      disc(at(2, 0, 35), 1.6, '#fff6d8');   // masthead light
    } else {
      poly([at(-8, -3.6, 4.4), at(4, -3.6, 4.4), at(4, 3.6, 4.4), at(-8, 3.6, 4.4)], '#3a5a7d');
      segment(at(-12, 0, 4), at(-12, 0, 17), 0.7, '#5a4632');
      disc(at(-2, 0, 8), 2.2, '#ffca6a');   // cabin lamp
    }
    // Port/starboard running lights.
    disc(at(14, -4.6, 5), 1.3, '#ff5040');
    disc(at(14, 4.6, 5), 1.3, '#2ee66b');
    // Wake, foam catching the last light.
    poly([at(-20, -3, 0.4), at(-58, -9, 0.4), at(-58, 9, 0.4), at(-20, 3, 0.4)], 'rgba(255,220,190,0.4)');
  }

  /** Channel buoy: striped cone, blinking light, foam ring at the waterline. */
  function queueBuoy(buoy, time) {
    const bob = Math.sin(time * 1.6 + buoy.phase * 2) * 0.5;
    const at = (side, up) => {
      const right = norm({ x: cam.right.x, y: 0, z: cam.right.z });
      return { x: buoy.x + right.x * side, y: up + bob, z: buoy.z + right.z * side };
    };
    poly([at(-3.4, 0), at(3.4, 0), at(1.6, 7), at(-1.6, 7)], buoy.colour);
    poly([at(-2.6, 3.2), at(2.6, 3.2), at(2.1, 5.2), at(-2.1, 5.2)], '#f7ead2');
    segment(at(0, 7), at(0, 11.5), 0.7, '#3a3f4a');
    const blink = (time * 0.7 + buoy.phase) % 1.8 < 0.55;
    if (blink) {
      disc(at(0, 12.5), 5.5, buoy.colour === '#e23b2e' ? 'rgba(255,80,64,0.4)' : 'rgba(46,230,107,0.4)');
      disc(at(0, 12.5), 2.2, buoy.colour);
    }
    disc({ x: buoy.x, y: 0.5, z: buoy.z }, 6, 'rgba(255,226,196,0.3)');
  }

  function queueHangar(hangar) {
    queueBox(hangar.x, hangar.y, hangar.z, 64, 46, 20, hangar.rot, '#cfd8de', '#5b7d94');
  }

  function queueWindsock(sock, time) {
    const top = { x: sock.x, y: sock.y + 26, z: sock.z };
    segment({ x: sock.x, y: sock.y, z: sock.z }, top, 0.9, '#e8eef2');
    const wave = Math.sin(time * 3.2) * 0.14;
    const dir = { x: 0.83, y: -0.1 + wave, z: 0.55 };
    let p = top;
    for (let i = 0; i < 4; i += 1) {
      const next = {
        x: p.x + dir.x * 4.6, y: p.y + dir.y * 4.6 - i * 0.35, z: p.z + dir.z * 4.6,
      };
      segment(p, next, 2.6 - i * 0.45, i % 2 === 0 ? '#ff7a1a' : '#ffffff');
      p = next;
    }
  }

  function queueClouds(world, time) {
    for (const cloud of world.clouds) {
      const driftedX = ((cloud.x + time * cloud.drift + 3600) % 7200) - 3600;
      const depth = Math.hypot(driftedX - cam.pos.x, cloud.y - cam.pos.y, cloud.z - cam.pos.z);
      if (depth > 4600) continue;
      // A cloud the camera is about to enter must dissolve, not fill a
      // corner of the frame as a giant cropped brown lump.
      const nearFade = clamp((depth - 480) / 950, 0, 1);
      if (nearFade <= 0.01) continue;
      for (const puff of cloud.puffs) {
        // Dusk cloud bank: wide flat ellipses, mauve belly, rose body,
        // warm rim — thin enough that the sun shows through, never a
        // dark blob parked in front of it.
        discEllipse(
          { x: driftedX + puff.dx, y: cloud.y + puff.dy - puff.r * 0.22, z: cloud.z },
          puff.r * 1.85, puff.r * 0.4, `rgba(104,78,128,${0.2 * nearFade})`, -28,
        );
        discEllipse(
          { x: driftedX + puff.dx, y: cloud.y + puff.dy, z: cloud.z },
          puff.r * 2.05, puff.r * 0.46, `rgba(222,146,138,${0.2 * nearFade})`, -30,
        );
        discEllipse(
          { x: driftedX + puff.dx - puff.r * 0.3, y: cloud.y + puff.dy + puff.r * 0.2, z: cloud.z },
          puff.r * 1.35, puff.r * 0.3, `rgba(255,206,168,${0.22 * nearFade})`, -32,
        );
      }
    }
  }

  function queueBirds(world, time) {
    for (const flock of world.flocks) {
      for (let i = 0; i < flock.count; i += 1) {
        const a = time * flock.speed + flock.phase + i * 0.16;
        const x = flock.cx + Math.cos(a) * flock.radius + (i % 3) * 14;
        const z = flock.cz + Math.sin(a) * flock.radius + Math.floor(i / 3) * 12;
        const y = flock.y + Math.sin(time * 0.9 + i) * 6;
        const flap = Math.sin(time * 9 + i * 1.7) * 2.6;
        const heading = Math.atan2(-Math.sin(a), Math.cos(a));
        const rx = Math.cos(heading);
        const rz = -Math.sin(heading);
        segment({ x: x - rx * 4.4, y: y + flap, z: z - rz * 4.4 }, { x, y, z }, 0.55, 'rgba(26,20,44,0.92)');
        segment({ x, y, z }, { x: x + rx * 4.4, y: y + flap, z: z + rz * 4.4 }, 0.55, 'rgba(26,20,44,0.92)');
      }
    }
  }

  // ---- thermals -----------------------------------------------------------------
  /** Floating name pill for a thermal column, queued in the painter's list. */
  function queueLabel(point, text) {
    const c = toCam(point);
    if (c.z < NEAR || c.z > 1500) return;
    const s = project(c);
    // Keep the pill clear of the compass/banner stack and the panels.
    if (s.x < -60 || s.x > W + 60 || s.y < 162 || s.y > H - 165) return;
    items.push({
      d: c.z - 4,
      draw() {
        ctx.font = '800 13.5px system-ui, sans-serif';
        const w = ctx.measureText(text).width + 22;
        ctx.beginPath();
        ctx.roundRect(s.x - w / 2, s.y - 12.5, w, 25, 12.5);
        ctx.fillStyle = 'rgba(38,20,8,0.82)';
        ctx.fill();
        ctx.strokeStyle = PALETTE.thermal;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = '#ffe9b8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, s.x, s.y + 1);
      },
    });
  }

  /**
   * Thermal columns: three golden helix strands spiralling up from the
   * sun-warmed ground, motes of light rising inside, a glowing base ring
   * and two birds circling in the lift. Unmistakable from across the island
   * and readable as "ride this to climb" at a glance.
   */
  function queueThermals(run, time) {
    // Only the nearest column gets a name pill: six labels would stack
    // into the banner/message column and bury the ring.
    let labelThermal = null;
    let labelDepth = 900;
    for (const thermal of THERMALS) {
      const depth = Math.hypot(thermal.x - cam.pos.x, thermal.z - cam.pos.z);
      if (depth < labelDepth && depth > thermal.radius * 1.05) {
        labelDepth = depth;
        labelThermal = thermal;
      }
    }
    for (const thermal of THERMALS) {
      const depth = Math.hypot(thermal.x - cam.pos.x, thermal.z - cam.pos.z);
      if (depth > 3400) continue;
      const baseY = Math.max(heightAt(thermal.x, thermal.z), 0);
      const active = run.inThermal
        && Math.hypot(run.pos.x - thermal.x, run.pos.z - thermal.z) <= thermal.radius;
      // Inside the column the spiral must go quiet, not brighter: the
      // pilot is looking through it at the ring. From outside it stays
      // the golden beacon it is meant to be.
      const insideFade = clamp((depth - thermal.radius * 0.45) / (thermal.radius * 1.15), 0.2, 1);
      const glow = (active ? 0.6 : 1) * insideFade;
      // Base ring on the ground/water.
      let prevBase = null;
      for (let i = 0; i <= 28; i += 1) {
        const a = (i / 28) * Math.PI * 2;
        const p = {
          x: thermal.x + Math.cos(a) * thermal.radius * 0.82,
          y: baseY + 3,
          z: thermal.z + Math.sin(a) * thermal.radius * 0.82,
        };
        if (prevBase) segment(prevBase, p, 2.6, `rgba(255,205,110,${0.5 * Math.max(glow, 0.3)})`);
        prevBase = p;
      }
      // Helix strands, in short segments so each can fade on its own
      // distance from the camera instead of one long rope crossing the
      // whole frame at full strength.
      const turns = 3.2;
      const steps = 60;
      for (let strand = 0; strand < 3; strand += 1) {
        let prev = null;
        for (let i = 0; i <= steps; i += 1) {
          const t = i / steps;
          const a = t * turns * Math.PI * 2 + strand * (Math.PI * 2 / 3) + time * 1.15;
          const r = thermal.radius * (0.34 + 0.3 * Math.sin(t * Math.PI));
          const p = {
            x: thermal.x + Math.cos(a) * r,
            y: baseY + 8 + t * (thermal.top - baseY - 30),
            z: thermal.z + Math.sin(a) * r,
          };
          const camDist = Math.hypot(p.x - cam.pos.x, p.y - cam.pos.y, p.z - cam.pos.z);
          if (prev) {
            const fade = Math.sin(t * Math.PI);
            const nearFade = clamp((camDist - 44) / 180, 0.05, 1);
            segment(prev, p, 1.1 + fade * 1.1,
              `rgba(255,${Math.round(196 + fade * 40)},110,${(0.14 + fade * 0.42) * glow * nearFade})`,
              'round', 0, 5);
          }
          prev = p;
        }
      }
      // Rising motes.
      for (let i = 0; i < 16; i += 1) {
        const t = (hash2(i, 991) + time * 0.055) % 1;
        const a = hash2(i, 517) * Math.PI * 2 + t * 7 + time * 0.7;
        const r = thermal.radius * (0.2 + hash2(i, 233) * 0.45);
        const mote = {
          x: thermal.x + Math.cos(a) * r,
          y: baseY + 12 + t * (thermal.top - baseY - 40),
          z: thermal.z + Math.sin(a) * r,
        };
        if (Math.hypot(mote.x - cam.pos.x, mote.y - cam.pos.y, mote.z - cam.pos.z) < 42) continue;
        disc(mote, 1.2 + Math.sin(t * Math.PI) * 1.4, `rgba(255,232,170,${0.7 * glow})`);
      }
      // Birds circling in the lift, silhouetted.
      for (let b = 0; b < 3; b += 1) {
        const a = time * 0.55 + b * 2.1;
        const y = baseY + (thermal.top - baseY) * (0.42 + b * 0.16) + Math.sin(time + b) * 6;
        const x = thermal.x + Math.cos(a) * thermal.radius * 0.55;
        const z = thermal.z + Math.sin(a) * thermal.radius * 0.55;
        const flap = Math.sin(time * 7 + b * 1.9) * 1.8;
        const rx = Math.cos(a + Math.PI / 2);
        const rz = -Math.sin(a + Math.PI / 2);
        segment({ x: x - rx * 5, y: y + flap, z: z - rz * 5 }, { x, y, z }, 0.7, 'rgba(26,20,44,0.9)');
        segment({ x, y, z }, { x: x + rx * 5, y: y + flap, z: z + rz * 5 }, 0.7, 'rgba(26,20,44,0.9)');
      }
      if (thermal === labelThermal && run.phase !== 'title') {
        queueLabel(
          { x: thermal.x, y: baseY + (thermal.top - baseY) * 0.62, z: thermal.z },
          `▲ ${thermal.label.toUpperCase()}`,
        );
      }
    }
  }

  // ---- rings ------------------------------------------------------------------
  function queueRings(run, time) {
    RINGS.forEach((ring, index) => {
      const isNext = index === run.ringIndex;
      const done = index < run.ringIndex;
      const pulse = isNext ? 1 + Math.sin(time * 4.2) * 0.035 : 1;
      const radius = COURSE.ringRadius * pulse;
      const right = { x: Math.cos(ring.face), y: 0, z: -Math.sin(ring.face) };
      const segments = 36;
      const colour = isNext ? PALETTE.ringNext : done ? PALETTE.ringDone : PALETTE.ringLater;
      // The next ring is the objective: a fat glowing gold tube that still
      // reads as a ring at thumbnail size, over a wide soft halo.
      const tube = isNext ? 4.6 : 1.5;
      let prev = null;
      for (let i = 0; i <= segments; i += 1) {
        const a = (i / segments) * Math.PI * 2;
        const p = {
          x: ring.x + right.x * Math.cos(a) * radius,
          y: ring.y + Math.sin(a) * radius,
          z: ring.z + right.z * Math.cos(a) * radius,
        };
        if (prev) {
          if (isNext) segment(prev, p, 10.5, 'rgba(255,176,32,0.34)', 'round', 1.5);
          segment(prev, p, tube, colour);
        }
        prev = p;
      }
      if (isNext) {
        // Bright inner rim, chevrons pointing through, and a light pillar
        // to the ground so the objective reads from anywhere.
        let prevInner = null;
        for (let i = 0; i <= segments; i += 1) {
          const a = (i / segments) * Math.PI * 2;
          const p = {
            x: ring.x + right.x * Math.cos(a) * radius * 0.88,
            y: ring.y + Math.sin(a) * radius * 0.88,
            z: ring.z + right.z * Math.cos(a) * radius * 0.88,
          };
          if (prevInner) segment(prevInner, p, 1.9, 'rgba(255,246,196,0.95)');
          prevInner = p;
        }
        const groundY = Math.max(heightAt(ring.x, ring.z), 0);
        poly([
          { x: ring.x - right.x * 5, y: ring.y - radius, z: ring.z - right.z * 5 },
          { x: ring.x + right.x * 5, y: ring.y - radius, z: ring.z + right.z * 5 },
          { x: ring.x + right.x * 9, y: groundY, z: ring.z + right.z * 9 },
          { x: ring.x - right.x * 9, y: groundY, z: ring.z - right.z * 9 },
        ], 'rgba(255,210,62,0.20)');
        for (let i = 0; i < 4; i += 1) {
          const a = time * 1.4 + (i * Math.PI) / 2;
          disc({
            x: ring.x + right.x * Math.cos(a) * radius,
            y: ring.y + Math.sin(a) * radius,
            z: ring.z + right.z * Math.cos(a) * radius,
          }, 3.2, '#fff3b0');
        }
      }
    });
  }

  function queueParticles(run) {
    // Rooster tail: a foam wake streaming from both floats while she
    // skims (or runs on the water after a splashdown), widening and
    // fading astern. This is the seaplane signature — it must read at
    // thumbnail size, so it is drawn as broad foam, not just droplets.
    if (run.skimming || (run.landed && run.landedOn === 'water' && run.speed > 12)) {
      const fx = Math.sin(run.heading);
      const fz = Math.cos(run.heading);
      const rx = Math.cos(run.heading);
      const rz = -Math.sin(run.heading);
      const at = (back, lat) => ({
        x: run.pos.x - fx * back + rx * lat,
        y: 0.45,
        z: run.pos.z - fz * back + rz * lat,
      });
      // Pale blue-white foam, layered: broad faint wash, brighter core.
      for (const sideSign of [-1, 1]) {
        poly([
          at(3, sideSign * 2.7), at(84, sideSign * 11.5),
          at(84, sideSign * 6.8), at(3, sideSign * 1.6),
        ], 'rgba(235,248,255,0.22)');
        poly([
          at(3, sideSign * 2.4), at(50, sideSign * 6),
          at(50, sideSign * 2.8), at(3, sideSign * 1.2),
        ], 'rgba(245,252,255,0.34)');
      }
      poly([at(2, -2.2), at(40, -3.8), at(40, 3.8), at(2, 2.2)],
        'rgba(240,250,255,0.28)');
    }
    for (const p of run.smoke) {
      const t = p.age / 2.6;
      disc(p, 1.4 + t * 4.2, `rgba(255,226,196,${0.42 * (1 - t)})`);
    }
    for (const p of run.spray) {
      const t = clamp(p.age / 1.1, 0, 1);
      // Capped in pixels: a droplet passing the chase camera must not
      // become a white blob filling the bottom of the frame.
      disc(p, 1.3 + t * 2.1, `rgba(242,252,255,${0.55 * (1 - t * 0.7)})`, 0, 11);
    }
    // Ring-pass celebration: an expanding flash disc plus gold sparks,
    // both bigger on a centre hit.
    for (const f of run.flashes) {
      const t = f.age / 0.55;
      const maxR = f.centre ? 30 : 21;
      disc(f, 5 + (maxR - 5) * t, `rgba(255,214,80,${0.15 * (1 - t)})`, -2);
      disc(f, 3 + (maxR * 0.5 - 3) * t, `rgba(255,248,214,${0.22 * (1 - t)})`, -3);
    }
    for (const p of run.burst) {
      const t = p.age / p.life;
      disc(p, p.size * (1 - t * 0.5), `rgba(255,${Math.round(196 - t * 40)},48,${0.95 * (1 - t)})`, -1);
    }
  }

  // ---- the seaplane (chase view, screen space) --------------------------------
  function drawPlaneChase(run, time) {
    const centre = projectWorld(run.pos);
    if (!centre) return;
    const s = centre.scale;                    // pixels per metre at the plane
    const bankScreen = run.bank * 0.62;
    ctx.save();
    ctx.translate(centre.x, centre.y + s * 1.2);
    ctx.rotate(bankScreen);
    ctx.scale(s, s);
    ctx.lineJoin = 'round';

    const white = '#fff6e8';
    const orange = '#ff7a1a';
    const navy = '#1c2a52';
    const shade = '#c9b8c8';

    // Floats on struts (she lands on water as happily as on the strip):
    // long stepped pontoons, unmistakably a seaplane from behind.
    for (const sideSign of [-1, 1]) {
      ctx.strokeStyle = navy;
      ctx.lineWidth = 0.36;
      ctx.beginPath();
      ctx.moveTo(sideSign * 1.1, 0.9);
      ctx.lineTo(sideSign * 2.7, 3.3);
      ctx.moveTo(sideSign * 1.1, -0.5);
      ctx.lineTo(sideSign * 2.7, 3.3);
      ctx.moveTo(sideSign * 2.7, 3.3);
      ctx.lineTo(sideSign * 1.4, 1.6);
      ctx.stroke();
      const floatGrad = ctx.createLinearGradient(sideSign * 1.8, 0, sideSign * 3.6, 0);
      floatGrad.addColorStop(0, '#d95d0d');
      floatGrad.addColorStop(0.55, orange);
      floatGrad.addColorStop(1, '#ffb02e');
      ctx.fillStyle = floatGrad;
      ctx.beginPath();
      ctx.ellipse(sideSign * 2.7, 3.7, 0.92, 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,40,0,0.5)';
      ctx.lineWidth = 0.1;
      ctx.stroke();
      // Sunlit top of the float + white step stripe.
      ctx.fillStyle = 'rgba(255,240,210,0.75)';
      ctx.beginPath();
      ctx.ellipse(sideSign * 2.62, 3.44, 0.72, 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(sideSign * 2.7 - 0.8, 3.86, 1.6, 0.18);
    }

    // Main wing: high wing with orange tips and aileron lines.
    const wing = (sign) => {
      ctx.beginPath();
      ctx.moveTo(sign * 0.7, -1.55);
      ctx.lineTo(sign * 10.6, -1.05);
      ctx.quadraticCurveTo(sign * 11.4, -0.9, sign * 11.3, -0.25);
      ctx.lineTo(sign * 10.4, 0.55);
      ctx.lineTo(sign * 0.8, 0.35);
      ctx.closePath();
    };
    for (const sign of [-1, 1]) {
      wing(sign);
      // Warm gradient across the wing: molten at the sun-side tip.
      const wingGrad = ctx.createLinearGradient(sign * 0.7, 0, sign * 11.4, 0);
      wingGrad.addColorStop(0, '#f3e2cc');
      wingGrad.addColorStop(0.7, white);
      wingGrad.addColorStop(1, '#ffd9a0');
      ctx.fillStyle = wingGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,30,60,0.45)';
      ctx.lineWidth = 0.12;
      ctx.stroke();
      // Golden rim light along the leading edge.
      ctx.strokeStyle = 'rgba(255,190,90,0.95)';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      ctx.moveTo(sign * 0.7, -1.55);
      ctx.lineTo(sign * 10.6, -1.05);
      ctx.quadraticCurveTo(sign * 11.4, -0.9, sign * 11.3, -0.25);
      ctx.stroke();
      // Orange tip + stripe.
      ctx.save();
      wing(sign);
      ctx.clip();
      ctx.fillStyle = orange;
      ctx.fillRect(sign > 0 ? 8.6 : -11.6, -2, 3, 3.4);
      ctx.fillStyle = navy;
      ctx.fillRect(sign > 0 ? 8.25 : -8.6, -2, 0.35, 3.4);
      ctx.restore();
      // Aileron hinge line.
      ctx.strokeStyle = 'rgba(20,69,110,0.4)';
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(sign * 4.6, 0.42);
      ctx.lineTo(sign * 10.2, 0.5);
      ctx.stroke();
    }

    // Tailplane and fin with the Sunhaven sunburst.
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sign * 0.5, 1.15);
      ctx.lineTo(sign * 4.1, 1.5);
      ctx.lineTo(sign * 4.0, 2.05);
      ctx.lineTo(sign * 0.5, 1.85);
      ctx.closePath();
      ctx.fillStyle = white;
      ctx.fill();
      ctx.fillStyle = orange;
      ctx.fillRect(sign > 0 ? 3.3 : -4.1, 1.35, 0.8, 0.8);
    }
    ctx.beginPath();
    ctx.moveTo(-0.32, 1.9);
    ctx.lineTo(-0.2, -1.9);
    ctx.quadraticCurveTo(0, -2.6, 0.55, -2.2);
    ctx.lineTo(0.62, 1.9);
    ctx.closePath();
    ctx.fillStyle = navy;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.14, -1.15, 0.42, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd23e';
    ctx.fill();

    // Fuselage from behind: tapered body, cheatline, canopy glass.
    ctx.beginPath();
    ctx.moveTo(-1.35, 1.7);
    ctx.quadraticCurveTo(-1.7, -0.6, -1.15, -2.1);
    ctx.quadraticCurveTo(0, -2.75, 1.15, -2.1);
    ctx.quadraticCurveTo(1.7, -0.6, 1.35, 1.7);
    ctx.quadraticCurveTo(0, 2.35, -1.35, 1.7);
    ctx.closePath();
    const bodyGrad = ctx.createLinearGradient(-1.7, 0, 1.7, 0);
    bodyGrad.addColorStop(0, '#ffd9a0');
    bodyGrad.addColorStop(0.38, white);
    bodyGrad.addColorStop(1, shade);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,69,110,0.4)';
    ctx.lineWidth = 0.1;
    ctx.stroke();
    ctx.fillStyle = orange;
    ctx.fillRect(-1.42, 0.72, 2.84, 0.42);
    // Canopy.
    ctx.beginPath();
    ctx.ellipse(0, -1.55, 0.92, 0.78, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    const glass = ctx.createLinearGradient(0, -2.4, 0, -1.4);
    glass.addColorStop(0, '#ffd9a0');
    glass.addColorStop(0.55, '#c96a7d');
    glass.addColorStop(1, '#3a3a6e');
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-0.34, -1.95, 0.3, 0.16, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // Registration on the rear fuselage.
    ctx.fillStyle = navy;
    ctx.font = '700 0.62px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SK-12', 0, 1.62);

    // Propeller blur peeking over the cowling.
    ctx.save();
    ctx.translate(0, -2.35);
    ctx.rotate(Math.sin(time * 47) * 0.06);
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.5, 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40,52,66,0.30)';
    ctx.fill();
    ctx.restore();

    // Navigation lights with halos + strobe, bright against the dusk.
    const strobe = (time % 1.1) < 0.07;
    ctx.beginPath(); ctx.arc(-11.25, -0.35, 0.85, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,59,48,0.4)'; ctx.fill();
    ctx.beginPath(); ctx.arc(-11.25, -0.35, 0.38, 0, Math.PI * 2);
    ctx.fillStyle = '#ff3b30'; ctx.fill();
    ctx.beginPath(); ctx.arc(11.25, -0.35, 0.85, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(46,230,107,0.4)'; ctx.fill();
    ctx.beginPath(); ctx.arc(11.25, -0.35, 0.38, 0, Math.PI * 2);
    ctx.fillStyle = '#2ee66b'; ctx.fill();
    if (strobe) {
      ctx.beginPath(); ctx.arc(0, 2.1, 0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
    }
    ctx.restore();
  }

  /** Cockpit nose, spinning prop and canopy frame (gauges live in hud.js). */
  function drawCockpitNose(run, time) {
    const cx = W / 2;
    const horizonLift = Math.sin(run.pitch) * H * 0.32;
    const noseY = H * 0.705 + horizonLift;
    ctx.save();
    ctx.translate(cx, noseY);
    ctx.rotate(run.bank * 0.08);
    // Cowling.
    ctx.beginPath();
    ctx.moveTo(-W * 0.16, H * 0.24);
    ctx.quadraticCurveTo(-W * 0.085, -H * 0.045, 0, -H * 0.055);
    ctx.quadraticCurveTo(W * 0.085, -H * 0.045, W * 0.16, H * 0.24);
    ctx.closePath();
    const cowl = ctx.createLinearGradient(0, -H * 0.06, 0, H * 0.24);
    cowl.addColorStop(0, '#ffb02e');
    cowl.addColorStop(0.55, '#ff7a1a');
    cowl.addColorStop(1, '#d95d0d');
    ctx.fillStyle = cowl;
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,40,0,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Prop blur disc + blades.
    ctx.save();
    ctx.translate(0, -H * 0.075);
    ctx.beginPath();
    ctx.ellipse(0, 0, H * 0.215, H * 0.215, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(46,60,76,0.13)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46,60,76,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.rotate(time * 39);
    for (let i = 0; i < 3; i += 1) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.ellipse(0, -H * 0.12, 8, H * 0.11, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30,40,54,0.38)';
      ctx.fill();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, -H * 0.075, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#14456e';
    ctx.fill();
    ctx.restore();

    // Canopy frame pillars.
    ctx.strokeStyle = 'rgba(16,38,58,0.92)';
    ctx.lineWidth = Math.max(10, W * 0.012);
    ctx.beginPath();
    ctx.moveTo(-6, H + 6);
    ctx.quadraticCurveTo(W * 0.045, H * 0.42, W * 0.13, -8);
    ctx.moveTo(W + 6, H + 6);
    ctx.quadraticCurveTo(W * 0.955, H * 0.42, W * 0.87, -8);
    ctx.stroke();
  }

  // ---- frame ------------------------------------------------------------------
  function draw(run, world, view) {
    const time = view.time;
    setCamera(run, view, time);
    drawSky(time);
    items = [];
    queueTerrain(time);
    queueRunway(time);
    for (const house of world.houses) {
      if (Math.hypot(house.x - cam.pos.x, house.z - cam.pos.z) < 2250) {
        queueBox(house.x, house.y, house.z, house.w, house.d, house.h, house.rot, house.wall, house.roof, house.tower, house.litSeed);
      }
    }
    for (const hangar of world.hangars) queueHangar(hangar);
    for (const tree of world.trees) queueTree(tree);
    for (const turbine of world.turbines) queueTurbine(turbine, time);
    queueLighthouse(world.lighthouse, time);
    for (const boat of world.boats) queueBoat(boat, time);
    for (const buoy of world.buoys) queueBuoy(buoy, time);
    queueWindsock(world.windsock, time);
    queueThermals(run, time);
    queueRings(run, time);
    queueClouds(world, time);
    queueBirds(world, time);
    queueParticles(run);
    items.sort((a, b) => b.d - a.d);
    for (const item of items) item.draw();
    items = [];
    if (view.camera === 'cockpit') drawCockpitNose(run, time);
    else drawPlaneChase(run, time);
  }

  return { resize, draw, projectWorld, size: () => ({ W, H }) };
}
