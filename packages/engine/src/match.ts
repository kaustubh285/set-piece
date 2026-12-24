import { contestOdds, logit, sigmoid } from "./contest";
import { fatigueFactor, finishingOf, teamRatings, type TeamRatings } from "./ratings";
import { stream } from "./rng";
import { benchOf, subProblem, swapped, type Sub, type TacticChange } from "./subs";
import type { EventKind, MatchEvent, MatchInput, MatchResult, Player, Side, Team } from "./types";

// Tunable constants. Calibrated by the harness against real results.
export const TUNING = {
  /** Base log-odds for advancing from band 0->1, 1->2, 2->3. */
  advanceBase: [1.2, 0.85, 0.35],
  /** Base log-odds for getting a shot away once the ball is in the box. */
  shotBase: 1.3,
  /** Home advantage: a small, fixed bonus to the home attacking rating. */
  homeBonus: 1.2,
  /** xG by channel (wing, half-space, center, half-space, wing). */
  xgByChannel: [0.043, 0.099, 0.147, 0.099, 0.043],
  channelWeights: [0.12, 0.22, 0.32, 0.22, 0.12],
  /**
   * Chance quality has a tail: some arrivals are big chances (one-on-ones, tap-ins).
   * The rest are scaled down so the average chance stays where calibration had it.
   */
  /** Share of box arrivals that are penalties, and what a penalty is worth. */
  penalty: { rate: 0.01, xg: 0.76 },
  bigChance: { byChannel: [0.03, 0.08, 0.16, 0.08, 0.03], xgMin: 0.15, xgSpan: 0.45, skew: 1.6, smallScale: 0.72 },
  /** Where the other team picks the ball up after a turnover at the attacker's band. */
  restartBand: [2, 1, 0, 0],
  /** Minutes an action takes, uniform in [timeMin, timeMin + timeSpread). */
  timeMin: 0.3,
  timeSpread: 0.3,
};

const other = (s: Side): Side => (s === "home" ? "away" : "home");

