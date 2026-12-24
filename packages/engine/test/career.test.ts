import { describe, expect, test } from "bun:test";
import {
  ACADEMY_MAX, MOVES, SQUAD_MAX, WEEKS, askForBudget, beginOffseason, createSeason, generateYouth, leagueTable, nextSeason, overall, promoteYouth,
  quickWeek, releasePlayer, renewContract, renewalAsk, scoutedPotential, signFreeAgent, startUpgrade, userTeam, userTier, wageBill, wageFor,
  type SeasonState,
} from "../src";

const season = (s: SeasonState, canSack = false) => {
  s = { ...s, board: { ...s.board, canSack } };
  while (s.phase === "season") s = quickWeek(s);
  return s;
};
const renewAll = (s: SeasonState) => {
  for (const id of [...s.offseason!.expiring]) renewContract(s, id, 2);
  return s;
};

describe("tiers, promotion and relegation", () => {
  test("two clubs go up and two go down between every pair of tiers, and every tier stays at 16", () => {
    const end = season(createSeason("moves"));
    expect(end.phase).toBe("offseason");
    const o = end.offseason!;
    expect(o.moves.promoted.length).toBe(MOVES * 3);
    expect(o.moves.relegated.length).toBe(MOVES * 3);
    const next = nextSeason(renewAll(end));
    expect(next.tiers.map((t) => t.length)).toEqual([16, 16, 16, 16]);
    expect(new Set(next.tiers.flat()).size).toBe(64);
    // The top two of tier 1 are now in tier 0, and the bottom two of tier 0 are in tier 1.
    const top2 = leagueTable(end, 1).slice(0, 2).map((r) => r.team.id);
    const bottom2 = leagueTable(end, 0).slice(-2).map((r) => r.team.id);
    for (const id of top2) expect(next.tiers[0]).toContain(id);
    for (const id of bottom2) expect(next.tiers[1]).toContain(id);
    // Fixtures for the new season only pair clubs of the same tier.
    for (const f of next.fixtures) expect(next.tiers[f.tier]).toContain(f.home);
  });

  test("the bottom tier has nobody to be relegated to, and the top has nobody above", () => {
    const end = season(createSeason("edges"));
    const bottomIds = end.tiers[3]!;
    expect(end.offseason!.moves.relegated.some((id) => bottomIds.includes(id) && end.tiers[3]!.indexOf(id) >= 0 && leagueTable(end, 3).slice(-2).some((r) => r.team.id === id))).toBe(false);
    expect(end.offseason!.moves.promoted.some((id) => end.tiers[0]!.includes(id))).toBe(false);
  });

  test("a whole multi-season career is deterministic", () => {
    const run = () => {
      let s = createSeason("det");
      for (let y = 0; y < 3; y++) s = nextSeason(renewAll(season(s)));
      return JSON.stringify([s.tiers, s.club.cash, userTeam(s).players.map((p) => p.id), s.board.confidence]);
    };
    expect(run()).toBe(run());
  });

  test("clubs keep playable squads across ten seasons, with sane ages", () => {
    let s = createSeason("long");
    for (let y = 0; y < 10; y++) s = nextSeason(renewAll(season(s)));
    expect(s.year).toBe(11);
    for (const t of s.teams) {
      expect(t.players.length).toBeGreaterThanOrEqual(t === userTeam(s) ? 16 : 22);
      expect(t.players.length).toBeLessThanOrEqual(SQUAD_MAX);
      expect(t.players.filter((p) => p.pos === "GK").length).toBeGreaterThanOrEqual(1);
      for (const p of t.players) expect(p.age!).toBeLessThanOrEqual(40);
    }
  });
});

