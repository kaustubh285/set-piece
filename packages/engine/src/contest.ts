/**
 * The one contest formula: P = 1 / (1 + e^-(k (A - D) + b)).
 *
 * The input type is deliberately tiny. There is no score, no minute and no
 * user flag in it, so a contest cannot read any of them (score-blind ability).
 */
export interface ContestInput {
  /** Attacking rating for the action. */
  attack: number;
  /** Defending rating in the zone. */
  defense: number;
  /** Base rate of the action, in log-odds. */
  base: number;
}

/** How much a rating gap matters. */
export const K = 0.18;

export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function logit(p: number): number {
  return Math.log(p / (1 - p));
}

export function contestOdds({ attack, defense, base }: ContestInput): number {
  return sigmoid(K * (attack - defense) + base);
}
