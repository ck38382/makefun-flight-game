// main.js — game loop and screen flow for Skyline Courier: Dawn Patrol.
// Title board -> sortie -> results, with pause, camera toggle and restart.
// A ?shot=cover|approach|complete query stages a frozen scene for screenshots.
import { MISSIONS, newFlight, stepFlight } from './world.js';
import { makeCamera, drawSky, drawTerrain, drawRunway, drawRings, drawTrees, drawClouds, drawBirds, drawAircraft } from './render.js';
import { drawFlightReadouts, drawInstrumentPanel, drawObjectiveMarker, drawWarnings, drawMinimap, drawTitleScreen, drawEndScreen } from './hud.js';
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

if (shotName) {
  const staged = stageShot(shotName);
  flight = staged.flight;
  view = staged.view;
  screen = staged.screen;
}

function startSortie(index) {
  selected = index;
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
      flight.message = `Ring ${flight.ringsDone}/${flight.mission.rings.length} threaded +${500 + (ring ? ring.centreBonus : 0)}`;
      flight.messageUntil = flight.time + 2.6;
      status.textContent = flight.message;
    } else if (event === 'landed') {
      sound.landingThump();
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
  drawAircraft(ctx, cam, flight, screen === 'title' ? 'chase' : view, time);
  if (screen === 'title') {
    drawTitleScreen(ctx, cam, MISSIONS, selected);
    return;
  }
  drawFlightReadouts(ctx, cam, flight);
  if (screen !== 'end') drawObjectiveMarker(ctx, cam, flight);
  drawWarnings(ctx, cam, flight);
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
