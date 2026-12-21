// shots.js — deterministic screenshot scenes behind ?shot=cover|approach|complete.
// Each stages the real flight state (position, bank, score, rings) and lets the
// normal renderer draw it, so the frames are honest renders of the game itself.
import { MISSIONS, newFlight } from './world.js';

/**
 * Build the staged flight for a shot name; returns { flight, view, screen }.
 * cover: chase view banking toward the live gold ring over the river valley,
 *        runway and tower behind-left, instruments lit.
 * approach: cockpit view on final for runway 09, edge lights and hangars ahead.
 * complete: dusk-lit results card over the valley after a finished sortie.
 */
export function stageShot(name) {
  if (name === 'approach') {
    const mission = structuredClone(MISSIONS[2]);
    mission.rings.forEach((r) => { r.passed = true; });
    const f = newFlight(mission);
    Object.assign(f, {
      x: 6, y: 96, z: -1180, heading: 0.012, pitch: -0.055, roll: 0.03,
      speed: 47, throttle: 0.34, verticalSpeed: -2.6, fuel: 41, damage: 6,
      score: 3850, ringsDone: 6, time: 168,
    });
    return { flight: f, view: 'cockpit', screen: 'play' };
  }
  if (name === 'complete') {
    const mission = structuredClone(MISSIONS[0]);
    mission.rings.forEach((r) => { r.passed = true; });
    const f = newFlight(mission);
    Object.assign(f, {
      x: -420, y: 310, z: 2400, heading: 2.65, pitch: 0.03, roll: -0.22,
      speed: 66, throttle: 0.58, verticalSpeed: 2, fuel: 47, damage: 0,
      score: 5620, ringsDone: 8, time: 176, state: 'complete',
      bonuses: { timeBonus: 204, fuelBonus: 423, hullBonus: 400 },
    });
    return { flight: f, view: 'chase', screen: 'end' };
  }
  // Default and 'cover': banking toward the live gold ring over the river valley,
  // farmland and ridges below — aircraft, ring, terrain and HUD in one frame.
  const mission = structuredClone(MISSIONS[0]);
  mission.rings[0].passed = true;
  const f = newFlight(mission);
  Object.assign(f, {
    x: 302, y: 226, z: 2060, heading: 0.21, pitch: 0.045, roll: 0.19,
    speed: 69, throttle: 0.76, verticalSpeed: 3.1, fuel: 84, damage: 0,
    score: 720, ringsDone: 1, time: 52,
    message: 'Ring 1/8 threaded +720 — next ring ahead', messageUntil: 55,
  });
  return { flight: f, view: 'chase', screen: 'play' };
}
