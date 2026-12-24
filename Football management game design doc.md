# Football management game design doc

Dec 16, 2026 · @KD-Gaia

## Vision and decisions so far

A single-player football manager in text and buttons: your squad and tactics create the chances, and you decide the big moments like chess moves. Nothing happens that the game cannot explain. The big football games hide why results happen, so a fair defeat and a rigged one feel the same; this one shows its work.

### The four career feelings it must deliver

| Career feeling | What delivers it | Covered in |
| --- | --- | --- |
| A youth player becomes a club legend | Academy intakes, visible development, club records and milestones | Players and development |
| A small club reaches the top | A four-tier pyramid, tight finances, facilities, a demanding board | Club journey |
| Landing the dream signing | Scouting, target arcs that span seasons, conversations with players and agents | Transfers and scouting |
| Out-thinking a better team | Tactics, rival managers with habits, decisions in key moments | Tactics and rival managers; Key moments |

### Decisions so far

| Topic | Decision | Why |
| --- | --- | --- |
| Key moments | Read a paused snapshot and choose, chess-style, with an optional timing tap on shots and penalties | Rewards reading the game over reflexes, and suits a tap on a phone |
| Match length | 3 to 6 minutes for a match you play, with 4 to 6 key moments | Matters every week without dragging out a 30-match season |
| Platforms | Laptop and phone from day one: one responsive web app you can install | Keeps both open; decision-based moments suit touch |
| World | Fictional, generated clubs, players and staff | Attributes fit this engine, youth intakes stay fresh, and no real data needs upkeep |
| Career | Open-ended, many seasons, starting in the bottom tier | The youth-to-legend and small-club stories need years |
| Matches you don't play | Simulated by the same engine and the same decision policy rivals use | Simulating never helps or hurts you |
| Build plan | A playable result at the end of every milestone | The time goes in steadily and pays back early |

Out of scope: online play, human versus human, real clubs and players, microtransactions, and any difficulty setting that changes stats.

## Design pillars

Five rules shape every system, and the first three are enforced by automated tests (see Fairness testing and calibration).

1. **One rulebook, no hidden hands.** Both teams run on the same engine. Nothing reads the scoreline or which team is yours when it sets a player's ability. Difficulty changes how smart rival managers are and how forgiving key moments are, never stats.
2. **Dice are committed before you act.** The engine rolls everything a moment needs before showing it to you. How much you see depends on your players' reading of the game; the rest is revealed afterwards. Your choice can never change a roll.
3. **Every outcome explains itself.** Each key moment ends with a one-line reason. Every simulated event keeps its odds in the match log. A luck tracker compares goals with chance quality all season, for you and every rival.
4. **Players feel better in your hands as they grow.** Attributes change what you can see and how much room you have: more passing options, earlier reads, wider timing windows. Fatigue, form and morale change them visibly, so a bad moment always has a reason on screen.
5. **Thinking beats twitching.** The deciding skill is reading the game: the plan before kickoff, changes from the touchline, and choices in key moments. Timing is a light extra you can switch off.

## Core loop

Each week runs one loop that ends in a match. Managing the week takes 1 to 3 minutes, or a few seconds with Quick week, where your assistant handles the routine steps.

*Diagram: Each week is one loop that ends in a 3 to 6 minute match (weekly loop · 7 steps)*

next week\
Inbox · News, scout reports, · promises due\
People · Players, staff, · agents, board\
Training · Focus and intensity · per unit and player\
Transfers · Scouting all year, · deals in windows\
Match prep · Line-up, tactics, · opposition report\
Match day · 3 to 6 minutes, · 4 to 6 key moments\
Review · Report, ratings, · development, morale

Scouting runs all year, deals close only in the summer and winter windows, and the loop repeats about 30 times a season plus cup ties.

### Across the season

- Preseason: board objectives, friendlies, contract decisions.
- Summer and winter transfer windows.
- Spring youth intake.
- End of season: promotion and relegation, awards, retirements, expiring contracts, new budgets.

At 4 to 9 minutes a week, a season of about 33 match weeks takes roughly 2 to 5 hours.

## Match engine

The engine simulates all 22 players abstractly, possession by possession, and hands you only the 4 to 6 moments that matter most. Everything else is resolved by the same rules and written to the match log with its odds.

