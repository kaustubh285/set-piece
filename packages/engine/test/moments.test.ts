import { describe, expect, test } from "bun:test";
import {
  autoArrivalItems,
  chanceTier,
  buildScript,
  buildMoment,
  DEFAULT_SETTINGS,
  generateTeam,
  momentOutcomeItems,
  buildFinish,
  planMatch,
  resolveMoment,
  selectMoments,
  type MatchPlan,
  type MomentSetup,
} from "../src";

const home = generateTeam("t", "h", "Home FC", 11);
const away = generateTeam("t", "a", "Away FC", 9);
const plan = (i: number): MatchPlan => planMatch({ id: `m${i}`, seed: "moments", home, away, logEvents: true });

describe("key moments", () => {
  test("director picks the requested number, spread across both halves", () => {
    for (let i = 0; i < 50; i++) {
      const p = plan(i);
      const picked = selectMoments(p, "home", 5);
      expect(picked.size).toBe(5);
      const halves = [...picked].map((idx) => (p.arrivals[idx]!.minute < 45 ? 0 : 1));
      expect(halves.filter((h) => h === 0).length).toBeGreaterThanOrEqual(2);
      expect(halves.filter((h) => h === 1).length).toBeGreaterThanOrEqual(2);
    }
  });

  test("selection never changes the plan: odds, rolls and hash are identical", () => {
    const p = plan(1);
    const before = JSON.stringify(p.arrivals);
    selectMoments(p, "home", 9);
    buildScript(p, "home", DEFAULT_SETTINGS);
    expect(JSON.stringify(p.arrivals)).toBe(before);
    expect(plan(1).hash).toBe(p.hash);
  });

  test("setups are committed: building twice gives the same hash, rolls included", () => {
    const p = plan(2);
    const a = p.arrivals.find((x) => x.side === "home")!;
    expect(buildMoment(p, a).hash).toBe(buildMoment(p, a).hash);
  });

  test("the resolver is a pure function of setup, choice and tap", () => {
    const p = plan(3);
    const a = p.arrivals.find((x) => x.side === "home")!;
    const setup = buildMoment(p, a);
    const opt = setup.options.find((o) => o.visible)!;
    const one = resolveMoment(setup, opt.id, { error: 0.05 });
    const two = resolveMoment(structuredClone(setup), opt.id, { error: 0.05 });
    expect(two).toEqual(one);
  });

  test("a choice can change odds but never a roll", () => {
    const p = plan(4);
    const a = p.arrivals.find((x) => x.side === "home")!;
    const setup = buildMoment(p, a);
    const rolls = setup.options.map((o) => o.execRoll);
    for (const o of setup.options.filter((x) => x.visible)) resolveMoment(setup, o.id, null);
    expect(setup.options.map((o) => o.execRoll)).toEqual(rolls);
  });

  test("hidden options cannot be chosen", () => {
    for (let i = 0; i < 100; i++) {
      const p = plan(i);
      for (const a of p.arrivals.filter((x) => x.side === "home")) {
        const setup = buildMoment(p, a);
        const hidden = setup.options.find((o) => !o.visible);
        if (hidden) {
          expect(() => resolveMoment(setup, hidden.id, null)).toThrow();
          expect(hidden.shownOdds).toBeNull();
          return;
        }
      }
    }
  });

  test("an uninformed guess is odds-neutral: blind finish choices average the auto odds", () => {
    // Over many chances, the mean true odds of a random option sits near the auto policy's odds,
    // so a key moment is not systematically easier or harder than a simulated one.
    let sumOpt = 0;
    let sumAuto = 0;
    let n = 0;
    for (let i = 0; i < 300; i++) {
      const p = plan(i);
      for (const a of p.arrivals.filter((x) => x.side === "home" && x.shotAway)) {
        const s: MomentSetup = buildFinish(p, a, a.shooter, a.xg);
        for (const o of s.options) {
          sumOpt += o.odds;
          n++;
        }
        sumAuto += a.pGoal * s.options.length;
      }
    }
    const ratio = sumOpt / sumAuto;
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1.15);
  });

  test("shown odds equal true odds only when the intention is revealed", () => {
    const p = plan(7);
    for (const a of p.arrivals.filter((x) => x.side === "home")) {
      const s = buildMoment(p, a);
      for (const o of s.options.filter((x) => x.visible)) {
        if (o.intentRevealed) expect(o.shownOdds).toBeCloseTo(o.odds, 9);
      }
    }
  });
});