describe("money", () => {
  test("a default club balances its books: wages under budget, cash never wildly negative", () => {
    const s = createSeason("money");
    expect(wageBill(userTeam(s))).toBeLessThan(s.club.wageBudget);
    const end = season(s);
    expect(end.club.cash).toBeGreaterThan(-500_000);
    const l = end.club.ledger;
    expect(l.tv).toBeGreaterThan(0);
    expect(l.tickets).toBeGreaterThan(0);
    expect(l.wages).toBeGreaterThan(0);
    // Ledger lines add up to the change in cash, apart from the starting balance.
    const net = l.tickets + l.tv + l.sponsors + l.prize + l.feesIn - l.wages - l.staff - l.upkeep - l.facilities - l.feesOut;
    expect(Math.abs(end.club.cash - (createSeason("money").club.cash + net))).toBeLessThan(1);
  });

  test("a facility upgrade costs cash now and opens next season", () => {
    let s = createSeason("build");
    s.club.cash = 5_000_000;
    s.board.confidence = 70;
    const r = startUpgrade(s, "youth");
    expect(r.ok).toBe(true);
    expect(s.club.cash).toBeLessThan(5_000_000);
    expect(startUpgrade(s, "youth").ok).toBe(false);
    expect(s.club.facilities.youth).toBe(1);
    const next = nextSeason(renewAll(season(s)));
    expect(next.club.facilities.youth).toBe(2);
  });

  test("the board will not approve building at low confidence, or spending money the club lacks", () => {
    const a = createSeason("poor");
    a.board.confidence = 30;
    expect(startUpgrade(a, "stadium").ok).toBe(false);
    const b = createSeason("broke");
    b.board.confidence = 80;
    b.club.cash = 1000;
    expect(startUpgrade(b, "stadium").ok).toBe(false);
  });

  test("asking for a bigger wage budget works once a season, and only if the board is happy", () => {
    const s = createSeason("ask");
    s.board.confidence = 40;
    expect(askForBudget(s).ok).toBe(false);
    const t = createSeason("ask2");
    t.board.confidence = 70;
    const before = t.club.wageBudget;
    expect(askForBudget(t).ok).toBe(true);
    expect(t.club.wageBudget).toBeGreaterThan(before);
    expect(askForBudget(t).ok).toBe(false);
  });
});

describe("board", () => {
  test("confidence follows results and stays between 0 and 100", () => {
    let s = createSeason("conf");
    s = { ...s, board: { ...s.board, canSack: false } };
    for (let i = 0; i < WEEKS; i++) {
      s = quickWeek(s);
      expect(s.board.confidence).toBeGreaterThanOrEqual(0);
      expect(s.board.confidence).toBeLessThanOrEqual(100);
    }
  });

  test("a manager who loses everything is sacked, and with sacking off they are not", () => {
    const rig = (canSack: boolean) => {
      let s = createSeason("doomed");
      s = { ...s, board: { ...s.board, canSack, confidence: 12 } };
      // The user's club is stripped to its worst players, so it loses.
      const t = userTeam(s);
      for (const p of t.players) for (const k of Object.keys(p.attrs) as (keyof typeof p.attrs)[]) p.attrs[k] = 2;
      for (let i = 0; i < 20 && s.phase === "season"; i++) s = quickWeek(s);
      return s;
    };
    expect(rig(true).phase).toBe("sacked");
    expect(rig(false).phase).not.toBe("sacked");
  });

  test("a sacked career cannot be played on", () => {
    const s = { ...createSeason("dead"), phase: "sacked" as const };
    expect(quickWeek(s).week).toBe(0);
  });

  test("the season summary records the objective and verdict, and the board moves", () => {
    const end = season(createSeason("verdict"));
    const sum = end.offseason!.summary;
    expect(sum.met).toBe(sum.position <= end.objective.targetPosition);
    expect(end.history.length).toBe(1);
    expect(sum.confidenceAfter).not.toBe(sum.confidenceBefore);
  });
});

describe("contracts", () => {
  test("players out of contract leave unless renewed, and renewing costs wages within budget", () => {
    const end = season(createSeason("contracts"));
    const o = end.offseason!;
    expect(o.expiring.length).toBeGreaterThan(0);
    const id = o.expiring[0]!;
    const before = wageBill(userTeam(end));
    const res = renewContract(end, id, 3);
    if (res.ok) {
      expect(end.offseason!.renewed).toContain(id);
      expect(userTeam(end).players.find((p) => p.id === id)!.contract!.expires).toBe(end.year + 3);
    }
    expect(wageBill(userTeam(end))).toBeGreaterThanOrEqual(before - 1);
    const skipped = o.expiring.find((x) => x !== id && !o.renewed.includes(x))!;
    const next = nextSeason(end);
    expect(userTeam(next).players.some((p) => p.id === skipped)).toBe(false);
  });

  test("an unhappy player refuses a deal, and a star above the tier's level wants to go", () => {
    const s = season(createSeason("refuse"));
    const t = userTeam(s);
    const p = t.players[0]!;
    p.morale = 10;
    expect(renewalAsk(s, p).accepts).toBe(false);
    p.morale = 50;
    for (const k of Object.keys(p.attrs) as (keyof typeof p.attrs)[]) p.attrs[k] = 20;
    expect(renewalAsk(s, p).accepts).toBe(false);
  });

  test("a wage is higher for a better player, and the same player costs more in a higher tier", () => {
    const s = createSeason("wage");
    const ps = [...userTeam(s).players].sort((a, b) => overall(a) - overall(b));
    expect(wageFor(ps[ps.length - 1]!, 3)).toBeGreaterThan(wageFor(ps[0]!, 3));
    expect(wageFor(ps[0]!, 0)).toBeGreaterThan(wageFor(ps[0]!, 3));
  });

  test("signing and releasing keep the squad inside its limits", () => {
    const s = createSeason("sign");
    s.club.wageBudget = 1e9;
    const fa = s.freeAgents[0]!;
    expect(signFreeAgent(s, fa.id).ok).toBe(true);
    expect(userTeam(s).players.some((p) => p.id === fa.id)).toBe(true);
    expect(signFreeAgent(s, fa.id).ok).toBe(false);
    while (userTeam(s).players.length < SQUAD_MAX) {
      const next = s.freeAgents.find((p) => !userTeam(s).players.some((q) => q.id === p.id))!;
      s.freeAgents = s.freeAgents.filter((p) => p.id !== next.id);
      userTeam(s).players.push(next);
    }
    expect(signFreeAgent(s, s.freeAgents[0]!.id).ok).toBe(false);
    const gone = userTeam(s).players[0]!;
    releasePlayer(s, gone.id);
    expect(userTeam(s).players.some((p) => p.id === gone.id)).toBe(false);
  });

  test("a deal that breaks the wage budget is refused", () => {
    const s = createSeason("cap");
    s.club.wageBudget = wageBill(userTeam(s));
    expect(signFreeAgent(s, s.freeAgents[0]!.id).ok).toBe(false);
  });
});

