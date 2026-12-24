import { fixtures } from "./league";
import { planMatch, type MatchPlan } from "./match";
import { autoLineup, lineupTeam, overall } from "./ratings";
import { stream, type Rng } from "./rng";
import type { Attrs, Formation, MatchInput, Player, Side, Tactics, Team } from "./types";
import { generateLeague } from "./world";

export const WEEKS = 30;

export type TrainingFocus = "balanced" | "attack" | "defense" | "fitness";
export type Intensity = "low" | "normal" | "high";

export interface ResultRow {
  round: number;
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
  xgHome: number;
  xgAway: number;
  /** True when the user managed it, interactively or on Quick week. */
  userPlayed: boolean;
}

export interface NewsItem {
  year: number;
  week: number;
  kind: "result" | "injury" | "development" | "board" | "season";
  text: string;
}

export interface SeasonRecord {
  year: number;
  position: number;
  points: number;
  objective: string;
  met: boolean;
}

export interface SeasonState {
  seed: string;
  year: number;
  /** Next round to play, 0 to 29. At 30 the season is over. */
  week: number;
  teams: Team[];
  userTeamId: string;
  lineup: string[];
  training: { focus: TrainingFocus; intensity: Intensity };
  fixtures: { round: number; home: string; away: string }[];
  results: ResultRow[];
  news: NewsItem[];
  devLog: { year: number; week: number; playerId: string; text: string }[];
  objective: { text: string; targetPosition: number };
  history: SeasonRecord[];
}

/** What a played user match hands back: the plan, plus the goals as they actually happened. */
export interface UserMatch {
  plan: MatchPlan;
  goals: { side: Side; playerId: string }[];
}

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

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const ATTR_LABEL: Record<keyof Attrs, string> = {
  passing: "Passing", dribbling: "Dribbling", finishing: "Finishing", tackling: "Tackling", positioning: "Positioning",
  pace: "Pace", vision: "Vision", composure: "Composure", stamina: "Stamina", reflexes: "Reflexes",
};

function seasonKey(s: SeasonState) {
  return `${s.seed}/y${s.year}`;
}

function strength(team: Team): number {
  const xi = lineupTeam(team).players.slice(0, 11);
  return xi.reduce((n, p) => n + overall(p), 0) / 11;
}

export const teamById = (s: SeasonState, id: string): Team => s.teams.find((t) => t.id === id)!;
export const userTeam = (s: SeasonState): Team => teamById(s, s.userTeamId);

function objectiveFor(s: SeasonState): SeasonState["objective"] {
  const ranked = [...s.teams].sort((a, b) => strength(b) - strength(a));
  const rank = ranked.findIndex((t) => t.id === s.userTeamId) + 1;
  // The board asks for a little more than the squad's rank suggests.
  const target = clamp(rank - 2, 2, 14);
  return { targetPosition: target, text: target <= 4 ? `Finish in the top ${target}` : target <= 9 ? `Finish in the top ${target}` : "Avoid the bottom four" };
}

/** A new career: a fictional 16-club league, with you at a club the board expects to be mid-table to lower. */
export function createSeason(seed: string): SeasonState {
  const teams = generateLeague(seed, 16).map((t): Team => {
    const rng = stream(seed, "world", "state", t.id);
    return {
      ...t,
      formation: "4-4-2",
      tactics: { mentality: 0, press: 1 },
      players: t.players.map((p): Player => {
        const age = 17 + Math.min(17, Math.floor(Math.abs(rng.normal()) * 6 + (rng.next() < 0.5 ? 0 : 3)));
        const now = overall(p);
        const room = Math.max(0, 27 - age) * 0.35 * rng.next();
        return { ...p, age, potential: clamp(Math.round(now + room + 0.5), 1, 20), condition: 100, morale: 50, form: 6, injuredWeeks: 0 };
      }),
    };
  });
  const ranked = [...teams].sort((a, b) => strength(b) - strength(a));
  const user = ranked[11]!;
  const state: SeasonState = {
    seed,
    year: 1,
    week: 0,
    teams,
    userTeamId: user.id,
    lineup: autoLineup(user),
    training: { focus: "balanced", intensity: "normal" },
    fixtures: fixtures(teams).map((f) => ({ round: f.round, home: f.home.id, away: f.away.id })),
    results: [],
    news: [],
    devLog: [],
    objective: { text: "", targetPosition: 8 },
    history: [],
  };
  state.objective = objectiveFor(state);
  state.news.push({ year: 1, week: 0, kind: "board", text: `Welcome to ${user.name}. The board expects: ${state.objective.text}.` });
  return state;
}

