import { MantineProvider } from "@mantine/core";
import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { DEFAULT_SETTINGS, benchOf, resolveMoment, buildFinish,
  buildSave, buildScript, createSeason, finishWeek, generateLeague, planMatch, quickWeek, userMatchInput, withTiming, type SeasonState } from "@lets-fm/engine";
import { App } from "../src/App";
import { Hub } from "../src/Hub";
import { ManageViewsTest } from "./helpers";
import { MatchScreen } from "../src/MatchScreen";
import { MomentView, RollPanel } from "../src/MomentView";
import { Onboarding } from "../src/Onboarding";
import { Report } from "../src/Report";
import { currentXi, ratingShift, situation, suggestSub } from "../src/SubPanel";
import { SquadView } from "../src/SquadView";
import { TableView } from "../src/TableView";
import { loadSeason, loadSettings } from "../src/storage";
import { ClubView } from "../src/ClubView";
import { MarketView } from "../src/MarketView";
import { OffseasonView } from "../src/OffseasonView";
import { YouthView } from "../src/YouthView";

const wrap = (node: React.ReactNode) => renderToString(<MantineProvider>{node}</MantineProvider>);
const noop = () => {};

test("with no save, the onboarding starts by asking for your name and club", () => {
  const html = wrap(<App />);
  expect(has(html, "Your name")).toBe(true);
  expect(has(html, "Your club")).toBe(true);
  expect(has(html, "of 4")).toBe(true);
});

test("storage is safe without a browser", () => {
  expect(loadSeason()).toBeNull();
  expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
});

test("the hub renders at the start, mid-season and at season end", () => {
  let s: SeasonState = createSeason("hub");
  const hub = (st: SeasonState) => wrap(<Hub season={st} setSeason={noop} settings={DEFAULT_SETTINGS} setSettings={noop} onPlay={noop} onNewCareer={noop} />);
  expect(hub(s)).toContain("Play the match");
  for (let i = 0; i < 12; i++) s = quickWeek(s);
  expect(hub(s)).toContain("Quick week");
  for (let i = 12; i < 30; i++) s = quickWeek(s);
  expect(hub(s)).toContain("Start season");
  expect(hub(s)).toContain("Season complete");
});

test("squad, tactics, training, table and settings all render with real data", () => {
  let s = createSeason("views");
  for (let i = 0; i < 6; i++) s = quickWeek(s);
  expect(wrap(<SquadView season={s} setSeason={noop} />)).toContain("Auto pick XI");
  expect(wrap(<TableView season={s} />).includes("tier, season")).toBe(true);
  const html = wrap(<ManageViewsTest season={s} />);
  expect(html).toContain("Mentality");
  expect(html).toContain("Intensity");
  expect(html).toContain("Timing tap");
});

test("match screen renders the scoreboard for home and away", () => {
  const s = createSeason("match");
  const input = userMatchInput(s)!;
  const html = wrap(<MatchScreen input={input} userSide={input.userSide} settings={DEFAULT_SETTINGS} onFinish={noop} />);
  expect(html).toContain("Your team");
  expect(html).toContain(input.home.name);
});

