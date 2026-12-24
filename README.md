# Set Piece

> A tabletop football manager, on screen. Read the position like chess, roll it like dice.

A single-player football manager that shows its work. The name is the idea: a set piece is a prepared position you read and decide, and the game is made of them.

Take a small club up a fictional four-tier pyramid. Your squad and tactics create the chances, and you decide the big moments, chess-style, from a paused snapshot. Nothing happens that the game cannot explain: every roll is decided before you see it, every miss says why, and a goal comes with the odds it was priced at.

It runs in the browser, has no server and no accounts, and your career is a file you own.

## Why it is different

Most football games hide why a result happened, so a fair defeat and a rigged one feel the same. This one is built on five rules, and the first three are enforced by automated tests.

1. **One rulebook, no hidden hands.** Both teams run on the same engine. Nothing reads the scoreline, or which team is yours, when it prices a chance.
2. **Dice are committed before you act.** The engine rolls everything a moment needs, hashes it, and only then shows you the moment. Your choice cannot change a roll.
3. **Every outcome explains itself.** A missed chance says, in a few plain words, what the odds were, what was rolled, and what worked against you.
4. **Players are worth more in your hands as they grow.** Better attributes mean you see more, read earlier and get more room. A bad moment always has a reason on screen.
5. **Thinking beats twitching.** The deciding skill is reading the game. A timing tap exists on shots and penalties, and you can switch it off.

## What is in the game

- **A career, not a season.** Four tiers of 16 clubs, 30 matches each, promotion and relegation, and a board that sets objectives and can sack you (you can turn that off).
- **Key moments you play.** Attacking: finish, final ball, take-on and penalty. Defending: stop the run, save, and penalty against. Hidden information (where the defender is leaning, where the keeper will go) is revealed or not depending on your players' vision and composure.
- **In-match changes.** Up to three substitutions from a bench of seven, plus mentality and pressing changes, from a panel that shows the exact effect on your ratings.
- **Squad management.** Formations, your starting XI, training focus and intensity, fatigue, form, morale, injuries, and contracts with wage demands.
- **A club to run.** Income, wages, facilities (training, youth, stadium, medical), a wage budget the board sets, and cash that can run out.
- **A youth academy.** Prospects arrive each off-season with a scouted potential range that narrows the longer you keep them.
- **Transfers.** Windows, asking prices on one fair scale for the whole game, bids with negotiation hints, free agents, and selling.
- **An off-season checklist.** Contracts, squad shape, wage bill, cash and academy, with warnings about the squad you will actually start the year with.
- **Your career is a file.** Download a backup, restore it in any browser. See [Your data](#your-data).

Keyboard first: **Space** is the one action key (play, continue, skip), **1 to 4** pick options, **P** plays and **Q** quick-plays the week, **S** opens substitutions in a match, and **?** lists everything.

## Run it

You need [Bun](https://bun.sh).

```sh
bun install
bun run dev          # the game, with hot reload
bun test             # the full test suite
bun run typecheck
bun run build        # static files in packages/app/dist
bun run preview      # serve the built files locally
```

## How the match engine works

The pitch is four bands (own third, middle, final third, box) by five channels (wing, half-space, centre, half-space, wing). Possession moves one band at a time. Each step is a contest between one team's attacking rating and the other's defending rating in that band, turned into a probability with a sigmoid. When the ball reaches the box, the engine rolls everything about the chance up front: the channel, the shooter, how good the chance is (its xG), and whether it goes in once the finisher meets the keeper.

Key moments take over one of those chances. You pick an option, and the option's odds are the engine's own odds for that chance, adjusted by what you can read and how comfortable the player is. Averaged over everything the opponent might do, a random pick gives exactly what the engine would have given on its own. Reading the play and choosing well gives a small, bounded edge.

The engine is pure and seeded. There is no `Math.random` anywhere in it, no clock, and no DOM, so a match replays identically from its seed.

## How we know it is fair

The `harness` package runs the engine thousands of times and checks it against real football.

```sh
bun run sim --seasons 150     # 36,000 matches against real-football targets
bun run neutrality 1500       # random play must equal the engine's autoplay
bun run seasonplay 100        # whole seasons: autoplay, random and a greedy player
bun run careers               # many careers from the bottom tier: sackings, promotions, money
```

The calibration gate currently reads:

| Measure | Engine | Target |
| --- | --- | --- |
| Goals per match | 2.71 | 2.5 to 2.9 |
| Home win | 45.0% | 41 to 50% |
| Draw | 23.2% | 22 to 29% |
| Away win | 31.9% | 24 to 33% |
| 0-0 | 6.9% | 5 to 9% |
| Shots per match | 25.2 | 20 to 28 |
| Goals per shot | 0.11 | 0.09 to 0.13 |

Over a season, a player who picks key-moment options at random lands within noise of autoplay, and a player who always takes the best-looking option gains about 5 points out of roughly 40. That edge is the skill the game is meant to reward, and it is kept small on purpose.

The match engine has a golden hash in `packages/engine/test/fairness.test.ts`. If it changes, the change was deliberate.

## Self-hosting

The game is a static website. There is no server code, no database and no accounts, so host the files anywhere.

**Docker:**

```sh
docker compose up --build        # then open http://localhost:8080
# or
docker build -t set-piece . && docker run -p 8080:80 set-piece
```

**Any static host** (nginx, Caddy, Netlify, GitHub Pages, an S3 bucket): run `bun run build` and upload `packages/app/dist`. Asset paths are relative, so it works at a domain root or in a sub-folder.

## Your data

Careers are saved in the player's own browser (localStorage) and nowhere else. The host never sees or stores a save, and the shipped nginx config sets a Content-Security-Policy that stops the page from sending data anywhere. There is nothing to back up, migrate or delete on the server, and nothing to disclose.

Players keep their own backups. **Settings, then "Download a backup file"** writes a save file, and **"Restore from a backup file"** (or "Already have a career?" on the start screen) reads one, in any browser or on any computer. The game reminds players to download a backup at the end of each season, and warns them if the browser cannot save.

Save files are versioned, and old saves are tested forever against frozen real saves from earlier versions. If you change anything that gets saved, read [`docs/SAVE-FORMAT.md`](docs/SAVE-FORMAT.md) first.

## Project layout

| Path | What it is |
| --- | --- |
| `packages/engine` | The whole game as pure, seeded TypeScript: match model, key moments, season, career, transfers, saves. |
| `packages/app` | The React 19 and Mantine 9 interface, built with Vite. |
| `packages/harness` | The simulations above, which check the engine. |
| `deploy/`, `Dockerfile` | Static hosting for self-hosters. |
| `docs/` | The save format contract. |

The design behind all of this is in [`Football management game design doc.md`](Football%20management%20game%20design%20doc.md).

## Contributing

Run `bun test` and `bun run typecheck` before you send anything. A few rules that keep the game honest:

- Keep the engine pure. No `Math.random`, no `Date`, no DOM. Draw from a named stream: `stream(seed, "match", id, ...)`.
- Anything that changes a probability needs the calibration gate and the neutrality check to still pass. A random player must still equal autoplay.
- Anything that changes saved data needs a migration and a new frozen fixture. See `docs/SAVE-FORMAT.md`.

## Status and ideas

The game is playable from the first match to an open-ended career. Not built yet: real players (a data and licensing decision), loans, transfers between AI clubs, and match-day substitutions for rival managers.

## License

No license has been chosen yet. Add a `LICENSE` file before you rely on others reusing the code: without one, the default is that nobody may.
