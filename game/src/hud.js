// hud.js — instruments and screens: the lit gauge panel, altitude/speed/heading
// readouts, compass tape, objective marker, warnings, title, briefing and results.
import { headingDegrees, currentObjective, terrainHeight } from './world.js';
import { project } from './render.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const FONT = '"Segoe UI", system-ui, sans-serif';

function panel(ctx, x, y, w, h, fill = 'rgba(10,20,30,0.62)') {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,230,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function readout(ctx, x, y, label, value, unit, warn = false) {
  panel(ctx, x, y, 132, 58);
  ctx.fillStyle = 'rgba(170,210,235,0.85)';
  ctx.font = `600 12px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 12, y + 20);
  ctx.fillStyle = warn ? '#ffb04d' : '#f4fbff';
  ctx.font = `700 27px ${FONT}`;
  ctx.fillText(value, x + 12, y + 48);
  const valueWidth = ctx.measureText(value).width;
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = 'rgba(170,210,235,0.8)';
  ctx.fillText(unit, x + 16 + valueWidth, y + 48);
}

/** Top strip: altitude, speed, heading, vertical speed, plus score and clock. */
export function drawFlightReadouts(ctx, cam, f) {
  const agl = Math.max(0, Math.round((f.y - terrainHeight(f.x, f.z)) * 3.281));
  const knots = Math.round(f.speed * 1.944);
  const hdg = String(headingDegrees(f)).padStart(3, '0');
  const vs = Math.round(f.verticalSpeed * 196.85 / 10) * 10;
  readout(ctx, 18, 16, 'ALTITUDE AGL', String(agl), 'ft', agl < 220);
  readout(ctx, 162, 16, 'AIRSPEED', String(knots), 'kt', f.speed < 34);
  readout(ctx, cam.width - 150, 16, 'HEADING', `${hdg}°`, '', false);
  readout(ctx, cam.width - 294, 16, 'VERT SPEED', `${vs > 0 ? '+' : ''}${vs}`, 'fpm', vs < -900);
  drawCompassTape(ctx, cam, f);
  // Score, mission clock and ring count, centre top.
  panel(ctx, cam.cx - 150, 16, 300, 58);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd27a';
  ctx.font = `700 24px ${FONT}`;
  const mm = String(Math.floor(f.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(f.time % 60)).padStart(2, '0');
  ctx.fillText(`${f.score} pts   ${mm}:${ss}`, cam.cx, 44);
  ctx.fillStyle = 'rgba(200,228,245,0.9)';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText(`${f.mission.name} · rings ${f.ringsDone}/${f.mission.rings.length}`, cam.cx, 64);
}

function drawCompassTape(ctx, cam, f) {
  const w = 340, x = cam.cx - w / 2, y = 84;
  panel(ctx, x, y, w, 30, 'rgba(10,20,30,0.5)');
  const hdg = headingDegrees(f);
  ctx.textAlign = 'center';
  const firstTick = Math.floor((hdg - 50) / 10) * 10;
  for (let tick = firstTick; tick <= hdg + 50; tick += 10) {
    const deg = ((tick % 360) + 360) % 360;
    const px = cam.cx + (tick - hdg) * 3.1;
    const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10);
    ctx.fillStyle = deg % 90 === 0 ? '#ffd27a' : 'rgba(210,235,250,0.85)';
    ctx.font = `700 ${deg % 90 === 0 ? 15 : 12}px ${FONT}`;
    ctx.fillText(label, px, y + 20);
  }
  ctx.beginPath();
  ctx.moveTo(cam.cx - 6, y + 30); ctx.lineTo(cam.cx + 6, y + 30); ctx.lineTo(cam.cx, y + 21);
  ctx.closePath(); ctx.fillStyle = '#ffb04d'; ctx.fill();
}

function gauge(ctx, cx, cy, r, fraction, label, value, colour) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7);
  ctx.fillStyle = '#101c26'; ctx.fill();
  ctx.strokeStyle = 'rgba(190,220,240,0.75)'; ctx.lineWidth = 2; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.strokeStyle = i >= 8 ? '#ff9a5c' : 'rgba(220,240,252,0.8)';
    ctx.lineWidth = i % 5 === 0 ? 3 : 1.5;
    ctx.stroke();
  }
  const needle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needle) * r * 0.78, cy + Math.sin(needle) * r * 0.78);
  ctx.strokeStyle = colour; ctx.lineWidth = 3.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.09, 0, 7); ctx.fillStyle = '#e8f2f8'; ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(180,216,238,0.95)';
  ctx.font = `700 ${Math.max(10, r * 0.24)}px ${FONT}`;
  ctx.fillText(label, cx, cy + r * 0.52);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.max(11, r * 0.3)}px ${FONT}`;
  ctx.fillText(value, cx, cy + r * 0.82);
}

/** Artificial horizon: sky/ground ball that banks and pitches with the aircraft. */
function attitudeIndicator(ctx, cx, cy, r, f) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-f.roll);
  const pitchPx = clamp(f.pitch, -0.6, 0.6) * r * 1.15;
  ctx.fillStyle = '#3d7cae'; ctx.fillRect(-r * 1.4, -r * 1.4 + pitchPx, r * 2.8, r * 1.4);
  ctx.fillStyle = '#7a5a34'; ctx.fillRect(-r * 1.4, pitchPx, r * 2.8, r * 1.4);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.4, pitchPx); ctx.lineTo(r * 1.4, pitchPx); ctx.stroke();
  for (const deg of [-20, -10, 10, 20]) {
    const yy = pitchPx - deg * r * 0.02;
    ctx.beginPath(); ctx.moveTo(-r * 0.3, yy); ctx.lineTo(r * 0.3, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7);
  ctx.strokeStyle = 'rgba(190,220,240,0.85)'; ctx.lineWidth = 2.5; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.18, cy); ctx.lineTo(cx, cy + r * 0.12);
  ctx.lineTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.62, cy);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(180,216,238,0.95)';
  ctx.font = `700 ${Math.max(10, r * 0.24)}px ${FONT}`;
  ctx.fillText('ATTITUDE', cx, cy + r * 0.78);
}

