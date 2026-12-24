// Plays full matches through the same script and resolver the app uses, with a random user.
// Checks that key moments neither help nor hurt on average versus leaving them to the engine.
import { DEFAULT_SETTINGS, buildFinish, buildScript, generateLeague, planMatch, resolveMoment, stream, type Settings } from "@lets-fm/engine";

const n = Number(process.argv[2] ?? 300);
const settings: Settings = DEFAULT_SETTINGS;
let userGoals = 0, autoGoals = 0, moments = 0, finishes = 0, chained = 0, lines = 0;
const rng = stream("playthrough", "choices");

for (let i = 0; i < n; i++) {
  const teams = generateLeague(`pt${i}`, 16);
  const plan = planMatch({ id: `pt${i}`, seed: `pt${i}`, home: teams[3]!, away: teams[7]!, userSide: "home", logEvents: true });
  const script = buildScript(plan, "home", settings);
  let goals = 0;
  for (const item of script.items) {
    if (item.t === "line") { lines++; if (item.goal?.side === "home") goals++; continue; }
    if (item.t !== "moment") continue;
    moments++;
    let setup = item.setup;
    for (;;) {
      const visible = setup.options.filter((o) => o.visible);
      const pick = visible[rng.int(visible.length)]!;
      const res = resolveMoment(setup, pick.id, null);
      if (setup.kind === "finish" || setup.kind === "penalty") { finishes++; if (res.success) goals++; break; }
      if (!res.success || !res.next) break;
      chained++;
      setup = buildFinish(plan, plan.arrivals[setup.arrivalIndex]!, res.next.carrier, res.next.xg);
    }
  }
  userGoals += goals;
  autoGoals += plan.homeGoals;
}
console.log(`${n} matches, ${(lines / n).toFixed(1)} feed lines, ${(moments / n).toFixed(1)} moments, ${chained} final balls led to a finish`);
console.log(`home goals per match: random user ${(userGoals / n).toFixed(3)} vs engine auto ${(autoGoals / n).toFixed(3)}`);
