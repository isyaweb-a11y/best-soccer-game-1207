# Volcano Cup — Best Soccer Game

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/isyaweb-a11y/best-soccer-game-1207/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/isyaweb-a11y/best-soccer-game-1207/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

**Volcano Cup** is a complete two-minute soccer final between two original
sides — the **Ember Strikers** (red) and the **Tide Rovers** (blue) — played
under a volcano, in a desktop browser, from static files, with no network
request. Entered in the [make.fun best soccer game bounty](https://make.fun/c/best-soccer-game-20261207-1600).

## How to play

Serve the game and open it in desktop Chrome:

```
node serve.ts
# → http://localhost:8080
```

Or open `game/index.html` from any static HTTP server. No build step, no
dependencies.

| Key | Action |
| --- | --- |
| WASD / Arrow keys | Move your player |
| Space (hold) | Charge and release a shot — the longer you hold, the harder it flies |
| Z | Pass to the best-placed teammate |
| X | Tackle when defending |
| Shift | Sprint (drains stamina, which recovers when you stop) |
| Q | Switch to another player |
| Click on the pitch | Aim a shot at that spot (or click near a teammate to switch to them) |
| P | Pause · M | Mute · R | Rematch at full time |

## What is in the game

- **A complete match:** kick-off, throw-ins, corners and goal kicks, a
  scoreboard and a clock counting down from 02:00, and a full-time whistle
  with the result, shots and possession.
- **Two teams of five:** four outfielders and a goalkeeper each, in readable
  kits with shirt numbers. Your controlled player wears a gold ring.
- **Depth that rewards shaping a move:** passing lanes and support runs,
  pressing opponents who tackle, a goalkeeper who tracks the ball and dives
  at shots on target, and stamina that makes sprinting a choice, not a
  default.
- **Feel and polish:** shots rise and dip, the ball spins so it reads at
  speed, the crowd jumps and the volcano erupts in confetti when the ball
  crosses the line, and every kick, whistle and cheer is synthesised live
  with WebAudio — no audio files.
- **A demo mode:** open `game/index.html?auto=1` and both teams play
  themselves, so you can watch a full match hands-free.

## Layout

```
main.ts                 the entry program: copies game/ + screenshots/ to
                        /output and writes dossier.json
vendor/makefun-game.ts  the kit's dossier library, unchanged
game/index.html         the page
game/src/config.js      pitch geometry, teams and tuning
game/src/input.js       keyboard and mouse
game/src/audio.js       synthesised sound effects
game/src/physics.js     the ball, the players and the tackles
game/src/ai.js          teammates, opponents and goalkeepers
game/src/match.js       kick-off, goals, restarts, the clock, full time
game/src/render.js      the pitch, the crowd, the players, the HUD
game/src/main.js        the game loop and the wiring
screenshots/            four renders of the game itself
```

Everything in the game — the teams, the kits, the volcano, the sounds — is
original, made for this entry. No licensed names, characters, art or music.

## License

MIT — see [LICENSE](LICENSE).
