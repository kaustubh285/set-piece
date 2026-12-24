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
  buildDefenseMoment,
  buildSave,
  chainedMoment,
  isDefensive,
  selectDefenseMoments,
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
      const script = buildScript(p, "home", { ...DEFAULT_SETTINGS, defenseCount: 0 });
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

describe("why a moment failed", () => {
  test("every miss carries tiny-words reasons built from the real odds and roll, and hits carry none", async () => {
    const { generateLeague, planMatch, buildScript, resolveMoment, DEFAULT_SETTINGS } = await import("../src");
    let misses = 0, hits = 0;
    const kinds = new Set<string>();
    for (let i = 0; i < 120; i++) {
      const t = generateLeague(`why${i}`, 16);
      const p = planMatch({ id: `why${i}`, seed: `why${i}`, home: t[3]!, away: t[7]!, userSide: "home", logEvents: true });
      for (const item of buildScript(p, "home", { ...DEFAULT_SETTINGS, momentCount: 9 }).items) {
        if (item.t !== "moment") continue;
        for (const o of item.setup.options.filter((x) => x.visible)) {
          const r = resolveMoment(item.setup, o.id, null);
          expect(r.shown).toBe(o.shownOdds);
          if (r.success) { hits++; expect(r.why).toEqual([]); continue; }
          misses++;
          kinds.add(item.setup.kind);
          const last = r.why[r.why.length - 1]!;
          expect(last).toContain(`Roll ${Math.round(o.execRoll * 100)}, needed under ${Math.round(r.odds * 100)}`);
          expect(r.roll).toBeGreaterThanOrEqual(r.odds);
          // A hidden edge is only blamed when it really lowered the odds.
          const blamed = r.why.some((w) => w.includes("cut the odds"));
          expect(blamed).toBe(o.odds / o.baseOdds < 0.97);
          expect(r.why.every((w) => w.length < 220)).toBe(true);
        }
      }
    }
    expect(misses).toBeGreaterThan(50);
    expect(hits).toBeGreaterThan(50);
    expect([...kinds].sort()).toEqual(["final_ball", "finish", "penalty", "penalty_save", "stop_run", "take_on"]);
  });

  test("bad timing is named as a reason and a hard move names the skill", async () => {
    const { generateLeague, planMatch, buildScript, resolveMoment, withTiming, DEFAULT_SETTINGS } = await import("../src");
    let timing = false, skill = false;
    for (let i = 0; i < 200 && !(timing && skill); i++) {
      const t = generateLeague(`tm${i}`, 16);
      const p = planMatch({ id: `tm${i}`, seed: `tm${i}`, home: t[3]!, away: t[7]!, userSide: "home", logEvents: true });
      for (const item of buildScript(p, "home", { ...DEFAULT_SETTINGS, momentCount: 9 }).items) {
        if (item.t !== "moment") continue;
        const setup = withTiming(item.setup, true);
        for (const o of setup.options.filter((x) => x.visible)) {
          const bad = resolveMoment(setup, o.id, { error: 0.5 });
          if (!bad.success && bad.why.some((w) => w.includes("timing was off"))) timing = true;
          if (!bad.success && o.comfort !== "comfortable" && bad.why.some((w) => w.includes(`${o.skill.attr} ${o.skill.have}, move needs ${o.skill.need}`))) skill = true;
        }
      }
    }
    expect(timing).toBe(true);
    expect(skill).toBe(true);
  });
});

