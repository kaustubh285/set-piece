import { MantineProvider } from "@mantine/core";
import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { DEFAULT_SETTINGS, buildFinish, buildScript, generateLeague, planMatch, withTiming } from "@lets-fm/engine";
import { App } from "../src/App";
import { MatchScreen } from "../src/MatchScreen";
import { MomentView } from "../src/MomentView";
import { Report } from "../src/Report";

const wrap = (node: React.ReactNode) => renderToString(<MantineProvider>{node}</MantineProvider>);
const teams = generateLeague("smoke", 16);
const plan = planMatch({ id: "smoke", seed: "smoke", home: teams[3]!, away: teams[7]!, userSide: "home", logEvents: true });
const script = buildScript(plan, "home", DEFAULT_SETTINGS);

test("setup screen renders", () => {
  const html = wrap(<App />);
  expect(html).toContain("Kick off");
});

test("match screen renders the scoreboard", () => {
  const html = wrap(<MatchScreen seed="smoke" settings={DEFAULT_SETTINGS} onFinish={() => {}} />);
  expect(html).toContain(plan.home.name);
});

test("every key moment in 40 matches renders, with and without timing", () => {
  for (let i = 0; i < 40; i++) {
    const t = generateLeague(`s${i}`, 16);
    const p = planMatch({ id: `s${i}`, seed: `s${i}`, home: t[3]!, away: t[7]!, userSide: "home", logEvents: true });
    for (const item of buildScript(p, "home", DEFAULT_SETTINGS).items) {
      if (item.t !== "moment") continue;
      for (const timing of [false, true]) {
        const html = wrap(<MomentView setup={withTiming(item.setup, timing)} intro={item.intro} homeName={p.home.name} awayName={p.away.name} onDone={() => {}} />);
        expect(html).toContain(item.setup.kind === "finish" ? "Finish" : "Final ball");
      }
      if (item.setup.kind === "final_ball") {
        const a = p.arrivals[item.arrivalIndex]!;
        const finish = buildFinish(p, a, a.shooter, a.xg);
        expect(wrap(<MomentView setup={finish} intro="x" homeName="h" awayName="a" onDone={() => {}} />)).toContain("Far corner");
      }
    }
  }
});

test("hidden information is not drawn on the pitch", () => {
  // A hidden option shows a question mark and never names its receiver.
  for (let i = 0; i < 100; i++) {
    const t = generateLeague(`h${i}`, 16);
    const p = planMatch({ id: `h${i}`, seed: `h${i}`, home: t[3]!, away: t[7]!, userSide: "home", logEvents: true });
    for (const item of buildScript(p, "home", DEFAULT_SETTINGS).items) {
      if (item.t !== "moment" || item.setup.kind !== "final_ball") continue;
      const hidden = item.setup.options.find((o) => !o.visible);
      if (!hidden) continue;
      const html = wrap(<MomentView setup={item.setup} intro="x" homeName="h" awayName="a" onDone={() => {}} />);
      expect(html).toContain("Not spotted");
      expect(html).not.toContain(hidden.label);
      return;
    }
  }
  throw new Error("no hidden option found");
});

test("report renders goals, moments and the log", () => {
  const goals = script.items.flatMap((i) => (i.t === "line" && i.goal ? [i.goal] : []));
  const html = wrap(<Report summary={{ plan, goals, moments: [], autoScore: { home: plan.homeGoals, away: plan.awayGoals }, momentCount: 5 }} onAgain={() => {}} onReplay={() => {}} onSetup={() => {}} />);
  expect(html).toContain("Every goal, explained");
  expect(html).toContain("Match log");
});
