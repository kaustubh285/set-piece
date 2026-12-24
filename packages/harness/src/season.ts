// Usage: bun run packages/harness/src/season.ts [--seed s] [--seasons N] [--table]
import { generateLeague, playSeason } from "@lets-fm/engine";

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};
const seed = arg("seed", "m0");
const seasons = Number(arg("seasons", "50"));
const showTable = process.argv.includes("--table");

let matches = 0, homeGoals = 0, awayGoals = 0, homeWins = 0, draws = 0, awayWins = 0;
let shots = 0, xg = 0, goals = 0, nilNil = 0;
const scorelines = new Map<string, number>();
let firstTable: ReturnType<typeof playSeason>["table"] | null = null;

for (let s = 0; s < seasons; s++) {
  const teams = generateLeague(`${seed}-${s}`);
  const { table, results } = playSeason(`${seed}-${s}`, teams);
  if (s === 0) firstTable = table;
  for (const { result: r } of results) {
    matches++;
    homeGoals += r.homeGoals;
    awayGoals += r.awayGoals;
    goals += r.homeGoals + r.awayGoals;
    shots += r.shots.home + r.shots.away;
    xg += r.xg.home + r.xg.away;
    if (r.homeGoals > r.awayGoals) homeWins++;
    else if (r.homeGoals < r.awayGoals) awayWins++;
    else draws++;
    if (r.homeGoals + r.awayGoals === 0) nilNil++;
    const key = `${r.homeGoals}-${r.awayGoals}`;
    scorelines.set(key, (scorelines.get(key) ?? 0) + 1);
  }
}

if (showTable && firstTable) {
  console.log("\nPos Team                    P   W  D  L   GF  GA   GD  Pts    xGF   xGA");
  firstTable.forEach((row, i) => {
    console.log(
      `${String(i + 1).padStart(2)}  ${row.team.name.padEnd(22)} ${String(row.played).padStart(2)} ${String(row.won).padStart(3)} ${String(row.drawn).padStart(2)} ${String(row.lost).padStart(2)}  ${String(row.gf).padStart(3)} ${String(row.ga).padStart(3)} ${String(row.gf - row.ga).padStart(4)}  ${String(row.points).padStart(3)}  ${row.xgFor.toFixed(1).padStart(5)} ${row.xgAgainst.toFixed(1).padStart(5)}`,
    );
  });
}

// Calibration targets: rough long-run top-four English division averages.
// Replace with exact Football-Data.co.uk numbers when the calibration data is added.
const checks: [string, number, number, number][] = [
  ["goals per match", goals / matches, 2.5, 2.9],
  ["home goals per match", homeGoals / matches, 1.35, 1.65],
  ["away goals per match", awayGoals / matches, 1.05, 1.3],
  ["home win %", (100 * homeWins) / matches, 41, 50],
  ["draw %", (100 * draws) / matches, 22, 29],
  ["away win %", (100 * awayWins) / matches, 24, 33],
  ["0-0 %", (100 * nilNil) / matches, 5, 9],
  ["shots per match", shots / matches, 20, 28],
  ["goals per shot", goals / Math.max(1, shots), 0.09, 0.13],
  ["xG per goal", xg / Math.max(1, goals), 0.9, 1.1],
];

console.log(`\n${seasons} seasons, ${matches} matches, seed "${seed}"\n`);
let failed = 0;
for (const [name, value, lo, hi] of checks) {
  const ok = value >= lo && value <= hi;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name.padEnd(22)} ${value.toFixed(2).padStart(7)}   target ${lo} to ${hi}`);
}
const top = [...scorelines.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
console.log("\nMost common scorelines: " + top.map(([k, n]) => `${k} (${((100 * n) / matches).toFixed(1)}%)`).join(", "));
console.log(failed === 0 ? "\nGate: calibration in range" : `\nGate: ${failed} check(s) out of range`);
process.exit(failed === 0 ? 0 : 1);