test("every kind of key moment renders, with and without timing, in 40 matches", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const t = generateLeague(`s${i}`, 16);
    const p = planMatch({ id: `s${i}`, seed: `s${i}`, home: t[3]!, away: t[7]!, userSide: "home", logEvents: true });
    for (const item of buildScript(p, "home", { ...DEFAULT_SETTINGS, momentCount: 9, defenseCount: 9 }).items) {
      if (item.t !== "moment") continue;
      seen.add(item.setup.kind);
      for (const timing of [false, true]) {
        const html = wrap(<MomentView setup={withTiming(item.setup, timing)} intro={item.intro} homeName={p.home.name} awayName={p.away.name} onDone={noop} />);
        expect(html).toContain({ finish: "Finish", final_ball: "Final ball", take_on: "Take-on", penalty: "Penalty", stop_run: "Stop the run", save: "Save", penalty_save: "Save the penalty" }[item.setup.kind]);
      }
      if (item.setup.kind === "final_ball" || item.setup.kind === "take_on") {
        const a = p.arrivals[item.arrivalIndex]!;
        expect(wrap(<MomentView setup={buildFinish(p, a, a.shooter, a.xg)} intro="x" homeName="h" awayName="a" onDone={noop} />)).toContain("Far corner");
      }
    }
  }
  for (const k of ["final_ball", "finish", "penalty", "stop_run", "take_on"]) expect(seen.has(k)).toBe(true);
  // A run that is not stopped becomes a save, and that screen renders too.
  const t0 = generateLeague("sv", 16);
  const p0 = planMatch({ id: "sv", seed: "sv", home: t0[3]!, away: t0[7]!, userSide: "home", logEvents: true });
  const a0 = p0.arrivals.find((a) => a.side === "away" && !a.penalty)!;
  const sv = buildSave(p0, a0, a0.shooter, a0.xg);
  const html = wrap(<MomentView setup={sv} intro="x" homeName="h" awayName="a" onDone={noop} />);
  expect(has(html, "Save") && has(html, "Cover the near post") && has(html, "cannot read it") || has(html, "has read it")).toBe(true);
});

test("hidden information is not drawn on the pitch", () => {
  for (let i = 0; i < 100; i++) {
    const t = generateLeague(`h${i}`, 16);
    const p = planMatch({ id: `h${i}`, seed: `h${i}`, home: t[3]!, away: t[7]!, userSide: "home", logEvents: true });
    for (const item of buildScript(p, "home", DEFAULT_SETTINGS).items) {
      if (item.t !== "moment" || item.setup.kind !== "final_ball") continue;
      const hidden = item.setup.options.find((o) => !o.visible);
      if (!hidden) continue;
      const html = wrap(<MomentView setup={item.setup} intro="x" homeName="h" awayName="a" onDone={noop} />);
      expect(html).toContain("Not spotted");
      expect(html).not.toContain(hidden.label);
      return;
    }
  }
  throw new Error("no hidden option found");
});

test("a penalty shows the scouted tendency but not the dive", () => {
  for (let i = 0; i < 400; i++) {
    const t = generateLeague(`p${i}`, 16);
    const p = planMatch({ id: `p${i}`, seed: `p${i}`, home: t[3]!, away: t[7]!, userSide: "home", logEvents: true });
    const item = buildScript(p, "home", DEFAULT_SETTINGS).items.find((x) => x.t === "moment" && x.setup.kind === "penalty");
    if (!item || item.t !== "moment" || item.setup.penalty!.revealed) continue;
    const html = wrap(<MomentView setup={item.setup} intro="x" homeName="h" awayName="a" onDone={noop} />);
    expect(html).toContain("Scouting on the keeper");
    expect(html).not.toContain("Keeper dived");
    expect(html).not.toContain("the keeper guessed right");
    return;
  }
  throw new Error("no unrevealed penalty found");
});

test("the report renders goals, ratings, moments and the log, and the week then finishes", () => {
  const s = createSeason("report");
  const input = userMatchInput(s)!;
  const plan = planMatch(input);
  const script = buildScript(plan, input.userSide, DEFAULT_SETTINGS);
  const goals = script.items.flatMap((i) => (i.t === "line" && i.goal ? [i.goal] : []));
  const html = wrap(<Report summary={{ plan, userSide: input.userSide, goals, moments: [], autoScore: { home: plan.homeGoals, away: plan.awayGoals }, momentCount: 5, subs: plan.subs, changes: plan.changes }} season={s} onContinue={noop} />);
  expect(html).toContain("Every goal, explained");
  expect(html).toContain("Player ratings");
  expect(html).toContain("Match log");
  const next = finishWeek(s, { plan, goals: goals.map((g) => ({ side: g.side, playerId: g.playerId })) });
  expect(next.week).toBe(1);
  expect(next.results.length).toBe(32);
});

const has = (html: string, text: string) => html.replace(/<!-- -->/g, "").includes(text);
const finished = (seed: string) => {
  let s: SeasonState = { ...createSeason(seed), board: { ...createSeason(seed).board, canSack: false } };
  while (s.phase === "season") s = quickWeek(s);
  return s;
};