### The model

- **Pitch.** A grid of 20 zones: five channels across (wings, half-spaces, center) by four bands along (own third, middle third, final third, box). No coordinates and no animation.
- **Presence, not positions.** Formation and roles give each player a share of presence in each zone, shaped by team instructions and his condition. A team's strength in a zone comes from the attributes of the players there, weighted by presence.
- **Possessions are chains of contests.** Each action (carry, pass, dribble, cross, shot) is a contest between the player on the ball and the defending presence in the target zone.
- **Chances priced as xG.** When a possession reaches a shooting position, the engine prices the chance as expected goals (xG) from zone, angle, pressure and how the ball arrived.

Every contest uses one formula. A is the attacking rating for the action and D the defending rating in the zone. k sets how much skill gaps matter, and b is the action's base rate.

```latex
P(\text{success}) = \frac{1}{1 + e^{-\left(k\,(A - D) + b_{\text{action}}\right)}}
```

### What changes during a match

- **Condition** drains each minute by stamina, work rate and pressing, and visibly lowers physical and decision ratings.
- **Morale** moves a little with goals and events, is shown on the match screen, and only touches composure.
- **Cards and injuries** come from contests such as late tackles, and from fatigue, with their odds in the log.
- **Rival managers** change shape and make substitutions by visible rules (see Tactics and rival managers).
- **Home advantage** is one small, fixed bonus calibrated against real results.

### Choosing your key moments

A director scores every high-leverage event by chance quality, time left and how close the score is. You get the top 4 to 6, spread across both halves. Selection only decides who executes a moment, you or the engine using the rivals' decision policy, and never changes odds.

### Commentary, pacing and output

- Events become text lines from written templates, with many variants per event type.
- A played match shows about 20 to 30 lines at your chosen speed. It freezes for key moments and half-time, and can skip to the next moment.
- Every match produces an event log with each roll and its odds, plus stats and player ratings. A replay record keeps the seed and your choices.

## Key moments

A key moment freezes play on a top-down snapshot of 3 to 8 players: you read it, choose, and sometimes tap. Then the game shows exactly why it worked or didn't.

### How every key moment runs

1. **Set up.** The engine rolls the situation and commits to it: positions, each opponent's intention, the keeper's lean, and an execution roll for each option.
2. **Read.** You see the snapshot. Your players' Vision, Anticipation and Decisions decide how many options and opponent intentions are revealed; the rest show as question marks.
3. **Choose.** Each option shows what it asks of your player (comfortable, stretching, or beyond him) and, when timing is off, its success odds.
4. **Execute.** With timing on, one tap on a moving bar decides execution; the window's width comes from his attributes, condition and pressure. With timing off, the committed roll decides it at the odds you were shown.
5. **Reveal.** The result plays out in one line, and everything hidden is shown, such as which way a defender had already committed.

**Example: a final ball, 68th minute, 1-0 up**

- Okafor breaks down the right. His Vision 14 reveals three runners; his Anticipation 9 reads one defender's intention and leaves two as question marks.
- You pick the through ball into the channel: stretching for him, 64% with timing off.
- Reveal: "Perfect weight. Their center-back (Pace 11) couldn't recover." It leads straight into a Finish moment.

### Catalog

| Moment | You decide | Attributes that matter | Timing tap (default) | Arrives in |
| --- | --- | --- | --- | --- |
| Finish | Shot type and placement against the keeper's position and lean | Finishing, Technique, Composure vs. keeper's Reflexes and One on ones | On | M1 |
| Final ball | Which runner, and to feet, into space, lofted or cut back | Vision, Passing, Technique vs. defenders' Anticipation, Positioning, Pace | Off | M1 |
| Take-on | Cut inside, go outside, feint, or lay it off | Dribbling, Agility, Pace vs. Tackling, Positioning, Pace | Off | M2 |
| Penalty | Placement and power against the keeper's scouted tendencies | Penalty taking, Composure vs. keeper's Reflexes | On | M2 |
| Set piece | Routine and target for corners and wide free kicks; aim for direct free kicks | Set pieces, Heading, Jumping, Strength vs. marking | Direct free kicks only | M5 |
| Defensive stand | Press, delay, cover the pass, or take the foul and the card | Tackling, Positioning, Anticipation, Pace | Off | M5 |
| Play through the press | A two- or three-move sequence; their pressers respond after each move | Vision, Passing, First touch, Composure vs. their pressing | Off | M5 |

