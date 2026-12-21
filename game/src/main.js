// main.js — game loop and screen flow for Skyline Courier: Dawn Patrol.
// Title board -> sortie -> results, with pause, camera toggle and restart.
// A ?shot=cover|approach|complete query stages a frozen scene for screenshots.
import { MISSIONS, newFlight, stepFlight } from './world.js';
import { makeCamera, drawSky, drawTerrain, drawRunway, drawRings, drawTrees, drawClouds, drawBirds, drawAircraft, drawSpeedStreaks, drawEffects } from './render.js';
import { drawFlightReadouts, drawInstrumentPanel, drawObjectiveMarker, drawWarnings, drawMinimap, drawTitleScreen, drawEndScreen, drawCallout } from './hud.js';
import { Input } from './input.js';
import { SoundBoard } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const input = new Input(canvas);
const sound = new SoundBoard();

let width = 0, height = 0, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  width = window.innerWidth; height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
}
window.addEventListener('resize', resize);
resize();

const shotName = new URLSearchParams(window.location.search).get('shot');
let screen = 'title'; // title | play | pause | end
let view = 'chase'; // chase | cockpit
let selected = 0;
let flight = newFlight(structuredClone(MISSIONS[0]));
let titleOrbit = 0;
let stallHornAt = 0;
// Decisive-moment feedback: particle bursts plus a big score callout.
let effects = [];
let callout = null; // { text, sub, until, colour }

function spawnRingBurst(ring) {
  effects.push({ kind: 'shock', x: ring.x, y: ring.y, z: ring.z, life: 0.55, maxLife: 0.55, size: 4 });
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2;
    const sp = 16 + (i % 7) * 4;
    effects.push({
      kind: 'spark', x: ring.x + Math.cos(a) * 30, y: ring.y + Math.sin(a) * 30, z: ring.z,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: (i % 5 - 2) * 3,
      life: 0.8, maxLife: 0.8, size: 2.6,
    });
  }
}

function spawnTouchdownDust(f) {
  for (let i = 0; i < 40; i++) {
    const side = i % 2 ? 1 : -1;
    effects.push({
      kind: 'dust', x: f.x + side * (2 + (i % 5)), y: f.y - 1.5, z: f.z - (i % 9),
      vx: side * (4 + (i % 6) * 1.6), vy: 1.5 + (i % 4), vz: -6 - (i % 7) * 2,
      life: 1.15, maxLife: 1.15, size: 3.4,
    });
  }
}

function stepEffects(dt) {
  for (const e of effects) {
    e.life -= dt;
    if (e.kind === 'shock') continue;
    e.x += (e.vx || 0) * dt; e.y += (e.vy || 0) * dt; e.z += (e.vz || 0) * dt;
    if (e.kind === 'spark') e.vy -= 9 * dt;
    else { e.vx *= 0.96; e.vy = Math.max(0.4, e.vy * 0.97); }
  }
  effects = effects.filter((e) => e.life > 0);
}

if (shotName) {
  const staged = stageShot(shotName);
  flight = staged.flight;
  view = staged.view;
  screen = staged.screen;
}

function startSortie(index) {
  selected = index;
  effects = [];
  callout = null;
  flight = newFlight(structuredClone(MISSIONS[index]));
  screen = 'play';
  status.textContent = `${MISSIONS[index].name}. ${MISSIONS[index].brief}`;
  sound.ensureStarted();
}

function handleEvents(events) {
  for (const event of events) {
    if (event === 'ring') {
      sound.ringChime();
      sound.objectiveClick();
      const ring = flight.mission.rings[flight.ringsDone - 1];
      const gained = 500 + (ring ? ring.centreBonus : 0);
      if (ring) spawnRingBurst(ring);
      callout = {
        text: `+${gained}`,
        sub: ring && ring.centreBonus > 180 ? 'DEAD CENTRE!' : `Ring ${flight.ringsDone}/${flight.mission.rings.length} threaded`,
        until: flight.time + 1.6, colour: '#ffd27a',
      };
      flight.message = `Ring ${flight.ringsDone}/${flight.mission.rings.length} threaded +${gained}`;
      flight.messageUntil = flight.time + 2.6;
      status.textContent = flight.message;
    } else if (event === 'landed') {
      sound.landingThump();
      spawnTouchdownDust(flight);
      callout = { text: 'LANDED', sub: 'Runway 09 — roll out and stop', until: flight.time + 2.2, colour: '#8fe388' };
      flight.message = 'Touchdown on runway 09. Roll out and stop.';
      flight.messageUntil = flight.time + 3.5;
    } else if (event === 'complete') {
      sound.fanfare();
      screen = 'end';
      status.textContent = `Sortie complete, ${flight.score} points.`;
    } else if (event === 'crash') {
      sound.crashNoise();
      screen = 'end';
      status.textContent = 'Aircraft down. Press Enter to fly again.';
    } else if (event === 'fuel-empty') {
      flight.message = 'Fuel empty — glide her home.';
      flight.messageUntil = flight.time + 4;
    }
  }
}

