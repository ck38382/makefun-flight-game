// world.js — terrain shape, missions, and the flight model for Skyline Courier.
// Coordinates: x east, z north, y up, all in metres. Heading 0 faces north (+z),
// heading grows clockwise seen from above, so forward = (sin h, cos h) in the xz plane.

export const RUNWAY = { halfWidth: 26, halfLength: 520, heading: 0, elevation: 0 };
export const RING_RADIUS = 34;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

/** Deterministic hash noise in [0,1) for a lattice point; same seed, same valley. */
export function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

function valueNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = smooth(gx - ix), fz = smooth(gz - iz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
}

/** Centre line of the river that winds down the valley floor. */
export function riverCentreX(z) {
  return 620 * Math.sin(z / 1500) + 240 * Math.sin(z / 610 + 1.7);
}

/**
 * Ground height at (x, z): rolling hills rising to ridges east and west, a river
 * cut into the valley, and a graded flat apron around runway 09 so landings read fair.
 */
export function terrainHeight(x, z) {
  const ridge = Math.pow(clamp((Math.abs(x) - 1600) / 3800, 0, 1), 1.7) * 560;
  const hills = valueNoise(x, z, 900) * 118 + valueNoise(x + 4000, z - 2000, 340) * 44
    + valueNoise(x - 1500, z + 700, 130) * 13;
  let h = ridge + hills - 70;
  const riverDist = Math.abs(x - riverCentreX(z));
  if (riverDist < 150) h = lerp(-16, h, smooth(clamp(riverDist / 150, 0, 1)));
  const apron = clamp((Math.max(Math.abs(x) - 150, Math.abs(z) - 760)) / 420, 0, 1);
  return lerp(RUNWAY.elevation, h, smooth(apron));
}

/** True when (x, z) sits on the paved runway strip itself. */
export function onRunway(x, z) {
  return Math.abs(x) <= RUNWAY.halfWidth && Math.abs(z) <= RUNWAY.halfLength;
}

function ring(x, y, z) { return { x, y, z, passed: false, centreBonus: 0 }; }

/** The three sorties. Each names its own goal so a run is a decision, not a lap. */
export const MISSIONS = [
  {
    id: 'ring-run', name: '1 · Ring Run', brief: 'Thread 8 courier rings over the valley, then come home.',
    fuel: 100, parSeconds: 210, wind: 0, landAtEnd: false,
    rings: [
      ring(0, 190, 1500), ring(420, 230, 2600), ring(980, 300, 3600), ring(700, 210, 4800),
      ring(-80, 260, 5700), ring(-760, 320, 4700), ring(-980, 240, 3300), ring(-420, 200, 1900),
    ],
  },
  {
    id: 'canyon-courier', name: '2 · Canyon Courier', brief: 'Low rings along the river in a gusting crosswind. Fuel is tight.',
    fuel: 62, parSeconds: 240, wind: 5.5, landAtEnd: false,
    rings: [
      ring(160, 120, 1300), ring(560, 95, 2300), ring(300, 80, 3400), ring(-260, 90, 4300),
      ring(-720, 130, 5400), ring(-380, 105, 6500), ring(240, 90, 7300), ring(760, 150, 6400),
      ring(880, 190, 5000), ring(430, 160, 3600),
    ],
  },
  {
    id: 'dawn-landing', name: '3 · Dawn Landing', brief: 'Six rings at first light, then land on runway 09 and stop.',
    fuel: 78, parSeconds: 260, wind: 2.5, landAtEnd: true,
    rings: [
      ring(0, 210, 1600), ring(640, 280, 2800), ring(1120, 340, 4200),
      ring(420, 260, 5600), ring(-520, 300, 5200), ring(-640, 230, 3500),
    ],
  },
];

/** Fresh aircraft state on final approach south of the field, ready to fly. */
export function newFlight(mission) {
  return {
    mission, x: 0, y: 240, z: -1500, heading: 0, pitch: 0.02, roll: 0,
    speed: 62, throttle: 0.62, verticalSpeed: 0, fuel: mission.fuel, damage: 0,
    score: 0, ringsDone: 0, time: 0, state: 'flying', message: '', messageUntil: 0,
    landed: false, gustPhase: Math.random() * 10,
  };
}

const GRAVITY = 9.81;
const STALL_SPEED = 30;

/**
 * Advance the flight model one step. `input` carries roll/pitch intent in [-1, 1]
 * and throttleDelta; returns event names ('ring', 'crash', 'landed', 'complete',
 * 'stall', 'fuel-empty') the caller turns into sound and banners.
 */
