import { describe, expect, test } from "bun:test";
import {
  DEFAULT_SETTINGS, MAX_SUBS, benchOf, buildScript, fatigueFactor, generateTeam, lineupTeam, minutesPlayed, planMatch, teamRatings, type Sub,
} from "../src";

const home = lineupTeam(generateTeam("t", "h", "Home FC", 11));
const away = lineupTeam(generateTeam("t", "a", "Away FC", 9));
const base = (i: number, subs?: Sub[]) => planMatch({ id: `s${i}`, seed: "subs", home, away, logEvents: true, subs });
const bench = benchOf(home);
const starters = home.players.slice(0, 11);
const outfield = starters.find((p) => p.pos === "MF")!;
const sameRole = bench.find((p) => p.pos === "MF")!;

describe("substitutions", () => {
  test("the bench is fit, outside the XI and has a goalkeeper", () => {
    expect(bench.length).toBeGreaterThan(0);
    for (const p of bench) expect(starters.some((x) => x.id === p.id)).toBe(false);
    expect(bench.some((p) => p.pos === "GK")).toBe(true);
  });

  test("no subs is the match that was always played", () => {
    for (let i = 0; i < 20; i++) {
      expect(base(i).hash).toBe(base(i, []).hash);
      expect(base(i).subs).toEqual([]);
    }
  });

  test("a sub never rewrites what has already happened", () => {
    for (let i = 0; i < 40; i++) {
      const plain = base(i);
      const withSub = base(i, [{ side: "home", minute: 60, out: outfield.id, in: sameRole.id }]);
      expect(withSub.subs.length).toBe(1);
      const before = (p: typeof plain) => p.events.filter((e) => e.minute <= 60).map((e) => `${e.minute}|${e.kind}|${e.odds}|${e.roll}`);
      expect(before(withSub)).toEqual(before(plain));
    }
  });

  test("who was on the pitch is remembered for each chance", () => {
    let seenBefore = 0, seenAfter = 0;
    for (let i = 0; i < 40; i++) {
      const p = base(i, [{ side: "home", minute: 60, out: outfield.id, in: sameRole.id }]);
      for (const a of p.arrivals) {
        const ids = a.xi.home.map((x) => x.id);
        if (a.minute < 59) { expect(ids).toContain(outfield.id); expect(ids).not.toContain(sameRole.id); seenBefore++; }
        if (a.minute > 61) { expect(ids).not.toContain(outfield.id); expect(ids).toContain(sameRole.id); seenAfter++; }
        expect(a.xi.home.length).toBe(11);
        expect(a.xi.away.length).toBe(11);
      }
    }
    expect(seenBefore).toBeGreaterThan(0);
    expect(seenAfter).toBeGreaterThan(0);
  });

  test("rule breakers are ignored: bad ids, keeper for outfield, outfield for keeper, a fourth sub", () => {
    const gkOn = starters.find((p) => p.pos === "GK")!;
    const gkBench = bench.find((p) => p.pos === "GK")!;
    const outs = starters.filter((p) => p.pos !== "GK");
    const ins = bench.filter((p) => p.pos !== "GK");
    const subs: Sub[] = [
      { side: "home", minute: 50, out: "nobody", in: ins[0]!.id },
      { side: "home", minute: 50, out: outs[0]!.id, in: gkBench.id },
      { side: "home", minute: 50, out: gkOn.id, in: ins[0]!.id },
      { side: "home", minute: 55, out: outs[0]!.id, in: ins[0]!.id },
      { side: "home", minute: 60, out: outs[1]!.id, in: ins[1]!.id },
      { side: "home", minute: 65, out: outs[2]!.id, in: ins[2]!.id },
      { side: "home", minute: 70, out: outs[3]!.id, in: ins[3]!.id },
    ];
    const p = base(1, subs);
    expect(p.subs.length).toBe(MAX_SUBS);
    expect(p.subs.map((s) => s.in)).toEqual([ins[0]!.id, ins[1]!.id, ins[2]!.id]);
  });

  test("a keeper can be replaced by the spare keeper", () => {
    const gkOn = starters.find((p) => p.pos === "GK")!;
    const gkBench = bench.find((p) => p.pos === "GK")!;
    const p = base(2, [{ side: "home", minute: 30, out: gkOn.id, in: gkBench.id }]);
    expect(p.subs.length).toBe(1);
    const late = p.arrivals.find((a) => a.minute > 31)!;
    expect(late.xi.home.some((x) => x.id === gkBench.id)).toBe(true);
    expect(late.xi.home.some((x) => x.id === gkOn.id)).toBe(false);
  });

  test("fresh legs: a rested substitute lifts the side's fatigue factor", () => {
    const tired = structuredClone(home);
    for (const p of tired.players.slice(0, 11)) p.attrs.stamina = 4;
    for (const p of tired.players.slice(11)) p.attrs.stamina = 20;
    const t = lineupTeam(tired, tired.players.slice(0, 11).map((p) => p.id));
    const mf = t.players.slice(0, 11).find((p) => p.pos === "MF")!;
    const inn = benchOf(t).find((p) => p.pos === "MF")!;
    let checked = 0;
    for (let i = 0; i < 40; i++) {
      const p = planMatch({ id: `f${i}`, seed: "subs", home: t, away, logEvents: true, subs: [{ side: "home", minute: 30, out: mf.id, in: inn.id }] });
      const a = p.arrivals.find((x) => x.side === "home" && x.minute > 80);
      if (!a) continue;
      const without = fatigueFactor(teamRatings(t).stamina, a.minute);
      expect(a.finishAdj.fatigue).toBeGreaterThan(without);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  test("minutes played: starters 90 unless taken off, subs the rest", () => {
    const m = minutesPlayed(starters, [{ side: "home", minute: 60, out: outfield.id, in: sameRole.id }], "home");
    expect(m.get(outfield.id)).toBe(60);
    expect(m.get(sameRole.id)).toBe(30);
    expect(m.get(starters[0]!.id)).toBe(90);
  });
});

describe("a match under way", () => {
  test("resuming keeps the moment budget and never revisits the past", () => {
    for (let i = 0; i < 20; i++) {
      const plan = base(i);
      const s = { ...DEFAULT_SETTINGS, momentCount: 5, defenseCount: 2 };
      const full = buildScript(plan, "home", s);
      const cut = 50;
      const shown = full.items.filter((it) => (it.t === "line" ? it.minute <= cut : it.t === "moment" ? it.setup.minute <= cut : it.t === "halftime"));
      const usedA = shown.filter((it) => it.t === "moment" && it.setup.side === "home").length;
      const usedD = shown.filter((it) => it.t === "moment" && it.setup.side === "away").length;
      const rest = buildScript(plan, "home", s, { minute: cut, moments: usedA, defense: usedD });
      for (const it of rest.items) {
        if (it.t === "line") expect(it.minute).toBeGreaterThan(cut);
        if (it.t === "moment") expect(it.setup.minute).toBeGreaterThan(cut);
        expect(it.t).not.toBe("halftime");
      }
      expect(rest.items.at(-1)!.t).toBe("fulltime");
      const moments = rest.items.filter((it) => it.t === "moment");
      expect(usedA + moments.filter((it) => it.t === "moment" && it.setup.side === "home").length).toBeLessThanOrEqual(5);
    }
  });
});

describe("changing a match under way, as the match screen does it", () => {
  const s = { ...DEFAULT_SETTINGS, momentCount: 5, defenseCount: 2 };
  const minuteOf = (it: any) => (it.t === "line" ? it.minute : it.t === "moment" ? it.setup.minute : null);

  test("shown items stay, the rest is rebuilt, and the feed stays in order with no repeated chances", () => {
    for (let i = 0; i < 30; i++) {
      const plan = base(i);
      const old = buildScript(plan, "home", s);
      // The manager acts after some number of items have been shown.
      for (const cursor of [3, Math.floor(old.items.length / 2), old.items.length - 3]) {
        const shown = old.items.slice(0, cursor);
        // The screen's clock is the last feed line, and a moment adds an intro line at its own minute.
        const at = Math.max(shown.some((it) => it.t === "halftime") ? 45 : 0, ...shown.map((it) => minuteOf(it) ?? 0));
        const next = planMatch({ id: `s${i}`, seed: "subs", home, away, logEvents: true, subs: [{ side: "home", minute: at, out: outfield.id, in: sameRole.id }], changes: [{ side: "home", minute: at, tactics: { mentality: 1, press: 2 } }] });
        const moments = shown.filter((it) => it.t === "moment");
        const rest = buildScript(next, "home", s, { minute: at, moments: moments.filter((it) => it.t === "moment" && it.setup.side === "home").length, defense: moments.filter((it) => it.t === "moment" && it.setup.side === "away").length });
        const items = [...shown, ...rest.items];

        // Order: minutes never go backwards (ignoring items with no minute).
        let last = -1;
        for (const it of items) {
          const m = minuteOf(it);
          if (m === null) continue;
          expect(m).toBeGreaterThanOrEqual(last - 1e-9);
          last = m;
        }
        // No chance is played twice, and the budget holds.
        const idx = items.filter((it) => it.t === "moment").map((it) => (it as any).arrivalIndex);
        expect(new Set(idx).size).toBe(idx.length);
        expect(items.filter((it) => it.t === "moment" && it.setup.side === "home").length).toBeLessThanOrEqual(5);
        expect(items.filter((it) => it.t === "moment" && it.setup.side === "away").length).toBeLessThanOrEqual(2);
        // One half-time and one full-time.
        expect(items.filter((it) => it.t === "halftime").length).toBe(1);
        expect(items.filter((it) => it.t === "fulltime").length).toBe(1);
        // The chances already shown are the same chances in the new plan.
        for (const a of plan.arrivals.filter((x) => x.minute <= at)) {
          const b = next.arrivals[a.index]!;
          expect(b.minute).toBe(a.minute);
          expect(b.autoGoal).toBe(a.autoGoal);
          expect(b.xg).toBe(a.xg);
        }
      }
    }
  });

  test("a tactical change is recorded and shifts later ratings, not earlier ones", () => {
    const p = planMatch({ id: "tc", seed: "subs", home, away, logEvents: true, changes: [{ side: "home", minute: 60, tactics: { mentality: 1, press: 2 } }] });
    expect(p.changes.length).toBe(1);
    expect(p.changes[0]!.minute).toBeGreaterThanOrEqual(60);
    const plain = planMatch({ id: "tc", seed: "subs", home, away, logEvents: true });
    const before = (q: typeof p) => q.events.filter((e) => e.minute <= 60).map((e) => `${e.minute}|${e.odds}|${e.roll}`);
    expect(before(p)).toEqual(before(plain));
  });
});
