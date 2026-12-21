// render.js — the 3D scene on a 2D canvas: dawn sky, projected terrain mesh,
// river, runway 09 with its buildings, courier rings, trees, clouds, and the
// aircraft itself in chase view (or its nose and panel in cockpit view).
import { RUNWAY, RING_RADIUS, terrainHeight, riverCentreX, hash2, currentObjective } from './world.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Camera rig for one frame: behind and above the aircraft, looking along heading. */
export function makeCamera(f, view, width, height) {
  const back = view === 'cockpit' ? 2 : 34;
  const up = view === 'cockpit' ? 3.2 : 11;
  const fx = Math.sin(f.heading), fz = Math.cos(f.heading);
  return {
    x: f.x - fx * back, y: f.y + up, z: f.z - fz * back,
    fx, fz, rx: fz, rz: -fx, // right vector
    cx: width / 2, cy: height * 0.46, focal: height * 1.05,
    horizonPitch: f.pitch * 0.55, roll: f.roll * 0.72, width, height,
  };
}

/** Project a world point; null when behind the camera. Screen y grows downward. */
export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const depth = dx * cam.fx + dz * cam.fz;
  if (depth < 4) return null;
  const right = dx * cam.rx + dz * cam.rz;
  let sx = cam.cx + (right / depth) * cam.focal;
  let sy = cam.cy - ((dy / depth) + cam.horizonPitch) * cam.focal;
  // Roll the whole world around the screen centre, opposite the bank.
  const cos = Math.cos(-cam.roll), sin = Math.sin(-cam.roll);
  const ox = sx - cam.cx, oy = sy - cam.cy;
  sx = cam.cx + ox * cos - oy * sin;
  sy = cam.cy + ox * sin + oy * cos;
  return { x: sx, y: sy, depth, scale: cam.focal / depth };
}

