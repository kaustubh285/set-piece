import { fixtures } from "./league";
import { autoLineup, overall } from "./ratings";
import { stream } from "./rng";
import {
  ACADEMY_MAX, MOVES, SQUAD_MAX, TIERS, WEEKS, clamp, leagueTable, ord, seasonKey, teamById, tierOf, userTeam, userTier,
  type AlumniRow, type BudgetKey, type ClubState, type FacilityKey, type Ledger, type Objective, type SeasonState, type Summary,
} from "./state";
import type { Player, Pos, Team } from "./types";
import { generatePlayer } from "./world";

/** Average player quality by tier, used for generated players. */
export const TIER_QUALITY = [12.2, 10.9, 9.6, 8.4];
/** Offset for the first world. Young players grow into their potential, so a world generated at TIER_QUALITY drifts up; starting higher keeps the drift small. */
export const START_DROP = -0.9;
/** Annual wage for an average player of the tier, and that average overall. Wages scale with the cube of ability. */
const WAGE_SCALE = [770e3, 270e3, 85e3, 31e3];
const TIER_OVR = [13.2, 12.4, 11.1, 10.5];
const STADIUM_TIER = [3, 2, 1.4, 1];
const ECON = [
  { tv: 24e6, sponsor: 10e6, price: 40, demand: 0.92, staff: 2e6, upkeep: 200e3, prize: 6e6 },
  { tv: 8e6, sponsor: 3e6, price: 28, demand: 0.78, staff: 0.8e6, upkeep: 80e3, prize: 2e6 },
  { tv: 2.4e6, sponsor: 0.9e6, price: 18, demand: 0.62, staff: 0.3e6, upkeep: 30e3, prize: 0.6e6 },
  { tv: 0.6e6, sponsor: 0.3e6, price: 12, demand: 0.5, staff: 0.1e6, upkeep: 10e3, prize: 0.18e6 },
] as const;
/** A player above this overall wants football at a higher level than the tier gives. */
/** Where each tier's squads settle after a few seasons. Used for prices and for who buys whom. */
export const TIER_PLATEAU = [14.5, 13.1, 12.05, 11.1];
/** A club must keep at least this many first-team players after a sale. */
export const SQUAD_MIN_AFTER_SALE = 17;
export const CEILING = [99, 15.7, 14.65, 13.7];
const CAPACITY = [3000, 5000, 8000, 13000, 20000];
const UPGRADE_BASE: Record<FacilityKey, number> = { training: 250e3, youth: 200e3, stadium: 400e3, medical: 150e3 };
const UPGRADE_MULT = [1, 2.2, 4.8, 10];
export const MAX_LEVEL = 5;
export const FACILITY_LABEL: Record<FacilityKey, string> = { training: "Training ground", youth: "Youth academy", stadium: "Stadium", medical: "Medical center" };

export const emptyLedger = (): Ledger => ({ tickets: 0, tv: 0, sponsors: 0, prize: 0, wages: 0, staff: 0, upkeep: 0, facilities: 0, feesOut: 0, feesIn: 0 });
export const ledgerNet = (l: Ledger) => l.tickets + l.tv + l.sponsors + l.prize + l.feesIn - l.wages - l.staff - l.upkeep - l.facilities - l.feesOut;

export const wageFor = (p: Player, tier: number): number => Math.max(0.2 * WAGE_SCALE[tier]!, Math.round((WAGE_SCALE[tier]! * (overall(p) / TIER_OVR[tier]!) ** 3) / 1000) * 1000);
export const wageBill = (team: Team): number => team.players.reduce((n, p) => n + (p.contract?.wage ?? 0), 0);

export const trainingMult = (level: number) => 1 + 0.12 * (level - 1);
export const injuryMult = (level: number) => 1 - 0.06 * (level - 1);