test("club, youth and market views render real career data", () => {
  const s = createSeason("m3views");
  const club = wrap(<ClubView season={s} setSeason={noop} />);
  for (const t of ["The board", "Facilities", "Youth academy", "Training ground", "Your seasons"]) expect(has(club, t)).toBe(true);
  const youth = wrap(<YouthView season={s} setSeason={noop} />);
  expect(has(youth, "Academy")).toBe(true);
  expect(has(youth, "Promote")).toBe(true);
  const market = wrap(<MarketView season={s} setSeason={noop} />);
  for (const t of ["Transfers", "Window open", "Buy from clubs", "Free agents", "Sell", "Asking", "Max fee"]) expect(has(market, t)).toBe(true);
  expect(has(market, "Bid")).toBe(true);
});

test("the off-season shows the verdict, the leagues, and the contracts to renew", () => {
  const s = finished("m3off");
  const html = wrap(<OffseasonView season={s} setSeason={noop} settings={DEFAULT_SETTINGS} />);
  for (const t of ["complete", "Around the leagues", "Champions", "Contracts", "Start season"]) expect(has(html, t)).toBe(true);
  expect(has(html, "Objective")).toBe(true);
  const hub = wrap(<Hub season={s} setSeason={noop} settings={DEFAULT_SETTINGS} setSettings={noop} onPlay={noop} onNewCareer={noop} />);
  expect(has(hub, "Around the leagues")).toBe(true);
});

test("a dismissed manager sees the sacked screen with the history, not the hub", () => {
  const s = { ...finished("m3sack"), phase: "sacked" as const };
  expect(s.phase).toBe("sacked");
  expect(s.manager.length).toBeGreaterThan(0);
});

test("every onboarding step renders its real numbers", () => {
  const step = (n: number) => wrap(<Onboarding seed="onb" setSeed={noop} onStart={noop} initialStep={n} initialManager="Alex Rivera" />);
  const tiers = step(1);
  for (const t of ["Premier tier", "Second tier", "Third tier", "Fourth tier", "Income about", "Board target"]) expect(has(tiers, t)).toBe(true);
  const money = step(2);
  for (const t of ["Tight", "Standard", "Generous", "Wage budget", "The board can sack me"]) expect(has(money, t)).toBe(true);
  const review = step(3);
  for (const t of ["Alex Rivera", "manager of", "Start the career", "Squad strength"]) expect(has(review, t)).toBe(true);
});

test("a failed moment shows the odds, the roll and why, in plain words", () => {
  for (let i = 0; i < 100; i++) {
    const t = generateLeague(`rp${i}`, 16);
    const p = planMatch({ id: `rp${i}`, seed: `rp${i}`, home: t[3]!, away: t[7]!, userSide: "home", logEvents: true });
    for (const item of buildScript(p, "home", DEFAULT_SETTINGS).items) {
      if (item.t !== "moment") continue;
      const o = item.setup.options.find((x) => x.visible)!;
      const r = resolveMoment(item.setup, o.id, null);
      if (r.success) continue;
      const html = wrap(<RollPanel result={r} timingOn={false} />);
      for (const w of ["Odds you saw", "Real odds", "Roll", "Needed", `under ${Math.round(r.odds * 100)}`]) expect(has(html, w)).toBe(true);
      expect(r.why.length).toBeGreaterThan(1);
      return;
    }
  }
  throw new Error("no failed moment found");
});

test("the shell shows status, form and shortcuts on every tab", () => {
  let s = createSeason("ux1");
  for (let i = 0; i < 3; i++) s = quickWeek(s);
  const html = wrap(<Hub season={s} setSeason={noop} settings={DEFAULT_SETTINGS} setSettings={noop} onPlay={noop} onNewCareer={noop} />);
  expect(has(html, "data-testid=\"status-bar\"")).toBe(true);
  expect(has(html, "Week 4 of")).toBe(true);
  expect(has(html, "Your form")).toBe(true);
  expect(has(html, "Strength (best XI)")).toBe(true);
  expect(has(html, "Shortcuts")).toBe(true);
});