/**
 * The lit instrument panel across the bottom: airspeed, attitude, altimeter,
 * fuel and hull, with throttle and damage bars. Bigger in cockpit view.
 */
export function drawInstrumentPanel(ctx, cam, f, view) {
  const h = cam.height;
  const panelH = view === 'cockpit' ? h * 0.30 : h * 0.205;
  const y = h - panelH;
  const grad = ctx.createLinearGradient(0, y, 0, h);
  grad.addColorStop(0, 'rgba(24,34,44,0.88)');
  grad.addColorStop(1, 'rgba(8,14,20,0.96)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, y + panelH * 0.22);
  ctx.quadraticCurveTo(cam.cx, y - panelH * 0.16, cam.width, y + panelH * 0.22);
  ctx.lineTo(cam.width, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  const r = panelH * 0.36;
  const cy = y + panelH * 0.54;
  const spread = Math.min(cam.width * 0.135, r * 2.9);
  const knots = Math.round(f.speed * 1.944);
  const altFt = Math.round(f.y * 3.281);
  gauge(ctx, cam.cx - spread * 2, cy, r, knots / 230, 'KNOTS', String(knots), '#ffd27a');
  attitudeIndicator(ctx, cam.cx - spread, cy, r, f);
  gauge(ctx, cam.cx, cy, r, (altFt % 1000) / 1000, 'ALT ×1000FT', (altFt / 1000).toFixed(1), '#9fe8ff');
  gauge(ctx, cam.cx + spread, cy, r, f.fuel / f.mission.fuel, 'FUEL', `${Math.round(f.fuel)}%`,
    f.fuel < 18 ? '#ff7a5c' : '#8fe388');
  gauge(ctx, cam.cx + spread * 2, cy, r, 1 - f.damage / 100, 'HULL', `${Math.round(100 - f.damage)}%`,
    f.damage > 55 ? '#ff7a5c' : '#ffb04d');
  // Throttle lever readout at the panel's left edge.
  const tx = 34, ty = y + panelH * 0.22, th = panelH * 0.62;
  panel(ctx, tx - 14, ty - 24, 62, th + 44, 'rgba(10,20,30,0.55)');
  ctx.fillStyle = 'rgba(180,216,238,0.95)';
  ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('THR', tx + 17, ty - 8);
  ctx.fillStyle = '#1c2c3a'; ctx.fillRect(tx, ty, 34, th);
  ctx.fillStyle = f.fuel > 0 ? '#ffb04d' : '#5c6a74';
  ctx.fillRect(tx, ty + th * (1 - f.throttle), 34, th * f.throttle);
  ctx.fillStyle = '#ffffff'; ctx.font = `700 13px ${FONT}`;
  ctx.fillText(`${Math.round(f.throttle * 100)}%`, tx + 17, ty + th + 18);
}

/** Objective diamond with distance, or an edge arrow when it is off-screen. */
export function drawObjectiveMarker(ctx, cam, f) {
  const objective = currentObjective(f);
  const dist = Math.hypot(f.x - objective.x, f.y - objective.y, f.z - objective.z);
  const p = project(cam, objective.x, objective.y, objective.z);
  ctx.textAlign = 'center';
  if (p && p.x > 40 && p.x < cam.width - 40 && p.y > 130 && p.y < cam.height * 0.78) {
    ctx.save();
    ctx.translate(p.x, p.y - 54);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 3;
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();
    ctx.fillStyle = '#ffe9b8';
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`${objective.label} · ${Math.round(dist)} m`, p.x, p.y - 78);
  } else {
    const bearing = Math.atan2(objective.x - f.x, objective.z - f.z);
    let rel = bearing - f.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const ax = cam.cx + clamp(Math.tan(rel), -1.6, 1.6) * cam.width * 0.30;
    const ay = 150;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(clamp(rel, -1.4, 1.4));
    ctx.beginPath();
    ctx.moveTo(0, -16); ctx.lineTo(11, 10); ctx.lineTo(0, 3); ctx.lineTo(-11, 10);
    ctx.closePath(); ctx.fillStyle = '#ffd27a'; ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffe9b8';
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`${objective.label} · ${Math.round(dist)} m`, ax, ay + 36);
  }
}

