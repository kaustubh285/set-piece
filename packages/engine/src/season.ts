import { fixtures } from "./league";
import { planMatch, type MatchPlan } from "./match";
import { autoLineup, lineupTeam, overall } from "./ratings";
import { stream, type Rng } from "./rng";
import { minutesPlayed } from "./subs";
import {
  TIERS, TIER_NAMES, WEEKS, clamp, seasonKey, teamById, userTeam, userTier,
  type BudgetKey, type Intensity, type NewsItem, type SeasonState, type TrainingFocus, type UserMatch,
} from "./state";
import type { Attrs, Formation, MatchInput, Player, Side, Tactics, Team } from "./types";
import { generateLeague, uniqueClubNames } from "./world";
import {
  START_DROP, TIER_QUALITY, beginOffseason, boardAfterMatch, generateYouth, initialClub, injuryMult, makeFreeAgents, objectiveFor, setBudget, startNextSeason, trainingMult, wageFor, weeklyFinance,
} from "./career";

export * from "./state";

const FOCUS_ATTRS: Record<TrainingFocus, (keyof Attrs)[]> = {
  balanced: ["passing", "dribbling", "finishing", "tackling", "positioning", "pace", "vision", "composure", "stamina"],
  attack: ["passing", "dribbling", "finishing", "vision"],
  defense: ["tackling", "positioning", "composure"],
  fitness: ["pace", "stamina"],
};
const INTENSITY = {
  low: { dev: 0.6, load: 0, injury: 0.7 },
  normal: { dev: 1, load: 4, injury: 1 },
  high: { dev: 1.5, load: 9, injury: 1.5 },
} as const;

const ATTR_LABEL: Record<keyof Attrs, string> = {
  passing: "Passing", dribbling: "Dribbling", finishing: "Finishing", tackling: "Tackling", positioning: "Positioning",
  pace: "Pace", vision: "Vision", composure: "Composure", stamina: "Stamina", reflexes: "Reflexes",
};

const strength = (team: Team): number => {
  const xi = lineupTeam(team).players.slice(0, 11);
  return xi.reduce((n, p) => n + overall(p), 0) / 11;
};

export interface StartOptions {
  manager?: string;
  /** Renames the club you take over. */
  clubName?: string;
  /** 0 is the top tier. Defaults to the bottom. */
  tier?: number;
  budget?: BudgetKey;
  canSack?: boolean;
}

/** A new career: four tiers of 16 fictional clubs, and you at a mid-table club in the tier you pick. */
export function createSeason(seed: string, opts: StartOptions = {}): SeasonState {
  const startTier = clamp(Math.round(opts.tier ?? TIERS - 1), 0, TIERS - 1);
  const manager = (opts.manager ?? "").trim().slice(0, 24) || "Boss";
  const names = uniqueClubNames(seed, TIERS * 16);
  const teams: Team[] = [];
  const tiers: string[][] = [];
  for (let t = 0; t < TIERS; t++) {
    const league = generateLeague(`${seed}-tier${t}`, 16, TIER_QUALITY[t]! - START_DROP, 0.85, `t${t}-`);
    tiers.push(league.map((x) => x.id));
    for (const base of league) {
      const idx = teams.length;
      const rng = stream(seed, "world", "state", base.id);
      teams.push({
        ...base,
        name: names[idx]!,
        formation: "4-4-2",
        tactics: { mentality: 0, press: 1 },
        players: base.players.map((p): Player => {
          const age = 17 + Math.min(17, Math.floor(Math.abs(rng.normal()) * 6 + (rng.next() < 0.5 ? 0 : 3)));
          const now = overall(p);
          const room = Math.max(0, 27 - age) * 0.35 * rng.next();
          const q: Player = { ...p, age, potential: clamp(Math.round(now + room + 0.5), 1, 20), condition: 100, morale: 50, form: 6, injuredWeeks: 0, apps: 0, goals: 0, joinedYear: 1, hist: [] };
          q.contract = { wage: wageFor(q, t), expires: 1 + rng.int(3) };
          return q;
        }),
      });
    }
  }
  const pool = tiers[startTier]!.map((id) => teams.find((t) => t.id === id)!).sort((a, b) => strength(b) - strength(a));
  const user = pool[8]!;
  const wanted = (opts.clubName ?? "").trim().slice(0, 28);
  if (wanted && wanted.toLowerCase() !== user.name.toLowerCase()) {
    // A rival that already has that name gets a fresh one, so names stay unique.
    const clash = teams.find((t) => t !== user && t.name.toLowerCase() === wanted.toLowerCase());
    if (clash) {
      const used = new Set(teams.map((t) => t.name.toLowerCase()));
      clash.name = uniqueClubNames(seed, 400).find((n) => !used.has(n.toLowerCase()) && n.toLowerCase() !== wanted.toLowerCase())!;
    }
    user.name = wanted;
  }
  const state: SeasonState = {
    seed, manager, year: 1, week: 0, teams, tiers,
    userTeamId: user.id,
    lineup: autoLineup(user),
    training: { focus: "balanced", intensity: "normal" },
    fixtures: tiers.flatMap((ids, t) => fixtures(ids.map((id) => teams.find((x) => x.id === id)!)).map((f) => ({ tier: t, round: f.round, home: f.home.id, away: f.away.id }))),
    results: [], news: [], devLog: [],
    objective: { text: "", targetPosition: 8 },
    history: [],
    club: initialClub(startTier, opts.budget ?? "standard"),
    board: { confidence: 60, canSack: opts.canSack ?? true, lastNote: -10 },
    academy: [],
    freeAgents: [],
    market: { window: "", bids: {} },
    phase: "season",
    offseason: null,
  };
  state.academy = generateYouth(seed, user.id, 0, 1, startTier, { count: 8 }).players;
  state.freeAgents = makeFreeAgents(state);
  setBudget(state);
  state.objective = objectiveFor(state);
  state.news.push({ year: 1, week: 0, kind: "board", text: `Welcome to ${user.name}, ${manager}. You start in the ${TIER_NAMES[startTier]} tier. The board expects: ${state.objective.text}.` });
  return state;
}

