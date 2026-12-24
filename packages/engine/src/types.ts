export type Side = "home" | "away";
export type Pos = "GK" | "DF" | "MF" | "FW";

/** Attributes rated 1 to 20. The spike uses a small subset of the full list in the design doc. */
export interface Attrs {
  passing: number;
  dribbling: number;
  finishing: number;
  tackling: number;
  positioning: number;
  pace: number;
  vision: number;
  composure: number;
  stamina: number;
  reflexes: number;
}

export interface Player {
  id: string;
  name: string;
  pos: Pos;
  attrs: Attrs;
  /** Season state. Missing values mean a fresh player: full condition, neutral morale. */
  age?: number;
  /** A scout's ceiling for current ability, 1 to 20. */
  potential?: number;
  /** 0 to 100. Lowers every attribute a little, and says so on screen. */
  condition?: number;
  /** 0 to 100, 50 is neutral. Only touches composure. */
  morale?: number;
  /** Average match rating over the last five matches, 1 to 10. */
  form?: number;
  injuredWeeks?: number;
  /** Wage per year in dollars, and the last season it covers. */
  contract?: { wage: number; expires: number };
  /** Career stats for this club, for milestones and records. */
  apps?: number;
  goals?: number;
  joinedYear?: number;
  /** The season he last arrived by signing, transfer or promotion. Not set for the starting squad. */
  arrivedYear?: number;
  fromAcademy?: boolean;
  /** Overall at the end of each season, for the growth view. */
  hist?: { year: number; ovr: number }[];
}

export type Formation = "4-4-2" | "4-3-3" | "3-5-2";

export interface Tactics {
  /** -1 defensive, 0 balanced, 1 attacking. */
  mentality: -1 | 0 | 1;
  /** 0 low, 1 medium, 2 high. High presses harder early and tires sooner. */
  press: 0 | 1 | 2;
}

export interface Team {
  id: string;
  name: string;
  /** Starting XI first (1 GK, then DF, MF, FW in formation order), then the rest of the squad. */
  players: Player[];
  formation?: Formation;
  tactics?: Tactics;
}

export type EventKind = "advance_ok" | "advance_fail" | "shot_blocked" | "goal" | "no_goal";

/** Every simulated event keeps its odds, per the "every outcome explains itself" pillar. */
export interface MatchEvent {
  minute: number;
  side: Side;
  kind: EventKind;
  /** Attacker's band (0 own third, 1 middle, 2 final third, 3 box) when the event happened. */
  band: number;
  /** Probability the engine gave this outcome before the roll. */
  odds: number;
  roll: number;
  /** Expected goals, on shots only. */
  xg?: number;
  /** Index of the box arrival this event belongs to, on shot events. */
  arrival?: number;
  penalty?: boolean;
}

export interface MatchInput {
  id: string;
  seed: string;
  home: Team;
  away: Team;
  /** Which side the human manages. Must never change the result (see the side-swap test). */
  userSide?: Side | null;
  /** Keep the full event log. The hash is always computed. */
  logEvents?: boolean;
  /** Substitutions made during the match. None means the starting XI plays all 90 minutes. */
  subs?: import("./subs").Sub[];
  /** Mentality or pressing changes made during the match. */
  changes?: import("./subs").TacticChange[];
}

export interface MatchResult {
  homeGoals: number;
  awayGoals: number;
  shots: Record<Side, number>;
  xg: Record<Side, number>;
  events: MatchEvent[];
  /** FNV-1a hash of every event, odds and roll included, for golden replays. */
  hash: string;
}