### How attributes shape a moment

| Attribute or state | Effect in a key moment |
| --- | --- |
| Vision | More passing options revealed |
| Anticipation, Decisions | More opponent intentions revealed before you choose |
| Composure | Smaller pressure penalty, and a longer decision clock when the clock is on |
| Passing, Finishing, Technique, Dribbling | Better odds when untimed, a wider window when timed |
| Pace, Acceleration, Agility | Bigger reach circles, so more runs and take-ons are on |
| Condition, morale, form | Shrink or widen all of the above, and the screen says by how much |
| Scouting knowledge of opponents | Exact ratings and tendencies instead of ranges |

### Design rules

- One screen, one decision, usually 3 to 5 options.
- 20 to 40 seconds per moment including the reveal, so 4 to 6 moments fit a 3 to 6 minute match.
- Good moments rarely have one obvious answer: hidden intentions and execution demands make each choice a judgment.
- Settings: timing per moment type, a decision clock (off, relaxed, or scaled by Composure), and moments per match (2 to 3, 4 to 6, or 8 to 10).

## Tactics and rival managers

Beating a better team comes from three layers you control: the plan before kickoff, changes from the touchline, and choices in key moments.

### Before kickoff

- **Formation and roles**, for example an inverted full-back or a deep-lying playmaker. Roles set each player's zone presence and the actions he prefers.
- **Team instructions:** mentality, pressing intensity, defensive line, width, tempo, passing directness, and what to do on winning the ball.
- **Opposition report** from your scouts: their shape, key players, weaknesses such as a slow left-back or a high line, and their manager's habits.
- **Matchup view:** your setup against theirs, zone by zone, showing where you should win or lose contests. It shows zones, not a win probability, so it informs the plan without solving the match.
- **Set-piece routines** for corners and free kicks.

### From the touchline

- Pause any time to change shape, instructions or players. Five substitutions, in three windows plus half-time.
- Half-time team talk, then the second-half plan.
- Every rival change shows in the commentary and on the tactics board: "Rovers switch to a back three."

### Rival managers

- Each has a style (possession, counter, high press, low block), a risk appetite, and fixed in-game rules. One pushes numbers forward when chasing the game after the hour; another protects a lead by dropping deeper.
- Smarter managers read your setup and adjust at kickoff and half-time. Over seasons they learn your habits: always counter, and they sit deeper against you.
- Difficulty sets how often and how well they adapt, never their players' attributes.
- Every decision they make follows visible rules from the match state and their profile, and the log records why.

## Players and development

Players grow from minutes, training and personality, and every change is logged, so a youth player's road to legend is visible from his first day.

### Attributes, rated 1 to 20

| Group | Attributes |
| --- | --- |
| Technical | Passing, Crossing, Dribbling, First touch, Finishing, Long shots, Heading, Tackling, Technique, Set pieces, Penalty taking |
| Mental | Vision, Decisions, Anticipation, Composure, Positioning, Off the ball, Work rate, Teamwork |
| Physical | Pace, Acceleration, Agility, Stamina, Strength, Jumping |
| Goalkeeping | Reflexes, Handling, One on ones, Aerial reach, Command of area, Distribution |

Also tracked:

- **Personality:** ambition, loyalty, professionalism, temperament, pressure handling, adaptability. Scouting and conversations reveal it over time.
- **Potential:** a ceiling, shown as a scout's estimate range that narrows with time and better staff.
- **State:** condition, match sharpness, morale, form over the last five matches, and familiarity with each role.

### How players grow

- Weekly development ticks move current ability toward potential.
- Speed depends on age (fastest from 16 to 21), training focus and intensity, and minutes and their level. Professionalism, coaching staff, facilities and mentoring by senior pros add to it.
- Where growth lands follows training focus and the role he plays: a deep-lying playmaker gains Passing and Vision.
- Role familiarity grows with minutes in that role, from unfamiliar to natural.
- Decline starts around 30, physical attributes first; high professionalism slows it.
- Every profile keeps a development log ("+1 Passing: playmaking focus, mentored by Ortiz") and attribute history charts.

