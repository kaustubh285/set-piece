import { CEILING, SQUAD_MIN_AFTER_SALE, TIER_PLATEAU, ensureSquad, wageBill, wageFor, money } from "./career";
import { overall } from "./ratings";
import { stream } from "./rng";
import { SQUAD_MAX, clamp, seasonKey, tierOf, userTeam, userTier, type SeasonState } from "./state";
import type { Player, Pos, Team } from "./types";

/** Bids allowed per player in one window, so haggling cannot run on forever. */
export const MAX_BIDS = 3;
/** The least a seller will go to, as a share of a player's value: each player has their own point between these. */
const RESERVE_LO = 0.95;
const RESERVE_SPAN = 0.25;

/** Windows: the whole off-season, the first four weeks, and a winter window. */
export function windowKey(s: SeasonState): string | null {
  if (s.phase === "offseason") return `${s.year}-summer`;
  if (s.phase !== "season") return null;
  if (s.week < 4) return `${s.year}-early`;
  if (s.week >= 15 && s.week < 19) return `${s.year}-winter`;
  return null;
}

export function windowNote(s: SeasonState): { open: boolean; note: string } {
  if (windowKey(s)) return { open: true, note: "The transfer window is open." };
  if (s.phase !== "season") return { open: false, note: "Transfers are closed." };
  const next = s.week < 15 ? 15 : null;
  return { open: false, note: next ? `The window is shut. It opens again in week ${next + 1}, and in the off-season.` : "The window is shut until the off-season." };
}

/**
 * What a player is worth, on one scale for the whole game. It does not depend on who is buying
 * or selling, so buying from one tier and selling to another is never a free lunch.
 */
export function marketValue(s: SeasonState, p: Player): number {
  const age = p.age ?? 26;
  const ovr = overall(p);
  const left = clamp((p.contract?.expires ?? s.year) - s.year + (s.phase === "offseason" ? 0 : 1), 0, 4);
  const ageF = age <= 21 ? 1.5 : age <= 24 ? 1.25 : age <= 28 ? 1 : age <= 31 ? 0.65 : 0.35;
  const pot = age <= 23 ? 1 + Math.max(0, (p.potential ?? ovr) - ovr) * 0.08 : 1;
  const base = 40e3 * Math.exp(ovr - TIER_PLATEAU[3]!) * ageF * pot * (0.6 + 0.35 * left);
  return Math.max(5e3, Math.round(base / 1000) * 1000);
}

function holder(s: SeasonState, playerId: string): Team | undefined {
  return s.teams.find((t) => t.players.some((p) => p.id === playerId));
}

const isKey = (team: Team, p: Player) => [...team.players].sort((a, b) => overall(b) - overall(a)).slice(0, 3).some((x) => x.id === p.id);

export interface Ask {
  player: Player;
  seller: Team;
  sellerTier: number;
  /** What the seller says they want. A bid at or above it is always accepted. */
  fee: number;
  value: number;
  /** The player's own demands. */
  wage: number;
  key: boolean;
  /** Null when a deal is possible in principle. Otherwise why it cannot happen. */
  blocked: string | null;
  bidsLeft: number;
}

export function transferAsk(s: SeasonState, playerId: string): Ask | null {
  const seller = holder(s, playerId);
  if (!seller || seller.id === s.userTeamId) return null;
  const p = seller.players.find((x) => x.id === playerId)!;
  const sellerTier = tierOf(s, seller.id);
  const mine = userTier(s);
  const value = marketValue(s, p);
  const key = isKey(seller, p);
  const factor = key ? 1.5 : 1;
  const fee = Math.round((value * factor * (RESERVE_LO + RESERVE_SPAN)) / 1000) * 1000;
  const drop = mine - sellerTier;
  const u = stream(seasonKey(s), "transfer", playerId, "wage").next();
  const wage = Math.round((wageFor(p, mine) * (0.95 + 0.25 * u) * (drop === 1 ? 1.2 : 1)) / 1000) * 1000;
  const wk = windowKey(s);
  const used = wk && s.market.window === wk ? s.market.bids[playerId] ?? 0 : 0;
  let blocked: string | null = null;
  if (!wk) blocked = windowNote(s).note;
  else if (drop >= 2) blocked = "He will not drop two levels to join you.";
  else if (overall(p) > CEILING[mine]!) blocked = "He wants higher-level football than you can offer.";
  else if (used >= MAX_BIDS) blocked = `${seller.name} have ended talks for this window.`;
  return { player: p, seller, sellerTier, fee, value, wage, key, blocked, bidsLeft: Math.max(0, MAX_BIDS - used) };
}

