import { fatigueFactor, overall } from "./ratings";
import type { Player, Pos, Side, Tactics, Team } from "./types";

/** A substitution is decided at a minute and takes effect from then on. */
export interface Sub {
  side: Side;
  minute: number;
  /** Player id coming off, then going on. */
  out: string;
  in: string;
}

/** A change of mentality or pressing, from this minute on. */
export interface TacticChange {
  side: Side;
  minute: number;
  tactics: Tactics;
}

export const MAX_SUBS = 3;
export const BENCH_SIZE = 7;

const POS_ORDER: Record<Pos, number> = { GK: 0, DF: 1, MF: 2, FW: 3 };
const fit = (p: Player) => (p.injuredWeeks ?? 0) === 0;

/** The match-day bench: the best fit players outside the XI, always with a goalkeeper if the club has a spare. */
export function benchOf(team: Team, n = BENCH_SIZE): Player[] {
  const rest = team.players.slice(11).filter(fit).sort((a, b) => overall(b) - overall(a));
  const bench = rest.slice(0, n);
  if (!bench.some((p) => p.pos === "GK")) {
    const gk = rest.find((p) => p.pos === "GK");
    if (gk) bench.splice(Math.max(0, n - 1), 1, gk);
  }
  return bench.filter(Boolean).sort((a, b) => POS_ORDER[a.pos] - POS_ORDER[b.pos] || overall(b) - overall(a));
}

/** Why a substitution is not allowed, or null if it is. A keeper can only be replaced by a keeper. */
export function subProblem(xi: Player[], bench: Player[], done: number, out: string, inn: string): string | null {
  if (done >= MAX_SUBS) return `All ${MAX_SUBS} substitutions are used.`;
  const o = xi.find((p) => p.id === out);
  const i = bench.find((p) => p.id === inn);
  if (!o) return "That player is not on the pitch.";
  if (!i) return "That player is not on the bench.";
  if (o.pos === "GK" && i.pos !== "GK") return "Only a goalkeeper can replace the goalkeeper.";
  if (o.pos !== "GK" && i.pos === "GK") return "A goalkeeper cannot play outfield.";
  return null;
}

/** Fresh legs: 1 at kick-off, falling with minutes on the pitch, faster for low stamina. This is the match engine's own curve. */
export const legsOf = (p: Player, minutesOn: number, pressTerm = 0): number => fatigueFactor(p.attrs.stamina - pressTerm, minutesOn);

/** Minutes each player was on the pitch, given the starting XI and the substitutions that were made. */
export function minutesPlayed(starters: Player[], subs: Sub[], side: Side): Map<string, number> {
  const m = new Map<string, number>(starters.map((p) => [p.id, 90]));
  for (const s of subs) {
    if (s.side !== side) continue;
    m.set(s.out, Math.max(0, Math.min(90, s.minute)));
    m.set(s.in, Math.max(0, 90 - s.minute));
  }
  return m;
}

/** The XI after a substitution, kept in GK, DF, MF, FW order. */
export function swapped(xi: Player[], out: string, incoming: Player): Player[] {
  return xi.map((p) => (p.id === out ? incoming : p)).sort((a, b) => POS_ORDER[a.pos] - POS_ORDER[b.pos]);
}