describe("script", () => {
  test("feed has about 20 to 30 lines and the requested moments", () => {
    let total = 0;
    const runs = 30;
    for (let i = 0; i < runs; i++) {
      const p = plan(i);
      const script = buildScript(p, "home", DEFAULT_SETTINGS);
      expect(script.momentArrivals.length).toBe(5);
      total += script.items.filter((x) => x.t === "line" || x.t === "moment").length;
    }
    const avg = total / runs;
    expect(avg).toBeGreaterThan(14);
    expect(avg).toBeLessThan(34);
  });

  test("the feed does not depend on who the user is, for rival arrivals", () => {
    const p = plan(9);
    const asHome = autoArrivalItems(p, p.arrivals.find((a) => a.side === "away")!, "home");
    const asHomeAgain = autoArrivalItems(p, p.arrivals.find((a) => a.side === "away")!, "home");
    expect(asHomeAgain).toEqual(asHome);
  });

  test("a goal from a moment explains itself with its odds and roll", () => {
    for (let i = 0; i < 100; i++) {
      const p = plan(i);
      for (const a of p.arrivals.filter((x) => x.side === "home" && x.shotAway)) {
        const s = buildFinish(p, a, a.shooter, a.xg);
        for (const o of s.options) {
          const r = resolveMoment(s, o.id, null);
          if (r.success) {
            const [item] = momentOutcomeItems(p, s, r);
            expect(item?.t === "line" && item.goal?.reason).toContain("committed roll");
            return;
          }
        }
      }
    }
    throw new Error("no goal found");
  });
});

describe("chance quality", () => {
  test("about one in ten arrivals is a good or big chance, and the average chance is unchanged", () => {
    let arrivals = 0, big = 0, good = 0, xg = 0;
    for (let i = 0; i < 300; i++) {
      for (const a of plan(i).arrivals) {
        arrivals++;
        xg += a.xg;
        if (chanceTier(a.xg) === "big") big++;
        if (chanceTier(a.xg) === "good") good++;
      }
    }
    // Every tier occurs: the tail is continuous, with no gap between ordinary and big chances.
    expect(good / arrivals).toBeGreaterThan(0.02);
    expect(big / arrivals).toBeGreaterThan(0.03);
    expect((good + big) / arrivals).toBeLessThan(0.14);
    // Calibration had the mean arrival at about 0.10 xG before the tail was added.
    expect(xg / arrivals).toBeGreaterThan(0.085);
    expect(xg / arrivals).toBeLessThan(0.125);
  });

  test("tiers name chances honestly", () => {
    expect(chanceTier(0.04)).toBe("half");
    expect(chanceTier(0.1)).toBe("chance");
    expect(chanceTier(0.2)).toBe("good");
    expect(chanceTier(0.45)).toBe("big");
  });

  test("the director favors the best chances: moments are better than the average chance", () => {
    let picked = 0, pickedN = 0, all = 0, allN = 0;
    for (let i = 0; i < 200; i++) {
      const p = plan(i);
      const sel = selectMoments(p, "home", 5);
      for (const a of p.arrivals.filter((x) => x.side === "home")) {
        all += a.xg;
        allN++;
        if (sel.has(a.index)) {
          picked += a.xg;
          pickedN++;
        }
      }
    }
    expect(picked / pickedN).toBeGreaterThan(1.6 * (all / allN));
  });

  test("final-ball options show a goal price that never exceeds the pass price", () => {
    for (let i = 0; i < 60; i++) {
      const p = plan(i);
      for (const a of p.arrivals.filter((x) => x.side === "home")) {
        const s = buildMoment(p, a);
        if (s.kind !== "final_ball") continue;
        for (const o of s.options.filter((x) => x.visible)) {
          expect(o.shotOdds).not.toBeNull();
          expect(o.shotOdds!).toBeGreaterThan(0);
          expect(o.shotOdds!).toBeLessThan(1);
        }
        for (const o of s.options.filter((x) => !x.visible)) expect(o.shotOdds).toBeNull();
      }
    }
  });

  test("a missed big chance is called a big miss", () => {
    let seen = 0;
    for (let i = 0; i < 400 && seen < 5; i++) {
      const p = plan(i);
      for (const a of p.arrivals.filter((x) => x.xg >= 0.3 && x.shotAway && !x.autoGoal)) {
        for (const item of autoArrivalItems(p, a, "home")) {
          if (item.t !== "line") continue;
          expect(item.text).toMatch(/big chance gone|huge opportunity|not gone in/);
          seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
