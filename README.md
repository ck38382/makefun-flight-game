# Skyline Courier — Dawn Patrol

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/ck38382/makefun-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/ck38382/makefun-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

A complete flight game in plain static files: fly a courier plane over a dawn
river valley, thread glowing rings, manage throttle, fuel and hull, and bring
her home to runway 09. Three sorties with different goals — a ring run, a low
canyon run in gusting crosswind with tight fuel, and a dawn landing sortie.
Chase and cockpit cameras, a lit instrument panel (airspeed, attitude,
altimeter, fuel, hull), altitude/speed/heading HUD with compass tape, stall and
terrain warnings, synthesised engine and wind audio, no libraries, no network.

Controls: mouse or ←/→ bank, ↑/↓ pitch, W/S throttle, C camera, P pause,
R restart, M sound. Press 1–3 on the title board to pick a sortie, Enter to fly.

Play locally with `node serve.ts`, then open the printed localhost address.
Hand in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

Source layout: `game/src/world.js` (terrain, missions, flight model),
`render.js` (projected valley, runway, rings, aircraft), `hud.js`
(instruments, compass, valley map, screens), `input.js`, `audio.js`,
`shots.js` (deterministic screenshot scenes), `main.js` (loop and flow).

Built for make.fun — join via https://make.fun/r/zbx5kpnn
