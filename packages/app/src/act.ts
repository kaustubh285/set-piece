import type { SeasonState } from "@lets-fm/engine";

/** Engine career actions edit the state they are given. This runs one on a copy, so React state stays untouched. */
export function act<T>(season: SeasonState, fn: (s: SeasonState) => T): { season: SeasonState; result: T } {
  const next = structuredClone(season);
  const result = fn(next);
  return { season: next, result };
}