function polygon(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

const SKY_STOPS = ['#1d3a5f', '#3d6a96', '#7fa8c4', '#e8b478', '#f7cf92'];

/** Dawn sky: gradient, low sun with glow, and far ridge silhouettes. */
export function drawSky(ctx, cam, time) {
  const g = ctx.createLinearGradient(0, 0, 0, cam.height * 0.72);
  SKY_STOPS.forEach((c, i) => g.addColorStop(i / (SKY_STOPS.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cam.width, cam.height);
  // Sun sits north-east; it slides across the sky as heading changes.
  const sunBearing = 0.7;
  let rel = sunBearing - Math.atan2(cam.fx, cam.fz);
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  if (Math.abs(rel) < 1.2) {
    const sx = cam.cx + Math.tan(rel) * cam.focal;
    const sy = cam.cy - cam.focal * (0.16 + cam.horizonPitch);
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, cam.height * 0.55);
    glow.addColorStop(0, 'rgba(255,214,140,0.85)');
    glow.addColorStop(0.25, 'rgba(255,178,102,0.35)');
    glow.addColorStop(1, 'rgba(255,178,102,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, cam.width, cam.height);
    ctx.beginPath(); ctx.arc(sx, sy, cam.height * 0.035, 0, 7);
    ctx.fillStyle = '#ffe9b8'; ctx.fill();
  }
  // Warm horizon glow: a bright amber band hugging the skyline so the cool
  // ridges and the gold objective read against it even at thumbnail size.
  const horizonY = cam.cy - cam.focal * cam.horizonPitch + cam.height * 0.03;
  const band = ctx.createLinearGradient(0, horizonY - cam.height * 0.20, 0, horizonY + cam.height * 0.05);
  band.addColorStop(0, 'rgba(255,170,90,0)');
  band.addColorStop(0.75, 'rgba(255,176,96,0.42)');
  band.addColorStop(1, 'rgba(255,196,120,0.55)');
  ctx.fillStyle = band;
  ctx.fillRect(0, horizonY - cam.height * 0.20, cam.width, cam.height * 0.25);
  // Distant ridges: three jagged bands, each nearer one darker and more
  // saturated — aerial perspective gives the valley its depth.
  for (const [amp, base, colour, seed] of [
    [0.13, -0.015, 'rgba(146,166,196,0.55)', 11],
    [0.10, 0.02, 'rgba(96,122,156,0.72)', 3],
    [0.06, 0.045, 'rgba(52,78,100,0.92)', 7],
  ]) {
    ctx.beginPath();
    ctx.moveTo(0, cam.height);
    for (let px = 0; px <= cam.width; px += 24) {
      const bearing = Math.atan2(cam.fx, cam.fz) + Math.atan((px - cam.cx) / cam.focal);
      const n = hash2(Math.floor(bearing * 14) + seed * 91, seed);
      const py = cam.cy - cam.focal * cam.horizonPitch + cam.height * base - n * cam.height * amp
        + Math.tan(cam.roll) * (px - cam.cx) * 0.9;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(cam.width, cam.height);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  }
  void time;
}

function terrainColour(x, z, h, slope) {
  const riverDist = Math.abs(x - riverCentreX(z));
  if (h < -6 && riverDist < 58) return '#2e6f8e'; // river water
  if (riverDist < 98 && h < 6) return '#c2b280'; // sandy bank
  const field = hash2(Math.floor(x / 420), Math.floor(z / 420));
  if (h < 26 && Math.abs(x) < 1500 && Math.abs(z) < 2400) {
    // Patchwork farmland around the airfield.
    return ['#7d9b4a', '#93a852', '#b5a55e', '#6d8f45', '#a8b25f'][Math.floor(field * 5) % 5];
  }
  if (h > 330) return slope > 0.55 ? '#8b8fa0' : '#a9adb8'; // bare rock and scree
  if (h > 190) return slope > 0.5 ? '#5d7350' : '#71865c';
  return slope > 0.45 ? '#4e7040' : '#5f8448';
}

/**
 * Terrain as a projected mesh in camera space: rows march away from the aircraft
 * with growing spacing, each quad shaded by height, slope, river and farmland.
 * Far rows fade into dawn haze so the valley reads deep, not tiled.
 */
export function drawTerrain(ctx, cam) {
  const rows = [];
  let d = 26;
  while (d < 9500) { rows.push(d); d = d * 1.16 + 14; }
  const cols = [];
  for (let r = -1.25; r <= 1.251; r += 0.125) cols.push(r);
  const grid = rows.map((depth) => cols.map((ratio) => {
    const right = ratio * depth;
    const wx = cam.x + cam.fx * depth + cam.rx * right;
    const wz = cam.z + cam.fz * depth + cam.rz * right;
    const h = terrainHeight(wx, wz);
    return { wx, wz, h, p: project(cam, wx, h, wz) };
  }));
  for (let i = grid.length - 2; i >= 0; i--) {
    for (let j = 0; j < cols.length - 1; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], e = grid[i + 1][j];
      if (!a.p || !b.p || !c.p || !e.p) continue;
      const h = (a.h + b.h + c.h + e.h) / 4;
      const slope = clamp(Math.abs(c.h - a.h) / Math.max(30, rows[i + 1] - rows[i]), 0, 1);
      polygon(ctx, [a.p, b.p, c.p, e.p], terrainColour((a.wx + c.wx) / 2, (a.wz + c.wz) / 2, h, slope));
      // Dawn shadow bands: faces turned away from the north-east sun fall into
      // long cool shadow, sunlit faces catch a warm wash. This is what makes
      // the relief read instead of looking like flat patchwork.
      const eastSlope = clamp((b.h - a.h) / Math.max(40, rows[i] * 0.125), -1, 1);
      const shade = clamp(-eastSlope * 0.55 + slope * 0.18, -0.17, 0.42);
      if (shade > 0.03) polygon(ctx, [a.p, b.p, c.p, e.p], `rgba(24,38,58,${shade.toFixed(3)})`);
      else if (shade < -0.03) polygon(ctx, [a.p, b.p, c.p, e.p], `rgba(255,186,110,${(-shade).toFixed(3)})`);
      // Distance haze desaturates toward pale blue-amber; near ground stays
      // rich and fast, far ridges pale and slow — parallax you can feel.
      const haze = clamp((rows[i] - 2200) / 6600, 0, 0.70);
      if (haze > 0.02) polygon(ctx, [a.p, b.p, c.p, e.p], `rgba(214,196,178,${haze.toFixed(3)})`);
    }
  }
}

/** Runway 09: asphalt, centreline dashes, threshold bars, numbers, edge lights. */
export function drawRunway(ctx, cam, time) {
  const W = RUNWAY.halfWidth, L = RUNWAY.halfLength;
  const corners = [[-W, -L], [W, -L], [W, L], [-W, L]].map(([x, z]) => project(cam, x, 0.4, z));
  if (corners.some((p) => !p)) return;
  // Warm apron glow under the strip so the runway is the brightest ground
  // feature on final, then the asphalt with a pale keyline.
  const glowC = corners.map((p) => ({ x: cam.cx + (p.x - cam.cx) * 1.18, y: p.y + (p.y - cam.cy) * 0.10 }));
  polygon(ctx, glowC, 'rgba(255,178,96,0.20)');
  polygon(ctx, corners, '#33383f');
  ctx.beginPath();
  corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(250,244,226,0.85)';
  ctx.lineWidth = clamp(corners[0].scale * 1.8, 1.4, 7);
  ctx.stroke();
  const apron = [[-W - 70, -L + 60], [-W, -L + 60], [-W, -L + 300], [-W - 70, -L + 300]]
    .map(([x, z]) => project(cam, x, 0.3, z));
  if (apron.every(Boolean)) polygon(ctx, apron, '#565b61');
  ctx.strokeStyle = 'rgba(245,245,240,0.92)';
  for (let z = -L + 90; z < L - 60; z += 90) {
    const a = project(cam, 0, 0.6, z), b = project(cam, 0, 0.6, z + 42);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, a.scale * 1.6);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (const endZ of [-L + 26, L - 26]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const a = project(cam, i * 6.4, 0.6, endZ - 16), b = project(cam, i * 6.4, 0.6, endZ + 16);
      if (!a || !b) continue;
      ctx.lineWidth = Math.max(1, a.scale * 2.4);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Edge lights blink amber down both sides; they are what you aim for at dawn.
  for (let z = -L; z <= L; z += 86) {
    for (const x of [-W - 4, W + 4]) {
      const p = project(cam, x, 1.6, z);
      if (!p) continue;
      const r = clamp(p.scale * 1.7, 1.6, 8);
      const lit = Math.sin(time * 2.4 + z * 0.05) > 0;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, 7);
      ctx.fillStyle = lit ? 'rgba(255,190,90,0.30)' : 'rgba(255,170,80,0.12)';
      ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7);
      ctx.fillStyle = lit ? '#ffe2a0' : '#d99a45';
      ctx.fill();
    }
  }
  drawAirfieldBuildings(ctx, cam);
}

function box(ctx, cam, x, z, w, d, h, wall, roof) {
  const c = [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
  const base = c.map(([px, pz]) => project(cam, px, terrainHeight(px, pz), pz));
  const top = c.map(([px, pz]) => project(cam, px, terrainHeight(px, pz) + h, pz));
  if (base.some((p) => !p) || top.some((p) => !p)) return;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    polygon(ctx, [base[i], base[j], top[j], top[i]], wall);
  }
  polygon(ctx, top, roof);
}

/** Hangars, a lit control tower and a windsock beside the strip. */
export function drawAirfieldBuildings(ctx, cam) {
  box(ctx, cam, -150, -330, 92, 64, 20, '#7a6a58', '#54483c');
  box(ctx, cam, -150, -180, 92, 64, 20, '#84735e', '#5d5042');
  box(ctx, cam, 140, -420, 60, 44, 14, '#6d7a80', '#49545a');
  box(ctx, cam, 128, 240, 22, 22, 46, '#9aa3a8', '#39434a');
  const cab = project(cam, 128, 52, 240);
  if (cab) {
    const s = clamp(cab.scale * 15, 3, 60);
    ctx.fillStyle = '#ffe6a8';
    ctx.fillRect(cab.x - s / 2, cab.y - s / 3, s, s / 1.6);
    ctx.strokeStyle = '#2c343a'; ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.strokeRect(cab.x - s / 2, cab.y - s / 3, s, s / 1.6);
  }
  const sockBase = project(cam, 64, 0, -470), sockTop = project(cam, 64, 15, -470);
  if (sockBase && sockTop) {
    ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = Math.max(1, sockBase.scale);
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
    const s = clamp(sockTop.scale * 9, 2, 42);
    polygon(ctx, [sockTop, { x: sockTop.x + s, y: sockTop.y + s * 0.16 }, { x: sockTop.x, y: sockTop.y + s * 0.34 }], '#e8762c');
  }
}

/** Courier rings: the live one burns gold and pulses, the rest wait pale. */
export function drawRings(ctx, cam, f, time) {
  const objective = currentObjective(f);
  f.mission.rings.forEach((ring, index) => {
    if (ring.passed) return;
    const live = index === f.ringsDone;
    // The live ring is drawn well oversize with a fat glowing rim: it is the
    // focal point of the whole frame and must read at thumbnail size. The
    // scoring radius stays RING_RADIUS; the halo is pure signposting.
    const visualR = RING_RADIUS * (live ? 1.45 : 1.1);
    const pts = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      // Rings face the course: their plane is perpendicular to travel between gates.
      const p = project(cam, ring.x + Math.cos(a) * visualR, ring.y + Math.sin(a) * visualR, ring.z);
      if (p) pts.push(p);
    }
    if (pts.length < 8) return;
    const pulse = live ? 0.8 + 0.2 * Math.sin(time * 5) : 0.4;
    const trace = () => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
    };
    if (live) {
      // Outer glow, then a dark keyline so the gold pops off bright sky.
      trace();
      ctx.strokeStyle = `rgba(255,150,40,${0.30 * pulse})`;
      ctx.lineWidth = clamp(pts[0].scale * 11, 6, 46);
      ctx.stroke();
      trace();
      ctx.strokeStyle = 'rgba(60,32,4,0.55)';
      ctx.lineWidth = clamp(pts[0].scale * 6.4, 4, 30);
      ctx.stroke();
    }
    trace();
    ctx.strokeStyle = live ? `rgba(255,196,64,${pulse})` : 'rgba(190,220,240,0.55)';
    ctx.lineWidth = clamp(pts[0].scale * (live ? 5.2 : 2.4), 2, 24);
    ctx.stroke();
    if (live) {
      trace();
      ctx.strokeStyle = 'rgba(255,248,220,0.98)';
      ctx.lineWidth = clamp(pts[0].scale * 1.7, 1.4, 8);
      ctx.stroke();
      // Four chevron ticks on the rim point the eye to the centre.
      const c = project(cam, objective.x, objective.y, objective.z);
      if (c) {
        const rr = clamp(c.scale * visualR, 8, 420);
        ctx.strokeStyle = 'rgba(255,220,140,0.95)';
        ctx.lineWidth = clamp(c.scale * 2.2, 2, 9);
        for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const tx = c.x + Math.cos(a) * rr, ty = c.y + Math.sin(a) * rr;
          ctx.beginPath();
          ctx.moveTo(tx - Math.cos(a) * rr * 0.16, ty - Math.sin(a) * rr * 0.16);
          ctx.lineTo(tx + Math.cos(a) * rr * 0.05, ty + Math.sin(a) * rr * 0.05);
          ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(c.x, c.y, clamp(c.scale * 2.6, 2.5, 11), 0, 7);
        ctx.fillStyle = '#fff8e2'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,170,50,0.9)'; ctx.lineWidth = 2; ctx.stroke();
      }
    }
  });
}

