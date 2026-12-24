import { describe, expect, test } from "bun:test";
import {
  WEEKS,
  createSeason,
  finishWeek,
  leagueTable,
  nextSeason,
  planMatch,
  quickWeek,
  setFormation,
  setTraining,
  userFixture,
  userMatchInput,
  userTeam,
  validLineup,
  type SeasonState,
} from "../src";

/** Sacking is off so these tests can follow a full season whatever the results. */
const play = (s: SeasonState, weeks = WEEKS) => {
  s = { ...s, board: { ...s.board, canSack: false } };
  for (let i = 0; i < weeks; i++) s = quickWeek(s);
  return s;
};

describe("season", () => {
  test("a new career is deterministic and starts below the top of the league", () => {
    const a = createSeason("career-1");
    const b = createSeason("career-1");
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.teams.length).toBe(64);
    expect(a.tiers.map((t) => t.length)).toEqual([16, 16, 16, 16]);
    expect(a.tiers[3]).toContain(a.userTeamId);
    expect(new Set(a.teams.map((t) => t.name)).size).toBe(64);
    expect(a.lineup.length).toBe(11);
    expect(a.objective.targetPosition).toBeGreaterThanOrEqual(1);
  });

  test("every round has each club playing exactly once, and a season is 30 matches each", () => {
    const s = createSeason("fix");
    for (let r = 0; r < WEEKS; r++) {
      const ids = s.fixtures.filter((f) => f.round === r).flatMap((f) => [f.home, f.away]);
      expect(new Set(ids).size).toBe(64);
      expect(ids.length).toBe(64);
    }
    const done = play(s);
    expect(done.week).toBe(WEEKS);
    expect(done.results.length).toBe(WEEKS * 8 * 4);
    for (let t = 0; t < 4; t++) for (const row of leagueTable(done, t)) expect(row.played).toBe(30);
  });

  test("points add up: every match hands out 2 or 3 points", () => {
    const done = play(createSeason("pts"));
    for (let t = 0; t < 4; t++) {
      const pts = leagueTable(done, t).reduce((n, r) => n + r.points, 0);
      const rs = done.results.filter((r) => r.tier === t);
      const draws = rs.filter((r) => r.homeGoals === r.awayGoals).length;
      expect(pts).toBe(rs.length * 3 - draws);
    }
  });

  test("a season is a pure function of the seed: same seed, same table", () => {
    const names = (s: SeasonState) => leagueTable(s, 3).map((r) => `${r.team.id}:${r.points}:${r.gf}`).join();
    expect(names(play(createSeason("same")))).toBe(names(play(createSeason("same"))));
    expect(names(play(createSeason("same")))).not.toBe(names(play(createSeason("other"))));
  });

  test("condition, morale and form stay in range all season", () => {
    const done = play(createSeason("range"));
    for (const t of done.teams) {
      for (const p of t.players) {
        expect(p.condition!).toBeGreaterThanOrEqual(0);
        expect(p.condition!).toBeLessThanOrEqual(100);
        expect(p.morale!).toBeGreaterThanOrEqual(0);
        expect(p.morale!).toBeLessThanOrEqual(100);
        expect(p.form!).toBeGreaterThan(3);
        expect(p.form!).toBeLessThanOrEqual(10);
        for (const v of Object.values(p.attrs)) {
          expect(v).toBeGreaterThanOrEqual(1);
          expect(v).toBeLessThanOrEqual(20);
        }
      }
    }
  });

  test("starters tire and the squad has to rotate: playing the same XI lowers their condition", () => {
    let s = createSeason("tired");
    const xi = new Set(s.lineup);
    s = setTraining(s, "balanced", "high");
    s = play(s, 8);
    const starters = userTeam(s).players.filter((p) => xi.has(p.id) && (p.injuredWeeks ?? 0) === 0);
    const bench = userTeam(s).players.filter((p) => !xi.has(p.id));
    const avg = (ps: typeof starters) => ps.reduce((n, p) => n + (p.condition ?? 100), 0) / ps.length;
    expect(avg(starters)).toBeLessThan(avg(bench));
  });

  test("injured players are swapped out of your lineup automatically", () => {
    let s = createSeason("injury");
    s = { ...s, board: { ...s.board, canSack: false } };
    for (let i = 0; i < 25 && s.week < WEEKS; i++) {
      s = quickWeek(s);
      const hurt = new Set(userTeam(s).players.filter((p) => (p.injuredWeeks ?? 0) > 0).map((p) => p.id));
      for (const id of validLineup(s)) expect(hurt.has(id)).toBe(false);
      expect(validLineup(s).length).toBe(11);
    }
  });

  test("young players grow faster than veterans, and growth is logged", () => {
    const start = createSeason("grow");
    const done = play(start);
    const gain = (age: (a: number) => boolean) => {
      let g = 0, n = 0;
      for (const t of done.teams) for (const p of t.players) {
        const before = start.teams.find((x) => x.id === t.id)!.players.find((x) => x.id === p.id)!;
        if (!age(before.age ?? 25)) continue;
        g += Object.values(p.attrs).reduce((a, b) => a + b, 0) - Object.values(before.attrs).reduce((a, b) => a + b, 0);
        n++;
      }
      return g / n;
    };
    expect(gain((a) => a <= 21)).toBeGreaterThan(gain((a) => a >= 30));
    expect(done.devLog.some((d) => d.text.startsWith("+1"))).toBe(true);
  });

  test("the user's match input respects the lineup, and the opponent plays its own XI", () => {
    let s = createSeason("input");
    s = setFormation(s, "4-3-3");
    const input = userMatchInput(s)!;
    const mine = input.userSide === "home" ? input.home : input.away;
    expect(mine.players.slice(0, 11).filter((p) => p.pos === "FW").length).toBe(3);
    expect(userFixture(s)).toBeDefined();
  });

  test("which side you manage never changes a rival match: sim twice, same result", () => {
    const s = createSeason("side");
    const input = userMatchInput(s)!;
    const a = planMatch({ ...input, userSide: "home" });
    const b = planMatch({ ...input, userSide: "away" });
    expect(a.hash).toBe(b.hash);
  });

  test("a second season carries the squad forward a year older", () => {
    const first = play(createSeason("two"));
    expect(first.phase).toBe("offseason");
    const second = nextSeason(first);
    expect(second.year).toBe(2);
    expect(second.week).toBe(0);
    expect(second.results.length).toBe(0);
    expect(second.history.length).toBe(1);
    expect(second.phase).toBe("season");
    // A player who stayed at the same club is a year older.
    const a = first.teams.find((t) => t.id === first.tiers[0]![0])!.players.find((p) => (p.contract?.expires ?? 0) > 1 && (p.age ?? 0) < 32)!;
    const after = second.teams.flatMap((t) => t.players).find((p) => p.id === a.id)!;
    expect(after.age).toBe((a.age ?? 25) + 1);
  });

  test("finishWeek does nothing once the season is over", () => {
    const done = play(createSeason("over"));
    expect(finishWeek(done).results.length).toBe(done.results.length);
  });
});

import { toggleStarter } from "../src";

describe("lineup toggling", () => {
  test("starting or benching always leaves a valid XI with the same shape", () => {
    let s = createSeason("toggle");
    const shape = (st: SeasonState) => {
      const ids = new Set(validLineup(st));
      return userTeam(st).players.filter((p) => ids.has(p.id)).map((p) => p.pos).sort().join("");
    };
    const before = shape(s);
    for (const p of [...userTeam(s).players]) {
      s = toggleStarter(s, p.id).season;
      const ids = validLineup(s);
      expect(ids.length).toBe(11);
      expect(new Set(ids).size).toBe(11);
      expect(shape(s)).toBe(before);
    }
  });

  test("an injured player cannot be started, and the note says so", () => {
    let s = createSeason("toggle2");
    const bench = userTeam(s).players.find((p) => !s.lineup.includes(p.id))!;
    s = { ...s, teams: s.teams.map((t) => (t.id === s.userTeamId ? { ...t, players: t.players.map((p) => (p.id === bench.id ? { ...p, injuredWeeks: 2 } : p)) } : t)) };
    const r = toggleStarter(s, bench.id);
    expect(r.season).toBe(s);
    expect(r.note).toContain("injured");
  });
});
