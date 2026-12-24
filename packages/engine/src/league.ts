import { simulateMatch } from "./match";
import type { MatchResult, Team } from "./types";

export interface Fixture {
  round: number;
  home: Team;
  away: Team;
}

/** Double round robin by the circle method: 2 (n - 1) rounds. */
export function fixtures(teams: Team[]): Fixture[] {
  const n = teams.length;
  const list = [...teams];
  const out: Fixture[] = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = list[i]!;
      const b = list[n - 1 - i]!;
      const flip = (r + i) % 2 === 1;
      out.push({ round: r, home: flip ? b : a, away: flip ? a : b });
    }
    list.splice(1, 0, list.pop()!);
  }
  const first = [...out];
  for (const f of first) out.push({ round: f.round + n - 1, home: f.away, away: f.home });
  return out;
}

export interface TableRow {
  team: Team;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
  xgFor: number;
  xgAgainst: number;
}

export interface SeasonResult {
  table: TableRow[];
  results: { fixture: Fixture; result: MatchResult }[];
}

export function playSeason(seed: string, teams: Team[]): SeasonResult {
  const rows = new Map<string, TableRow>(
    teams.map((team) => [team.id, { team, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0, xgFor: 0, xgAgainst: 0 }]),
  );
  const results: SeasonResult["results"] = [];
  for (const fixture of fixtures(teams)) {
    const id = `${fixture.round}-${fixture.home.id}-${fixture.away.id}`;
    const result = simulateMatch({ id, seed, home: fixture.home, away: fixture.away });
    results.push({ fixture, result });
    const h = rows.get(fixture.home.id)!;
    const a = rows.get(fixture.away.id)!;
    h.played++; a.played++;
    h.gf += result.homeGoals; h.ga += result.awayGoals;
    a.gf += result.awayGoals; a.ga += result.homeGoals;
    h.xgFor += result.xg.home; h.xgAgainst += result.xg.away;
    a.xgFor += result.xg.away; a.xgAgainst += result.xg.home;
    if (result.homeGoals > result.awayGoals) { h.won++; a.lost++; h.points += 3; }
    else if (result.homeGoals < result.awayGoals) { a.won++; h.lost++; a.points += 3; }
    else { h.drawn++; a.drawn++; h.points++; a.points++; }
  }
  const table = [...rows.values()].sort(
    (x, y) => y.points - x.points || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf,
  );
  return { table, results };
}
