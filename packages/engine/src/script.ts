import { say, type LineKey } from "./commentary";
import type { Arrival, MatchPlan } from "./match";
import { buildDefenseMoment, buildFinish, buildMoment, buildSave, chanceTier, isDefensive, selectDefenseMoments, selectMoments, type MomentResult, type MomentSetup, type Settings } from "./moments";
import { stream } from "./rng";
import type { Side } from "./types";
import { fill, LINES } from "./commentary";

export type Tone = "neutral" | "chance" | "goal" | "rival" | "whistle";

/** One card per goal, for the full-time report. Every goal explains itself. */
export interface GoalCard {
  /** Id of the scorer, for ratings. */
  playerId: string;
  minute: number;
  side: Side;
  scorer: string;
  xg: number;
  odds: number;
  via: "engine" | "moment";
  reason: string;
}

export type ScriptItem =
  | { t: "line"; minute: number; text: string; tone: Tone; goal?: GoalCard }
  | { t: "moment"; arrivalIndex: number; intro: string; setup: MomentSetup }
  | { t: "halftime" }
  | { t: "fulltime" };

export interface Script {
  items: ScriptItem[];
  /** Arrivals that are key moments for the user. */
  momentArrivals: number[];
}

export const clock = (minute: number) => `${Math.min(90, Math.max(1, Math.ceil(minute)))}'`;

function names(plan: MatchPlan, side: Side, a?: Arrival) {
  const team = side === "home" ? plan.home : plan.away;
  const rival = side === "home" ? plan.away : plan.home;
  return { team: team.name, rival: rival.name, xi: a ? a.xi[side] : team.players.slice(0, 11) };
}

/** Lines and goal card for an arrival played on the auto policy. */
export function autoArrivalItems(plan: MatchPlan, a: Arrival, userSide: Side): ScriptItem[] {
  const r = stream(plan.seed, "match", plan.id, "commentary", a.index);
  const { team, rival, xi } = names(plan, a.side, a);
  const player = xi[a.shooter]!.name;
  const vars = { player, team, rival, side: ["left", "left", "middle", "right", "right"][a.channel]! };
  const mine = a.side === userSide;

  if (!a.shotAway) {
    // Show most blocked shots from the user's side, and only some from the rival's.
    if (r.next() < (mine ? 0.45 : 0.7)) return [];
    return [{ t: "line", minute: a.minute, text: say("blocked", r, vars), tone: "neutral" }];
  }
  if (a.autoGoal) {
    const text = say(a.penalty ? "penaltyScored" : mine ? "goal" : "rivalGoal", r, vars);
    const card: GoalCard = {
      playerId: xi[a.shooter]!.id,
      minute: a.minute,
      side: a.side,
      scorer: player,
      xg: a.xg,
      odds: a.pGoal,
      via: "engine",
      reason: a.penalty
        ? `${player} scored a penalty. The engine priced it at ${Math.round(a.pGoal * 100)}%, and the roll was ${a.goalRoll.toFixed(2)}.`
        : `${player} had a ${Math.round(a.xg * 100)}% chance by position and pressure, and ${Math.round(a.pGoal * 100)}% once his finishing met the keeper. The roll was ${a.goalRoll.toFixed(2)}, under the line.`,
    };
    return [{ t: "line", minute: a.minute, text, tone: mine ? "goal" : "rival", goal: card }];
  }
  if (r.next() < (a.xg < 0.1 ? 0.7 : 0.25)) return [];
  const kind = a.penalty ? "penaltyMissed" : a.xg >= 0.3 ? "bigMiss" : (a.goalRoll - a.pGoal) / (1 - a.pGoal) < 0.5 ? "saved" : "off";
  return [{ t: "line", minute: a.minute, text: say(kind, r, vars), tone: "chance" }];
}

/** Where a match under way picks up: the last minute already shown, and how many key moments have been used. */
export interface Resume {
  minute: number;
  moments: number;
  defense: number;
}

/**
 * Build the feed. Every arrival is rolled already, so this is pure and the score never matters.
 * With `from`, only what happens after that minute is built, with the key moments that are left.
 */
export function buildScript(plan: MatchPlan, userSide: Side, settings: Settings, from?: Resume): Script {
  const after = from?.minute ?? -1;
  const picked = selectMoments(plan, userSide, Math.max(0, settings.momentCount - (from?.moments ?? 0)), after);
  const pickedDef = selectDefenseMoments(plan, userSide, Math.max(0, (settings.defenseCount ?? 0) - (from?.defense ?? 0)), after);
  const items: ScriptItem[] = [];
  const r = stream(plan.seed, "match", plan.id, "commentary", "feed");
  let halfShown = after >= 45;
  const userTeam = userSide === "home" ? plan.home : plan.away;
  const rivalTeam = userSide === "home" ? plan.away : plan.home;

  if (!from) items.push({ t: "line", minute: 0, text: say("kickoff", r, { team: plan.home.name, rival: plan.away.name }), tone: "whistle" });

  // Sprinkle build-up lines before final-third and tackle events, but keep the feed to about 20 to 30 lines.
  let lastBuild = -10;
  for (const e of plan.events) {
    if (e.minute <= after) continue;
    if (!halfShown && e.minute >= 45) {
      items.push({ t: "halftime" });
      halfShown = true;
    }
    if (e.arrival === undefined) {
      if (e.kind === "advance_ok" && e.band === 1 && e.minute - lastBuild > 6 && r.next() < 0.5) {
        const team = e.side === userSide ? userTeam.name : rivalTeam.name;
        items.push({ t: "line", minute: e.minute, text: say("buildUp", r, { team, side: ["left", "middle", "right"][r.int(3)]! }), tone: "neutral" });
        lastBuild = e.minute;
      }
      continue;
    }
    const a = plan.arrivals[e.arrival]!;
    if (a.side !== userSide && pickedDef.has(a.index)) {
      const setup = buildDefenseMoment(plan, a);
      const key = (setup.kind === "stop_run" ? "stopRunIntro" : setup.kind === "save" ? "saveIntro" : "penaltyAgainstIntro") as LineKey;
      const intro = say(key, r, { player: setup.carrierName, team: a.side === "home" ? plan.home.name : plan.away.name });
      items.push({ t: "moment", arrivalIndex: a.index, intro, setup });
      continue;
    }
    if (picked.has(a.index)) {
      const setup = buildMoment(plan, a);
      const tier = chanceTier(setup.xg);
      const base = setup.kind === "finish" ? "finishIntro" : setup.kind === "final_ball" ? "finalBallIntro" : setup.kind === "take_on" ? "takeOnIntro" : "penaltyIntro";
      const tiered = setup.kind === "finish" || setup.kind === "final_ball";
      const key = (tiered && tier === "half" ? `${base}Half` : tiered && tier === "big" ? `${base}Big` : base) as LineKey;
      const intro = say(key, r, { player: setup.carrierName });
      items.push({ t: "moment", arrivalIndex: a.index, intro, setup });
      continue;
    }
    items.push(...autoArrivalItems(plan, a, userSide));
  }
  if (!halfShown) items.push({ t: "halftime" });
  items.push({ t: "fulltime" });
  return { items, momentArrivals: [...picked, ...pickedDef].sort((x, y) => x - y) };
}