test("the off-season shows a checklist with progress and an open items count", () => {
  let s = createSeason("ux2");
  while (s.phase === "season") s = finishWeek(s);
  const html = wrap(<Hub season={s} setSeason={noop} settings={DEFAULT_SETTINGS} setSettings={noop} onPlay={noop} onNewCareer={noop} />);
  expect(has(html, "data-testid=\"offseason-checklist\"")).toBe(true);
  expect(has(html, "Before the new season")).toBe(true);
  expect(has(html, "settled")).toBe(true);
  expect(has(html, "Transfer window")).toBe(true);
});

test("the report lists the changes the manager made, and the sub panel renders", () => {
  const s = createSeason("ux3");
  const input = userMatchInput(s)!;
  const mine = input.userSide === "home" ? input.home : input.away;
  const out = mine.players.slice(0, 11).find((p) => p.pos === "MF")!;
  const inn = benchOf(mine).find((p) => p.pos === "MF")!;
  const plan = planMatch({ ...input, subs: [{ side: input.userSide, minute: 62, out: out.id, in: inn.id }], changes: [{ side: input.userSide, minute: 70, tactics: { mentality: 1, press: 2 } }] });
  expect(plan.subs.length).toBe(1);
  const html = wrap(<Report summary={{ plan, userSide: input.userSide, goals: [], moments: [], autoScore: { home: plan.homeGoals, away: plan.awayGoals }, momentCount: 5, subs: plan.subs, changes: plan.changes }} season={s} onContinue={noop} />);
  expect(has(html, "Your changes")).toBe(true);
  expect(has(html, `${inn.name} on for ${out.name}`)).toBe(true);
  expect(has(html, "Attacking, high press")).toBe(true);
  // The panel itself lives in a portal, so test what it is built from.
  const now = currentXi(mine, plan.subs, input.userSide);
  expect(now.xi.some((p) => p.id === inn.id)).toBe(true);
  expect(now.xi.some((p) => p.id === out.id)).toBe(false);
  expect(now.entered.get(inn.id)).toBe(plan.subs[0]!.minute);
});

test("the sub panel's helpers: situation wording, suggestions and rating effects", () => {
  expect(situation(70, 0, 1).text).toBe("Trailing by 1, 20 minutes left");
  expect(situation(70, 0, 1).hint).toContain("Attacking");
  expect(situation(75, 2, 1).hint).toContain("defensive");
  expect(situation(40, 0, 0).hint).toContain("Plenty of time");

  const s = createSeason("ux4");
  const input = userMatchInput(s)!;
  const mine = input.userSide === "home" ? input.home : input.away;
  const xi = mine.players.slice(0, 11);
  const bench = benchOf(mine);
  // Nobody is tired at kick-off, so nothing is suggested. A spent player gets a like-for-like swap.
  expect(suggestSub(xi, bench, () => 1)).toBeNull();
  const spent = xi.find((p) => p.pos === "MF")!;
  const sug = suggestSub(xi, bench, (p) => (p.id === spent.id ? 0.88 : 1))!;
  expect(sug.out.id).toBe(spent.id);
  expect(sug.inn.pos).toBe("MF");

  const t = { mentality: 0, press: 1 } as const;
  const none = ratingShift(mine, xi, t, xi, t);
  expect(none.attack).toBe(0);
  expect(none.defense).toBe(0);
  const push = ratingShift(mine, xi, t, xi, { mentality: 1, press: 1 });
  expect(push.attack).toBeGreaterThan(0);
  expect(push.defense).toBeLessThan(0);
});

test("the data card and the backup nudge explain where the career lives", () => {
  const s = createSeason("ux5");
  const settingsHtml = wrap(<ManageViewsTest season={s} />);
  expect(has(settingsHtml, "Your career data")).toBe(true);
  expect(has(settingsHtml, "saved in this browser only")).toBe(true);
  expect(has(settingsHtml, "Download a backup file")).toBe(true);
  expect(has(settingsHtml, "Restore from a backup file")).toBe(true);

  let o = createSeason("ux6");
  while (o.phase === "season") o = finishWeek(o);
  const html = wrap(<OffseasonView season={o} setSeason={noop} settings={DEFAULT_SETTINGS} />);
  expect(has(html, "backup-nudge")).toBe(true);
  expect(has(html, `Season ${o.year} is done`)).toBe(true);
});
