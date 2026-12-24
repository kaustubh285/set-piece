import type { MatchPlan } from "./match";
import type { Player, Side, Team } from "./types";

export const WEEKS = 30;
export const TIERS = 4;
/** Clubs promoted and relegated between neighboring tiers. */
export const MOVES = 2;
export const SQUAD_MAX = 25;
export const ACADEMY_MAX = 16;

export type TrainingFocus = "balanced" | "attack" | "defense" | "fitness";
export type Intensity = "low" | "normal" | "high";
export type FacilityKey = "training" | "youth" | "stadium" | "medical";
export type BudgetKey = "tight" | "standard" | "generous";

export interface ResultRow {
  tier: number;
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
  kind: "result" | "injury" | "development" | "board" | "season" | "money" | "youth";
  text: string;
}

export interface SeasonRecord {
  year: number;
  tier: number;
  position: number;
  points: number;
  objective: string;
  met: boolean;
  /** "promoted", "relegated" or "stayed". */
  outcome: string;
}

export interface AlumniRow {
  name: string;
  pos: string;
  apps: number;
  goals: number;
  firstYear: number;
  lastYear: number;
  fromAcademy: boolean;
}

export interface Ledger {
  tickets: number;
  tv: number;
  sponsors: number;
  prize: number;
  wages: number;
  staff: number;
  upkeep: number;
  facilities: number;
  /** Transfer fees paid out and received. */
  feesOut: number;
  feesIn: number;
}

export interface ClubState {
  cash: number;
  /** Most the wage bill may reach, set by the board each season. */
  wageBudget: number;
  /** One request per season to raise it. */
  budgetAsked: boolean;
  /** The preset picked at the start, and the share of income the board sets aside for wages. */
  budget: BudgetKey;
  budgetFactor: number;
  facilities: Record<FacilityKey, number>;
  upgrades: { facility: FacilityKey; readyYear: number; cost: number }[];
  /** 0 to 100. Follows results, and nudges attendance. */
  fans: number;
  ledger: Ledger;
  /** Last season's totals, for comparison. */
  lastLedger: Ledger | null;
  alumni: AlumniRow[];
}

export interface Board {
  /** 0 to 100. */
  confidence: number;
  canSack: boolean;
  /** Weeks since the last confidence update message, so the inbox is not spammed. */
  lastNote: number;
}

export interface Objective {
  text: string;
  /** Finish at or above this position in the league. */
  targetPosition: number;
}

export interface Summary {
  year: number;
  tier: number;
  position: number;
  points: number;
  objective: string;
  met: boolean;
  outcome: string;
  prize: number;
  profit: number;
  confidenceBefore: number;
  confidenceAfter: number;
  champions: string[];
  promoted: string[];
  relegated: string[];
  retired: string[];
}

export interface Offseason {
  summary: Summary;
  /** Ids of user players whose contracts end. Unrenewed players leave when the next season starts. */
  expiring: string[];
  renewed: string[];
  /** Players who turned down a new deal, with their reason. */
  refused: Record<string, string>;
  /** Final positions, so promotion and relegation apply at the start of next season. */
  moves: { promoted: string[]; relegated: string[] };
}

export interface SeasonState {
  seed: string;
  manager: string;
  year: number;
  /** Next round to play, 0 to 29. At 30 the season is over. */
  week: number;
  teams: Team[];
  /** Club ids by tier, tier 0 the top. */
  tiers: string[][];
  userTeamId: string;
  lineup: string[];
  training: { focus: TrainingFocus; intensity: Intensity };
  fixtures: { tier: number; round: number; home: string; away: string }[];
  results: ResultRow[];
  news: NewsItem[];
  devLog: { year: number; week: number; playerId: string; text: string }[];
  objective: Objective;
  history: SeasonRecord[];
  club: ClubState;
  board: Board;
  /** Young players not yet in the first team. */
  academy: Player[];
  freeAgents: Player[];
  /** Transfer talks this window: bids made per player, so negotiating cannot go on forever. */
  market: { window: string; bids: Record<string, number> };
  phase: "season" | "offseason" | "sacked";
  offseason: Offseason | null;
}

/** What a played user match hands back: the plan, plus the goals as they actually happened. */
export interface UserMatch {
  plan: MatchPlan;
  goals: { side: Side; playerId: string }[];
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

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const seasonKey = (s: SeasonState) => `${s.seed}/y${s.year}`;
export const teamById = (s: SeasonState, id: string): Team => s.teams.find((t) => t.id === id)!;
export const userTeam = (s: SeasonState): Team => teamById(s, s.userTeamId);
export const tierOf = (s: SeasonState, teamId: string): number => s.tiers.findIndex((ids) => ids.includes(teamId));
export const userTier = (s: SeasonState): number => tierOf(s, s.userTeamId);
export const TIER_NAMES = ["Premier", "Second", "Third", "Fourth"] as const;
export const ord = (n: number) => (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");

/** The table for a tier, defaulting to the user's. */
export function leagueTable(s: SeasonState, tier: number = userTier(s)): StandingRow[] {
  const ids = new Set(s.tiers[tier] ?? []);
  const rows = new Map<string, StandingRow>([...ids].map((id) => [id, { team: teamById(s, id), played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 }]));
  for (const r of s.results) {
    if (!ids.has(r.home) || !ids.has(r.away)) continue;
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
