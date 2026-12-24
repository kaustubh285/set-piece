import type { Attrs, Player, Pos, Team } from "./types";

/**
 * Presence: the share of each outfield role that sits in each band, in that
 * team's own frame (0 own third, 1 middle, 2 final third, 3 box).
 */
const PRESENCE: Record<Exclude<Pos, "GK">, readonly number[]> = {
  DF: [1, 0.7, 0.25, 0.05],
  MF: [0.3, 1, 0.7, 0.3],
  FW: [0.05, 0.35, 1, 1],
};

const attackQuality = (a: Attrs) => 0.35 * a.passing + 0.3 * a.dribbling + 0.2 * a.vision + 0.15 * a.pace;
const defenseQuality = (a: Attrs) => 0.4 * a.tackling + 0.35 * a.positioning + 0.15 * a.pace + 0.1 * a.vision;

export interface TeamRatings {
  /** Attacking rating when moving the ball into each band, in the attacker's frame. */
  attack: number[];
  /** Defending rating in each band, in the defender's own frame. */
  defense: number[];
  /** Shot quality of the forwards and attacking midfield. */
  finishing: number;
  /** Goalkeeper shot-stopping rating. */
  keeper: number;
  /** Average stamina of the starting XI, for the fatigue curve. */
  stamina: number;
}

function weighted(players: Player[], band: number, quality: (a: Attrs) => number): number {
  let sum = 0;
  let weight = 0;
  for (const p of players) {
    if (p.pos === "GK") continue;
    const w = PRESENCE[p.pos][band] ?? 0;
    sum += w * quality(p.attrs);
    weight += w;
  }
  return weight === 0 ? 0 : sum / weight;
}

export function teamRatings(team: Team): TeamRatings {
  const xi = team.players.slice(0, 11);
  const gk = xi.find((p) => p.pos === "GK");
  const bands = [0, 1, 2, 3];
  const shooters = xi.filter((p) => p.pos === "FW" || p.pos === "MF");
  return {
    attack: bands.map((b) => weighted(xi, b, attackQuality)),
    defense: bands.map((b) => weighted(xi, b, defenseQuality)),
    finishing: shooters.reduce((s, p) => s + p.attrs.finishing * 0.7 + p.attrs.composure * 0.3, 0) / Math.max(1, shooters.length),
    keeper: gk ? gk.attrs.reflexes : 10,
    stamina: xi.reduce((s, p) => s + p.attrs.stamina, 0) / Math.max(1, xi.length),
  };
}

/** Condition drains with the clock, and faster for low-stamina teams. */
export function fatigueFactor(stamina: number, minute: number): number {
  return 1 - 0.12 * (minute / 90) * (1 - stamina / 22);
}

/** A single player's finishing quality, used to price their own chances in the auto policy and in key moments alike. */
export const finishingOf = (p: Player): number => p.attrs.finishing * 0.7 + p.attrs.composure * 0.3;
