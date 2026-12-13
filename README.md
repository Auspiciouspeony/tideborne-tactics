# ◈ Tideborne — Siege of the Drowned Crown

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Auspiciouspeony/tideborne-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Auspiciouspeony/tideborne-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

An isometric turn-based tactics game on the tide-isles of Vesskar. The
Drowned King has raised his court from the sea floor; six tidewardens hold
the causeways. **Flank** his host, seize the **high ground**, hide in the
**mangroves**, and never end a turn in a whirlpool.

![Cover](screenshots/1-cover.jpg)

## What's in the game

- **4-map campaign** with four different objectives — rout, seize the beacon,
  hold the reef gate against tide-borne reinforcements, and slay the Drowned
  King on his crown dais. Three stars per map (win · beat par · nobody
  falls), heroes level up between maps, progress saved in `localStorage`.
- **6 hero classes, 6 enemy classes** (incl. a boss with a tidal-wave
  knockback), each with a distinct silhouette and a signature ability on
  cooldown: Maelstrom, Chain Lightning that arcs foe-to-foe, Arrow Rain,
  Mending Tide, Shield Slam (stun), Vanishing Strike (blink + guaranteed
  crit) — and the enemy hexer's burning bolt and dark mend.
- **Real tactics math, shown before you commit**: a damage-forecast panel
  with hit %, damage, crit, the enemy counter, and *why* — flanking
  (+12 hit / +2 damage / +15 crit), high ground, mangrove & reef cover,
  exposed shallows, stunned targets. Misses explain themselves in the log.
- **Elevation that matters**: extruded isometric tiles, dune crests, stone
  bridges, beacon spires (bows gain +1 range from a spire), tide shrines
  that heal, whirlpools that bite.
- **Enemy AI** that scores every reachable tile × action — kills, expected
  damage, healing, cover, high ground, and not standing in front of your
  whole team. The same planner drives the headless playtest bot.
- **Feel**: animated movement along the chosen path, lunges, projectiles,
  chain-lightning arcs, particles, floating damage, screen shake on crits,
  a threat-range overlay (T), undo-move, tonics, turn-order strip, battle
  log, full keyboard play (arrows/Enter/Tab/1–4/E/H), and a generated
  WebAudio soundscape — sea swell, gulls' worth of UI chirps, no audio files.
- **Original everything**: world, names, art (hand-drawn canvas vectors),
  and sound (synthesised). No libraries, no network requests, no build step.

## Run it

```sh
node serve.ts            # http://localhost:8080
```

Any static file server pointed at `game/` works too — `game/index.html`
plays offline in desktop Chrome.

## Layout

| Path | What |
|---|---|
| `game/index.html`, `game/style.css` | Page shell + HUD |
| `game/src/data.js` | Terrain, classes, maps (all content tables) |
| `game/src/engine.js` | Pure rules: pathfinding, forecast, combat, abilities, AI |
| `game/src/render.js` | Isometric canvas renderer + effects |
| `game/src/main.js` | Input, animation, campaign flow, screenshot staging |
| `game/src/audio.js` | WebAudio synth (sea pad + effects) |
| `main.ts`, `vendor/makefun-game.ts` | make.fun entry program + dossier builder |
| `screenshots/` | Real renders (`?shot=cover/ability/campaign/victory`) |

The engine is DOM-free, so the whole campaign is playtested headlessly:
a bot playing both sides with the in-game AI wins map 1 in 56/60 games
(avg 8.3 turns), the beacon 60/60, the reef gate 60/60, and the throne
52/60 at campaign levels — a fair curve for a human with the forecast
panel, threat overlay and undo.

MIT licensed. Built for the make.fun "best turn-based tactics game" bounty.
