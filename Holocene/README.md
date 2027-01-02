# Holocene

**What it is.** A pixel-art world simulation sandbox: terrain, climate, wildlife, people, peoples, countries and
technology from the Stone Age to the distant future, with god-like tools. It runs as an Android app and as a standalone
desktop app.
**Read it when** you build, test or change the game. **Not here:** AetherDesk and AetherDLL, which share no code with it.

## Layout

| Path | Contents |
|---|---|
| `index.html`, `style.css`, `fonts/`, `icon.png` | The page both apps show |
| `src/core.js` | Seeded random numbers, every setting (`SCHEMA`), calendar, name generation |
| `src/world.js` | Terrain generation, biomes, rivers, climate per tile |
| `src/people.js`, `src/settle.js` | Individuals, ancestry, age cohorts, settlements, migration |
| `src/ecology.js`, `src/tech.js` | Animal herds; eras, discoveries, governments, customs |
| `src/nation.js`, `src/war.js` | Countries, names and flags, politics, movements; diplomacy and wars |
| `src/events.js`, `src/powers.js` | Weather, disasters, epidemics; the player's tools and undo |
| `src/sim.js` | The clock (`advance`), world statistics, save and load |
| `src/sprites.js`, `src/render.js` | Drawn pixel art, flags, the map view |
| `src/threads.js`, `src/worker.js` | The world on its own thread at fast speeds, and the page's copy of it |
| `src/nature.js` | Herds, plants and soil on further threads beneath that one |
| `src/tree.js` | The world family tree: layout, drawing and input |
| `src/ui.js`, `src/main.js` | Panels and screens; input, frame loop, storage |
| `android/`, `desktop/` | The two app shells; each copies the page above at build time |
| `tests/` | Headless simulation tests |

## Rules the code relies on

- The scripts are classic scripts that share one scope and load in the order listed in `index.html`. `W` is the live
  world and holds only plain data, so a save is a serialisation of it. `C` is the active configuration.
- Only `rnd()` may decide what happens in the world; visuals use `hash()`. The same seed therefore repeats a history,
  except at 5 years a second and faster with `threads` on, where the moment nature's answers arrive depends on the machine.
- Code on the page that changes the world calls `bringHome()` first, because at fast speeds the world runs elsewhere.
- A bounded number of people are individual records. Everyone else lives in age and sex cohorts per settlement, which
  is what lets a world hold millions. `promote()` turns a cohort member into a record with an ancestor and a generation
  gap, so each recorded person leads back to a founder.
- Land, buildings and people are drawn at separate scales (`BS`, `HS` and their kin), so a town stays small against
  the land. Building positions in a settlement are stored in building pixels.
- `claimLand()` derives each country's territory from the tiles its towns work. It is never saved.
- `advance()` stops at the frame's time budget. A busy world runs slower instead of dropping frames.
- A new rule belongs in `SCHEMA`; the Rules screen builds its controls from there.

## Build and check

| Task | Command (from `Holocene/`) |
|---|---|
| Play from a checkout | open `index.html`, or `cd desktop && npm install && npm start` |
| Test the simulation | `node --test tests/sim.test.mjs` |
| Windows app (one portable file) | `cd desktop && npm install && npm run win` |
| Linux app | `cd desktop && npm install && npm run linux` |
| Android app | `cd android && gradle assembleRelease` (JDK 17 or newer, Android SDK 35) |

Android installs an update only when it is signed with the same key as the installed copy. Set `HOLOCENE_KEYSTORE` and
`HOLOCENE_KEYSTORE_PASSWORD` to sign with the release key (alias `holocene`); without them the build uses the machine's
debug key. Keystores and built apps are never committed.

## Related

- [Repository guide](../AGENTS.md)
- [Documentation index](../docs/INDEX.md)
