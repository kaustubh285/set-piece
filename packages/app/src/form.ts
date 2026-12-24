import { autoLineup, overall, type SeasonState, type Team } from "@lets-fm/engine";

export type FormMark = "W" | "D" | "L";

/** A club's last n results, oldest first. */
export function formOf(season: SeasonState, teamId: string, n = 5): FormMark[] {
  return season.results
    .filter((r) => r.home === teamId || r.away === teamId)
    .slice(-n)
    .map((r) => {
      const gf = r.home === teamId ? r.homeGoals : r.awayGoals;
      const ga = r.home === teamId ? r.awayGoals : r.homeGoals;
      return gf > ga ? "W" : gf < ga ? "L" : "D";
    });
}

export const formColor = { W: "green", D: "gray", L: "red" } as const;

/** Average overall of the XI the assistant would pick. */
export function xiStrength(team: Team): number {
  const ids = new Set(autoLineup(team));
  const xi = team.players.filter((p) => ids.has(p.id));
  return xi.length ? xi.reduce((s, p) => s + overall(p), 0) / xi.length : 0;
}
