// Plays whole careers three ways with the same lineup policy, so only the key moments differ:
// quick (engine plays them), random (random options), greedy (best shown odds times payoff).
import { DEFAULT_SETTINGS, WEEKS, autoLineup, buildScript, chainedMoment, isDefensive, createSeason, finishWeek, leagueTable, momentOutcomeItems, planMatch, resolveMoment, setLineup, stream, userMatchInput, userTeam, type SeasonState } from "@lets-fm/engine";

const n = Number(process.argv[2] ?? 30);
type Policy = "quick" | "random" | "greedy";

function playWeek(s: SeasonState, policy: Policy, rng: ReturnType<typeof stream>): SeasonState {
  s = setLineup(s, autoLineup(userTeam(s)));
  if (policy === "quick") return finishWeek(s);
  const input = userMatchInput(s)!;
  const plan = planMatch(input);
  const script = buildScript(plan, input.userSide, DEFAULT_SETTINGS);
  const goals: { side: "home" | "away"; playerId: string }[] = [];
  for (const item of script.items) {
    if (item.t === "line" && item.goal) goals.push({ side: item.goal.side, playerId: item.goal.playerId });
    if (item.t !== "moment") continue;
    let setup = item.setup;
    for (;;) {
      const visible = setup.options.filter((o) => o.visible);
      const defending = isDefensive(setup.kind);
      const pick = policy === "random" ? visible[rng.int(visible.length)]! : visible.reduce((a, b) => ((defending ? b.shownOdds! > a.shownOdds! : b.shownOdds! * b.xgMult > a.shownOdds! * a.xgMult) ? b : a));
      const res = resolveMoment(setup, pick.id, null);
      for (const out of momentOutcomeItems(plan, setup, res)) if (out.t === "line" && out.goal) goals.push({ side: out.goal.side, playerId: out.goal.playerId });
      const next = chainedMoment(plan, setup, res);
      if (!next) break;
      setup = next.setup;
    }
  }
  return finishWeek(s, { plan, goals });
}

const totals: Record<Policy, { pts: number; gf: number; ga: number; pos: number }> = { quick: { pts: 0, gf: 0, ga: 0, pos: 0 }, random: { pts: 0, gf: 0, ga: 0, pos: 0 }, greedy: { pts: 0, gf: 0, ga: 0, pos: 0 } };
for (const policy of ["quick", "random", "greedy"] as Policy[]) {
  for (let i = 0; i < n; i++) {
    let s = createSeason(`sp${i}`);
    const rng = stream("seasonplay", policy, i);
    for (let w = 0; w < WEEKS; w++) s = playWeek(s, policy, rng);
    const table = leagueTable(s);
    const at = table.findIndex((r) => r.team.id === s.userTeamId);
    const row = table[at]!;
    totals[policy].pts += row.points;
    totals[policy].gf += row.gf;
    totals[policy].ga += row.ga;
    totals[policy].pos += at + 1;
  }
}
for (const p of ["quick", "random", "greedy"] as Policy[]) {
  const t = totals[p];
  console.log(`${p.padEnd(7)} points ${(t.pts / n).toFixed(1)}  goals for ${(t.gf / n).toFixed(1)}  against ${(t.ga / n).toFixed(1)}  avg finish ${(t.pos / n).toFixed(1)}`);
}