/** The user's lineup with injured players swapped for the best fit player in the same position. */
export function validLineup(s: SeasonState): string[] {
  const team = userTeam(s);
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const fit = (id: string) => byId.has(id) && (byId.get(id)?.injuredWeeks ?? 0) === 0;
  if (s.lineup.length === 11 && s.lineup.every(fit)) return s.lineup;
  const auto = autoLineup(team);
  const keep = s.lineup.filter(fit);
  const used = new Set(keep);
  for (const id of auto) {
    if (keep.length >= 11) break;
    if (!used.has(id)) {
      keep.push(id);
      used.add(id);
    }
  }
  return keep.slice(0, 11);
}

export function ordered(s: SeasonState, team: Team): Team {
  return lineupTeam(team, team.id === s.userTeamId ? validLineup(s) : undefined);
}

export const userFixture = (s: SeasonState) => s.fixtures.find((f) => f.tier === userTier(s) && f.round === s.week && (f.home === s.userTeamId || f.away === s.userTeamId));

/** The match the user is about to play, with both lineups applied. */
export function userMatchInput(s: SeasonState): (MatchInput & { userSide: Side }) | null {
  const f = userFixture(s);
  if (!f || s.phase !== "season") return null;
  return {
    id: `y${s.year}w${s.week}-${f.home}-${f.away}`,
    seed: seasonKey(s),
    home: ordered(s, teamById(s, f.home)),
    away: ordered(s, teamById(s, f.away)),
    userSide: f.home === s.userTeamId ? "home" : "away",
    logEvents: true,
  };
}

/** One match rating per player, 1 to 10, from result, goals, chances created against and for, plus noise. */
export function matchRatings(plan: MatchPlan, goals: { side: Side; playerId: string }[], rng: Rng): Map<string, number> {
  const out = new Map<string, number>();
  const score = { home: goals.filter((g) => g.side === "home").length, away: goals.filter((g) => g.side === "away").length };
  const shotsBy = new Map<string, number>();
  for (const a of plan.arrivals) {
    if (!a.shotAway) continue;
    const id = a.xi[a.side][a.shooter]!.id;
    shotsBy.set(id, (shotsBy.get(id) ?? 0) + 1);
  }
  for (const side of ["home", "away"] as const) {
    const team = side === "home" ? plan.home : plan.away;
    const mine = score[side];
    const theirs = score[side === "home" ? "away" : "home"];
    const result = mine > theirs ? 0.5 : mine < theirs ? -0.4 : 0;
    const conceded = theirs;
    const onPitch = participants(plan, side);
    for (const p of onPitch) {
      const goalsBy = goals.filter((g) => g.playerId === p.id).length;
      let r = 6.2 + result + 0.9 * goalsBy + 0.08 * (shotsBy.get(p.id) ?? 0) + rng.normal() * 0.35;
      if (p.pos === "GK" || p.pos === "DF") r += conceded === 0 ? 0.5 : -0.25 * Math.min(3, conceded);
      out.set(p.id, clamp(Math.round(r * 10) / 10, 3, 10));
    }
  }
  return out;
}