### Youth academy

- One intake each spring: 6 to 10 players aged 15 or 16. Youth facilities, the recruitment network and the head of youth development set the quality.
- Golden generations happen now and then, with no guarantee.
- The pathway runs from academy to reserves, loans to lower-tier clubs with minutes tracked, then the first team.
- Story beats mark the way: first session with the seniors, debut, first goal, first professional contract.

### From player to legend

- Club records for appearances, goals, assists, clean sheets and trophies, with all-time lists.
- Milestones: 100th appearance, the club scoring record, the captaincy, a testimonial, a retired shirt, the club hall of fame.
- A career timeline for every player, from intake day to retirement, with his defining matches.

## Club journey

You start at a small club in the bottom tier of a four-tier fictional pyramid, with little money and a board that wants steady progress.

### Competitions

- Four tiers of 16 clubs: 30 league matches a season, with two clubs promoted and two relegated between tiers.
- A national cup for all 64 clubs, single-match knockout.
- Later, a continental cup for top-tier qualifiers against generated clubs from other countries.

### Money

- Income: ticket sales (capacity, attendance, prices), TV money by tier, prize money, sponsors and player sales.
- Costs: wages, transfer fees, staff, and facility upkeep and upgrades.
- The board sets a wage budget and a transfer budget each season. You can ask for more, with reasons.
- A spending limit tied to income stops anyone buying their way up, you included.

### Facilities

| Facility | What it improves |
| --- | --- |
| Training ground | Development speed |
| Youth academy | Intake quality |
| Stadium | Capacity and match-day income |
| Medical center | Injury recovery |

Upgrades cost money, need board approval and take time to build.

### Board, fans and staff

- The board sets season objectives (avoid relegation, mid-table, promotion, a cup run) and shows a confidence meter. Whether it can sack you is a setting.
- Fan mood follows results, style of play, youth getting chances, and selling favorites. It nudges attendance and board confidence.
- Staff: an assistant, attacking, defending, goalkeeping and fitness coaches, scouts, a head of youth development and a physio. Better staff means faster development, sharper scouting and quicker recoveries.

### The squad as a resource

- A 25-player squad limit and a wage structure to protect.
- Training load traded against condition and injury risk.
- Scouting days, facility upgrades and transfer money all compete for the same budget.

## Transfers and scouting

Every target starts as a range of guesses that scouting narrows, and the best signings are arcs that can take several seasons.

### Scouting

- Each attribute shows as a range (Passing 11 to 15) until scouting narrows it.
- Scouts take assignments by league, position, age or a named player, limited by the scouting days in your budget.
- Scouting and facing him reveal personality and tendencies, such as a keeper who dives early or a winger who always cuts inside.
- A fit view shows how a target would cover the zones and role you need.

### Deals

- Two windows, summer and winter; free agents any time.
- Club negotiations cover the fee, installments, add-ons, sell-on clauses, and loans with an option to buy.
- Rival clubs value players by ability, age, contract length, need and finances, and explain their asking price.
- Personal terms go through the player's agent: wage, contract length, bonuses, release clause, and the role he is promised.
- The player weighs club reputation, league level, playing time, money, ambition, loyalty and his trust in you. A refusal comes with reasons: "He wants top-tier football. Win promotion and ask again."
- Rival clubs bid for your players, and your players can ask to leave.

### The dream signing

- Mark one player as your dream target, and the game tracks the relationship across seasons.
- The first approach usually fails, with the conditions he would need: a higher tier, a bigger role, a style he likes.
- Keep scouting, talk to his agent and meet the conditions, and the door opens. A rival can still sign him first.
- The news covers each step, and the day he signs gets its own story scene.

## Conversations

Conversations run on personality, trust and promises, with hand-written lines filled in from real game facts, so they feel personal without an AI chat.

### What each person carries

- Personality traits, current wants (minutes, a role, a contract, a move), mood, and trust in you.
- A short memory of notable moments: "You benched me for the cup final."
- Trust shows as a relationship meter, with the reasons that moved it.

### How a conversation works