export interface BidResult {
  ok: boolean;
  note: string;
  /** "close" or "far" after a rejected bid. */
  hint?: "close" | "far";
}

/** Make an offer. Everything needed to accept is checked before any money moves. */
export function makeOffer(s: SeasonState, playerId: string, fee: number, years: number): BidResult {
  const ask = transferAsk(s, playerId);
  if (!ask) return { ok: false, note: "He is not on the market." };
  if (ask.blocked) return { ok: false, note: ask.blocked };
  const me = userTeam(s);
  if (me.players.length >= SQUAD_MAX) return { ok: false, note: `Your first-team squad is full (${SQUAD_MAX}).` };
  fee = Math.round(Math.max(0, fee));
  if (s.club.cash - fee < 0) return { ok: false, note: `The club cannot afford ${money(fee)}.` };
  if (wageBill(me) + ask.wage > s.club.wageBudget) return { ok: false, note: `He wants ${money(ask.wage)} a year, which breaks your wage budget.` };
  const wk = windowKey(s)!;
  if (s.market.window !== wk) s.market = { window: wk, bids: {} };
  s.market.bids[playerId] = (s.market.bids[playerId] ?? 0) + 1;
  const u = stream(seasonKey(s), "transfer", playerId, "reserve").next();
  const reserve = ask.value * (ask.key ? 1.5 : 1) * (RESERVE_LO + RESERVE_SPAN * u);
  if (fee < reserve) {
    const hint = fee >= reserve * 0.9 ? "close" : "far";
    return { ok: false, hint, note: `${ask.seller.name} turn it down. ${hint === "close" ? "It is close: a little more may do it." : "It is nowhere near."}${ask.bidsLeft - 1 > 0 ? ` ${ask.bidsLeft - 1} bid${ask.bidsLeft - 1 === 1 ? "" : "s"} left.` : " They end the talks."}` };
  }
  // Accepted: the money, the move and the contract.
  const p = ask.player;
  const before = ask.seller.players.length;
  ask.seller.players = ask.seller.players.filter((x) => x.id !== p.id);
  // The seller signs a replacement straight away, so squads and goalkeeper cover never run thin.
  ensureSquad(s.seed, ask.seller, ask.sellerTier, s.year, before, `r${p.id}-`);
  s.club.cash -= fee;
  s.club.ledger.feesOut += fee;
  p.contract = { wage: ask.wage, expires: s.year + clamp(years, 1, 4) };
  p.joinedYear = s.year;
  p.arrivedYear = s.year;
  p.apps = 0;
  p.goals = 0;
  p.fromAcademy = false;
  p.morale = 60;
  me.players.push(p);
  s.news.push({ year: s.year, week: s.week, kind: "money", text: `${p.name} (${p.pos}, ${p.age}) signs from ${ask.seller.name} for ${money(fee)}.` });
  return { ok: true, note: `${p.name} joins from ${ask.seller.name} for ${money(fee)}, on ${money(ask.wage)} a year.` };
}

export interface SaleQuote {
  fee: number;
  blocked: string | null;
  buyer: Team | null;
}