/** Everyone who got on the pitch: the starting XI, then anyone who came on. */
function participants(plan: MatchPlan, side: Side): Player[] {
  const team = side === "home" ? plan.home : plan.away;
  const ids = new Set(plan.subs.filter((s) => s.side === side).map((s) => s.in));
  return team.players.slice(0, 11).concat(team.players.slice(11).filter((p) => ids.has(p.id)));
}

function afterMatch(s: SeasonState, plan: MatchPlan, goals: { side: Side; playerId: string }[], news: NewsItem[]) {
  const rng = stream(seasonKey(s), "week", s.week, "after", plan.id);
  const ratings = matchRatings(plan, goals, rng);
  const score = { home: goals.filter((g) => g.side === "home").length, away: goals.filter((g) => g.side === "away").length };
  for (const side of ["home", "away"] as const) {
    const team = teamById(s, (side === "home" ? plan.home : plan.away).id);
    const mine = score[side];
    const theirs = score[side === "home" ? "away" : "home"];
    const moraleShift = mine > theirs ? 6 : mine < theirs ? -6 : 0;
    const isUser = team.id === s.userTeamId;
    const intensity = isUser ? INTENSITY[s.training.intensity] : INTENSITY.normal;
    const medical = isUser ? s.club.facilities.medical : 1;
    const press = (team.tactics?.press ?? 1) === 2 ? 4 : 0;
    const minutes = minutesPlayed((side === "home" ? plan.home : plan.away).players.slice(0, 11), plan.subs, side);
    for (const p of team.players) {
      const scored = goals.filter((g) => g.playerId === p.id).length;
      if (scored > 0) p.goals = (p.goals ?? 0) + scored;
      const played = minutes.get(p.id) ?? 0;
      if (played <= 0) continue;
      p.apps = (p.apps ?? 0) + 1;
      // A full 90 costs what it always did. Fewer minutes cost proportionally less, so a sub is also a way to rest a tired player.
      p.condition = clamp((p.condition ?? 100) - (played / 90) * (18 + 0.5 * (20 - p.attrs.stamina) + press), 15, 100);
      p.morale = clamp((p.morale ?? 50) + moraleShift, 0, 100);
      p.form = Math.round((0.8 * (p.form ?? 6) + 0.2 * (ratings.get(p.id) ?? 6)) * 100) / 100;
      // Exposure follows minutes on the pitch, so coming off early is also a way to protect a tired player.
      const risk = (played / 90) * 0.015 * intensity.injury * injuryMult(medical) * (1 + (100 - (p.condition ?? 100)) / 50);
      if (rng.next() < risk) {
        p.injuredWeeks = Math.max(1, Math.round((1 + Math.floor(5 * rng.next() ** 2)) * injuryMult(medical)));
        if (isUser) news.push({ year: s.year, week: s.week, kind: "injury", text: `${p.name} (${p.pos}) is injured and will miss ${p.injuredWeeks} week${p.injuredWeeks === 1 ? "" : "s"}.` });
      }
      if (isUser) {
        if (p.apps === 1 && p.fromAcademy) news.push({ year: s.year, week: s.week, kind: "youth", text: `${p.name} (${p.age}) makes a first-team debut for the club.` });
        if (scored > 0 && p.goals === scored && p.fromAcademy) news.push({ year: s.year, week: s.week, kind: "youth", text: `${p.name} scores a first senior goal.` });
        if (p.apps === 50 || p.apps === 100 || p.apps === 200) news.push({ year: s.year, week: s.week, kind: "youth", text: `${p.name} plays a ${p.apps}th match for the club.` });
      }
    }
  }
}