export function attendance(s: SeasonState): number {
  const e = ECON[userTier(s)]!;
  const cap = CAPACITY[s.club.facilities.stadium - 1]! * STADIUM_TIER[userTier(s)]!;
  return Math.round(cap * Math.min(1, e.demand * (0.75 + (0.5 * s.club.fans) / 100)));
}
export const ticketPrice = (s: SeasonState) => ECON[userTier(s)]!.price;

export function projectedIncome(s: SeasonState): number {
  const e = ECON[userTier(s)]!;
  return e.tv + e.sponsor * (0.8 + (0.4 * s.club.fans) / 100) + 15 * attendance(s) * e.price + e.prize * 0.4;
}
export const fixedCosts = (s: SeasonState) => {
  const e = ECON[userTier(s)]!;
  const levels = Object.values(s.club.facilities).reduce((a, b) => a + b, 0);
  return { staff: e.staff, upkeep: e.upkeep * (levels - 3) };
};

/** Starting money presets: opening cash as a multiple of a normal start, and the wage budget as a share of income. */
export const BUDGETS: Record<BudgetKey, { label: string; cash: number; wage: number; note: string }> = {
  tight: { label: "Tight", cash: 0.35, wage: 0.62, note: "Little cash and a wage budget close to what the squad already costs. Every signing is a trade." },
  standard: { label: "Standard", cash: 1, wage: 0.7, note: "A fair start: some room to renew players and add one or two." },
  generous: { label: "Generous", cash: 3.5, wage: 0.8, note: "A rich owner: plenty of cash and wage room, and the board still wants results." },
};

export function setBudget(s: SeasonState) {
  s.club.wageBudget = Math.round((s.club.budgetFactor * projectedIncome(s)) / 1000) * 1000;
  s.club.budgetAsked = false;
}

export function initialClub(tier: number, budget: BudgetKey = "standard"): ClubState {
  return { cash: Math.round((ECON[tier]!.staff * 2.5 * BUDGETS[budget].cash) / 1000) * 1000, wageBudget: 0, budgetAsked: false, budget, budgetFactor: BUDGETS[budget].wage, facilities: { training: 1, youth: 1, stadium: 1, medical: 1 }, upgrades: [], fans: 50, ledger: emptyLedger(), lastLedger: null, alumni: [] };
}

/** Weekly money in and out, after the user's round is decided. */
export function weeklyFinance(s: SeasonState, userHome: boolean) {
  const e = ECON[userTier(s)]!;
  const l = s.club.ledger;
  const tv = e.tv / WEEKS;
  const sponsors = (e.sponsor * (0.8 + (0.4 * s.club.fans) / 100)) / WEEKS;
  const tickets = userHome ? attendance(s) * e.price : 0;
  const fc = fixedCosts(s);
  const wages = wageBill(userTeam(s)) / WEEKS;
  l.tv += tv; l.sponsors += sponsors; l.tickets += tickets;
  l.wages += wages; l.staff += fc.staff / WEEKS; l.upkeep += fc.upkeep / WEEKS;
  s.club.cash += tv + sponsors + tickets - wages - fc.staff / WEEKS - fc.upkeep / WEEKS;
}

export function objectiveText(target: number, tier: number): string {
  if (target <= 2) return tier > 0 ? "Win promotion (finish in the top 2)" : "Challenge for the title (top 2)";
  if (target <= 4) return tier > 0 ? "Push for promotion (top 4)" : "Finish in the top 4";
  if (target <= 8) return "Finish in the top half";
  if (target <= 12) return `Finish in the top ${target}`;
  return tier < TIERS - 1 ? "Avoid relegation" : `Finish ${target}${ord(target)} or better`;
}