1. Pick a topic: playing time, role change, form, contract, discipline, a transfer request, mentoring a youngster, captaincy.
2. Pick an approach: reassure, be honest, praise, challenge or demand.
3. Make a promise, if you want to.
4. The reaction comes from personality, wants, trust and context, shown in words and body language.
5. Morale and trust move, and the topic may come back later.

**Example: a playing-time talk with Varga (ambitious, short-tempered, trust 35)**

- You, being honest: "You're behind Mensah right now. Keep training like this and your chance will come."
- Varga: "94 minutes in six weeks, boss. I didn't come here to watch Mensah."
- Your next options: promise him the cup tie, challenge him to prove it in training, or offer a loan.

### Promises

- Each promise has a person, a commitment and a deadline, for example: start the next three league matches, play him as a striker, sign a center-back.
- The game checks promises automatically and reminds you in the inbox.
- Kept promises build trust; broken ones cost trust and come back as a conversation.
- Trust and morale reach the pitch: composure in key moments, willingness to retrain for a new role, and how hard contract talks are.

### Writing the lines

- Each topic, approach and outcome has several written variants, flavored by personality. Slots fill from game facts such as {minutes}, {lastMatch}, {rival} and {promise}.
- Team talks before kickoff, at half-time and at full-time use the same system, for the whole squad or one player.
- Board meetings and agent talks reuse it; press conferences can come later.
- Big story moments are hand-written branching scenes in Ink, the open-source narrative scripting language, bound to game state. Examples: a captain confronting you after five defeats, a youth breakthrough, a legend's farewell.

## Screens and UX on laptop and phone

One responsive web app, designed for touch first and spread across panels on a laptop. Every key moment works with one tap or click.

### Main screens

| Screen | What it's for |
| --- | --- |
| Inbox | News, messages, scouting reports, promises due, board notes |
| Squad | Condition, morale, form and key attributes; profiles with development logs |
| Tactics | Formation board, roles, instructions, set pieces, matchup view |
| Training | Weekly focus and intensity, per unit and per player |
| Transfers | Search, shortlist, scouting assignments, negotiations, dream target |
| People | Conversations, trust, moods and promises |
| Club | Finances, facilities, staff, board, records and hall of fame |
| Competitions | Tables, fixtures, results and stats |
| Match day | Pre-match, live commentary, key moments, half-time, full-time report |

### Match day

- **Pre-match:** opposition report, line-up, tactics, team talk.
- **Live:** commentary feed with speed control, score and clock, quick stats, and a touchline button to pause and make changes.
- **Key moment:** full screen on a phone, an overlay on a laptop. Tap a teammate to pass, tap the goal to aim, and use buttons for move types.
- **Full-time:** score and xG, a card per goal explaining it, player ratings, development ticks and the season luck tracker.

### Layout and build

- Phone: a bottom tab bar and one panel at a time.
- Laptop: a sidebar and two or three panels side by side, such as commentary beside stats and the pitch view.
- Mantine for the shell, grids, tables and drawers, and Mantine Charts for development graphs. The key-moment pitch is a custom SVG component, which keeps tap targets sharp at any size.
- Accessibility: no reflexes required, color-blind-safe markers, large tap targets, reduced motion.

## Technical architecture

A TypeScript monorepo with one pure, seeded engine at its center, used by the app and by a headless test harness alike.

*Diagram: One pure, seeded engine serves both the app and the test harness (architecture · 7 parts)*

commands and state\
seed and choices in, events out\
reads and updates\
same engine, headless\
generated leagues\
App · React and Mantine, on laptop and phone\
Content · Commentary templates, · conversation lines, Ink\
Game · Seasons, weeks, match days, · inbox, deals, conversations\
Storage · IndexedDB saves with · seeds and your choices\
Engine (Web Worker) · Pure, seeded match sim · and key-moment resolver\
World · Clubs, players, staff, · generation, development\
Harness (Node CLI) · Season sims, calibration, fairness tests

The engine never touches storage or the screen. That lets the harness simulate thousands of seasons and run the fairness tests on every change.

### Building blocks