function develop(s: SeasonState, p: Player, isUser: boolean, focus: TrainingFocus, devMult: number, minutes: number, rng: Rng) {
  const age = p.age ?? 25;
  const rate = age <= 19 ? 0.14 : age <= 22 ? 0.1 : age <= 25 ? 0.06 : age <= 29 ? 0.02 : 0;
  const room = (p.potential ?? 20) - overall(p);
  if (rate > 0 && room > 0 && rng.next() < rate * devMult * minutes) {
    const pool = FOCUS_ATTRS[focus].filter((k) => p.attrs[k] < 20 && (p.pos !== "GK" || k === "composure"));
    const attr = p.pos === "GK" ? "reflexes" : pool[rng.int(pool.length)];
    if (attr && p.attrs[attr] < 20) {
      p.attrs[attr] += 1;
      if (isUser) s.devLog.push({ year: s.year, week: s.week, playerId: p.id, text: `+1 ${ATTR_LABEL[attr]}: ${focus} focus${minutes > 1 ? ", regular minutes" : ""}` });
    }
  } else if (age >= 30 && rng.next() < 0.03 * (age - 29)) {
    const attr = (["pace", "stamina", "dribbling"] as const)[rng.int(3)]!;
    if (p.attrs[attr] > 1) {
      p.attrs[attr] -= 1;
      if (isUser) s.devLog.push({ year: s.year, week: s.week, playerId: p.id, text: `-1 ${ATTR_LABEL[attr]}: age ${age}` });
    }
  }
}

function weeklyUpkeep(s: SeasonState, news: NewsItem[], playedIds: Set<string>) {
  for (const team of s.teams) {
    const isUser = team.id === s.userTeamId;
    const focus: TrainingFocus = isUser ? s.training.focus : "balanced";
    const inten = isUser ? INTENSITY[s.training.intensity] : INTENSITY.normal;
    const devMult = inten.dev * (isUser ? trainingMult(s.club.facilities.training) : 1);
    for (const p of team.players) {
      const rng = stream(seasonKey(s), "week", s.week, "train", p.id);
      const recover = 22 + 0.6 * p.attrs.stamina - inten.load + (focus === "fitness" ? 4 : 0);
      p.condition = clamp((p.condition ?? 100) + recover, 0, 100);
      if ((p.injuredWeeks ?? 0) > 0) p.injuredWeeks = (p.injuredWeeks ?? 0) - 1;
      const m = p.morale ?? 50;
      p.morale = m > 50 ? Math.max(50, m - 1.5) : Math.min(50, m + 1.5);
      develop(s, p, isUser, focus, devMult, playedIds.has(p.id) ? 1.2 : 1, rng);
    }
  }
  // The academy trains on the same plan, and young players grow fastest.
  for (const p of s.academy) develop(s, p, true, s.training.focus, INTENSITY[s.training.intensity].dev * trainingMult(s.club.facilities.training), 1, stream(seasonKey(s), "week", s.week, "train", p.id));
  if (s.devLog.length > 400) s.devLog.splice(0, s.devLog.length - 400);
  const gains = s.devLog.filter((d) => d.year === s.year && d.week === s.week && d.text.startsWith("+"));
  if (gains.length > 0) {
    const all = new Map([...userTeam(s).players, ...s.academy].map((p) => [p.id, p]));
    for (const g of gains.slice(0, 2)) news.push({ year: s.year, week: s.week, kind: "development", text: `${all.get(g.playerId)?.name}: ${g.text}.` });
  }
}

/**
 * Finish the current round in every tier. Other fixtures are simulated by the same engine on the
 * same auto policy. The user's match is passed in if they played it, or simulated on Quick week.
 */
