import { describe, expect, test } from "bun:test";
import { contestOdds, generateTeam, simulateMatch, stream } from "../src";

const home = generateTeam("test", "h", "Home FC", 11);
const away = generateTeam("test", "a", "Away FC", 9);

describe("rng", () => {
  test("same seed and path give the same numbers", () => {
    const a = stream("s", "x");
    const b = stream("s", "x");
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });

  test("named streams are independent: extra rolls in one never shift another", () => {
    const a1 = stream("s", "match", "contest");
    const other = stream("s", "match", "time");
    for (let i = 0; i < 50; i++) other.next();
    const a2 = stream("s", "match", "contest");
    expect(a1.next()).toBe(a2.next());
  });
});

describe("fairness invariants", () => {
  test("side swap: which side the user manages changes nothing, seed for seed", () => {
    for (let i = 0; i < 200; i++) {
      const base = { id: `m${i}`, seed: `swap-${i}`, home, away, logEvents: true };
      const none = simulateMatch(base);
      const asHome = simulateMatch({ ...base, userSide: "home" });
      const asAway = simulateMatch({ ...base, userSide: "away" });
      expect(asHome.hash).toBe(none.hash);
      expect(asAway.hash).toBe(none.hash);
      expect(asAway.events).toEqual(none.events);
    }
  });

  test("score-blind ability: a contest is a pure function of attack, defense and base", () => {
    const input = { attack: 11, defense: 9, base: 0.5 };
    expect(contestOdds({ ...input, score: 5, isUser: true } as typeof input)).toBe(contestOdds(input));
    expect(Object.keys(input).sort()).toEqual(["attack", "base", "defense"]);
  });

  test("mirror: the same two teams with roles reversed play by the same rules", () => {
    // Over many matches, the stronger team wins about as often at home as the
    // mirror fixture's stronger team does, once home advantage is accounted for.
    let strongerHome = 0;
    let strongerAway = 0;
    const n = 600;
    for (let i = 0; i < n; i++) {
      const a = simulateMatch({ id: `a${i}`, seed: "mirror", home, away });
      const b = simulateMatch({ id: `b${i}`, seed: "mirror", home: away, away: home });
      if (a.homeGoals > a.awayGoals) strongerHome++;
      if (b.awayGoals > b.homeGoals) strongerAway++;
    }
    // Stronger team wins at home more often than away, by roughly the home edge, not wildly.
    expect(strongerHome).toBeGreaterThan(strongerAway);
    expect(strongerHome / n - strongerAway / n).toBeLessThan(0.2);
  });
});

describe("golden replays", () => {
  test("a stored match replays to an identical event log hash", () => {
    const r = simulateMatch({ id: "golden-1", seed: "golden", home, away, logEvents: true });
    const again = simulateMatch({ id: "golden-1", seed: "golden", home, away });
    expect(again.hash).toBe(r.hash);
    expect(r.hash).toBe("bf9bd5a6");
  });

  test("every event carries its odds and roll", () => {
    const r = simulateMatch({ id: "log", seed: "log", home, away, logEvents: true });
    expect(r.events.length).toBeGreaterThan(50);
    for (const e of r.events) {
      expect(e.odds).toBeGreaterThan(0);
      expect(e.odds).toBeLessThan(1);
      expect(e.roll).toBeGreaterThanOrEqual(0);
      expect(e.roll).toBeLessThan(1);
    }
    const goals = r.events.filter((e) => e.kind === "goal").length;
    expect(goals).toBe(r.homeGoals + r.awayGoals);
  });
});