export function objectiveFor(s: SeasonState): Objective {
  const tier = userTier(s);
  const strength = (t: Team) => {
    const xi = [...t.players].sort((a, b) => overall(b) - overall(a)).slice(0, 11);
    return xi.reduce((n, p) => n + overall(p), 0) / 11;
  };
  const ranked = (s.tiers[tier] ?? []).map((id) => teamById(s, id)).sort((a, b) => strength(b) - strength(a));
  const rank = ranked.findIndex((t) => t.id === s.userTeamId) + 1;
  const target = clamp(rank - 2, 1, 14);
  return { targetPosition: target, text: objectiveText(target, tier) };
}

/** Confidence moves with every result and with how the table compares with the objective. */
export function boardAfterMatch(s: SeasonState, result: "W" | "D" | "L", home: boolean) {
  const b = s.board;
  b.confidence = clamp(b.confidence + (result === "W" ? 1.2 : result === "D" ? 0.2 : home ? -1.5 : -1.1), 0, 100);
  s.club.fans = clamp(0.9 * s.club.fans + 0.1 * (result === "W" ? 100 : result === "D" ? 50 : 10), 0, 100);
  if (s.week >= 6) {
    const table = leagueTable(s);
    const pos = table.findIndex((r) => r.team.id === s.userTeamId) + 1;
    const gap = pos - s.objective.targetPosition;
    b.confidence = clamp(b.confidence + (gap <= 0 ? 0.3 : gap > 4 ? -0.4 : 0), 0, 100);
  }
  if (s.club.cash < 0) b.confidence = clamp(b.confidence - 0.8, 0, 100);
  if (s.week - b.lastNote >= 6 || s.week < b.lastNote) {
    if (b.confidence < 30) {
      s.news.push({ year: s.year, week: s.week, kind: "board", text: `The board's patience is running thin (confidence ${Math.round(b.confidence)}).${b.canSack ? " Results must improve." : ""}` });
      b.lastNote = s.week;
    } else if (b.confidence > 80) {
      s.news.push({ year: s.year, week: s.week, kind: "board", text: `The board is delighted with the work so far (confidence ${Math.round(b.confidence)}).` });
      b.lastNote = s.week;
    }
  }
  if (b.canSack && b.confidence <= 8 && s.week >= 10) sack(s, "Results and the mood in the boardroom have collapsed.");
}

function sack(s: SeasonState, reason: string) {
  s.phase = "sacked";
  s.news.push({ year: s.year, week: s.week, kind: "board", text: `You have been dismissed. ${reason}` });
}

export function askForBudget(s: SeasonState): { ok: boolean; note: string } {
  if (s.club.budgetAsked) return { ok: false, note: "You have already asked this season." };
  s.club.budgetAsked = true;
  if (s.board.confidence < 55) return { ok: false, note: "The board is not convinced yet. Win them over first (confidence 55 or higher)." };
  if (s.club.cash < 0) return { ok: false, note: "The club is in the red. The board will not raise the wage budget." };
  s.club.wageBudget = Math.round((s.club.wageBudget * 1.12) / 1000) * 1000;
  return { ok: true, note: "The board agrees to a 12% higher wage budget." };
}

export function upgradeCost(s: SeasonState, f: FacilityKey): number | null {
  const lv = s.club.facilities[f];
  return lv >= MAX_LEVEL ? null : UPGRADE_BASE[f] * UPGRADE_MULT[lv - 1]!;
}

export function startUpgrade(s: SeasonState, f: FacilityKey): { ok: boolean; note: string } {
  const cost = upgradeCost(s, f);
  if (cost === null) return { ok: false, note: `${FACILITY_LABEL[f]} is already at the top level.` };
  if (s.club.upgrades.some((u) => u.facility === f)) return { ok: false, note: `${FACILITY_LABEL[f]} is already being built.` };
  if (s.board.confidence < 45) return { ok: false, note: "The board will not approve building work at this level of confidence (45 needed)." };
  if (s.club.cash - cost < 0) return { ok: false, note: "The club cannot afford it." };
  s.club.cash -= cost;
  s.club.ledger.facilities += cost;
  s.club.upgrades.push({ facility: f, readyYear: s.year + 1, cost });
  return { ok: true, note: `${FACILITY_LABEL[f]} upgrade approved. It opens next season.` };
}