/** Stall, fuel, terrain and message banners — the decisions made visible. */
export function drawWarnings(ctx, cam, f) {
  const warnings = [];
  if (f.speed < 32 && f.state === 'flying') warnings.push(['STALL — nose down, add throttle', '#ff8a5c']);
  if (f.fuel <= 0) warnings.push(['FUEL EMPTY — glide to runway 09', '#ff8a5c']);
  else if (f.fuel < 16) warnings.push(['LOW FUEL', '#ffb04d']);
  const agl = f.y - terrainHeight(f.x, f.z);
  if (agl < 55 && f.verticalSpeed < -7) warnings.push(['TERRAIN — pull up', '#ff8a5c']);
  if (f.damage > 55) warnings.push(['HULL CRITICAL — land gently', '#ffb04d']);
  ctx.textAlign = 'center';
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    const y = cam.height * 0.20 + i * 40;
    panel(ctx, cam.cx - 230, y - 26, 460, 36, 'rgba(60,18,8,0.66)');
    ctx.fillStyle = colour;
    ctx.font = `800 19px ${FONT}`;
    ctx.fillText(text, cam.cx, y);
  });
  if (f.message && f.time < f.messageUntil) {
    panel(ctx, cam.cx - 300, cam.height * 0.70, 600, 42);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText(f.message, cam.cx, cam.height * 0.70 + 28);
  }
}

/**
 * Valley map, bottom right above the panel: river, runway, every ring with the
 * live one gold, and the aircraft as a heading arrow. North is up.
 */