/** Pine trees scattered by hash on the lower slopes, drawn far-to-near. */
export function drawTrees(ctx, cam) {
  const cell = 190;
  const trees = [];
  const range = 2600;
  const cx0 = Math.floor((cam.x - range) / cell), cx1 = Math.floor((cam.x + range) / cell);
  const cz0 = Math.floor((cam.z - range) / cell), cz1 = Math.floor((cam.z + range) / cell);
  for (let ix = cx0; ix <= cx1; ix++) for (let iz = cz0; iz <= cz1; iz++) {
    const h1 = hash2(ix, iz);
    if (h1 < 0.45) continue;
    const x = (ix + hash2(ix + 31, iz)) * cell;
    const z = (iz + hash2(ix, iz + 57)) * cell;
    const ground = terrainHeight(x, z);
    if (ground < 4 || ground > 300 || Math.abs(x) < 130) continue;
    const p = project(cam, x, ground, z);
    if (!p || p.depth > 3400 || p.x < -60 || p.x > cam.width + 60) continue;
    trees.push({ p, size: 13 + h1 * 12, ground, x, z });
  }
  trees.sort((a, b) => b.p.depth - a.p.depth);
  for (const t of trees.slice(0, 420)) {
    const h = clamp(t.p.scale * t.size, 2, 90);
    const w = h * 0.34;
    // Long dawn shadow raking west across the slope, plus a darker cluster
    // mate behind — single cones read as noise, clusters read as forest.
    if (t.p.depth < 2200) {
      polygon(ctx, [
        { x: t.p.x - w * 0.5, y: t.p.y }, { x: t.p.x + w * 0.5, y: t.p.y },
        { x: t.p.x - h * 1.5, y: t.p.y + h * 0.16 },
      ], 'rgba(26,42,44,0.30)');
      polygon(ctx, [
        { x: t.p.x + w * 0.2, y: t.p.y }, { x: t.p.x + w * 1.7, y: t.p.y },
        { x: t.p.x + w * 0.95, y: t.p.y - h * 0.72 },
      ], 'rgba(36,74,42,0.85)');
    }
    polygon(ctx, [
      { x: t.p.x - w, y: t.p.y }, { x: t.p.x + w, y: t.p.y }, { x: t.p.x, y: t.p.y - h },
    ], t.p.depth > 1800 ? 'rgba(62,94,62,0.8)' : '#2f5d33');
    polygon(ctx, [
      { x: t.p.x - w * 0.7, y: t.p.y - h * 0.42 }, { x: t.p.x + w * 0.7, y: t.p.y - h * 0.42 },
      { x: t.p.x, y: t.p.y - h * 1.12 },
    ], t.p.depth > 1800 ? 'rgba(74,108,72,0.8)' : '#38693c');
  }
}