function update(dt) {
  if (shotName) return; // staged screenshot: hold the frame still
  titleOrbit += dt;
  if (input.consume('m')) sound.toggleMute();
  if (screen === 'title') {
    // Slow orbit over the field behind the mission board.
    flight.x = Math.sin(titleOrbit * 0.05) * 900;
    flight.z = Math.cos(titleOrbit * 0.05) * 900 - 200;
    flight.y = 330;
    flight.heading = titleOrbit * 0.05 + Math.PI / 2 + 0.5;
    flight.roll = 0.28; flight.pitch = 0.01; flight.speed = 64;
    for (let i = 0; i < 3; i++) if (input.consume(String(i + 1))) selected = i;
    if (input.consume('enter') || input.consume('click')) startSortie(selected);
    input.clearPressed();
    return;
  }
  if (screen === 'end') {
    if (input.consume('enter') || input.consume('r')) startSortie(selected);
    else if (input.consume('escape')) { screen = 'title'; flight = newFlight(structuredClone(MISSIONS[selected])); }
    input.clearPressed();
    return;
  }
  if (input.consume('p') || input.consume('escape')) {
    screen = screen === 'pause' ? 'play' : 'pause';
  }
  if (input.consume('c')) view = view === 'chase' ? 'cockpit' : 'chase';
  if (input.consume('r')) { startSortie(selected); return; }
  input.clearPressed();
  if (screen !== 'play') return;
  sound.ensureStarted();
  // Fixed substeps keep the flight model stable at any refresh rate.
  const steps = Math.max(1, Math.round(dt / (1 / 120)));
  const sub = dt / steps;
  for (let i = 0; i < steps; i++) handleEvents(stepFlight(flight, input.intent(), sub));
  stepEffects(dt);
  if (flight.speed < 32 && flight.state === 'flying' && flight.time - stallHornAt > 0.9) {
    stallHornAt = flight.time;
    sound.stallHorn();
  }
  sound.update(flight, screen === 'play');
}

function draw(now) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cam = makeCamera(flight, screen === 'title' ? 'chase' : view, width, height);
  const time = shotName ? 12.5 : now / 1000;
  drawSky(ctx, cam, time);
  drawTerrain(ctx, cam);
  drawRunway(ctx, cam, time);
  drawTrees(ctx, cam);
  drawRings(ctx, cam, flight, time);
  drawClouds(ctx, cam, time);
  drawBirds(ctx, cam, time);
  drawEffects(ctx, cam, effects);
  drawAircraft(ctx, cam, flight, screen === 'title' ? 'chase' : view, time);
  if (screen === 'play') drawSpeedStreaks(ctx, cam, flight, time);
  if (screen === 'title') {
    drawTitleScreen(ctx, cam, MISSIONS, selected);
    return;
  }
  drawFlightReadouts(ctx, cam, flight);
  if (screen !== 'end') drawObjectiveMarker(ctx, cam, flight);
  drawWarnings(ctx, cam, flight);
  if (callout && flight.time < callout.until) drawCallout(ctx, cam, callout, flight.time);
  if (screen !== 'end') drawMinimap(ctx, cam, flight);
  drawInstrumentPanel(ctx, cam, flight, view);
  if (screen === 'pause') {
    ctx.fillStyle = 'rgba(6,14,22,0.45)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('PAUSED', width / 2, height * 0.42);
    ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('P resume · C camera · R restart · M sound', width / 2, height * 0.42 + 42);
  }
  if (screen === 'end') drawEndScreen(ctx, cam, flight);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
