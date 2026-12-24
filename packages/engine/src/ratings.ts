import type { Attrs, Formation, Player, Pos, Tactics, Team } from "./types";

export const FORMATIONS: Record<Formation, { DF: number; MF: number; FW: number }> = {
  "4-4-2": { DF: 4, MF: 4, FW: 2 },
  "4-3-3": { DF: 4, MF: 3, FW: 3 },
  "3-5-2": { DF: 3, MF: 5, FW: 2 },
};
export const DEFAULT_TACTICS: Tactics = { mentality: 0, press: 1 };

/**
 * Presence: the share of each outfield role that sits in each band, in that
 * team's own frame (0 own third, 1 middle, 2 final third, 3 box).
 */
const PRESENCE: Record<Exclude<Pos, "GK">, readonly number[]> = {
  DF: [1, 0.7, 0.25, 0.05],
  MF: [0.3, 1, 0.7, 0.3],
  FW: [0.05, 0.35, 1, 1],
};

/** Condition shrinks every attribute by up to 12%. Full condition is exactly 1. */
export const conditionFactor = (p: Player): number => 1 - 0.12 * (1 - (p.condition ?? 100) / 100);
/** Morale moves composure by up to 10% either way. Neutral morale is exactly 1. */
export const moraleFactor = (p: Player): number => 1 + (0.2 * ((p.morale ?? 50) - 50)) / 100;

/** What the player brings today: attributes with condition and morale applied. */
export function effective(p: Player): Attrs {
  const c = conditionFactor(p);
  const out = { ...p.attrs };
  for (const k of Object.keys(out) as (keyof Attrs)[]) out[k] = out[k] * c;
  out.composure = out.composure * moraleFactor(p);
  return out;
}

const attackQuality = (a: Attrs) => 0.35 * a.passing + 0.3 * a.dribbling + 0.2 * a.vision + 0.15 * a.pace;
const defenseQuality = (a: Attrs) => 0.4 * a.tackling + 0.35 * a.positioning + 0.15 * a.pace + 0.1 * a.vision;

/** One number per player for lists and lineup picks, on the same 1 to 20 scale. */
export function overall(p: Player): number {
  const a = p.attrs;
  switch (p.pos) {
    case "GK": return a.reflexes;
    case "DF": return 0.4 * a.tackling + 0.35 * a.positioning + 0.15 * a.pace + 0.1 * a.passing;
    case "MF": return 0.35 * a.passing + 0.25 * a.vision + 0.2 * a.dribbling + 0.2 * a.tackling;
    case "FW": return 0.4 * a.finishing + 0.25 * a.dribbling + 0.2 * a.pace + 0.15 * a.composure;
  }
}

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
    sum += w * quality(effective(p));
    weight += w;
  }
  return weight === 0 ? 0 : sum / weight;
}

export function teamRatings(team: Team): TeamRatings {
  const xi = team.players.slice(0, 11);
  const gk = xi.find((p) => p.pos === "GK");
  const bands = [0, 1, 2, 3];
  const shooters = xi.filter((p) => p.pos === "FW" || p.pos === "MF");
  const t = team.tactics ?? DEFAULT_TACTICS;
  const ment = 0.4 * t.mentality;
  const press = 0.25 * (t.press - 1);
  const attack = bands.map((b) => weighted(xi, b, attackQuality) + (b >= 1 ? ment : 0));
  // Mentality trades defense for attack. Pressing wins the ball higher up (bands 1 and 2).
  const defense = bands.map((b) => weighted(xi, b, defenseQuality) - ment + (b === 1 || b === 2 ? press : 0));
  const fin = (p: Player) => {
    const e = effective(p);
    return e.finishing * 0.7 + e.composure * 0.3;
  };
  return {
    attack,
    defense,
    finishing: shooters.reduce((s, p) => s + fin(p), 0) / Math.max(1, shooters.length),
    keeper: gk ? effective(gk).reflexes : 10,
    // Pressing burns stamina: the same team tires sooner.
    stamina: xi.reduce((s, p) => s + p.attrs.stamina, 0) / Math.max(1, xi.length) - 2.5 * (t.press - 1),
  };
}

/** Condition drains with the clock, and faster for low-stamina teams. */
export function fatigueFactor(stamina: number, minute: number): number {
  return 1 - 0.12 * (minute / 90) * (1 - stamina / 22);
}

/** A single player's finishing quality, used to price their own chances in the auto policy and in key moments alike. */
export const finishingOf = (p: Player): number => {
  const e = effective(p);
  return e.finishing * 0.7 + e.composure * 0.3;
};

const isFit = (p: Player) => (p.injuredWeeks ?? 0) === 0;

/** The best fit XI for a formation: GK first, then defenders, midfielders, forwards. Returns player ids. */
export function autoLineup(team: Team, formation: Formation = team.formation ?? "4-4-2"): string[] {
  const need = { GK: 1, ...FORMATIONS[formation] } as Record<Pos, number>;
  const fitness = (p: Player) => overall(p) * (0.7 + (0.3 * (p.condition ?? 100)) / 100);
  const picked: Player[] = [];
  const used = new Set<string>();
  for (const pos of ["GK", "DF", "MF", "FW"] as Pos[]) {
    const pool = team.players.filter((p) => p.pos === pos && isFit(p)).sort((a, b) => fitness(b) - fitness(a));
    for (const p of pool.slice(0, need[pos])) {
      picked.push(p);
      used.add(p.id);
    }
  }
  // Short in a position (injuries): fill with the best remaining fit players.
  const rest = team.players.filter((p) => !used.has(p.id) && isFit(p)).sort((a, b) => fitness(b) - fitness(a));
  while (picked.length < 11 && rest.length > 0) picked.push(rest.shift()!);
  return picked.map((p) => p.id);
}

/** The team with its lineup first, in GK, DF, MF, FW order, ready to hand to the match engine. */
export function lineupTeam(team: Team, lineup?: string[]): Team {
  const ids = lineup && lineup.length === 11 ? lineup : autoLineup(team);
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const order: Record<Pos, number> = { GK: 0, DF: 1, MF: 2, FW: 3 };
  const xi = ids.map((id) => byId.get(id)).filter((p): p is Player => p !== undefined).sort((a, b) => order[a.pos] - order[b.pos]);
  const inXi = new Set(xi.map((p) => p.id));
  return { ...team, players: [...xi, ...team.players.filter((p) => !inXi.has(p.id))] };
}