- **Monorepo:** pnpm workspaces with packages for the engine, world, game, content and app, plus the harness. Vite builds the app, and vite-plugin-pwa makes it installable and offline-ready.
- **Engine rules:** pure functions with no I/O, no clock and no Math.random. All randomness comes from a seeded generator split into named streams (season, match, moment, purpose). Adding a roll in one system then never shifts another.
- **Commit and reveal:** a moment's setup, rolls included, is created and hashed before the app receives it. The resolver is a pure function of setup, choice and tap.
- **Saves:** versioned records in IndexedDB via Dexie, with migrations and file export. Saves keep seeds and your choices, so any match can be replayed.
- **Performance:** the engine runs in a Web Worker, so simulating a whole round of fixtures never freezes the screen.
- **Story scenes:** Ink scripts compiled to JSON and run with inkjs.
- **Tests:** Vitest for units, fast-check for property-based invariants, and golden replays that hash event logs.
- **Later:** radio-style commentary with on-device Piper text-to-speech, for example through the ReadAloud Mantine component.

## Assets and data sources

The game needs no licensed data and no bought artwork. The world is fictional, the visuals are drawn in code, and real data stays in private calibration scripts.

### Artwork

| Asset | Source | License |
| --- | --- | --- |
| Key-moment pitch | Lines and dots drawn in SVG by the app | Own work |
| Club crests and kits | Generated in SVG from each club’s seed (shield shape, two colors, a stripe or chevron, initials), so a club always gets the same crest | Own work |
| Player pictures | Initials on a circle in the kit colors (Mantine Avatar); generated faces later from [DiceBear](https://www.dicebear.com/) if wanted | DiceBear code is MIT; 50 of its 69 styles are CC0 and the rest keep their artist’s license, so check the chosen style |
| Icons | [Tabler Icons](https://docs.tabler.io/ui/components/icon) | MIT, fine for private and commercial use |
| Drawn art, if ever wanted | [Kenney](https://kenney.nl/support) asset packs, or a commissioned artist | Kenney packs are CC0 (public domain), with no attribution required |

### Names, clubs and leagues

No license is needed, because nothing real appears in the game.

| Item | Source | License |
| --- | --- | --- |
| Player names | First and last names combined by nationality from [Faker](https://fakerjs.dev/) (over 70 locales), plus [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) first-name and surname entries for more variety | Faker is MIT; Wikidata’s structured data is CC0 |
| Club names | Invented town names plus a suffix such as Rovers, Athletic or United, so no real club is recreated by accident | Own work |
| League names | Invented; a four-tier pyramid is only a format | Own work |

- Real player names, club badges and league names are licensed to commercial games by player unions, leagues and clubs. A personal project would not get those deals.
- Data from SoFIFA or Football Manager’s database belongs to those companies, so it stays out of the game.
- Staying fictional avoids licensing questions entirely. This section records a design choice, not legal advice.

### Real data, used privately

- Calibration targets come from the [Football-Data.co.uk](https://football-data.co.uk/englandm.php) results files described in Fairness testing and calibration.
- The site claims copyright over its original CSV files ([fbdata README](https://github.com/nfdisco/fbdata/)), so they stay in private calibration scripts and are never republished.

## Fairness testing and calibration

The build fails if the engine favors either side or drifts from real football, so fairness is checked on every change instead of promised.

### Invariant tests

| Test | What it proves |
| --- | --- |
| Side swap | With every moment simulated, swapping which team is yours changes nothing, seed for seed |
| Score-blind ability | Contest functions take a typed input with no score and no user flag, so they cannot use either |
| Commit before reveal | Each moment's setup, rolls included, is hashed before the screen gets it; the resolver is a pure function of setup, choice and tap |
| Golden replays | Stored matches (seed plus choices) replay to identical event logs |
| Policy parity | Your simulated moments and every rival moment use the same decision policy and odds |

### Calibration against real football

- The harness simulates thousands of seasons and compares them with real results on:
  - goals per match and the spread of scorelines
  - home, draw and away rates
  - how often half-time leaders win, and how often two-goal leads are lost
  - shots, cards and injuries per match
  - upset rates by rating gap
- Development is calibrated too: peak age, the share of academy players who become regulars, and ability by age.
- Targets come from [Football-Data.co.uk](https://football-data.co.uk/englandm.php), which publishes free CSV files for the top four English divisions. Recent seasons include half-time scores and match stats, and results go back to 1993/94. Those four divisions map onto the four fictional tiers.
- A small calibration run happens on every change; the full run produces a report on demand.

### Transparency in the game

- Match log with every roll and its odds.
- Season luck tracker: goals against expected goals, for and against, for every club.
- An audit view for any past match: replay it from its seed and choices, with every hidden intention revealed.
- A developer glass-box mode that shows hidden intentions and committed rolls live, for debugging.

## Milestones

Every milestone ends with something you can play, and each gate is a test you judge by playing before moving on.

*Diagram: Every milestone ends with something you can play (milestones · 6 phases, 5 gates)*

M0: Engine spike · You can play: a command-line season sim that prints a believable league table · Build: zone engine, contests, xG, seeded randomness, the test harness, a first calibration run\
Gate: scorelines and home, draw and away rates land in range; fairness tests pass\
M1: First playable match · You can play: a full 3 to 6 minute match in the browser, on laptop and phone · Build: commentary, the Finish and Final ball moments, a full-time report that explains every goal\
Gate: still fun after ten matches in a row\
M2: First season · You can play: a full 30-match season you can win or lose · Build: squad screen, basic tactics, training focus, condition and morale, Take-on and Penalty moments\
Gate: you want to start a second season\
M3: Career · You can play: start in the bottom tier and climb across many seasons · Build: four tiers, promotion, relegation, youth intake, development, aging, contracts, finances, board\
Gate: growth of a youth player feels earned across three seasons\
M4: People · You can play: scout and sign players, and keep a dressing room happy · Build: conversations, promises, scouting ranges, transfers, agents, the dream target\
Gate: conversations change the decisions you make\
M5: Depth · You can play: the full game · Build: roles and the matchup view, set pieces, defensive and pressing moments, rival manager profiles, · records and the hall of fame, cups, staff, facilities, Ink story scenes, radio commentary

M1 is the make-or-break: if a single match isn't fun ten times in a row, everything after it waits until it is.

### What the prototype needs

M0 and M1 together are the first prototype: one match you can play end to end, with no server and no database.

- Two generated squads of about 22 players each, with the attributes in Players and development.
- Engine v0: one fixed formation per side, the 20-zone pitch, contests, xG, seeded randomness, and the director that picks key moments.
- About 60 commentary lines covering kickoffs, chances, goals, saves, fouls and the whistles.
- The Finish and Final ball moments, each running through read, choose, execute and reveal.
- A full-time report that explains every goal.
- A harness script that simulates a few thousand matches and prints scorelines, plus the side-swap and golden-replay tests.
- A few seasons of Football-Data.co.uk results for the calibration targets.

### Prototype stack

A trimmed version of Technical architecture:

- TypeScript in a pnpm workspace with two packages to start: `engine` and `app`.
- Engine: plain TypeScript with no dependencies; the seeded generator is a few lines of code. Vitest for tests.
- App: Vite, React and Mantine, with key moments as React components that draw SVG, and plain React state.
- Harness: a Node script run with tsx.
- Deferred: the Web Worker, IndexedDB saves, the installable app, and Ink.
- It runs locally, and Vite’s `--host` option opens it on a phone on the same Wi-Fi.

## Open questions

Eleven decisions are still open, each tied to the milestone where playing the game will settle it.

| Question | Options | Settle in |
| --- | --- | --- |
| Zone grid size | 20 zones (5 by 4) or a finer grid | M0 |
| Calibration leagues | Which English divisions stand in for each fictional tier, and how many seasons | M0 |
| Key moments per match | 4 to 6 by default, or fewer and deeper | M1 |
| Timing tap defaults | Finish and penalties only, or none at all | M1 |
| Decision clock | Off, relaxed, or scaled by Composure | M1 |
| Save storage | IndexedDB records, or SQLite in the browser for richer history queries | M2 |
| Look and feel | Plain and text-first, or generated crests and kit colors | M2 |
| Board can sack you | On or off by default | M3 |
| Manager career | One club for life, or job offers from other clubs | M3 |
| Rivals learning your habits | How quickly rival managers adapt to you across seasons | M5 |
| International football | National teams and call-ups later, or never | M5 |