/** The user's lineup with injured players swapped for the best fit player in the same position. */
export function validLineup(s: SeasonState): string[] {
  const team = userTeam(s);
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const fit = (id: string) => (byId.get(id)?.injuredWeeks ?? 0) === 0;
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

export const userFixture = (s: SeasonState) => s.fixtures.find((f) => f.round === s.week && (f.home === s.userTeamId || f.away === s.userTeamId));

/** The match the user is about to play, with both lineups applied. */
export function userMatchInput(s: SeasonState): (MatchInput & { userSide: Side }) | null {
  const f = userFixture(s);
  if (!f) return null;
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
    const xi = (a.side === "home" ? plan.home : plan.away).players;
    const id = xi[a.shooter]!.id;
    shotsBy.set(id, (shotsBy.get(id) ?? 0) + 1);
  }
  for (const side of ["home", "away"] as const) {
    const team = side === "home" ? plan.home : plan.away;
    const mine = score[side];
    const theirs = score[side === "home" ? "away" : "home"];
    const result = mine > theirs ? 0.5 : mine < theirs ? -0.4 : 0;
    const conceded = theirs;
    for (const p of team.players.slice(0, 11)) {
      const goalsBy = goals.filter((g) => g.playerId === p.id).length;
      let r = 6.2 + result + 0.9 * goalsBy + 0.08 * (shotsBy.get(p.id) ?? 0) + rng.normal() * 0.35;
      if (p.pos === "GK" || p.pos === "DF") r += conceded === 0 ? 0.5 : -0.25 * Math.min(3, conceded);
      out.set(p.id, clamp(Math.round(r * 10) / 10, 3, 10));
    }
  }
  return out;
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
    const press = (team.tactics?.press ?? 1) === 2 ? 4 : 0;
    const xiIds = new Set((side === "home" ? plan.home : plan.away).players.slice(0, 11).map((p) => p.id));
    for (const p of team.players) {
      if (!xiIds.has(p.id)) continue;
      p.condition = clamp((p.condition ?? 100) - (18 + 0.5 * (20 - p.attrs.stamina) + press), 15, 100);
      p.morale = clamp((p.morale ?? 50) + moraleShift, 0, 100);
      p.form = Math.round((0.8 * (p.form ?? 6) + 0.2 * (ratings.get(p.id) ?? 6)) * 100) / 100;
      const risk = 0.015 * intensity.injury * (1 + (100 - (p.condition ?? 100)) / 50);
      if (rng.next() < risk) {
        p.injuredWeeks = 1 + Math.floor(5 * rng.next() ** 2);
        if (isUser) news.push({ year: s.year, week: s.week, kind: "injury", text: `${p.name} (${p.pos}) is injured and will miss ${p.injuredWeeks} week${p.injuredWeeks === 1 ? "" : "s"}.` });
      }
    }
  }
}

