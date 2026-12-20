# aurora-medevac-flight

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/naufalumer/aurora-medevac-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/naufalumer/aurora-medevac-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Aurora Medevac** is a 3D polar rescue flight game. You fly the twin-prop
*Sable-2* for the Port Sable Rescue Wing over the Shattered Coast: thread
glowing supply rings, parachute medicine crates to stranded camps, fight
gusting crosswinds through Skerry Canyon, and land on the ice runway by
its edge lights under the aurora.

Three sorties — First Light Supply (dawn), Canyon Crosswind (day, gusts),
Aurora Medevac (night, low fuel) — each a chain of ring, cargo-drop and
judged-landing objectives scored with combo multipliers, drop accuracy,
touchdown quality, time and hull bonuses, and an S/A/B/C grade.

The flight model rewards throttle and turn discipline: bank to turn,
trade speed for climb, watch the stall, the fuel gauge and the wind.
Chase, cockpit and tower cameras; compass, speed and altitude tapes,
artificial horizon, objective arrow and a coast chart on the HUD;
synthesised twin-engine, wind and chime audio with no audio files.
Everything runs offline from static files — three.js is vendored under
`game/vendor/`, and the terrain, village, aurora and aircraft are all
procedural.

Controls: W/S pitch, A/D bank, Q/E rudder, Shift/Ctrl throttle,
Space drops the crate, C cycles camera, P pauses, R restarts, M mutes.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Hand-in (writes the judged dossier):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=bye4mn13&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