/** Dawn cloud banks drifting slowly over the ridges. */
export function drawClouds(ctx, cam, time) {
  for (let i = 0; i < 26; i++) {
    const bx = (hash2(i, 11) - 0.5) * 14000 + Math.sin(time * 0.01 + i) * 60;
    const bz = (hash2(i, 23) - 0.5) * 14000;
    const by = 520 + hash2(i, 37) * 420;
    const p = project(cam, bx, by, bz);
    if (!p || p.depth > 12000) continue;
    const w = clamp(p.scale * (260 + hash2(i, 41) * 320), 8, 520);
    const puffs = [[0, 0, 1], [-0.45, 0.08, 0.7], [0.45, 0.06, 0.75], [0.1, -0.14, 0.62]];
    // Cool silhouette body first, offset down: dawn clouds are dark against
    // the bright horizon, with only their tops catching fire.
    ctx.fillStyle = 'rgba(74,92,122,0.50)';
    for (const [ox, oy, s] of puffs) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.4 + w * 0.045, w * 0.5 * s, w * 0.16 * s, 0, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,214,168,0.62)';
    for (const [ox, oy, s] of puffs) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.4 - w * 0.035, w * 0.46 * s, w * 0.11 * s, 0, 0, 7);
      ctx.fill();
    }
  }
}