function weeklyUpkeep(s: SeasonState, news: NewsItem[], playedIds: Set<string>) {
  for (const team of s.teams) {
    const isUser = team.id === s.userTeamId;
    const focus: TrainingFocus = isUser ? s.training.focus : "balanced";
    const inten = isUser ? INTENSITY[s.training.intensity] : INTENSITY.normal;
    for (const p of team.players) {
      const rng = stream(seasonKey(s), "week", s.week, "train", p.id);
      // Recovery: stamina helps, training load costs, fitness focus gives some back.
      const recover = 22 + 0.6 * p.attrs.stamina - inten.load + (focus === "fitness" ? 4 : 0);
      p.condition = clamp((p.condition ?? 100) + recover, 0, 100);
      if ((p.injuredWeeks ?? 0) > 0) p.injuredWeeks = (p.injuredWeeks ?? 0) - 1;
      // Morale drifts back toward neutral.
      const m = p.morale ?? 50;
      p.morale = m > 50 ? Math.max(50, m - 1.5) : Math.min(50, m + 1.5);

      const age = p.age ?? 25;
      const rate = age <= 19 ? 0.14 : age <= 22 ? 0.1 : age <= 25 ? 0.06 : age <= 29 ? 0.02 : 0;
      const minutes = playedIds.has(p.id) ? 1.2 : 1;
      const room = (p.potential ?? 20) - overall(p);
      if (rate > 0 && room > 0 && rng.next() < rate * inten.dev * minutes) {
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
  }
  if (s.devLog.length > 120) s.devLog.splice(0, s.devLog.length - 120);
  const gains = s.devLog.filter((d) => d.year === s.year && d.week === s.week && d.text.startsWith("+"));
  if (gains.length > 0) {
    const byId = new Map(userTeam(s).players.map((p) => [p.id, p]));
    for (const g of gains.slice(0, 2)) news.push({ year: s.year, week: s.week, kind: "development", text: `${byId.get(g.playerId)?.name}: ${g.text}.` });
  }
}

/**
 * Finish the current round. Other fixtures are simulated by the same engine on the
 * same auto policy. The user's match is passed in if they played it, or simulated on Quick week.
 */
export function finishWeek(prev: SeasonState, played?: UserMatch): SeasonState {
  const s = structuredClone(prev);
  if (s.week >= WEEKS) return s;
  s.lineup = validLineup(s);
  const news: NewsItem[] = [];
  const playedIds = new Set<string>();
  const nameOf = (id: string) => teamById(s, id).name;

  for (const f of s.fixtures.filter((x) => x.round === s.week)) {
    const isUser = f.home === s.userTeamId || f.away === s.userTeamId;
    let plan: MatchPlan;
    let goals: { side: Side; playerId: string }[];
    if (isUser && played) {
      plan = played.plan;
      goals = played.goals;
    } else {
      const input = isUser ? userMatchInput(s)! : { id: `y${s.year}w${s.week}-${f.home}-${f.away}`, seed: seasonKey(s), home: ordered(s, teamById(s, f.home)), away: ordered(s, teamById(s, f.away)) };
      plan = planMatch(input);
      goals = plan.arrivals.filter((a) => a.autoGoal).map((a) => ({ side: a.side, playerId: (a.side === "home" ? plan.home : plan.away).players[a.shooter]!.id }));
    }
    const hg = goals.filter((g) => g.side === "home").length;
    const ag = goals.filter((g) => g.side === "away").length;
    s.results.push({ round: s.week, home: f.home, away: f.away, homeGoals: hg, awayGoals: ag, xgHome: plan.xg.home, xgAway: plan.xg.away, userPlayed: isUser });
    afterMatch(s, plan, goals, news);
    for (const p of plan.home.players.slice(0, 11).concat(plan.away.players.slice(0, 11))) playedIds.add(p.id);
    if (isUser) news.unshift({ year: s.year, week: s.week, kind: "result", text: `${nameOf(f.home)} ${hg}-${ag} ${nameOf(f.away)}` });
  }
  weeklyUpkeep(s, news, playedIds);
  s.week += 1;
  if (s.week >= WEEKS) {
    const table = leagueTable(s);
    const pos = table.findIndex((r) => r.team.id === s.userTeamId) + 1;
    const met = pos <= s.objective.targetPosition;
    s.history.push({ year: s.year, position: pos, points: table[pos - 1]!.points, objective: s.objective.text, met });
    news.push({ year: s.year, week: WEEKS, kind: "season", text: `Season ${s.year} over. You finished ${pos}${ord(pos)} with ${table[pos - 1]!.points} points. The board asked: ${s.objective.text}. ${met ? "Objective met." : "Objective missed."}` });
  }
  s.news.push(...news);
  if (s.news.length > 200) s.news.splice(0, s.news.length - 200);
  return s;
}

const ord = (n: number) => (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");

/** A new season with the same league: everyone a year older, fresh legs and fixtures. */
export function nextSeason(prev: SeasonState): SeasonState {
  const s = structuredClone(prev);
  s.year += 1;
  s.week = 0;
  s.results = [];
  for (const t of s.teams) {
    for (const p of t.players) {
      p.age = (p.age ?? 25) + 1;
      p.condition = 100;
      p.injuredWeeks = 0;
      p.morale = 50;
    }
  }
  s.objective = objectiveFor(s);
  s.lineup = autoLineup(userTeam(s), userTeam(s).formation);
  s.news.push({ year: s.year, week: 0, kind: "board", text: `Season ${s.year}. The board expects: ${s.objective.text}.` });
  return s;
}

export interface StandingRow {
  team: Team;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
}

export function leagueTable(s: SeasonState): StandingRow[] {
  const rows = new Map<string, StandingRow>(s.teams.map((team) => [team.id, { team, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 }]));
  for (const r of s.results) {
    const h = rows.get(r.home)!;
    const a = rows.get(r.away)!;
    h.played++; a.played++;
    h.gf += r.homeGoals; h.ga += r.awayGoals;
    a.gf += r.awayGoals; a.ga += r.homeGoals;
    if (r.homeGoals > r.awayGoals) { h.won++; a.lost++; h.points += 3; }
    else if (r.homeGoals < r.awayGoals) { a.won++; h.lost++; a.points += 3; }
    else { h.drawn++; a.drawn++; h.points++; a.points++; }
  }
  return [...rows.values()].sort((x, y) => y.points - x.points || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf || x.team.name.localeCompare(y.team.name));
}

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