function fnv(hash: number, text: string): number {
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * The ball reaching the box. Everything about it, including the auto-policy
 * outcome, is rolled when the match is planned, from a stream keyed by the
 * arrival's index. Nothing a player chooses later can shift another roll.
 */
export interface Arrival {
  index: number;
  minute: number;
  side: Side;
  /** Odds of getting a shot away, and the auto policy's roll against them. */
  getAwayOdds: number;
  getAwayRoll: number;
  shotAway: boolean;
  /** Channel 0..4 (wing, half-space, center, half-space, wing). */
  channel: number;
  xg: number;
  pGoal: number;
  goalRoll: number;
  /** Index into the attacking XI of the player on the ball. */
  shooter: number;
  autoGoal: boolean;
  /** A penalty: always a shot, priced near 76%. */
  penalty: boolean;
  /** Keeper rating and fatigue factor, for re-pricing chances in a key moment. */
  finishAdj: { keeper: number; fatigue: number };
  /** Who was on the pitch for each side when this happened. `shooter` indexes into the attacking side's list. */
  xi: Record<Side, Player[]>;
}

export interface MatchPlan extends MatchResult {
  arrivals: Arrival[];
  home: Team;
  away: Team;
  id: string;
  seed: string;
  /** The substitutions that were made, in order. Ones that broke a rule are left out. */
  subs: Sub[];
  /** The tactical changes that were made, in order. */
  changes: TacticChange[];
}

/** Price a chance in log space around its xG, with finisher and keeper quality shifting the odds. */
export function goalOdds(xg: number, finishing: number, keeper: number, fatigue: number): number {
  return sigmoid(logit(xg) + 0.08 * (finishing * fatigue - keeper));
}

export function planMatch(input: MatchInput): MatchPlan {
  // userSide is accepted so the harness can prove it changes nothing. It is
  // never read below, and the side-swap test checks that stays true.
  const { id, seed, home, away, logEvents = false } = input;
  const rCont = stream(seed, "match", id, "contest");
  const rTime = stream(seed, "match", id, "time");

  const ratings: Record<Side, TeamRatings> = { home: teamRatings(home), away: teamRatings(away) };
  const teams: Record<Side, Team> = { home, away };
  // Substitutions. Nothing here draws from a random stream, so the match up to a sub is exactly the match without it.
  const pendingSubs = [...(input.subs ?? [])].sort((a, b) => a.minute - b.minute);
  const pendingTactics = [...(input.changes ?? [])].sort((a, b) => a.minute - b.minute);
  const madeSubs: Sub[] = [];
  const madeChanges: TacticChange[] = [];
  const entered: Record<Side, Map<string, number>> = { home: new Map(), away: new Map() };
  // Pressing burns stamina only while it is on, so the cost is added up in stretches, not applied back to kick-off.
  const stretches: Record<Side, { from: number; press: number }[]> = {
    home: [{ from: 0, press: home.tactics?.press ?? 1 }],
    away: [{ from: 0, press: away.tactics?.press ?? 1 }],
  };
  const legs = (side: Side, p: Player, at: number) => {
    const from = entered[side].get(p.id) ?? 0;
    let load = 0;
    stretches[side].forEach((s, j) => {
      const end = stretches[side][j + 1]?.from ?? at;
      const overlap = Math.min(end, at) - Math.max(s.from, from);
      if (overlap > 0) load += overlap * (1 - (p.attrs.stamina - 2.5 * (s.press - 1)) / 22);
    });
    return 1 - (0.12 / 90) * load;
  };
  const changed = (side: Side) => madeSubs.some((s) => s.side === side) || madeChanges.some((c) => c.side === side);
  const fatigue = (side: Side, at: number) => {
    // With nothing changed this is the original curve, to the last digit.
    if (!changed(side)) return fatigueFactor(ratings[side].stamina, at);
    const xi = teams[side].players.slice(0, 11);
    return xi.reduce((n, p) => n + legs(side, p, at), 0) / xi.length;
  };
  const score: Record<Side, number> = { home: 0, away: 0 };
  const shots: Record<Side, number> = { home: 0, away: 0 };
  const xg: Record<Side, number> = { home: 0, away: 0 };
  const events: MatchEvent[] = [];
  const arrivals: Arrival[] = [];
  let hash = 2166136261;

  const log = (e: MatchEvent) => {
    hash = fnv(hash, `${e.minute.toFixed(2)}|${e.side}|${e.kind}|${e.band}|${e.odds.toFixed(4)}|${e.roll.toFixed(6)}|${(e.xg ?? 0).toFixed(4)}`);
    if (logEvents) events.push(e);
  };

  let minute = 0;
  let side: Side = "home";
  let band = 0;

  while (minute < 90) {
    while (pendingSubs.length > 0 && pendingSubs[0]!.minute <= minute) {
      const sub = pendingSubs.shift()!;
      const team = teams[sub.side];
      const xi = team.players.slice(0, 11);
      const bench = benchOf(input[sub.side === "home" ? "home" : "away"]);
      const done = madeSubs.filter((m) => m.side === sub.side).length;
      const incoming = bench.find((p) => p.id === sub.in);
      if (!incoming || subProblem(xi, bench.filter((p) => !xi.some((x) => x.id === p.id)), done, sub.out, sub.in)) continue;
      const nextXi = swapped(xi, sub.out, incoming);
      const rest = team.players.filter((p) => !nextXi.some((x) => x.id === p.id));
      teams[sub.side] = { ...team, players: [...nextXi, ...rest] };
      ratings[sub.side] = teamRatings(teams[sub.side]);
      entered[sub.side].set(sub.in, minute);
      madeSubs.push({ ...sub, minute });
    }
    while (pendingTactics.length > 0 && pendingTactics[0]!.minute <= minute) {
      const c = pendingTactics.shift()!;
      teams[c.side] = { ...teams[c.side], tactics: { ...c.tactics } };
      ratings[c.side] = teamRatings(teams[c.side]);
      stretches[c.side].push({ from: minute, press: c.tactics.press });
      madeChanges.push({ ...c, minute });
    }
    const att = side;
    const def = other(side);
    const ra = ratings[att];
    const rd = ratings[def];
    const fa = fatigue(att, minute);
    const fd = fatigue(def, minute);
    const bonus = att === "home" ? TUNING.homeBonus : 0;

    if (band < 3) {
      const next = band + 1;
      const odds = contestOdds({
        attack: (ra.attack[next] ?? 0) * fa + bonus,
        defense: (rd.defense[3 - next] ?? 0) * fd,
        base: TUNING.advanceBase[band] ?? 0,
      });
      const roll = rCont.next();
      const ok = roll < odds;
      minute += TUNING.timeMin + rTime.next() * TUNING.timeSpread;
      log({ minute, side: att, kind: ok ? "advance_ok" : "advance_fail", band, odds, roll });
      if (ok) {
        band = next;
      } else {
        band = TUNING.restartBand[band] ?? 0;
        side = def;
      }
      continue;
    }

    // The ball is in the box. Roll the whole arrival from its own stream.
    const index = arrivals.length;
    const rA = stream(seed, "match", id, "arrival", index);
    const getAwayOdds = contestOdds({
      attack: (ra.attack[3] ?? 0) * fa + bonus,
      defense: (rd.defense[0] ?? 0) * fd,
      base: TUNING.shotBase,
    });
    const getAwayRoll = rCont.next();
    minute += TUNING.timeMin + rTime.next() * TUNING.timeSpread;

    const channel = rA.weighted(TUNING.channelWeights);
    const xi = teams[att].players.slice(0, 11);
    const weights = xi.map((p) => (p.pos === "FW" ? 2 : p.pos === "MF" ? 1 : 0) * p.attrs.finishing ** 2);
    const shooter = rA.weighted(weights);
    const pressure = sigmoid(0.2 * (ra.finishing * fa - (rd.defense[0] ?? 0) * fd));
    const bigRoll = rA.next();
    const bigXg = TUNING.bigChance.xgMin + TUNING.bigChance.xgSpan * rA.next() ** TUNING.bigChance.skew;
    const smallXg = (TUNING.xgByChannel[channel] ?? 0.1) * (0.7 + 0.6 * pressure) * TUNING.bigChance.smallScale;
    const normalXg = bigRoll < (TUNING.bigChance.byChannel[channel] ?? 0) ? bigXg : smallXg;
    const goalRoll = rA.next();
    // Drawn last, so adding penalties shifted no earlier roll.
    const penalty = rA.next() < TUNING.penalty.rate;
    const shotXg = penalty ? TUNING.penalty.xg : normalXg;
    const pGoal = penalty
      ? Math.min(0.93, Math.max(0.5, TUNING.penalty.xg + 0.01 * (finishingOf(xi[shooter]!) - rd.keeper)))
      : goalOdds(shotXg, finishingOf(xi[shooter]!), rd.keeper, fa);
    const shotAway = penalty || getAwayRoll < getAwayOdds;
    const autoGoal = shotAway && goalRoll < pGoal;

    arrivals.push({
      index,
      minute,
      side: att,
      getAwayOdds,
      getAwayRoll,
      shotAway,
      channel,
      xg: shotXg,
      pGoal,
      goalRoll,
      shooter,
      autoGoal,
      penalty,
      finishAdj: { keeper: rd.keeper, fatigue: fa },
      xi: { home: teams.home.players.slice(0, 11), away: teams.away.players.slice(0, 11) },
    });

    if (!shotAway) {
      log({ minute, side: att, kind: "shot_blocked", band, odds: getAwayOdds, roll: getAwayRoll, arrival: index });
    } else {
      shots[att]++;
      xg[att] += shotXg;
      const kind: EventKind = autoGoal ? "goal" : "no_goal";
      log({ minute, side: att, kind, band, odds: pGoal, roll: goalRoll, xg: shotXg, arrival: index, ...(penalty ? { penalty: true } : {}) });
      if (autoGoal) score[att]++;
    }
    band = 0;
    side = def;
  }

  return {
    homeGoals: score.home,
    awayGoals: score.away,
    shots,
    xg,
    events,
    hash: hash.toString(16).padStart(8, "0"),
    arrivals,
    home,
    away,
    id,
    seed,
    subs: madeSubs,
    changes: madeChanges,
  };
}

/** The whole match with every moment on the auto policy. Used by the harness and by league sims. */
export function simulateMatch(input: MatchInput): MatchResult {
  const { homeGoals, awayGoals, shots, xg, events, hash } = planMatch(input);
  return { homeGoals, awayGoals, shots, xg, events, hash };
}
