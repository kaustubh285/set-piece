import { MantineProvider } from "@mantine/core";
import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { DEFAULT_SETTINGS, buildFinish, buildScript, createSeason, finishWeek, generateLeague, planMatch, quickWeek, userMatchInput, withTiming, type SeasonState } from "@lets-fm/engine";
import { App } from "../src/App";
import { Hub } from "../src/Hub";
import { ManageViewsTest } from "./helpers";
import { MatchScreen } from "../src/MatchScreen";
import { MomentView } from "../src/MomentView";
import { Report } from "../src/Report";
import { SquadView } from "../src/SquadView";
import { TableView } from "../src/TableView";
import { loadSeason, loadSettings } from "../src/storage";

const wrap = (node: React.ReactNode) => renderToString(<MantineProvider>{node}</MantineProvider>);
const noop = () => {};

test("with no save, the start screen renders", () => {
  expect(wrap(<App />)).toContain("Start a career");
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
  expect(wrap(<TableView season={s} />)).toContain("League table");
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
    for (const item of buildScript(p, "home", { ...DEFAULT_SETTINGS, momentCount: 9 }).items) {
      if (item.t !== "moment") continue;
      seen.add(item.setup.kind);
      for (const timing of [false, true]) {
        const html = wrap(<MomentView setup={withTiming(item.setup, timing)} intro={item.intro} homeName={p.home.name} awayName={p.away.name} onDone={noop} />);
        expect(html).toContain({ finish: "Finish", final_ball: "Final ball", take_on: "Take-on", penalty: "Penalty" }[item.setup.kind]);
      }
      if (item.setup.kind !== "finish" && item.setup.kind !== "penalty") {
        const a = p.arrivals[item.arrivalIndex]!;
        expect(wrap(<MomentView setup={buildFinish(p, a, a.shooter, a.xg)} intro="x" homeName="h" awayName="a" onDone={noop} />)).toContain("Far corner");
      }
    }
  }
  expect([...seen].sort()).toEqual(["final_ball", "finish", "penalty", "take_on"]);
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
  const html = wrap(<Report summary={{ plan, userSide: input.userSide, goals, moments: [], autoScore: { home: plan.homeGoals, away: plan.awayGoals }, momentCount: 5 }} season={s} onContinue={noop} />);
  expect(html).toContain("Every goal, explained");
  expect(html).toContain("Player ratings");
  expect(html).toContain("Match log");
  const next = finishWeek(s, { plan, goals: goals.map((g) => ({ side: g.side, playerId: g.playerId })) });
  expect(next.week).toBe(1);
  expect(next.results.length).toBe(8);
});
