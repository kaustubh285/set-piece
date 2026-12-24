// For each key moment, compare a random (or greedy) user's goals against the engine's auto outcome for the SAME arrival.
// Attacking moments count goals scored. Defensive moments count goals conceded, so a ratio near 1 means no free lunch.
import { DEFAULT_SETTINGS, buildScript, chainedMoment, generateLeague, isDefensive, planMatch, resolveMoment, stream, type MomentKind } from "@lets-fm/engine";

const n = Number(process.argv[2] ?? 800);
const policy = (process.argv[3] ?? "random") as "random" | "greedy";
const rng = stream("neutrality", "choices");
const KINDS: MomentKind[] = ["finish", "final_ball", "take_on", "penalty", "stop_run", "save", "penalty_save"];
const stat = Object.fromEntries(KINDS.map((k) => [k, { user: 0, auto: 0, n: 0 }])) as Record<MomentKind, { user: number; auto: number; n: number }>;
// Greedy uses only what the screen shows: visible options, shown odds and the payoff multiplier.
const choose = (opts: any[], defending: boolean) => {
  const visible = opts.filter((o: any) => o.visible);
  if (policy === "random") return visible[rng.int(visible.length)];
  return visible.reduce((a: any, b: any) => (defending ? b.shownOdds! > a.shownOdds! : b.shownOdds! * b.xgMult > a.shownOdds! * a.xgMult) ? b : a);
};
for (let i = 0; i < n; i++) {
  const teams = generateLeague(`nt${i}`, 16);
  const plan = planMatch({ id: `nt${i}`, seed: `nt${i}`, home: teams[3]!, away: teams[7]!, userSide: "home", logEvents: true });
  const script = buildScript(plan, "home", { ...DEFAULT_SETTINGS, momentCount: 9, defenseCount: 9 });
  for (const item of script.items) {
    if (item.t !== "moment") continue;
    const arrival = plan.arrivals[item.arrivalIndex]!;
    let setup = item.setup;
    const kind = setup.kind;
    const defending = isDefensive(kind);
    stat[kind].n++;
    stat[kind].auto += arrival.autoGoal ? 1 : 0;
    let goal = 0;
    for (;;) {
      const res = resolveMoment(setup, choose(setup.options, defending).id, null);
      if (setup.kind === "finish" || setup.kind === "penalty") { goal = res.success ? 1 : 0; break; }
      if (setup.kind === "save" || setup.kind === "penalty_save") { goal = res.success ? 0 : 1; break; }
      const next = chainedMoment(plan, setup, res);
      if (!next) break;
      setup = next.setup;
    }
    stat[kind].user += goal;
  }
}
for (const k of KINDS) {
  const s = stat[k];
  if (s.n === 0) continue;
  const label = isDefensive(k) ? "conceded" : "scored";
  console.log(`[${policy}] ${k.padEnd(12)} moments ${String(s.n).padStart(4)}  auto ${label}/moment ${(s.auto / s.n).toFixed(3)}  user ${label}/moment ${(s.user / s.n).toFixed(3)}  ratio ${(s.user / s.auto).toFixed(2)}`);
}
