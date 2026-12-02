# Asta Circuit Rush

[![make.fun competition](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/dimasamirul1899-afk/racing-game-asta/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/dimasamirul1899-afk/racing-game-asta/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

An original top-down 2D racing game built for the [make.fun best racing game bounty](https://make.fun/c/best-racing-game-20261202-2000).

**Three laps. Four cars. One sunset circuit.** You are ASTA #7 (gold) against
three rivals — KOMET #21, BAYU #12, SENJA #33 — on a closed circuit with a
fast outer loop and a tight inner chicane where braking early wins races.

## How to play

Open `game/index.html` in desktop Chrome (or run `node serve.ts` and open
http://localhost:8080). No build step, no network requests, no assets: the
track, cars and sounds are all drawn and synthesised in code.

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Space | Handbrake drift |
| R | Back on track |
| M | Mute |
| Enter | Start / race again |

First across the line after 3 laps wins. Grass slows you down hard, so stay
on the asphalt; the chicane rewards braking early and the hairpin rewards a
handbrake flick. Lap counter, speed, race clock, best/last lap and a live
minimap stay on screen; the results table shows the full finishing order.

## Layout

- `game/index.html` — page + DOM HUD
- `game/css/style.css` — interface styling
- `game/js/config.js` — track points, car roster, physics tuning
- `game/js/track.js` — Catmull-Rom circuit geometry, lap progress
- `game/js/car.js` — arcade car physics + rival AI
- `game/js/input.js` — keyboard input
- `game/js/audio.js` — synthesised engine, skid and fanfare (Web Audio)
- `game/js/render.js` — canvas world, cars, particles, minimap
- `game/js/hud.js` — HUD and race screens
- `game/js/game.js` — loop and race state machine
- `main.ts` — hands the game in (copies `game/` + `screenshots/`, writes `dossier.json`)
- `serve.ts` — local static server for playtesting

## License

MIT — see [LICENSE](LICENSE).
