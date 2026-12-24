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
}

export interface Team {
  id: string;
  name: string;
  /** Starting XI first (1 GK, 4 DF, 4 MF, 2 FW), then the rest of the squad. */
  players: Player[];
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