/**
 * The courier plane from behind: tapered fuselage, striped wings that bank with
 * the roll, tail feathers, glass canopy, blurred prop disc and blinking nav lights.
 * In cockpit view only the nose and wing roots show, framing the panel.
 */
export function drawAircraft(ctx, cam, f, view, time) {
  const groundH = terrainHeight(f.x, f.z);
  const shadow = project(cam, f.x + 14, groundH + 0.5, f.z + 10);
  if (shadow && view !== 'cockpit') {
    const s = clamp(shadow.scale * 26, 3, 130);
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, s, s * 0.24, -f.roll * 0.5, 0, 7);
    ctx.fillStyle = `rgba(20,30,20,${clamp(0.4 - (f.y - groundH) / 900, 0.05, 0.4)})`;
    ctx.fill();
  }
  const w = cam.width, h = cam.height;
  const bob = Math.sin(time * 7) * h * 0.0022 * (f.speed / 70);
  const cx = w / 2, cy = view === 'cockpit' ? h * 0.86 : h * 0.575 + bob;
  const unit = (h / 720) * (view === 'cockpit' ? 1 : 0.8);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.roll * (view === 'cockpit' ? 0.25 : 0.92));
  ctx.scale(unit, unit);
  const wingSpan = view === 'cockpit' ? 980 : 548;
  // Wings with courier-orange tips and aileron lines.
  for (const side of [-1, 1]) {
    polygon(ctx, [
      { x: side * 26, y: -6 }, { x: side * wingSpan / 2, y: 26 }, { x: side * wingSpan / 2, y: 58 }, { x: side * 30, y: 34 },
    ], view === 'cockpit' ? '#aeb9c0' : '#b9c6cd');
    polygon(ctx, [
      { x: side * wingSpan * 0.40, y: 19 }, { x: side * wingSpan / 2, y: 26 },
      { x: side * wingSpan / 2, y: 58 }, { x: side * wingSpan * 0.40, y: 48 },
    ], '#e8762c');
    ctx.strokeStyle = 'rgba(70,84,94,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * wingSpan * 0.30, 13); ctx.lineTo(side * wingSpan * 0.30, 43);
    ctx.stroke();
    // Nav light: port red, starboard green, strobing.
    const blink = Math.sin(time * 6) > 0.55 ? 1 : 0.35;
    ctx.beginPath(); ctx.arc(side * wingSpan / 2, 42, 6, 0, 7);
    ctx.fillStyle = side < 0 ? `rgba(255,70,60,${blink})` : `rgba(70,255,140,${blink})`;
    ctx.fill();
  }
  if (view !== 'cockpit') {
    // Tailplane and fin.
    polygon(ctx, [{ x: -96, y: 88 }, { x: 96, y: 88 }, { x: 78, y: 112 }, { x: -78, y: 112 }], '#cfd9de');
    polygon(ctx, [{ x: -7, y: 34 }, { x: 7, y: 34 }, { x: 5, y: -52 }, { x: -5, y: -52 }], '#e8762c');
    // Fuselage, spine stripe and canopy glass catching the dawn.
    // Backlit by the dawn: mostly silhouette, one warm rim down the spine.
    const body = ctx.createLinearGradient(-34, 0, 34, 0);
    body.addColorStop(0, '#5d6b74'); body.addColorStop(0.42, '#c8d3d9'); body.addColorStop(0.58, '#e8ddc8'); body.addColorStop(1, '#4c5963');
    ctx.beginPath();
    ctx.moveTo(0, -104);
    ctx.bezierCurveTo(38, -84, 44, -24, 38, 40);
    ctx.bezierCurveTo(33, 84, 15, 108, 0, 112);
    ctx.bezierCurveTo(-15, 108, -33, 84, -38, 40);
    ctx.bezierCurveTo(-44, -24, -38, -84, 0, -104);
    ctx.fillStyle = body; ctx.fill();
    ctx.fillStyle = '#e8762c';
    ctx.fillRect(-4, -112, 8, 196);
    const glass = ctx.createLinearGradient(0, -84, 0, -8);
    glass.addColorStop(0, '#bfe0f2'); glass.addColorStop(0.55, '#4d7d9c'); glass.addColorStop(1, '#274b63');
    ctx.beginPath(); ctx.ellipse(0, -44, 19, 40, 0, 0, 7);
    ctx.fillStyle = glass; ctx.fill();
    ctx.strokeStyle = 'rgba(30,44,54,0.8)'; ctx.lineWidth = 2.5; ctx.stroke();
    // Prop disc ahead of the nose.
    ctx.beginPath(); ctx.ellipse(0, -122, 64, 11, 0, 0, 7);
    ctx.fillStyle = 'rgba(40,46,52,0.28)'; ctx.fill();
  } else {
    // Prop blur ahead of the nose: a translucent disc with two sweeping arcs,
    // opacity and arc speed following throttle — speed you can see.
    const spin = time * (14 + f.throttle * 30);
    ctx.beginPath(); ctx.ellipse(0, -38, 148, 138, 0, 0, 7);
    ctx.fillStyle = `rgba(38,44,52,${0.04 + f.throttle * 0.07})`; ctx.fill();
    ctx.strokeStyle = `rgba(30,36,44,${0.20 + f.throttle * 0.26})`;
    ctx.lineWidth = 10;
    for (const off of [0, Math.PI]) {
      ctx.beginPath();
      ctx.ellipse(0, -38, 143, 133, 0, spin + off, spin + off + 1.15);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,214,160,0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, -38, 148, 138, 0, 0, 7); ctx.stroke();
    // Cockpit nose and glareshield, dark against the dawn.
    polygon(ctx, [{ x: -120, y: 130 }, { x: 120, y: 130 }, { x: 44, y: -34 }, { x: -44, y: -34 }], '#8d9aa2');
    polygon(ctx, [{ x: -16, y: 130 }, { x: 16, y: 130 }, { x: 7, y: -30 }, { x: -7, y: -30 }], '#c95f1e');
  }
  ctx.restore();
}