// ---------------------------------------------------------------- players

const toAlumni = (p: Player, year: number): AlumniRow => ({ name: p.name, pos: p.pos, apps: p.apps ?? 0, goals: p.goals ?? 0, firstYear: p.joinedYear ?? year, lastYear: year, fromAcademy: !!p.fromAcademy });

function leave(s: SeasonState, team: Team, p: Player) {
  team.players = team.players.filter((x) => x.id !== p.id);
  if (team.id === s.userTeamId && (p.apps ?? 0) > 0) s.club.alumni.push(toAlumni(p, s.year));
}

const POS_CYCLE: Pos[] = ["GK", "DF", "DF", "MF", "MF", "FW", "DF", "MF", "FW", "DF"];

/** Young players. Potential has a spread, and the youth facility and the tier raise its center. */
export function generateYouth(seed: string, key: string, year: number, level: number, tier: number, opts: { count?: number; minAge?: number; maxAge?: number; gap?: number } = {}): { players: Player[]; golden: boolean } {
  const rng = stream(seed, "youth", key, year);
  const count = opts.count ?? 6 + rng.int(5);
  const golden = rng.next() < 0.05;
  const players: Player[] = [];
  for (let i = 0; i < count; i++) {
    const age = (opts.minAge ?? 15) + rng.int((opts.maxAge ?? 16) - (opts.minAge ?? 15) + 1);
    const mean = 6.0 + 1.7 * level + (3 - tier) * 0.5;
    let target = mean + rng.normal() * 2.0;
    if (golden && i < 3) target += 3;
    target = clamp(Math.round(target), 4, 19);
    const gap = (opts.gap ?? (age <= 15 ? 5.5 : 4.5)) + rng.normal() * 0.7;
    const id = `${key}-y${year}-${i}`;
    const p = generatePlayer(seed, id, POS_CYCLE[i % POS_CYCLE.length]!, Math.max(3, target - gap));
    p.age = age;
    p.potential = clamp(Math.round(overall(p) + gap), 1, 20);
    p.condition = 100; p.morale = 50; p.form = 6; p.injuredWeeks = 0;
    p.joinedYear = year; p.fromAcademy = true; p.apps = 0; p.goals = 0; p.hist = [];
    players.push(p);
  }
  return { players, golden };
}

/** What the scouts think the ceiling is. The range narrows with every season in the club. */
export function scoutedPotential(p: Player, year: number): { lo: number; hi: number } {
  const seasons = Math.max(0, year - (p.joinedYear ?? year));
  const w = Math.max(0.5, 3 - 0.8 * seasons);
  const pot = p.potential ?? overall(p);
  return { lo: Math.max(1, Math.round((pot - w) * 10) / 10), hi: Math.min(20, Math.round((pot + w) * 10) / 10) };
}

export function renewalAsk(s: SeasonState, p: Player): { wage: number; accepts: boolean; reason: string } {
  const tier = userTier(s);
  const u = stream(seasonKey(s), "renew", p.id).next();
  let wage = wageFor(p, tier) * (0.9 + 0.25 * u);
  if ((p.age ?? 25) >= 31) wage *= 0.9;
  wage = Math.round(wage / 1000) * 1000;
  if ((p.morale ?? 50) < 30) return { wage, accepts: false, reason: "He is unhappy at the club and wants a fresh start." };
  if (overall(p) > CEILING[tier]!) return { wage, accepts: false, reason: "He wants higher-level football. Win promotion and ask again." };
  return { wage, accepts: true, reason: "" };
}

