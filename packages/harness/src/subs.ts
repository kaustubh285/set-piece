// What are substitutions worth? Same matches, three ways: no subs, smart subs, bad subs.
import { benchOf, generateLeague, legsOf, lineupTeam, overall, planMatch, type Sub, type Team } from "@lets-fm/engine";

const n = Number(process.argv[2] ?? 3000);
const tiredStart = Number(process.argv[3] ?? 100);
type Policy = "none" | "smart" | "bad";

function subsFor(team: Team, policy: Policy): Sub[] {
  if (policy === "none") return [];
  const xi = team.players.slice(0, 11);
  const bench = benchOf(team);
  const out: Sub[] = [];
  const usedOut = new Set<string>(), usedIn = new Set<string>();
  for (const minute of [60, 70, 80]) {
    const candidates = xi.filter((p) => p.pos !== "GK" && !usedOut.has(p.id));
    if (policy === "smart") {
      // The most tired starter, swapped for the best bench player of the same position who is better rested.
      const tiredest = [...candidates].sort((a, b) => legsOf(a, minute) * (a.condition ?? 100) - legsOf(b, minute) * (b.condition ?? 100))[0]!;
      const sub = bench.filter((p) => p.pos === tiredest.pos && !usedIn.has(p.id)).sort((a, b) => overall(b) - overall(a))[0];
      if (!sub) continue;
      out.push({ side: "home", minute, out: tiredest.id, in: sub.id });
      usedOut.add(tiredest.id); usedIn.add(sub.id);
    } else {
      // The best outfield starter off, the worst bench player on.
      const best = [...candidates].sort((a, b) => overall(b) - overall(a))[0]!;
      const sub = bench.filter((p) => p.pos === best.pos && !usedIn.has(p.id)).sort((a, b) => overall(a) - overall(b))[0];
      if (!sub) continue;
      out.push({ side: "home", minute, out: best.id, in: sub.id });
      usedOut.add(best.id); usedIn.add(sub.id);
    }
  }
  return out;
}

const totals: Record<Policy, { gd: number; pts: number; subs: number }> = { none: { gd: 0, pts: 0, subs: 0 }, smart: { gd: 0, pts: 0, subs: 0 }, bad: { gd: 0, pts: 0, subs: 0 } };
for (let i = 0; i < n; i++) {
  const teams = generateLeague(`sb${i}`, 16);
  const me = structuredClone(teams[5]!);
  for (const p of me.players) p.condition = tiredStart;
  const mine = lineupTeam(me);
  const rival = lineupTeam(teams[9]!);
  for (const policy of ["none", "smart", "bad"] as Policy[]) {
    const subs = subsFor(mine, policy);
    const plan = planMatch({ id: `sb${i}`, seed: `sb${i}`, home: mine, away: rival, subs });
    totals[policy].gd += plan.homeGoals - plan.awayGoals;
    totals[policy].pts += plan.homeGoals > plan.awayGoals ? 3 : plan.homeGoals === plan.awayGoals ? 1 : 0;
    totals[policy].subs += plan.subs.length;
  }
}
console.log(`${n} matches, starters at ${tiredStart}% condition`);
for (const p of ["none", "smart", "bad"] as Policy[]) {
  const t = totals[p];
  console.log(`${p.padEnd(6)} goal diff/match ${(t.gd / n).toFixed(3)}  points/match ${(t.pts / n).toFixed(3)}  (x30 = ${(30 * t.pts / n).toFixed(1)} pts)  subs made ${(t.subs / n).toFixed(1)}`);
}