export function drawMinimap(ctx, cam, f) {
  const size = Math.min(190, cam.height * 0.26);
  const x = cam.width - size - 18;
  const y = cam.height * 0.685 - size;
  const range = 8200; // metres across the map
  const toMap = (wx, wz) => [x + size / 2 + (wx / range) * size, y + size / 2 - ((wz - 2400) / range) * size];
  panel(ctx, x, y, size, size, 'rgba(10,24,34,0.72)');
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 10); ctx.clip();
  // River ribbon.
  ctx.strokeStyle = 'rgba(86,164,200,0.85)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let wz = -2600; wz <= 8200; wz += 260) {
    const [mx, my] = toMap(620 * Math.sin(wz / 1500) + 240 * Math.sin(wz / 610 + 1.7), wz);
    if (wz === -2600) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.stroke();
  // Ridge shading east and west.
  ctx.fillStyle = 'rgba(120,130,140,0.35)';
  ctx.fillRect(x, y, size * 0.16, size);
  ctx.fillRect(x + size * 0.84, y, size * 0.16, size);
  // Runway strip.
  const [rx1, ry1] = toMap(0, -520);
  const [rx2, ry2] = toMap(0, 520);
  ctx.strokeStyle = '#f2f5f6'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(rx1, ry1); ctx.lineTo(rx2, ry2); ctx.stroke();
  ctx.fillStyle = 'rgba(200,228,245,0.9)';
  ctx.font = `700 10px ${FONT}`; ctx.textAlign = 'left';
  ctx.fillText('09', rx1 + 6, ry1 + 3);
  // Rings: done green, live gold and pulsing, waiting pale.
  f.mission.rings.forEach((ring, i) => {
    const [mx, my] = toMap(ring.x, ring.z);
    ctx.beginPath(); ctx.arc(mx, my, i === f.ringsDone ? 6 : 4.5, 0, 7);
    ctx.strokeStyle = ring.passed ? '#8fe388' : i === f.ringsDone ? '#ffd27a' : 'rgba(190,220,240,0.75)';
    ctx.lineWidth = i === f.ringsDone ? 3 : 2;
    ctx.stroke();
  });
  // Aircraft arrow.
  const [px, py] = toMap(f.x, f.z);
  ctx.save();
  ctx.translate(clamp(px, x + 8, x + size - 8), clamp(py, y + 8, y + size - 8));
  ctx.rotate(f.heading);
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fillStyle = '#ffb04d'; ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = 'rgba(200,228,245,0.9)';
  ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'left';
  ctx.fillText('VALLEY MAP · N ↑', x + 10, y + 17);
}

/**
 * Big centre callout for decisive moments (+750 through a ring, LANDED):
 * pops in oversize, settles, fades — feedback you cannot miss mid-flight.
 */
export function drawCallout(ctx, cam, callout, now) {
  const remain = callout.until - now;
  const age = Math.max(0, 1.6 - remain);
  const pop = age < 0.16 ? 1.35 - (age / 0.16) * 0.35 : 1;
  const alpha = clamp(remain / 0.45, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.translate(cam.cx, cam.height * 0.335);
  ctx.scale(pop, pop);
  ctx.font = `900 64px ${FONT}`;
  ctx.fillStyle = 'rgba(40,22,2,0.65)';
  ctx.fillText(callout.text, 3, 3);
  ctx.fillStyle = callout.colour;
  ctx.fillText(callout.text, 0, 0);
  ctx.font = `700 19px ${FONT}`;
  ctx.fillStyle = 'rgba(20,30,40,0.6)';
  ctx.fillText(callout.sub, 2, 34);
  ctx.fillStyle = '#f4fbff';
  ctx.fillText(callout.sub, 0, 32);
  ctx.restore();
}

function bigTitle(ctx, cam, lines, accent = '#ffd27a') {
  ctx.textAlign = 'center';
  lines.forEach(([text, size, colour, weight = 800], i) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = 'rgba(6,14,22,0.55)';
    const y = cam.height * 0.30 + i * (size + 16);
    ctx.fillText(text, cam.cx + 3, y + 3);
    ctx.fillStyle = colour || accent;
    ctx.fillText(text, cam.cx, y);
  });
}