/**
 * Wind streaks at speed: short pale lines streaming past the canopy edges,
 * denser and longer the faster she flies. Pure screen-space, seeded by time
 * so they rush outward from the vanishing point like real slipstream.
 */
export function drawSpeedStreaks(ctx, cam, f, time) {
  const excess = clamp((f.speed - 58) / 55, 0, 1);
  if (excess <= 0.02 || f.state !== 'flying') return;
  ctx.lineCap = 'round';
  const count = Math.round(10 + excess * 26);
  for (let i = 0; i < count; i++) {
    const seed = hash2(i, 977);
    const angle = seed * Math.PI * 2;
    const phase = (time * (0.55 + excess * 1.5) + hash2(i, 331)) % 1;
    const r0 = 0.16 + phase * 0.75;
    const x0 = cam.cx + Math.cos(angle) * cam.width * 0.52 * r0;
    const y0 = cam.cy + Math.sin(angle) * cam.height * 0.52 * r0;
    const len = (14 + excess * 64) * phase;
    ctx.strokeStyle = `rgba(240,248,255,${(0.16 + excess * 0.38) * phase})`;
    ctx.lineWidth = 1 + excess * 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(angle) * len, y0 + Math.sin(angle) * len);
    ctx.stroke();
  }
}

/**
 * Decisive-moment particles, world-space so they hang where the event
 * happened: gold burst + expanding shock ring on a threaded gate, tan dust
 * plume on touchdown. Each particle: {x,y,z,vx,vy,vz,life,maxLife,size,kind}.
 */
