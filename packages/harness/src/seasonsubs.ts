// Does managing minutes pay across a season? Same careers, with and without rotation subs.
// "rotate" takes off the three tiredest outfield starters at 60, 70 and 80 for the best fresh bench player in the same position.
import { WEEKS, autoLineup, benchOf, createSeason, finishWeek, leagueTable, legsOf, overall, planMatch, setLineup, userMatchInput, userTeam, type SeasonState, type Sub } from "@lets-fm/engine";

const n = Number(process.argv[2] ?? 40);
type Policy = "none" | "rotate" | "bad";

function subsFor(input: NonNullable<ReturnType<typeof userMatchInput>>, policy: Policy): Sub[] {
  if (policy === "none") return [];
  const side = input.userSide;
  const team = side === "home" ? input.home : input.away;
  const xi = team.players.slice(0, 11);
  const bench = benchOf(team);
  const subs: Sub[] = [], usedOut = new Set<string>(), usedIn = new Set<string>();
  for (const minute of [60, 70, 80]) {
    const outs = xi.filter((p) => p.pos !== "GK" && !usedOut.has(p.id));
    const target = policy === "rotate"
      ? [...outs].sort((a, b) => (a.condition ?? 100) * legsOf(a, minute) - (b.condition ?? 100) * legsOf(b, minute))[0]
      : [...outs].sort((a, b) => overall(b) - overall(a))[0];
    if (!target) continue;
    const pool = bench.filter((p) => p.pos === target.pos && !usedIn.has(p.id));
    const inn = policy === "rotate" ? pool.sort((a, b) => overall(b) - overall(a))[0] : pool.sort((a, b) => overall(a) - overall(b))[0];
    if (!inn) continue;
    subs.push({ side, minute, out: target.id, in: inn.id });
    usedOut.add(target.id); usedIn.add(inn.id);
  }
  return subs;
}

function week(s: SeasonState, policy: Policy): SeasonState {
  s = setLineup(s, autoLineup(userTeam(s)));
  const input = userMatchInput(s)!;
  const plan = planMatch({ ...input, subs: subsFor(input, policy) });
  const goals = plan.arrivals.filter((a) => a.autoGoal).map((a) => ({ side: a.side, playerId: a.xi[a.side][a.shooter]!.id }));
  return finishWeek(s, { plan, goals });
}

const tot: Record<Policy, { pts: number; inj: number; cond: number }> = { none: { pts: 0, inj: 0, cond: 0 }, rotate: { pts: 0, inj: 0, cond: 0 }, bad: { pts: 0, inj: 0, cond: 0 } };
for (const policy of ["none", "rotate", "bad"] as Policy[]) {
  for (let i = 0; i < n; i++) {
    let s = createSeason(`ss${i}`);
    let hurt = 0, cond = 0;
    for (let w = 0; w < WEEKS; w++) {
      s = week(s, policy);
      const me = userTeam(s);
      hurt += me.players.filter((p) => (p.injuredWeeks ?? 0) > 0).length;
      cond += me.players.slice(0, 11).reduce((a, p) => a + (p.condition ?? 100), 0) / 11;
    }
    const row = leagueTable(s).find((r) => r.team.id === s.userTeamId)!;
    tot[policy].pts += row.points; tot[policy].inj += hurt / WEEKS; tot[policy].cond += cond / WEEKS;
  }
}
for (const p of ["none", "rotate", "bad"] as Policy[]) console.log(`${p.padEnd(7)} points ${(tot[p].pts / n).toFixed(1)}  injured players per week ${(tot[p].inj / n).toFixed(2)}  avg XI condition ${(tot[p].cond / n).toFixed(1)}`);
