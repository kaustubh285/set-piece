// Plays multi-season careers on Quick week with a sensible manager policy, to check the money,
// the board, promotion and relegation, and player turnover all stay in a believable range.
import { listMarket, makeOffer, transferAsk, SQUAD_MAX, leagueTable, money, nextSeason, overall, promoteYouth, quickWeek, releasePlayer, renewContract, signFreeAgent, startUpgrade, userTeam, userTier, wageBill, createSeason, type SeasonState } from "@lets-fm/engine";

const n = Number(process.argv[2] ?? 20);
const years = Number(process.argv[3] ?? 8);
const active = process.argv[4] !== "passive";

function manageOffseason(s: SeasonState): SeasonState {
  const o = s.offseason!;
  const squadMedian = () => { const v = userTeam(s).players.map(overall).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]!; };
  for (const id of [...o.expiring]) {
    const p = userTeam(s).players.find((x) => x.id === id);
    if (p && (overall(p) >= squadMedian() - 0.5 || (p.age ?? 30) < 24)) renewContract(s, id, 2);
  }
  if (active) {
    const t = userTeam(s);
    for (const y of [...s.academy].sort((a, b) => (b.potential ?? 0) - (a.potential ?? 0)).slice(0, 2)) if (t.players.length < SQUAD_MAX - 2 && (y.potential ?? 0) >= squadMedian() + (process.env.YOUTH_BAR ? Number(process.env.YOUTH_BAR) : 1)) promoteYouth(s, y.id);
    // Upgrade the weakest starter at each position with the best free agent, while the budget holds.
    for (let pass = 0; pass < 6; pass++) {
      let signed = false;
      for (const pos of ["GK", "DF", "MF", "FW"] as const) {
        const mine = userTeam(s).players.filter((p) => p.pos === pos).sort((a, b) => overall(a) - overall(b));
        const need = { GK: 2, DF: 6, MF: 6, FW: 4 }[pos];
        const best = s.freeAgents.filter((p) => p.pos === pos).sort((a, b) => overall(b) - overall(a))[0];
        if (!best) continue;
        const weakest = mine[0];
        if (mine.length < need || (weakest && overall(best) > overall(weakest) + 0.6)) {
          if (userTeam(s).players.length >= SQUAD_MAX && weakest) releasePlayer(s, weakest.id);
          if (signFreeAgent(s, best.id, 2).ok) signed = true;
        }
      }
      if (!signed) break;
    }
    if (process.env.TRANSFERS) {
      // Buy the best affordable upgrade for the weakest starter, up to three a window, paying the asking price.
      for (let n = 0; n < 3; n++) {
        const t2 = userTeam(s);
        const best = listMarket(s, { limit: 2000 }).filter((r) => {
          const a = transferAsk(s, r.player.id)!;
          if (a.blocked || a.fee > s.club.cash * 0.6 || wageBill(t2) + a.wage > s.club.wageBudget || t2.players.length >= SQUAD_MAX) return false;
          const mine = t2.players.filter((p) => p.pos === r.player.pos).map(overall).sort((x, y) => x - y);
          const need = { GK: 1, DF: 4, MF: 4, FW: 2 }[r.player.pos as "GK"];
          const worstStarter = [...mine].reverse()[need - 1] ?? 0;
          return overall(r.player) > worstStarter + 0.8;
        }).sort((x, y) => (overall(y.player) - y.fee / 4e5) - (overall(x.player) - x.fee / 4e5))[0];
        if (!best) break;
        makeOffer(s, best.player.id, transferAsk(s, best.player.id)!.fee, 3);
      }
    }
    for (const f of ["youth", "training", "medical", "stadium"] as const) if (s.club.cash > (process.env.CASH_BAR ? Number(process.env.CASH_BAR) : 600e3) * (userTier(s) === 3 ? 1 : 4)) startUpgrade(s, f);
  }
  return s;
}

const top11 = (t: { players: { pos: string }[] }) => [...(t.players as any[])].sort((a, b) => overall(b) - overall(a)).slice(0, 11).reduce((n, p) => n + overall(p), 0) / 11;
const rankAt: number[][] = Array.from({ length: years }, () => []);
const ageAt: number[][] = Array.from({ length: years }, () => []);
const tierAt: number[][] = Array.from({ length: years }, () => []);
let sacked = 0, met = 0, seasons = 0, promos = 0, relegs = 0, negCash = 0, tiersEnd: number[] = [];
const confs: number[] = [], wageRatio: number[] = [], cashAtEnd: number[] = [], injuries: number[] = [];
for (let i = 0; i < n; i++) {
  let s = createSeason(`cr${i}`, { tier: Number(process.env.START_TIER ?? 3), budget: (process.env.BUDGET as "tight" | "standard" | "generous") ?? "standard" });
  for (let y = 0; y < years; y++) {
    tierAt[y]!.push(userTier(s));
    { const mine = top11(userTeam(s)); rankAt[y]!.push(1 + s.tiers[userTier(s)]!.filter((id) => top11(s.teams.find((t) => t.id === id)!) > mine).length); ageAt[y]!.push(userTeam(s).players.reduce((n, p) => n + (p.age ?? 25), 0) / userTeam(s).players.length); }
    while (s.phase === "season") s = quickWeek(s);
    if (s.phase === "sacked") { sacked++; break; }
    const h = s.history[s.history.length - 1]!;
    seasons++;
    if (h.met) met++;
    if (h.outcome === "promoted") promos++;
    if (h.outcome === "relegated") relegs++;
    confs.push(s.board.confidence);
    wageRatio.push(wageBill(userTeam(s)) / s.club.wageBudget);
    cashAtEnd.push(s.club.cash);
    if (s.club.cash < 0) negCash++;
    s = nextSeason(manageOffseason(s));
  }
  tiersEnd.push(userTier(s));
}
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
console.log(`careers ${n} x ${years} seasons (${active ? "active" : "passive"} manager)`);
console.log(`sacked ${((100 * sacked) / n).toFixed(0)}%  objective met ${((100 * met) / seasons).toFixed(0)}%  promoted ${promos}  relegated ${relegs}`);
console.log(`avg board confidence at season end ${avg(confs).toFixed(0)}  wage bill / budget ${avg(wageRatio).toFixed(2)}  seasons ending in the red ${((100 * negCash) / seasons).toFixed(0)}%`);
console.log(`avg cash at season end ${money(avg(cashAtEnd))}`);
console.log("tier at start of each year (avg, 0 = top):", tierAt.map((t) => avg(t).toFixed(2)).join(" "));
console.log("user strength rank in own tier each year (1 best):", rankAt.map((t) => avg(t).toFixed(1)).join(" "));
console.log("squad avg age each year:", ageAt.map((t) => avg(t).toFixed(1)).join(" "));
console.log("final tier distribution:", [0, 1, 2, 3].map((t) => tiersEnd.filter((x) => x === t).length).join(" / "));
void leagueTable; void releasePlayer;