export function renewContract(s: SeasonState, playerId: string, years: number): { ok: boolean; note: string } {
  const o = s.offseason;
  if (!o || !o.expiring.includes(playerId)) return { ok: false, note: "He is not out of contract." };
  const team = userTeam(s);
  const p = team.players.find((x) => x.id === playerId);
  if (!p) return { ok: false, note: "Player not found." };
  const ask = renewalAsk(s, p);
  if (!ask.accepts) {
    o.refused[p.id] = ask.reason;
    return { ok: false, note: ask.reason };
  }
  if (wageBill(team) - (p.contract?.wage ?? 0) + ask.wage > s.club.wageBudget) return { ok: false, note: `He wants ${money(ask.wage)} a year. That is over your wage budget.` };
  p.contract = { wage: ask.wage, expires: s.year + clamp(years, 1, 4) };
  o.renewed.push(p.id);
  return { ok: true, note: `${p.name} signs until ${p.contract.expires}, on ${money(ask.wage)} a year.` };
}

export function releasePlayer(s: SeasonState, playerId: string): string {
  const team = userTeam(s);
  const p = team.players.find((x) => x.id === playerId);
  if (!p) return "";
  leave(s, team, p);
  s.lineup = s.lineup.filter((id) => id !== playerId);
  return `${p.name} has left the club.`;
}

export function promoteYouth(s: SeasonState, playerId: string, years = 3): { ok: boolean; note: string } {
  const team = userTeam(s);
  const p = s.academy.find((x) => x.id === playerId);
  if (!p) return { ok: false, note: "Not in the academy." };
  if (team.players.length >= SQUAD_MAX) return { ok: false, note: `The first-team squad is full (${SQUAD_MAX}).` };
  const wage = Math.round((WAGE_SCALE[userTier(s)]! * 0.3) / 1000) * 1000;
  if (wageBill(team) + wage > s.club.wageBudget) return { ok: false, note: "That would break the wage budget." };
  s.academy = s.academy.filter((x) => x.id !== playerId);
  p.contract = { wage, expires: s.year + clamp(years, 1, 4) };
  p.joinedYear = s.year;
  p.arrivedYear = s.year;
  team.players.push(p);
  s.news.push({ year: s.year, week: s.week, kind: "youth", text: `${p.name} (${p.age}) signs a first professional contract.` });
  return { ok: true, note: `${p.name} joins the first team.` };
}

export function releaseYouth(s: SeasonState, playerId: string): string {
  const p = s.academy.find((x) => x.id === playerId);
  s.academy = s.academy.filter((x) => x.id !== playerId);
  return p ? `${p.name} has been released from the academy.` : "";
}

export function signFreeAgent(s: SeasonState, playerId: string, years = 2): { ok: boolean; note: string } {
  const team = userTeam(s);
  const p = s.freeAgents.find((x) => x.id === playerId);
  if (!p) return { ok: false, note: "He has signed elsewhere." };
  if (team.players.length >= SQUAD_MAX) return { ok: false, note: `The first-team squad is full (${SQUAD_MAX}).` };
  const wage = p.contract?.wage ?? wageFor(p, userTier(s));
  if (wageBill(team) + wage > s.club.wageBudget) return { ok: false, note: `${money(wage)} a year would break the wage budget.` };
  s.freeAgents = s.freeAgents.filter((x) => x.id !== playerId);
  p.contract = { wage, expires: s.year + clamp(years, 1, 4) };
  p.joinedYear = s.year;
  p.arrivedYear = s.year;
  p.apps = 0; p.goals = 0;
  team.players.push(p);
  return { ok: true, note: `${p.name} signs for ${money(wage)} a year.` };
}

export function money(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  return a >= 1e6 ? `${sign}$${(a / 1e6).toFixed(2)}M` : `${sign}$${Math.round(a / 1000)}k`;
}