/** What a club will pay for one of your players, below his market value so there is no profit in flipping. */
export function sellQuote(s: SeasonState, playerId: string): SaleQuote {
  const me = userTeam(s);
  const p = me.players.find((x) => x.id === playerId);
  if (!p) return { fee: 0, blocked: "He is not in your squad.", buyer: null };
  const u = stream(seasonKey(s), "transfer", playerId, "sale").next();
  const fee = Math.round((marketValue(s, p) * (0.8 + 0.25 * u)) / 1000) * 1000;
  let blocked: string | null = null;
  if (!windowKey(s)) blocked = windowNote(s).note;
  else if (me.players.length <= SQUAD_MIN_AFTER_SALE) blocked = `You need at least ${SQUAD_MIN_AFTER_SALE + 1} players.`;
  else if (p.arrivedYear === s.year) blocked = p.fromAcademy ? "He has only just been promoted. Let him settle first." : "He only just arrived. A club will not buy him back this soon.";
  // The buyer is a club whose level he suits, chosen by a fixed seed.
  const tiers = TIER_PLATEAU.map((avg, t) => ({ t, avg })).filter((x) => overall(p) >= x.avg - 1.0).map((x) => x.t);
  const pool = s.teams.filter((t) => t.id !== s.userTeamId && tiers.includes(tierOf(s, t.id)) && t.players.length < SQUAD_MAX);
  const list = pool.length ? pool : s.teams.filter((t) => t.id !== s.userTeamId && t.players.length < SQUAD_MAX);
  const buyer = list.length ? list[Math.floor(stream(seasonKey(s), "transfer", playerId, "buyer").next() * list.length)]! : null;
  if (!buyer && !blocked) blocked = "Nobody can take him right now.";
  return { fee, blocked, buyer };
}

export function sellPlayer(s: SeasonState, playerId: string): BidResult {
  const q = sellQuote(s, playerId);
  if (q.blocked || !q.buyer) return { ok: false, note: q.blocked ?? "No buyer." };
  const me = userTeam(s);
  const p = me.players.find((x) => x.id === playerId)!;
  me.players = me.players.filter((x) => x.id !== playerId);
  s.lineup = s.lineup.filter((id) => id !== playerId);
  const tier = tierOf(s, q.buyer.id);
  p.contract = { wage: wageFor(p, tier), expires: s.year + 2 };
  p.joinedYear = s.year;
  q.buyer.players.push(p);
  s.club.cash += q.fee;
  s.club.ledger.feesIn += q.fee;
  s.news.push({ year: s.year, week: s.week, kind: "money", text: `${p.name} (${p.pos}, ${p.age}) leaves for ${q.buyer.name} for ${money(q.fee)}.` });
  return { ok: true, note: `${p.name} joins ${q.buyer.name} for ${money(q.fee)}.` };
}

export interface MarketRow {
  player: Player;
  team: Team;
  tier: number;
  value: number;
  fee: number;
}

export interface MarketFilter {
  tier?: number | null;
  pos?: Pos | null;
  maxAge?: number | null;
  maxFee?: number | null;
  sort?: "overall" | "fee" | "age";
  limit?: number;
}

/** Players at other clubs that you could ask about, filtered and sorted. */
export function listMarket(s: SeasonState, f: MarketFilter = {}): MarketRow[] {
  const rows: MarketRow[] = [];
  for (const team of s.teams) {
    if (team.id === s.userTeamId) continue;
    const tier = tierOf(s, team.id);
    if (f.tier != null && tier !== f.tier) continue;
    for (const p of team.players) {
      if (f.pos && p.pos !== f.pos) continue;
      if (f.maxAge != null && (p.age ?? 26) > f.maxAge) continue;
      const value = marketValue(s, p);
      const fee = Math.round((value * (isKey(team, p) ? 1.5 : 1) * (RESERVE_LO + RESERVE_SPAN)) / 1000) * 1000;
      if (f.maxFee != null && fee > f.maxFee) continue;
      rows.push({ player: p, team, tier, value, fee });
    }
  }
  const by = f.sort ?? "overall";
  rows.sort((a, b) => (by === "fee" ? a.fee - b.fee : by === "age" ? (a.player.age ?? 0) - (b.player.age ?? 0) : overall(b.player) - overall(a.player)) || a.player.id.localeCompare(b.player.id));
  return rows.slice(0, f.limit ?? 40);
}

/** Outsiders only get a scouting range for potential. It is centered on the truth, a few points wide. */
export function scoutedOutside(p: Player): { lo: number; hi: number } {
  const pot = p.potential ?? overall(p);
  return { lo: Math.max(1, Math.round((pot - 2.5) * 10) / 10), hi: Math.min(20, Math.round((pot + 2.5) * 10) / 10) };
}
