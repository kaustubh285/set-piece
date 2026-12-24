import { describe, expect, test } from "bun:test";
import {
  DEFAULT_SETTINGS,
  FORMATIONS,
  autoLineup,
  buildMoment,
  buildPenalty,
  buildScript,
  buildTakeOn,
  generateTeam,
  lineupTeam,
  momentOutcomeItems,
  planMatch,
  resolveMoment,
  selectMoments,
  teamRatings,
  type Team,
} from "../src";

const base = generateTeam("sq", "h", "Home FC", 11);
const away = generateTeam("sq", "a", "Away FC", 9);
const plan = (i: number) => planMatch({ id: `q${i}`, seed: "squad", home: base, away, logEvents: true });

describe("ratings state", () => {
  test("full condition and neutral morale change nothing", () => {
    const explicit: Team = { ...base, players: base.players.map((p) => ({ ...p, condition: 100, morale: 50 })) };
    expect(teamRatings(explicit)).toEqual(teamRatings(base));
  });

  test("tired players lower ratings, and morale only moves finishing through composure", () => {
    const tired: Team = { ...base, players: base.players.map((p) => ({ ...p, condition: 40 })) };
    const r0 = teamRatings(base);
    const r1 = teamRatings(tired);
    expect(r1.attack[2]!).toBeLessThan(r0.attack[2]!);
    expect(r1.defense[1]!).toBeLessThan(r0.defense[1]!);

    const happy: Team = { ...base, players: base.players.map((p) => ({ ...p, morale: 100 })) };
    const rh = teamRatings(happy);
    expect(rh.finishing).toBeGreaterThan(r0.finishing);
    expect(rh.attack).toEqual(r0.attack);
    expect(rh.defense).toEqual(r0.defense);
  });

  test("tactics trade attack for defense, and high pressing tires the team sooner", () => {
    const attacking: Team = { ...base, tactics: { mentality: 1, press: 1 } };
    const r0 = teamRatings(base);
    const ra = teamRatings(attacking);
    expect(ra.attack[2]!).toBeGreaterThan(r0.attack[2]!);
    expect(ra.defense[2]!).toBeLessThan(r0.defense[2]!);
    const press: Team = { ...base, tactics: { mentality: 0, press: 2 } };
    expect(teamRatings(press).defense[1]!).toBeGreaterThan(r0.defense[1]!);
    expect(teamRatings(press).stamina).toBeLessThan(r0.stamina);
  });

  test("defaults for tactics are exactly neutral", () => {
    expect(teamRatings({ ...base, tactics: { mentality: 0, press: 1 } })).toEqual(teamRatings(base));
  });
});

describe("lineups", () => {
  test("auto lineup fills the formation with fit players", () => {
    for (const f of Object.keys(FORMATIONS) as (keyof typeof FORMATIONS)[]) {
      const ids = autoLineup(base, f);
      expect(ids.length).toBe(11);
      const team = lineupTeam(base, ids);
      const xi = team.players.slice(0, 11);
      expect(xi.filter((p) => p.pos === "GK").length).toBe(1);
      expect(xi.filter((p) => p.pos === "DF").length).toBe(FORMATIONS[f].DF);
      expect(xi.filter((p) => p.pos === "MF").length).toBe(FORMATIONS[f].MF);
      expect(xi.filter((p) => p.pos === "FW").length).toBe(FORMATIONS[f].FW);
      expect(xi[0]!.pos).toBe("GK");
      expect(team.players.length).toBe(base.players.length);
    }
  });

  test("injured players are never picked while a fit one exists", () => {
    const hurt = { ...base, players: base.players.map((p, i) => (i === 9 || i === 10 ? { ...p, injuredWeeks: 3 } : p)) };
    const ids = autoLineup(hurt);
    expect(ids).not.toContain(base.players[9]!.id);
    expect(ids).not.toContain(base.players[10]!.id);
    expect(ids.length).toBe(11);
  });
});

describe("penalties and take-ons", () => {
  const penalties = () => {
    const out: { p: ReturnType<typeof plan>; a: ReturnType<typeof plan>["arrivals"][number] }[] = [];
    for (let i = 0; i < 400 && out.length < 20; i++) {
      const p = plan(i);
      for (const a of p.arrivals.filter((x) => x.penalty)) out.push({ p, a });
    }
    return out;
  };

  test("about 0.3 penalties a match, always a shot, priced near 76%", () => {
    let pens = 0, matches = 300;
    for (let i = 0; i < matches; i++) for (const a of plan(i).arrivals) if (a.penalty) {
      pens++;
      expect(a.shotAway).toBe(true);
      expect(a.xg).toBeCloseTo(0.76, 5);
      expect(a.pGoal).toBeGreaterThan(0.5);
      expect(a.pGoal).toBeLessThan(0.94);
    }
    expect(pens / matches).toBeGreaterThan(0.2);
    expect(pens / matches).toBeLessThan(0.45);
  });

  test("a penalty moment always shows the keeper's tendency, hides the dive, and resolves purely", () => {
    const list = penalties();
    expect(list.length).toBeGreaterThan(0);
    for (const { p, a } of list) {
      const s = buildPenalty(p, a);
      expect(s.kind).toBe("penalty");
      expect(s.options.length).toBe(3);
      const t = s.penalty!.tendency;
      expect(t.left + t.center + t.right).toBeCloseTo(1, 9);
      const r1 = resolveMoment(s, "left", null);
      const r2 = resolveMoment(structuredClone(s), "left", null);
      expect(r2).toEqual(r1);
      expect(r1.next).toBeUndefined();
    }
  });

  test("a penalty moment is always chosen by the director for the user", () => {
    for (const { p, a } of penalties()) {
      if (a.side === "home") expect(selectMoments(p, "home", 5).has(a.index)).toBe(true);
    }
  });

  test("a take-on leads to a finish when it works, and shows what the defender was doing", () => {
    let worked = 0;
    for (let i = 0; i < 200 && worked < 5; i++) {
      const p = plan(i);
      for (const a of p.arrivals.filter((x) => x.side === "home" && !x.penalty)) {
        const s = buildTakeOn(p, a);
        expect(s.options.length).toBe(4);
        for (const o of s.options) {
          const r = resolveMoment(s, o.id, null);
          if (r.success) {
            expect(r.next).toBeDefined();
            expect(r.reveal.length).toBeGreaterThan(0);
            worked++;
          } else {
            expect(r.next).toBeUndefined();
          }
        }
      }
    }
    expect(worked).toBeGreaterThan(0);
  });

  test("every kind of moment gets an intro and an outcome line", () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 300 && kinds.size < 4; i++) {
      const p = plan(i);
      const script = buildScript(p, "home", { ...DEFAULT_SETTINGS, momentCount: 9, defenseCount: 0 });
      for (const it of script.items) {
        if (it.t !== "moment") continue;
        kinds.add(it.setup.kind);
        expect(it.intro.length).toBeGreaterThan(5);
        const opt = it.setup.options.find((o) => o.visible)!;
        const out = momentOutcomeItems(p, it.setup, resolveMoment(it.setup, opt.id, null));
        expect(out.length).toBe(1);
        expect(buildMoment(p, p.arrivals[it.arrivalIndex]!).hash).toBe(it.setup.hash);
      }
    }
    expect([...kinds].sort()).toEqual(["final_ball", "finish", "penalty", "take_on"]);
  });
});