export function makeFreeAgents(s: SeasonState): Player[] {
  const tier = userTier(s);
  const rng = stream(seasonKey(s), "freeagents");
  const out: Player[] = [];
  for (let i = 0; i < 30; i++) {
    const pos: Pos = (["GK", "DF", "DF", "DF", "MF", "MF", "MF", "FW", "FW"] as Pos[])[i % 9]!;
    const p = generatePlayer(seasonKey(s), `fa-y${s.year}-${i}`, pos, TIER_QUALITY[tier]! + 0.3 + rng.normal() * 1.3);
    p.age = 20 + rng.int(14);
    p.potential = clamp(Math.round(overall(p) + Math.max(0, 27 - p.age) * 0.2 * rng.next()), 1, 20);
    p.condition = 100; p.morale = 50; p.form = 6; p.injuredWeeks = 0; p.apps = 0; p.goals = 0; p.hist = [];
    p.contract = { wage: Math.round((wageFor(p, tier) * (0.85 + 0.3 * rng.next())) / 1000) * 1000, expires: s.year + 2 };
    out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------- the off-season

/** Called when the last round is played. Works out the table, the board's verdict, the money and who is out of contract. */
export function beginOffseason(s: SeasonState) {
  const tier = userTier(s);
  const tables = s.tiers.map((_, t) => leagueTable(s, t));
  const moves = {
    promoted: tables.flatMap((tb, t) => (t > 0 ? tb.slice(0, MOVES).map((r) => r.team.id) : [])),
    relegated: tables.flatMap((tb, t) => (t < TIERS - 1 ? tb.slice(-MOVES).map((r) => r.team.id) : [])),
  };
  const myTable = tables[tier]!;
  const pos = myTable.findIndex((r) => r.team.id === s.userTeamId) + 1;
  const points = myTable[pos - 1]!.points;
  const e = ECON[tier]!;
  const prize = Math.round((e.prize * (1 - (0.8 * (pos - 1)) / 15)) / 1000) * 1000;
  s.club.cash += prize;
  s.club.ledger.prize += prize;

  const confBefore = s.board.confidence;
  const met = pos <= s.objective.targetPosition;
  const promoted = moves.promoted.includes(s.userTeamId);
  const relegated = moves.relegated.includes(s.userTeamId);
  let delta = met ? (pos <= s.objective.targetPosition - 3 ? 16 : 10) : -12;
  if (pos === 1) delta += 6;
  if (promoted) delta += 8;
  if (relegated) delta -= 10;
  if (s.club.cash < 0) delta -= 8;
  s.board.confidence = clamp(confBefore + delta, 0, 100);

  // Retirements, then anyone out of contract.
  const team = userTeam(s);
  const retired: string[] = [];
  const rr = stream(seasonKey(s), "retire");
  for (const p of [...team.players]) {
    const age = p.age ?? 25;
    if (age >= 34 && rr.next() < 0.3 * (age - 33)) {
      retired.push(`${p.name} (${age})`);
      leave(s, team, p);
    }
  }
  s.lineup = s.lineup.filter((id) => team.players.some((p) => p.id === id));
  for (const t of s.teams) for (const p of t.players) (p.hist ??= []).push({ year: s.year, ovr: Math.round(overall(p) * 10) / 10 });
  for (const p of s.academy) (p.hist ??= []).push({ year: s.year, ovr: Math.round(overall(p) * 10) / 10 });

  const expiring = team.players.filter((p) => (p.contract?.expires ?? s.year + 9) <= s.year).map((p) => p.id);
  const intake = generateYouth(s.seed, s.userTeamId, s.year, s.club.facilities.youth, tier);
  s.academy = [...s.academy, ...intake.players].sort((a, b) => (b.potential ?? 0) - (a.potential ?? 0)).slice(0, ACADEMY_MAX);
  const intakeIds = new Set(intake.players.map((p) => p.id));
  const kept = intake.players.filter((p) => s.academy.some((x) => x.id === p.id)).length;
  s.news.push({ year: s.year, week: WEEKS, kind: "youth", text: `Academy intake: ${kept} new players joined${intake.golden ? ", and scouts are calling it a golden generation" : ""}.` });
  void intakeIds;

  const outcome = promoted ? "promoted" : relegated ? "relegated" : "stayed";
  const objective = s.objective.text;
  s.history.push({ year: s.year, tier, position: pos, points, objective, met, outcome });
  const summary: Summary = {
    year: s.year, tier, position: pos, points, objective, met, outcome, prize,
    profit: ledgerNet(s.club.ledger), confidenceBefore: confBefore, confidenceAfter: s.board.confidence,
    champions: tables.map((tb) => tb[0]!.team.name),
    promoted: moves.promoted.map((id) => teamById(s, id).name),
    relegated: moves.relegated.map((id) => teamById(s, id).name),
    retired,
  };
  s.offseason = { summary, expiring, renewed: [], refused: {}, moves };
  s.freeAgents = makeFreeAgents(s);
  s.phase = "offseason";
  s.news.push({
    year: s.year, week: WEEKS, kind: "season",
    text: `Season ${s.year} over. You finished ${pos}${ord(pos)} with ${points} points. The board asked: ${objective}. ${met ? "Objective met." : "Objective missed."}${promoted ? " You are promoted!" : relegated ? " You are relegated." : ""}`,
  });
  if (s.board.canSack && s.board.confidence <= 15) sack(s, `The board has lost faith after ${met ? "a poor financial year" : "missing the objective"}.`);
}

export function ensureSquad(seed: string, team: Team, tier: number, year: number, floor: number, tag = "f") {
  const rng = stream(seed, "fill", team.id, year);
  const need: Record<Pos, number> = { GK: 2, DF: 6, MF: 6, FW: 4 };
  let i = 0;
  while (team.players.length < floor) {
    const counts: Record<Pos, number> = { GK: 0, DF: 0, MF: 0, FW: 0 };
    for (const p of team.players) counts[p.pos]++;
    const pos = (["GK", "DF", "MF", "FW"] as Pos[]).find((x) => counts[x] < need[x]) ?? (["DF", "MF", "FW"] as Pos[])[rng.int(3)]!;
    const p = generatePlayer(seed, `${team.id}-${tag}${year}-${i++}`, pos, TIER_QUALITY[tier]! + 0.3 + rng.normal() * 1.2);
    p.age = 19 + rng.int(10);
    p.potential = clamp(Math.round(overall(p) + rng.next() * 1.5), 1, 20);
    p.condition = 100; p.morale = 50; p.form = 6; p.injuredWeeks = 0; p.apps = 0; p.goals = 0; p.hist = []; p.joinedYear = year;
    p.contract = { wage: wageFor(p, tier), expires: year + 2 };
    team.players.push(p);
  }
}

/** Roll into the next season: promotion and relegation, retirements, youth, contracts, fixtures and budgets. */
export function startNextSeason(prev: SeasonState): SeasonState {
  const s = structuredClone(prev);
  if (s.phase !== "offseason" || !s.offseason) return prev;
  const o = s.offseason;
  const year = s.year;
  const user = userTeam(s);

  // Unrenewed players leave.
  for (const id of o.expiring) {
    if (o.renewed.includes(id)) continue;
    const p = user.players.find((x) => x.id === id);
    if (p) leave(s, user, p);
  }
  // Move clubs between tiers.
  const up = new Set(o.moves.promoted);
  const down = new Set(o.moves.relegated);
  const next: string[][] = s.tiers.map((ids) => ids.filter((id) => !up.has(id) && !down.has(id)));
  for (let t = 0; t < TIERS; t++) {
    if (t > 0) next[t - 1]!.push(...s.tiers[t]!.filter((id) => up.has(id)));
    if (t < TIERS - 1) next[t + 1]!.push(...s.tiers[t]!.filter((id) => down.has(id)));
  }
  s.tiers = next;

  // Every other club: retirements, new deals, a little youth, and a squad that stays between 22 and 25.
  for (const team of s.teams) {
    if (team.id === s.userTeamId) continue;
    const tier = tierOf(s, team.id);
    const rr = stream(s.seed, "airetire", team.id, year);
    for (const p of [...team.players]) {
      const age = p.age ?? 25;
      if (age >= 34 || (age >= 32 && rr.next() < 0.25)) team.players = team.players.filter((x) => x.id !== p.id);
    }
    const youth = generateYouth(s.seed, team.id, year, [4, 3, 2, 2][tier]!, tier, { count: 3, minAge: 17, maxAge: 18, gap: 3.5 });
    for (const p of youth.players) { p.contract = { wage: wageFor(p, tier), expires: year + 3 }; team.players.push(p); }
    ensureSquad(s.seed, team, tier, year, 22);
    team.players.sort((a, b) => overall(b) - overall(a));
    while (team.players.length > SQUAD_MAX) {
      const idx = team.players.length - 1;
      const p = team.players[idx]!;
      const gk = team.players.filter((x) => x.pos === "GK").length;
      if (p.pos === "GK" && gk <= 2) { team.players.splice(idx - 1, 1); continue; }
      team.players.pop();
    }
    for (const p of team.players) if ((p.contract?.expires ?? 0) <= year) p.contract = { wage: wageFor(p, tier), expires: year + 1 + rr.int(3) };
  }
  // Keep the user's squad playable.
  const tier = userTier(s);
  if (user.players.length < 16) {
    const need = 16 - user.players.length;
    const pool = [...s.academy].sort((a, b) => overall(b) - overall(a)).slice(0, need);
    for (const p of pool) {
      s.academy = s.academy.filter((x) => x.id !== p.id);
      p.contract = { wage: Math.round((WAGE_SCALE[tier]! * 0.3) / 1000) * 1000, expires: year + 3 };
      user.players.push(p);
    }
  }
  ensureSquad(s.seed, user, tier, year, 16);

  // Everyone a year older, rested; facilities that finished building open.
  s.year = year + 1;
  s.week = 0;
  for (const t of s.teams) for (const p of t.players) { p.age = (p.age ?? 25) + 1; p.condition = 100; p.injuredWeeks = 0; p.morale = 50; }
  for (const p of s.academy) { p.age = (p.age ?? 15) + 1; p.condition = 100; p.injuredWeeks = 0; }
  s.academy = s.academy.filter((p) => (p.age ?? 15) <= 19);
  for (const u of s.club.upgrades.filter((x) => x.readyYear <= s.year)) {
    s.club.facilities[u.facility] += 1;
    s.news.push({ year: s.year, week: 0, kind: "money", text: `${FACILITY_LABEL[u.facility]} upgrade complete: now level ${s.club.facilities[u.facility]}.` });
  }
  s.club.upgrades = s.club.upgrades.filter((x) => x.readyYear > s.year);

  s.results = [];
  s.fixtures = s.tiers.flatMap((ids, t) => fixtures(ids.map((id) => teamById(s, id))).map((f) => ({ tier: t, round: f.round, home: f.home.id, away: f.away.id })));
  s.club.lastLedger = s.club.ledger;
  s.club.ledger = emptyLedger();
  setBudget(s);
  s.objective = objectiveFor(s);
  s.board.confidence = Math.round(clamp(55 + 0.6 * (s.board.confidence - 55), 25, 90));
  s.board.lastNote = -10;
  s.lineup = autoLineup(userTeam(s), userTeam(s).formation);
  s.phase = "season";
  s.offseason = null;
  s.news.push({ year: s.year, week: 0, kind: "board", text: `Season ${s.year}, ${["Premier", "Second", "Third", "Fourth"][userTier(s)]} tier. The board expects: ${s.objective.text}.` });
  return s;
}

export function setSacking(s: SeasonState, on: boolean) {
  s.board.canSack = on;
}
