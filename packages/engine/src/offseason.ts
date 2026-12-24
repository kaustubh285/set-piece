import { FORMATIONS, overall } from "./ratings";
import { SQUAD_MIN_AFTER_SALE, money } from "./career";
import { userTeam, type SeasonState } from "./state";
import type { Pos } from "./types";

export type StepStatus = "done" | "todo" | "warn" | "info";
export interface OffseasonStep {
  id: "contracts" | "squad" | "wages" | "cash" | "youth" | "market";
  title: string;
  status: StepStatus;
  detail: string;
  /** Where the manager can go to deal with it. */
  tab?: "Club" | "Youth" | "Market";
}

/**
 * What still needs a decision before the new season starts. It looks at what the club will really
 * look like once the unrenewed players have gone, because that is the squad that starts the year.
 * A "todo" or "warn" never blocks the start. It only says what the manager is walking into.
 */
export function offseasonChecklist(s: SeasonState): OffseasonStep[] {
  if (s.phase !== "offseason" || !s.offseason) return [];
  const o = s.offseason;
  const me = userTeam(s);
  const leaving = me.players.filter((p) => o.expiring.includes(p.id) && !o.renewed.includes(p.id));
  const stay = me.players.filter((p) => !leaving.includes(p));
  const steps: OffseasonStep[] = [];

  // Contracts.
  if (leaving.length === 0) {
    steps.push({ id: "contracts", title: "Contracts", status: "done", detail: o.expiring.length === 0 ? "Nobody is out of contract." : "Every expiring contract is settled." });
  } else {
    const best = [...leaving].sort((a, b) => overall(b) - overall(a))[0]!;
    steps.push({
      id: "contracts", title: "Contracts", status: "todo",
      detail: `${leaving.length} ${leaving.length === 1 ? "player leaves" : "players leave"} unless renewed (see Contracts below). The best is ${best.name} (${best.pos}, ${overall(best).toFixed(1)}).`,
    });
  }

  // Squad shape after departures.
  const form = me.formation ?? "4-4-2";
  const need: Record<Pos, number> = { GK: 2, ...FORMATIONS[form] };
  const short = (Object.keys(need) as Pos[]).filter((pos) => stay.filter((p) => p.pos === pos).length < need[pos]);
  if (stay.length < SQUAD_MIN_AFTER_SALE || short.length > 0) {
    const parts = [
      stay.length < SQUAD_MIN_AFTER_SALE ? `only ${stay.length} players would stay (the club wants ${SQUAD_MIN_AFTER_SALE}+)` : "",
      short.length > 0 ? `too few ${short.join(", ")}` : "",
    ].filter(Boolean);
    steps.push({ id: "squad", title: "Squad shape", status: "warn", tab: "Market", detail: `${parts.join(", and ")}. Free agents on the Market tab can fill the gaps. If you do nothing, basic players are signed for you.` });
  } else {
    steps.push({ id: "squad", title: "Squad shape", status: "done", detail: `${stay.length} players stay and every position is covered for a ${form}.` });
  }

  // Wages.
  const bill = stay.reduce((n, p) => n + (p.contract?.wage ?? 0), 0);
  const budget = s.club.wageBudget;
  steps.push(bill > budget
    ? { id: "wages", title: "Wage bill", status: "warn", tab: "Club", detail: `${money(bill)} against a ${money(budget)} budget. Over by ${money(bill - budget)}. Ask the board for more, or let someone go.` }
    : { id: "wages", title: "Wage bill", status: "done", detail: `${money(bill)} of ${money(budget)}, with ${money(budget - bill)} of room.` });

  // Cash.
  steps.push(s.club.cash < 0
    ? { id: "cash", title: "Cash", status: "warn", tab: "Club", detail: `The club is ${money(-s.club.cash)} in the red. The board will not approve upgrades, and confidence drops.` }
    : { id: "cash", title: "Cash", status: "done", detail: `${money(s.club.cash)} in the bank.` });

  // Academy: anyone this old is released when the new season starts.
  const aging = s.academy.filter((p) => (p.age ?? 15) >= 19);
  steps.push(aging.length > 0
    ? { id: "youth", title: "Academy", status: "todo", tab: "Youth", detail: `${aging.length} ${aging.length === 1 ? "prospect is" : "prospects are"} 19 and will be released at the start of the season unless promoted: ${aging.slice(0, 3).map((p) => p.name).join(", ")}${aging.length > 3 ? " and more" : ""}.` }
    : { id: "youth", title: "Academy", status: s.academy.length > 0 ? "done" : "info", detail: s.academy.length > 0 ? `${s.academy.length} prospects, none about to be released.` : "The academy is empty." });

  // Market: always optional, but worth a look.
  steps.push({ id: "market", title: "Transfer window", status: "info", tab: "Market", detail: "Open now. Prices are fair and you can buy or sell until the season starts, and again in weeks 1 to 4." });
  return steps;
}

/** The share of the required steps that are settled, for a progress bar. */
export function checklistProgress(steps: OffseasonStep[]): { done: number; total: number } {
  const counted = steps.filter((x) => x.status !== "info");
  return { done: counted.filter((x) => x.status === "done").length, total: counted.length };
}