export function drawEffects(ctx, cam, effects) {
  for (const e of effects) {
    const t = 1 - e.life / e.maxLife; // 0 fresh -> 1 gone
    if (e.kind === 'shock') {
      const p = project(cam, e.x, e.y, e.z);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * (20 + t * 90), 4, 520), 0, 7);
      ctx.strokeStyle = `rgba(255,214,120,${0.75 * (1 - t)})`;
      ctx.lineWidth = clamp(7 * (1 - t) + 1, 1, 8);
      ctx.stroke();
      continue;
    }
    const p = project(cam, e.x, e.y, e.z);
    if (!p) continue;
    const r = clamp(p.scale * e.size * (e.kind === 'dust' ? 1 + t * 2.2 : 1), 1, 60);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7);
    ctx.fillStyle = e.kind === 'dust'
      ? `rgba(214,188,150,${0.42 * (1 - t)})`
      : `rgba(255,${205 - Math.round(t * 60)},90,${0.95 * (1 - t)})`;
    ctx.fill();
  }
}

/** Dawn birds: loose skeins crossing the valley, wings beating. */
export function drawBirds(ctx, cam, time) {
  ctx.strokeStyle = 'rgba(38,52,66,0.8)';
  for (let flock = 0; flock < 3; flock++) {
    const bx = Math.sin(time * 0.021 + flock * 2.2) * 2600 + flock * 700 - 700;
    const bz = Math.cos(time * 0.017 + flock * 1.7) * 2600 + 1600;
    const by = 300 + flock * 90;
    for (let i = 0; i < 7; i++) {
      const p = project(cam, bx + (i % 3) * 46 - 46, by + Math.sin(time * 2 + i) * 4, bz + Math.floor(i / 3) * 52);
      if (!p || p.depth > 4200) continue;
      const s = clamp(p.scale * lerp(7, 13, hash2(flock, i)), 1.5, 15);
      const flap = Math.sin(time * 9 + i * 1.3) * s * 0.55;
      ctx.lineWidth = Math.max(1, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y + flap);
      ctx.quadraticCurveTo(p.x - s * 0.3, p.y - s * 0.3, p.x, p.y);
      ctx.quadraticCurveTo(p.x + s * 0.3, p.y - s * 0.3, p.x + s, p.y + flap);
      ctx.stroke();
    }
  }
}