/**
 * The moment that follows this one, if any. A final ball or take-on that works becomes a finish, and a
 * run you fail to stop becomes a save. The caller applies the timing setting for the new kind.
 */
export function chainedMoment(plan: MatchPlan, setup: MomentSetup, result: MomentResult): { setup: MomentSetup; intro: string } | null {
  if (!result.next) return null;
  const arrival = plan.arrivals[setup.arrivalIndex]!;
  if (setup.kind === "stop_run") {
    const next = buildSave(plan, arrival, result.next.carrier, result.next.xg);
    return { setup: next, intro: fill(LINES.saveIntro[0], { player: next.carrierName, team: setup.side === "home" ? plan.home.name : plan.away.name }) };
  }
  if (setup.kind === "final_ball" || setup.kind === "take_on") {
    const next = buildFinish(plan, arrival, result.next.carrier, result.next.xg);
    return { setup: next, intro: fill(LINES.finishIntro[0], { player: next.carrierName }) };
  }
  return null;
}

/** Lines after the user resolves a moment. A goal carries its explanation card. */
export function momentOutcomeItems(plan: MatchPlan, setup: MomentSetup, result: MomentResult): ScriptItem[] {
  const r = stream(plan.seed, "match", plan.id, "commentary", "moment", setup.arrivalIndex, setup.kind);
  const { team, rival } = names(plan, setup.side);
  const vars = { player: setup.carrierName, team, rival, side: "middle" };
  const tail = [result.reason, ...result.reveal].join(" ");
  const xi = plan.arrivals[setup.arrivalIndex]!.xi[setup.side];
  if (isDefensive(setup.kind)) {
    if (setup.kind === "stop_run") {
      const text = say(result.success ? "stopRunWin" : "stopRunLose", r, vars);
      return [{ t: "line", minute: setup.minute, text: `${text} ${tail}`, tone: result.success ? "chance" : "rival" }];
    }
    if (result.success) {
      const text = say(setup.kind === "penalty_save" ? "penaltySaved" : "saveWin", r, vars);
      return [{ t: "line", minute: setup.minute, text: `${text} ${tail}`, tone: "chance" }];
    }
    const goalOdds = 1 - result.odds;
    const card: GoalCard = {
      playerId: xi[setup.carrier]!.id,
      minute: setup.minute,
      side: setup.side,
      scorer: setup.carrierName,
      xg: setup.xg,
      odds: goalOdds,
      via: "moment",
      reason: `You chose it. ${tail} The roll was ${result.roll.toFixed(2)}, over your save chance of ${result.odds.toFixed(2)}, so it went in.`,
    };
    return [{ t: "line", minute: setup.minute, text: `${say(setup.kind === "penalty_save" ? "penaltyScored" : "rivalGoal", r, vars)} ${tail}`, tone: "rival", goal: card }];
  }
  if (setup.kind === "final_ball" || setup.kind === "take_on") {
    const nextName = result.next ? xi[result.next.carrier]!.name : setup.carrierName;
    const key = setup.kind === "final_ball" ? (result.success ? "finalBallWin" : "finalBallLose") : result.success ? "takeOnWin" : "takeOnLose";
    const text = say(key, r, { ...vars, player: nextName });
    return [{ t: "line", minute: setup.minute, text: `${text} ${tail}`, tone: result.success ? "chance" : "neutral" }];
  }
  if (result.success) {
    const card: GoalCard = {
      playerId: xi[setup.carrier]!.id,
      minute: setup.minute,
      side: setup.side,
      scorer: setup.carrierName,
      xg: setup.xg,
      odds: result.odds,
      via: "moment",
      reason: `You chose it. ${tail} The committed roll was ${result.roll.toFixed(2)}, under ${result.odds.toFixed(2)}.`,
    };
    return [{ t: "line", minute: setup.minute, text: `${say("goal", r, vars)} ${tail}`, tone: "goal", goal: card }];
  }
  return [{ t: "line", minute: setup.minute, text: `${say(setup.kind === "penalty" ? "penaltyMissed" : setup.xg >= 0.3 ? "bigMiss" : result.roll > result.odds + 0.25 ? "off" : "saved", r, vars)} ${tail}`, tone: "chance" }];
}
