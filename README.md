[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/nunfixx/kart-racer-20261223/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/nunfixx/kart-racer-20261223/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

# Turbo Tide Karts

A complete kart racer that runs offline in a desktop browser — no build
step, no assets, no network. Eight karts on a starting grid under the
gantry, three laps, item boxes, drift mini-turbos, and a finish line
someone has to cross first. Everything you see and hear is procedural:
the pseudo-3D track, the karts, the palms and grandstands, even the
engine putter.

## The race

- **Two circuits.** *Sunset Boardwalk* — a golden-hour coastal loop past
  the ferris wheel, palm trees and beach grandstands. *Neon Harbour* —
  the same karting under dockside cranes, neon signs and a moonlit sea.
  Press `1` or `2` on the title screen.
- **Seven AI rivals** (Pip, Momo, Dex, Luna, Bruno, Kiki, Orca) who take
  racing lines, dodge oil, grab items and use them on you. Gentle
  rubber-banding keeps the pack honest.
- **Items** from the floating `?` boxes: **Turbo** boost, **Bubble**
  shield, **Oil Slick** dropped behind you, and a homing **Seeker** that
  hunts the kart ahead. Leaders roll defensive toys; the back of the pack
  rolls speed.
- **Drift mini-turbo.** Hold drift through a corner to bank charge —
  white sparks, then blue, then orange — and release for a boost.
- **Full race furniture:** countdown lights, position tracker (1st–8th),
  lap counter, race clock and best lap, live minimap with every kart,
  speedometer, item slot, final-lap banner, and a results table with
  gaps.

## Controls

| Key | Action |
| --- | --- |
| `↑` / `W` | Drive |
| `↓` / `S` | Brake |
| `←` `→` / `A` `D` | Steer |
| `SPACE` (hold) | Drift — release for mini-turbo |
| `E` | Use item |
| `1` / `2` | Pick track (title screen) |
| `ENTER` | Start / race again |
| `P` | Pause |
| `R` | Restart race |
| `T` | Back to title |
| `M` | Mute |

Off the tarmac the sand (or dockside grit) drags you down, the railings
bounce, and rival karts are solid. An oil slick or a seeker spins you
out — unless your bubble pops first.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. Node 22+ for
the hand-in program:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

## Layout

- `game/` — the playable game (plain JS modules, canvas, WebAudio)
  - `src/track.js` — the two circuits as segment rings
  - `src/race.js` — pure simulation: driving, AI, items, laps, ranking
  - `src/render.js` — pseudo-3D renderer, HUD, title/results
  - `src/audio.js`, `src/input.js`, `src/rng.js`, `src/shots.js`, `src/main.js`
- `main.ts` — packages `game/` + `screenshots/` into a dossier
- `vendor/makefun-game.ts` — make.fun dossier library (unchanged)
- `screenshots/` — the four judge screenshots, real renders of this code
- `tools/playtest.mjs` — headless rules tests (`node tools/playtest.mjs`)
