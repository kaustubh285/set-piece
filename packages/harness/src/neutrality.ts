// For each key moment, compare a random user's goals against the engine's auto outcome for the SAME arrival.
import { DEFAULT_SETTINGS, buildFinish, buildScript, generateLeague, planMatch, resolveMoment, stream } from "@lets-fm/engine";

const n = Number(process.argv[2] ?? 800);
const policy = (process.argv[3] ?? "random") as "random" | "greedy";
const rng = stream("neutrality", "choices");
const blank = () => ({ user: 0, auto: 0, n: 0 });
const stat = { finish: blank(), final_ball: blank(), take_on: blank(), penalty: blank() };
let fbSuccess = 0, fbN = 0, fbAutoShot = 0;
// Greedy uses only what the screen shows: visible options, shown odds and the payoff multiplier.
const choose = (opts: ReturnType<typeof buildScript>["items"] extends infer _ ? any[] : never) => {
  const visible = opts.filter((o: any) => o.visible);
  if (policy === "random") return visible[rng.int(visible.length)];
  return visible.reduce((a: any, b: any) => (b.shownOdds! * b.xgMult > a.shownOdds! * a.xgMult ? b : a));
};
for (let i = 0; i < n; i++) {
  const teams = generateLeague(`nt${i}`, 16);
  const plan = planMatch({ id: `nt${i}`, seed: `nt${i}`, home: teams[3]!, away: teams[7]!, userSide: "home", logEvents: true });
  const script = buildScript(plan, "home", { ...DEFAULT_SETTINGS, momentCount: 9 });
  for (const item of script.items) {
    if (item.t !== "moment") continue;
    const arrival = plan.arrivals[item.arrivalIndex]!;
    let setup = item.setup;
    const kind = setup.kind;
    stat[kind].n++;
    stat[kind].auto += arrival.autoGoal ? 1 : 0;
    let goal = 0;
    for (;;) {
      const res = resolveMoment(setup, choose(setup.options).id, null);
      if (setup.kind === "final_ball") { fbN++; fbSuccess += res.success ? 1 : 0; fbAutoShot += arrival.shotAway ? 1 : 0; }
      if (setup.kind === "finish" || setup.kind === "penalty") { goal = res.success ? 1 : 0; break; }
      if (!res.success || !res.next) break;
      setup = buildFinish(plan, arrival, res.next.carrier, res.next.xg);
    }
    stat[kind].user += goal;
  }
}
for (const k of ["finish", "final_ball", "take_on", "penalty"] as const) {
  if (stat[k].n === 0) continue;
  const s = stat[k];
  console.log(`[${policy}] ${k.padEnd(10)} moments ${s.n}  auto goals/moment ${(s.auto / s.n).toFixed(3)}  random-user goals/moment ${(s.user / s.n).toFixed(3)}  ratio ${(s.user / s.auto).toFixed(2)}`);
}
console.log(`final ball: random user succeeds ${(100 * fbSuccess / fbN).toFixed(1)}%, auto got a shot away ${(100 * fbAutoShot / fbN).toFixed(1)}%`);