export function stepFlight(f, input, dt) {
  const events = [];
  if (f.state !== 'flying') return events;
  f.time += dt;

  f.throttle = clamp(f.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const burning = f.fuel > 0;
  if (burning) f.fuel = Math.max(0, f.fuel - dt * (0.16 + f.throttle * 0.62));
  else if (!f.fuelWarned) { f.fuelWarned = true; events.push('fuel-empty'); }

  // Roll answers at every speed; a stalled wing answers slowly and drops the nose.
  const authority = clamp((f.speed - 18) / 40, 0.25, 1);
  const targetRoll = input.roll * 1.05;
  f.roll += clamp(targetRoll - f.roll, -2.4 * dt * authority, 2.4 * dt * authority);
  f.pitch += clamp(input.pitch * 0.5 * authority - f.pitch * 0.35, -0.9 * dt, 0.9 * dt);
  if (f.speed < STALL_SPEED) { f.pitch -= dt * 0.55; events.push('stall'); }
  f.pitch = clamp(f.pitch, -0.62, 0.55);

  // Coordinated turn: bank is what turns the aircraft, throttle discipline keeps speed.
  const turnRate = (GRAVITY * Math.tan(clamp(f.roll, -1.1, 1.1))) / Math.max(24, f.speed);
  f.heading += turnRate * dt;

  const thrust = burning ? f.throttle * 26 : 0;
  const drag = 0.0038 * f.speed * f.speed + Math.abs(f.roll) * 2.2;
  // Airborne the wing keeps a floor under speed; rolling on the strip it can stop.
  f.speed = clamp(f.speed + (thrust - drag - GRAVITY * Math.sin(f.pitch)) * dt, f.landed ? 0 : 12, 118);
  f.verticalSpeed = Math.sin(f.pitch) * f.speed;

  // Gusting crosswind with a slower veer, so canyon flying needs rudder discipline.
  const gust = f.mission.wind * (Math.sin(f.time * 0.35 + f.gustPhase)
    + 0.45 * Math.sin(f.time * 1.13 + f.gustPhase * 2.7));
  const windX = gust;
  const windZ = f.mission.wind * 0.3 * Math.cos(f.time * 0.21 + f.gustPhase);
  f.x += (Math.sin(f.heading) * Math.cos(f.pitch) * f.speed + windX) * dt;
  f.z += (Math.cos(f.heading) * Math.cos(f.pitch) * f.speed + windZ) * dt;
  // Overspeed in a dive stresses the airframe; the hull gauge tells the story.
  if (f.speed > 104) f.damage = Math.min(100, f.damage + dt * (f.speed - 104) * 0.55);
  f.y += f.verticalSpeed * dt;
  // A stalled wing stops flying: sink grows as speed falls below the stall.
  if (f.speed < STALL_SPEED) f.y -= dt * (STALL_SPEED - f.speed) * 0.42;
  f.y = Math.min(f.y, 1400);

  // Ring gate: crossing the ring's plane inside its radius scores, centre pays more.
  const next = f.mission.rings[f.ringsDone];
  if (next && !next.passed) {
    const dx = f.x - next.x, dy = f.y - next.y, dz = f.z - next.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < RING_RADIUS) {
      next.passed = true;
      next.centreBonus = Math.round(250 * (1 - dist / RING_RADIUS));
      f.ringsDone += 1;
      f.score += 500 + next.centreBonus;
      events.push('ring');
      if (f.ringsDone >= f.mission.rings.length && !f.mission.landAtEnd) finishSortie(f, events);
    }
  }

  // Ground contact: on the strip, aligned, slow sink = landing; anything else hurts.
  const ground = terrainHeight(f.x, f.z);
  if (f.y <= ground + 2.2) {
    const aligned = Math.abs(Math.sin(f.heading)) < 0.35;
    const gentle = f.verticalSpeed > -6.5 && Math.abs(f.roll) < 0.3;
    if (onRunway(f.x, f.z) && aligned && gentle && f.speed < 78) {
      f.y = ground + 2.2; f.pitch = 0; f.roll *= 0.8;
      f.speed = Math.max(0, f.speed - dt * 14);
      f.verticalSpeed = 0;
      if (!f.landed) { f.landed = true; events.push('landed'); }
      if (f.speed < 4) {
        if (f.mission.landAtEnd && f.ringsDone >= f.mission.rings.length) finishSortie(f, events);
        else if (f.state === 'flying') { f.fuel = f.mission.fuel; f.damage = Math.max(0, f.damage - 35); f.message = 'Refuelled and patched. Throttle up to fly again.'; f.messageUntil = f.time + 4; f.landed = false; f.y = ground + 3; }
      }
    } else if (f.verticalSpeed > -3.2 && f.speed < 46 && Math.abs(f.roll) < 0.35 && ground < 40) {
      // A rough field landing: survivable, expensive, and it ends the sortie.
      f.damage = Math.min(100, f.damage + 45);
      f.state = 'crashed'; events.push('crash');
    } else {
      f.damage = 100; f.state = 'crashed'; events.push('crash');
    }
  }
  if (f.damage >= 100 && f.state === 'flying') { f.state = 'crashed'; events.push('crash'); }
  return events;
}

function finishSortie(f, events) {
  const timeBonus = Math.max(0, Math.round((f.mission.parSeconds - f.time) * 6));
  const fuelBonus = Math.round(f.fuel * 9);
  const hullBonus = Math.round((100 - f.damage) * 4);
  f.score += timeBonus + fuelBonus + hullBonus;
  f.bonuses = { timeBonus, fuelBonus, hullBonus };
  f.state = 'complete';
  events.push('complete');
}

/** Compass heading in degrees, 000–359, for the HUD and the tape. */
export function headingDegrees(f) {
  return ((Math.round(f.heading * 180 / Math.PI) % 360) + 360) % 360;
}

/** Where the pilot should look next: the live ring, or the runway threshold. */
export function currentObjective(f) {
  const next = f.mission.rings[f.ringsDone];
  if (next) return { x: next.x, y: next.y, z: next.z, label: `Ring ${f.ringsDone + 1}/${f.mission.rings.length}` };
  return { x: 0, y: 30, z: -RUNWAY.halfLength, label: 'Land on runway 09' };
}