export function finishWeek(prev: SeasonState, played?: UserMatch): SeasonState {
  const s = structuredClone(prev);
  if (s.phase !== "season" || s.week >= WEEKS) return s;
  s.lineup = validLineup(s);
  const news: NewsItem[] = [];
  const playedIds = new Set<string>();
  const nameOf = (id: string) => teamById(s, id).name;
  const round = s.week;

  for (const f of s.fixtures.filter((x) => x.round === round)) {
    const isUser = f.home === s.userTeamId || f.away === s.userTeamId;
    let plan: MatchPlan;
    let goals: { side: Side; playerId: string }[];
    if (isUser && played) {
      plan = played.plan;
      goals = played.goals;
    } else {
      const input = isUser ? userMatchInput(s)! : { id: `y${s.year}w${s.week}-${f.home}-${f.away}`, seed: seasonKey(s), home: ordered(s, teamById(s, f.home)), away: ordered(s, teamById(s, f.away)) };
      plan = planMatch(input);
      goals = plan.arrivals.filter((a) => a.autoGoal).map((a) => ({ side: a.side, playerId: a.xi[a.side][a.shooter]!.id }));
    }
    const hg = goals.filter((g) => g.side === "home").length;
    const ag = goals.filter((g) => g.side === "away").length;
    s.results.push({ tier: f.tier, round, home: f.home, away: f.away, homeGoals: hg, awayGoals: ag, xgHome: plan.xg.home, xgAway: plan.xg.away, userPlayed: isUser });
    afterMatch(s, plan, goals, news);
    for (const p of participants(plan, "home").concat(participants(plan, "away"))) playedIds.add(p.id);
    if (isUser) {
      news.unshift({ year: s.year, week: round, kind: "result", text: `${nameOf(f.home)} ${hg}-${ag} ${nameOf(f.away)}` });
      const home = f.home === s.userTeamId;
      const mine = home ? hg : ag;
      const theirs = home ? ag : hg;
      weeklyFinance(s, home);
      s.week = round + 1;
      boardAfterMatch(s, mine > theirs ? "W" : mine < theirs ? "L" : "D", home);
      s.week = round;
    }
  }
  // A bye week has no user fixture: money still moves.
  if (!s.fixtures.some((x) => x.round === round && x.tier === userTier(s) && (x.home === s.userTeamId || x.away === s.userTeamId))) weeklyFinance(s, false);
  weeklyUpkeep(s, news, playedIds);
  s.week = round + 1;
  s.news.push(...news);
  if ((s.phase as string) === "sacked") return s;
  if (s.week >= WEEKS) beginOffseason(s);
  if (s.news.length > 250) s.news.splice(0, s.news.length - 250);
  return s;
}

/** Roll into the next season (promotion, relegation, contracts, youth). Only valid in the off-season. */
export const nextSeason = startNextSeason;

/** Quick week: the assistant handles the routine and the engine plays your match on its own policy. */
export const quickWeek = (s: SeasonState): SeasonState => finishWeek(setLineup(s, autoLineup(userTeam(s))));

export function setTactics(s: SeasonState, tactics: Tactics): SeasonState {
  const n = structuredClone(s);
  userTeam(n).tactics = tactics;
  return n;
}

export function setFormation(s: SeasonState, formation: Formation): SeasonState {
  const n = structuredClone(s);
  userTeam(n).formation = formation;
  n.lineup = autoLineup(userTeam(n), formation);
  return n;
}

export function setLineup(s: SeasonState, lineup: string[]): SeasonState {
  const n = structuredClone(s);
  n.lineup = lineup;
  return n;
}

export function setTraining(s: SeasonState, focus: TrainingFocus, intensity: Intensity): SeasonState {
  const n = structuredClone(s);
  n.training = { focus, intensity };
  return n;
}

/** The match ratings finishWeek will apply for this match, so the report shows exactly what form will use. */
export function weekRatings(s: SeasonState, plan: MatchPlan, goals: { side: Side; playerId: string }[]): Map<string, number> {
  return matchRatings(plan, goals, stream(seasonKey(s), "week", s.week, "after", plan.id));
}

/**
 * Start or bench a player and keep the XI valid. Benching swaps in the best fit
 * player in the same position. Starting swaps out the weakest starter there.
 */
export function toggleStarter(s: SeasonState, playerId: string): { season: SeasonState; note: string } {
  const team = userTeam(s);
  const lineup = validLineup(s);
  const xi = new Set(lineup);
  const p = team.players.find((x) => x.id === playerId);
  if (!p) return { season: s, note: "" };
  if ((p.injuredWeeks ?? 0) > 0) return { season: s, note: `${p.name} is injured.` };
  const fit = (x: Player) => (x.injuredWeeks ?? 0) === 0;
  if (xi.has(p.id)) {
    const sub = team.players.filter((x) => !xi.has(x.id) && x.pos === p.pos && fit(x)).sort((a, b) => overall(b) - overall(a))[0];
    if (!sub) return { season: s, note: `No fit ${p.pos} on the bench to replace ${p.name}.` };
    return { season: setLineup(s, lineup.map((id) => (id === p.id ? sub.id : id))), note: `${sub.name} replaces ${p.name}.` };
  }
  const worst = team.players.filter((x) => xi.has(x.id) && x.pos === p.pos).sort((a, b) => overall(a) - overall(b))[0];
  if (!worst) return { season: s, note: `${team.formation ?? "4-4-2"} has no room for another ${p.pos}. Change the formation first.` };
  return { season: setLineup(s, lineup.map((id) => (id === worst.id ? p.id : id))), note: `${p.name} replaces ${worst.name}.` };
}
