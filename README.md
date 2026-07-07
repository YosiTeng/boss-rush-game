# Doodle Doom (boss-rush-game) — Brutal Boss Fights on Notebook Paper

A free web boss-rush game in the spirit of the great run-and-gun boss fighters: 10 original doodle bosses with 2–3 phases each, tight controls, parries, supers, and a difficulty curve that does not apologize. Solo, local co-op on one keyboard, or online co-op with a friend via a room code. Original characters and hand-drawn-doodle art style — inspired by the genre, not copying anyone's IP.

## How to play

| Action | Player 1 | Player 2 (local) / Guest (online) |
|---|---|---|
| Move | A / D | ◀ / ▶ |
| Jump | W | ▲ |
| Shoot (hold) | F | K |
| Dash (i-frames!) | G | L |
| Super (when meter full) | H | ; |
| Aim up | hold W/▲ while shooting | same |

- **Dash through pink stars** to charge your super meter (they can't hurt you — they're gifts, if you're brave).
- Hitting the boss also trickles meter. **Super** = big damage + wipes every bullet on screen + brief invincibility.
- 3 hearts (2 on Expert). Grades by hits taken: 0 = **S**, ≤2 = A, ≤5 = B, else C.
- P pause · M mute · R retry on the end screens.

## The roster (each with 2–3 phases)

1. 🫠 **Blotto** — the tutorial that still kills people
2. 🫖 **Grandma Kettle** — steam rain and disappointment
3. 🧙 **Wobble Witch** — homing hexes
4. 🦈 **Sketchy the Shark** — ground waves, land shark, sorry
5. 🐉 **Crayon Dragon** — telegraphed beam columns
6. 🧽 **The Eraser** — bullet walls with one merciful gap
7. 🐙 **Inkopus** — spinning radial hell + minions
8. 🗿 **Crayon Colossus** — heavy, everything shakes
9. ✈️ **The Paper Ace** — fast flyer, sky full of spite
10. ✏️ **THE PENCIL LORD** — all of the above at once

Beat all 10 to unlock **💀 Expert** (faster bullets, meaner timers, 2 hearts) — 20 effective levels. Progress and grades save in the browser.

## Multiplayer

- **Local co-op:** two players, one keyboard, both hitboxes, shared shame.
- **Online co-op:** Host → share the 4-letter code → friend joins. Peer-to-peer WebRTC (PeerJS, same as `party-game/`): the host's browser simulates the fight; the guest streams inputs and renders host snapshots. Boss HP scales ×1.55 with two players.
- Online honesty: the guest's own movement is local (responsive), but damage is decided by the host — on a laggy connection the guest may occasionally feel a hit they thought they dodged. Fine on home internet; if it's ever down, the free PeerJS broker may be the culprit.

## Tech notes

- Pure static files, no build. Fixed-timestep 60 Hz sim, canvas doodle renderer (wobbly strokes redrawn every frame — that hand-drawn jitter is free).
- **Adding a boss** = one entry in `js/bosses.js` (stats + phases as `[attackName, params]` lists + a small draw function in `game.js`'s `BOSS_DRAW`). Attack primitives: aimed, fan, radial, rain, wave, beamV, beamH, homing, bouncer, wallgap, pink, minions.
- `bosses.js` is DOM-free on purpose — boss patterns are unit-testable headlessly (see the smoke test in the repo history).

## Deploy

Drag `boss-rush-game` onto Netlify (same drill as the other projects). Test solo instantly by opening `index.html` — solo and local co-op work from a plain file; online co-op wants HTTPS hosting.

## Money (same philosophy as party-game)

Free-to-play; audience first. Later options: cosmetic supporter pack (player skins/palettes via a Gumroad key), a donate link on the KO screen, or itch.io distribution (it accepts web games and has a tip-based audience). A hard, fair, funny boss game is also premium portfolio material.