/** Title over the live dawn scene, with the mission board and controls. */
export function drawTitleScreen(ctx, cam, missions, selected) {
  bigTitle(ctx, cam, [
    ['SKYLINE COURIER', Math.min(74, cam.width * 0.062), '#ffd27a'],
    ['D A W N   P A T R O L', 26, '#cfe8f7', 700],
  ]);
  const bw = Math.min(680, cam.width * 0.86);
  const bx = cam.cx - bw / 2;
  let by = cam.height * 0.47;
  missions.forEach((mission, i) => {
    panel(ctx, bx, by, bw, 62, i === selected ? 'rgba(80,52,14,0.78)' : 'rgba(10,20,30,0.62)');
    ctx.textAlign = 'left';
    ctx.fillStyle = i === selected ? '#ffd27a' : '#eaf6ff';
    ctx.font = `800 21px ${FONT}`;
    ctx.fillText(mission.name, bx + 22, by + 28);
    ctx.fillStyle = 'rgba(205,232,248,0.92)';
    ctx.font = `500 15px ${FONT}`;
    ctx.fillText(mission.brief, bx + 22, by + 50);
    by += 74;
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 19px ${FONT}`;
  ctx.fillText('Press 1–3 to choose a sortie · ENTER or click to take off', cam.cx, by + 26);
  ctx.fillStyle = 'rgba(205,232,248,0.95)';
  ctx.font = `500 15px ${FONT}`;
  ctx.fillText('Mouse or ← → bank · ↑ ↓ pitch · W / S throttle · C cockpit · P pause · R restart · M sound', cam.cx, by + 54);
}

/** End-of-sortie card: what happened, the score breakdown, and the way back in. */
export function drawEndScreen(ctx, cam, f) {
  const complete = f.state === 'complete';
  bigTitle(ctx, cam, [
    [complete ? 'SORTIE COMPLETE' : 'AIRCRAFT DOWN', Math.min(62, cam.width * 0.055), complete ? '#8fe388' : '#ff8a5c'],
    [complete ? 'The valley mail gets through. Fine flying.' : 'The valley keeps this one. Walk away, fly again.', 20, '#eaf6ff', 600],
  ]);
  const bw = 460, bx = cam.cx - bw / 2, by = cam.height * 0.44;
  panel(ctx, bx, by, bw, complete ? 238 : 188, 'rgba(10,20,30,0.78)');
  const mm = String(Math.floor(f.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(f.time % 60)).padStart(2, '0');
  const rows = [
    ['Rings threaded', `${f.ringsDone}/${f.mission.rings.length}`],
    ['Time', `${mm}:${ss}`],
    ['Fuel remaining', `${Math.round(f.fuel)}%`],
    ['Hull', `${Math.round(100 - f.damage)}%`],
  ];
  if (complete && f.bonuses) {
    rows.push(['Time bonus', `+${f.bonuses.timeBonus}`]);
    rows.push(['Fuel + hull bonus', `+${f.bonuses.fuelBonus + f.bonuses.hullBonus}`]);
  }
  ctx.font = `600 18px ${FONT}`;
  rows.forEach(([label, value], i) => {
    const y = by + 38 + i * 30;
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(200,228,245,0.92)';
    ctx.fillText(label, bx + 30, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff';
    ctx.fillText(value, bx + bw - 30, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd27a';
  ctx.font = `800 30px ${FONT}`;
  ctx.fillText(`${f.score} pts`, cam.cx, by + (complete ? 222 : 172));
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 18px ${FONT}`;
  ctx.fillText('ENTER fly again · ESC mission board', cam.cx, by + (complete ? 272 : 222));
}