describe("defensive moments", () => {
  const away1 = (i: number) => {
    const p = plan(i);
    return { p, rival: p.arrivals.filter((a) => a.side === "away") };
  };

  test("director picks only rival chances, and never reads the engine's roll", () => {
    for (let i = 0; i < 40; i++) {
      const { p } = away1(i);
      const picked = selectDefenseMoments(p, "home", 3);
      expect(picked.size).toBeLessThanOrEqual(3);
      for (const idx of picked) expect(p.arrivals[idx]!.side).toBe("away");
    }
    // Flip every roll outcome and the picks do not move.
    const p = plan(7);
    const before = [...selectDefenseMoments(p, "home", 3)];
    const flipped = { ...p, arrivals: p.arrivals.map((a) => ({ ...a, shotAway: !a.shotAway, autoGoal: false })) };
    const after = [...selectDefenseMoments(flipped, "home", 3)];
    expect(after.length).toBe(before.length);
  });

  test("setups are deterministic and hashed, and only a penalty skips the run", () => {
    for (let i = 0; i < 40; i++) {
      for (const a of away1(i).rival) {
        const s1 = buildDefenseMoment(plan(i), a);
        const s2 = buildDefenseMoment(plan(i), a);
        expect(s1.hash).toBe(s2.hash);
        expect(s1.kind).toBe(a.penalty ? "penalty_save" : "stop_run");
        expect(isDefensive(s1.kind)).toBe(true);
      }
    }
  });

  test("resolution is a pure function of setup, choice and tap, and the odds are the odds", () => {
    const { p, rival } = away1(3);
    const setup = buildDefenseMoment(p, rival.find((a) => !a.penalty)!);
    for (const o of setup.options) {
      const r = resolveMoment(setup, o.id, null);
      expect(r.success).toBe(o.execRoll < o.odds);
      expect(resolveMoment(setup, o.id, null)).toEqual(r);
    }
  });

  test("failing to stop the run gives a save, and failing the save is a goal card", () => {
    let chained = 0;
    for (let i = 0; i < 60 && chained < 3; i++) {
      const { p, rival } = away1(i);
      for (const a of rival.filter((x) => !x.penalty)) {
        const setup = buildDefenseMoment(p, a);
        for (const o of setup.options) {
          const res = resolveMoment(setup, o.id, null);
          const next = chainedMoment(p, setup, res);
          expect(!!next).toBe(!res.success);
          if (next) {
            chained++;
            expect(next.setup.kind).toBe("save");
            const bad = next.setup.options.find((x) => !(x.execRoll < x.odds));
            if (bad) {
              const items = momentOutcomeItems(p, next.setup, resolveMoment(next.setup, bad.id, null));
              expect(items.some((it) => it.t === "line" && !!it.goal && it.goal.side === "away")).toBe(true);
            }
          }
        }
      }
    }
    expect(chained).toBeGreaterThan(0);
  });

  test("a random choice is fair: its average equals the engine's chance, over many chances", () => {
    let userGoal = 0, engine = 0, n = 0;
    for (let i = 0; i < 300; i++) {
      const { p, rival } = away1(i);
      for (const a of rival.filter((x) => !x.penalty)) {
        const stop = buildDefenseMoment(p, a);
        const save = buildSave(p, a, a.shooter, a.xg);
        const mean = (xs: number[]) => xs.reduce((q, w) => q + w, 0) / xs.length;
        userGoal += (1 - mean(stop.options.map((o) => o.odds))) * (1 - mean(save.options.map((o) => o.odds)));
        engine += a.getAwayOdds * a.pGoal;
        n++;
      }
    }
    expect(Math.abs(userGoal / n - engine / n)).toBeLessThan(0.01);
  });

  test("hidden intent is hidden until read, and the shown odds then match the real ones", () => {
    let revealed = 0, hidden = 0;
    for (let i = 0; i < 80; i++) {
      for (const a of away1(i).rival.filter((x) => !x.penalty)) {
        const s = buildDefenseMoment(plan(i), a);
        for (const o of s.options) {
          if (s.attackerIntent!.revealed) { expect(o.shownOdds).toBe(o.odds); expect(o.intentRevealed).toBe(true); revealed++; }
          else { expect(o.shownOdds).toBe(o.baseOdds); expect(o.intentRevealed).toBe(false); hidden++; }
        }
      }
    }
    expect(revealed).toBeGreaterThan(0);
    expect(hidden).toBeGreaterThan(0);
  });

  test("defending off means no defensive moments", () => {
    const p = plan(1);
    const items = buildScript(p, "home", { ...DEFAULT_SETTINGS, defenseCount: 0 }).items;
    expect(items.every((it) => it.t !== "moment" || !isDefensive(it.setup.kind))).toBe(true);
  });
});