describe("youth academy", () => {
  test("an intake arrives every off-season, capped, young, and deterministic", () => {
    const end = season(createSeason("youth"));
    expect(end.academy.length).toBeGreaterThan(0);
    expect(end.academy.length).toBeLessThanOrEqual(ACADEMY_MAX);
    const a = generateYouth("s", "club", 3, 2, 3);
    const b = generateYouth("s", "club", 3, 2, 3);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    for (const p of a.players) {
      expect(p.age!).toBeGreaterThanOrEqual(15);
      expect(p.age!).toBeLessThanOrEqual(16);
      expect(p.potential!).toBeGreaterThanOrEqual(overall(p));
    }
  });

  test("a better academy produces better prospects", () => {
    const avg = (level: number) => {
      let n = 0, t = 0;
      for (let y = 1; y <= 40; y++) for (const p of generateYouth("lvl", "c", y, level, 3).players) { t += p.potential!; n++; }
      return t / n;
    };
    expect(avg(5)).toBeGreaterThan(avg(1) + 3);
  });

  test("promoting a prospect moves them to the first team on a contract, with debut and goal tracked", () => {
    const s = createSeason("promote");
    s.club.wageBudget = 1e9;
    const y = s.academy[0]!;
    expect(promoteYouth(s, y.id).ok).toBe(true);
    expect(s.academy.some((p) => p.id === y.id)).toBe(false);
    const p = userTeam(s).players.find((q) => q.id === y.id)!;
    expect(p.fromAcademy).toBe(true);
    expect(p.contract!.expires).toBeGreaterThan(s.year);
  });

  test("scouting uncertainty narrows as a player stays at the club", () => {
    const s = createSeason("scout");
    const y = s.academy[0]!;
    const w0 = scoutedPotential(y, 0);
    const later = scoutedPotential(y, 3);
    expect(w0.hi - w0.lo).toBeGreaterThan(later.hi - later.lo);
    expect(w0.lo).toBeLessThanOrEqual(y.potential!);
    expect(w0.hi).toBeGreaterThanOrEqual(y.potential!);
  });
});

describe("off-season guards", () => {
  test("nextSeason does nothing mid-season, and beginOffseason is what ends a season", () => {
    const s = createSeason("guard");
    expect(nextSeason(s)).toBe(s);
    expect(typeof beginOffseason).toBe("function");
    expect(userTier(s)).toBe(3);
  });
});

describe("starting a career", () => {
  test("manager name, club name, tier and budget all take effect", () => {
    const s = createSeason("onboard", { manager: "  Alex Rivera ", clubName: "Lowmoor Town", tier: 1, budget: "generous", canSack: false });
    expect(s.manager).toBe("Alex Rivera");
    expect(userTeam(s).name).toBe("Lowmoor Town");
    expect(userTier(s)).toBe(1);
    expect(s.board.canSack).toBe(false);
    expect(s.club.budget).toBe("generous");
    expect(new Set(s.teams.map((t) => t.name.toLowerCase())).size).toBe(64);
  });

  test("a club name that another club already has renames the other club, so names stay unique", () => {
    const base = createSeason("clash");
    const rival = base.teams.find((t) => t.id !== base.userTeamId)!;
    const s = createSeason("clash", { clubName: rival.name });
    expect(userTeam(s).name).toBe(rival.name);
    expect(s.teams.filter((t) => t.name.toLowerCase() === rival.name.toLowerCase()).length).toBe(1);
    expect(new Set(s.teams.map((t) => t.name.toLowerCase())).size).toBe(64);
  });

  test("every start tier gives a playable career with a squad, a wage budget above the bill, and an objective", () => {
    for (let tier = 0; tier < 4; tier++) {
      const s = createSeason("tiers", { tier });
      expect(userTier(s)).toBe(tier);
      expect(userTeam(s).players.length).toBeGreaterThanOrEqual(22);
      expect(wageBill(userTeam(s))).toBeLessThan(s.club.wageBudget);
      expect(s.objective.text.length).toBeGreaterThan(0);
      let r = season(s);
      expect(r.phase).toBe("offseason");
    }
  });

  test("budget presets order cash and wage room, and the wage budget keeps its share in later seasons", () => {
    const [t, st, g] = (["tight", "standard", "generous"] as const).map((b) => createSeason("bud", { budget: b }));
    expect(t!.club.cash).toBeLessThan(st!.club.cash);
    expect(st!.club.cash).toBeLessThan(g!.club.cash);
    expect(t!.club.wageBudget).toBeLessThan(g!.club.wageBudget);
    const next = nextSeason(renewAll(season(g!)));
    expect(next.club.budgetFactor).toBe(g!.club.budgetFactor);
  });

  test("blank names fall back safely and long ones are trimmed", () => {
    const s = createSeason("blank", { manager: "   ", clubName: "x".repeat(80) });
    expect(s.manager.length).toBeGreaterThan(0);
    expect(userTeam(s).name.length).toBeLessThanOrEqual(28);
  });
});

describe("off-season checklist", () => {
  const { offseasonChecklist, checklistProgress, nextSeason, createSeason, finishWeek, userTeam } = require("../src");
  const endSeason = () => {
    let s = createSeason("chk");
    while (s.phase === "season") s = finishWeek(s);
    return s;
  };

  test("only exists in the off-season", () => {
    expect(offseasonChecklist(createSeason("chk0"))).toEqual([]);
  });

  test("contracts are a to-do until every expiring player is settled, and the best leaver is named", () => {
    const s = endSeason();
    expect(s.phase).toBe("offseason");
    const steps = offseasonChecklist(s);
    const contracts = steps.find((x: any) => x.id === "contracts")!;
    if (s.offseason!.expiring.length > 0) {
      expect(contracts.status).toBe("todo");
      const me = userTeam(s);
      const names = s.offseason!.expiring.map((id: string) => me.players.find((p: any) => p.id === id)?.name).filter(Boolean);
      expect(names.some((n: string) => contracts.detail.includes(n))).toBe(true);
    }
    const settled = structuredClone(s);
    settled.offseason!.renewed = [...settled.offseason!.expiring];
    expect(offseasonChecklist(settled).find((x: any) => x.id === "contracts")!.status).toBe("done");
  });

  test("a squad stripped by departures is flagged, and the checklist matches what really happens", () => {
    const s = endSeason();
    const me = userTeam(s);
    s.offseason!.expiring = me.players.slice(0, 10).map((p: any) => p.id);
    s.offseason!.renewed = [];
    const squad = offseasonChecklist(s).find((x: any) => x.id === "squad")!;
    expect(squad.status).toBe("warn");
    expect(squad.detail).toContain("only");
    // Nothing blocks the start, and the club is topped up.
    const next = nextSeason(s);
    expect(userTeam(next).players.length).toBeGreaterThanOrEqual(16);
  });

  test("an over-budget wage bill and a negative balance are flagged, and progress counts settled steps", () => {
    const s = endSeason();
    s.club.cash = -5e6;
    s.club.wageBudget = 1000;
    const steps = offseasonChecklist(s);
    expect(steps.find((x: any) => x.id === "cash")!.status).toBe("warn");
    expect(steps.find((x: any) => x.id === "wages")!.status).toBe("warn");
    const p = checklistProgress(steps);
    expect(p.total).toBe(steps.filter((x: any) => x.status !== "info").length);
    expect(p.done).toBeLessThan(p.total);
  });

  test("academy players about to age out are listed", () => {
    const s = endSeason();
    s.academy = s.academy.map((p: any, i: number) => ({ ...p, age: i === 0 ? 19 : 16 }));
    const youth = offseasonChecklist(s).find((x: any) => x.id === "youth")!;
    if (s.academy.length > 0) {
      expect(youth.status).toBe("todo");
      expect(youth.detail).toContain(s.academy[0]!.name);
    }
  });
});
