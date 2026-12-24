import { goalOdds, type Arrival, type MatchPlan } from "./match";
import { finishingOf } from "./ratings";
import { stream } from "./rng";
import type { Player, Side } from "./types";

export type MomentKind = "final_ball" | "finish" | "take_on" | "penalty" | "stop_run" | "save" | "penalty_save";
/** Defensive moments are the rival's chances. Success means you stopped them. */
export const isDefensive = (k: MomentKind): boolean => k === "stop_run" || k === "save" || k === "penalty_save";
export type Comfort = "comfortable" | "stretching" | "beyond";
export type ChanceTier = "half" | "chance" | "good" | "big";

/** An honest name for a chance, from its xG. Shown on screen and used to tone the commentary. */
export function chanceTier(xg: number): ChanceTier {
  return xg < 0.07 ? "half" : xg < 0.15 ? "chance" : xg < 0.3 ? "good" : "big";
}
export const CHANCE_LABEL: Record<ChanceTier, string> = { half: "Half chance", chance: "Chance", good: "Good chance", big: "Big chance" };

export interface Settings {
  /** Key moments per match. 2 to 3, 4 to 6 or 8 to 10 in the design doc. */
  momentCount: number;
  /** Defensive moments per match, picked from the rival's best chances. 0 turns them off. */
  defenseCount: number;
  /** Timing tap per moment type. */
  timing: Record<MomentKind, boolean>;
}

export const DEFAULT_SETTINGS: Settings = {
  momentCount: 5,
  defenseCount: 2,
  timing: { finish: true, final_ball: false, take_on: false, penalty: true, stop_run: false, save: true, penalty_save: true },
};

export interface ScenePlayer {
  id: string;
  name: string;
  role: "carrier" | "attacker" | "defender" | "keeper";
  /** Pitch units: x 0 to 100 across, y 0 (goal line) to 70 (edge of the final third). */
  x: number;
  y: number;
  /** Which option this player belongs to, for highlighting. */
  optionId?: string;
}

export interface MomentOption {
  id: string;
  label: string;
  detail: string;
  comfort: Comfort;
  /** Revealed by the carrier's Vision. Hidden options show as question marks and cannot be chosen. */
  visible: boolean;
  /** What the player can see. Null when the option is hidden. */
  shownOdds: number | null;
  /** True when the opponent's intention for this option is revealed. */
  intentRevealed: boolean;
  // Committed values below. The UI must not use them to choose, only the resolver does.
  odds: number;
  execRoll: number;
  xgMult: number;
  /** Index into the attacking XI of the receiver, on final balls. */
  target?: number;
  /** Final balls: the quality of the chance if the pass arrives, and a rough price of the shot that follows. */
  chanceXg: number;
  shotOdds: number | null;
  /** The hidden fact the reveal will show. */
  hidden: string;
  /** The odds with the hidden facts averaged out: what you are shown when you have not read the play. */
  baseOdds: number;
  /** The skill this move leans on, for the explanation. */
  skill: { attr: string; have: number; need: number };
}

export interface MomentSetup {
  kind: MomentKind;
  arrivalIndex: number;
  minute: number;
  side: Side;
  /** Index into the attacking XI of the player on the ball. */
  carrier: number;
  carrierName: string;
  xg: number;
  scene: ScenePlayer[];
  options: MomentOption[];
  timing: { enabled: boolean; target: number; window: number };
  /** Finish only: keeper lean and whether the keeper is rushing out, revealed or not. */
  keeper?: { lean: "near" | "far" | "set"; rushing: boolean; revealed: boolean };
  /** Take-on only: which way the defender is leaning, and whether you have read it. */
  defender?: { lean: "inside" | "outside" | "set"; revealed: boolean };
  /** Penalty only: the keeper's scouted tendencies (always shown) and the committed dive. For a penalty against you, the tendencies are the taker's and "dive" is where he places it. */
  penalty?: { tendency: { left: number; center: number; right: number }; dive: "left" | "center" | "right"; revealed: boolean };
  /** Defending: the player of yours who makes the decision, so the screen can name them. */
  defenderName?: string;
  /** Stop the run: what the attacker means to do, the scouted habits (always shown), and whether your defender has read it. */
  attackerIntent?: { intent: "drive" | "pass" | "hold"; tendency: Record<"drive" | "pass" | "hold", number>; revealed: boolean };
  /** Save: where the shooter means to put it, the scouted habits, and whether your keeper has read it. */
  shooterIntent?: { intent: "near" | "far" | "chip"; tendency: Record<"near" | "far" | "chip", number>; revealed: boolean };
  /** Hash of the setup, rolls included, taken before the screen gets it. */
  hash: string;
}

export interface Tap {
  /** Distance from the sweet spot, in bar units (0 to 0.5). */
  error: number;
}

export interface MomentResult {
  success: boolean;
  chosen: string;
  odds: number;
  roll: number;
  timingMult: number;
  /** One-line reason shown right after the choice. */
  reason: string;
  /** The odds the player saw before choosing, or null if they were not shown any. */
  shown: number | null;
  /** Tiny-words reasons a move failed, built only from committed facts. Empty on success. */
  why: string[];
  /** Everything that was hidden, now shown. */
  reveal: string[];
  /** Final ball success leads straight into a Finish with this boosted chance. */
  next?: { carrier: number; xg: number };
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const comfortMult: Record<Comfort, number> = { comfortable: 1.05, stretching: 0.95, beyond: 0.8 };

function comfortOf(skill: number, need: number): Comfort {
  return skill >= need ? "comfortable" : skill >= need - 4 ? "stretching" : "beyond";
}

function hashSetup(s: Omit<MomentSetup, "hash">): string {
  const text = JSON.stringify(s);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Who was on the pitch for this chance, which can differ from the starting XI after a substitution. */
function xiOf(plan: MatchPlan, side: Side, arrival?: Arrival): Player[] {
  if (arrival) return arrival.xi[side];
  return (side === "home" ? plan.home : plan.away).players.slice(0, 11);
}

/** The reading skill the carrier brings: it decides how much of the hidden state is shown. */
const reading = (p: Player) => (p.attrs.composure + p.attrs.vision) / 2;

const FINAL_BALL_TEMPLATES = [
  { id: "feet", label: (n: string) => `Pass to feet, ${n}`, detail: "Safe and short", mult: 1.12, xgMult: 0.9, need: 8, x: 40, y: 34 },
  { id: "space", label: (n: string) => `Through ball for ${n}`, detail: "Into the channel", mult: 0.95, xgMult: 1.05, need: 12, x: 72, y: 26 },
  { id: "cutback", label: (n: string) => `Cut it back to ${n}`, detail: "From the byline", mult: 0.8, xgMult: 1.25, need: 11, x: 26, y: 16 },
  { id: "lofted", label: (n: string) => `Lofted ball to ${n}`, detail: "Over the top", mult: 0.72, xgMult: 1.4, need: 13, x: 58, y: 14 },
] as const;

const COVER = {
  covered: { mult: 0.6, note: "a defender had already read it and stepped across" },
  unaware: { mult: 1.45, note: "the defence never saw it coming" },
  neutral: { mult: 1.0, note: "nobody was set to stop it" },
} as const;
type Cover = keyof typeof COVER;

/** Build and commit a key moment. Pure: the same plan and arrival always give the same setup. */
export function buildFinalBall(plan: MatchPlan, arrival: Arrival): MomentSetup {
  const r = stream(plan.seed, "match", plan.id, "moment", arrival.index, "final_ball");
  const xi = xiOf(plan, arrival.side, arrival);
  // The creator on the ball is weighted by passing. Receivers are drawn by the same
  // finishing-weighted rule the engine uses for its own shooters, so a key moment
  // faces the same quality of finisher as a simulated one.
  const attackers = xi.map((_, i) => i).filter((i) => xi[i]!.pos === "FW" || xi[i]!.pos === "MF");
  const creatorPool = attackers.filter((i) => i !== arrival.shooter);
  const carrierIdx = creatorPool[r.weighted(creatorPool.map((i) => xi[i]!.attrs.passing ** 2))]!;
  const carrier = xi[carrierIdx]!;
  const pool = attackers.filter((i) => i !== carrierIdx);
  const candidates: number[] = [];
  while (candidates.length < 4 && pool.length > 0) {
    const k = r.weighted(pool.map((i) => (xi[i]!.pos === "FW" ? 2 : 1) * xi[i]!.attrs.finishing ** 2));
    candidates.push(pool.splice(k, 1)[0]!);
  }
  const read = reading(carrier);
  const options: MomentOption[] = [];
  const scene: ScenePlayer[] = [{ id: "carrier", name: carrier.name, role: "carrier", x: 50, y: 50 }];

  FINAL_BALL_TEMPLATES.forEach((t, i) => {
    const targetIdx = candidates[i]!;
    const target = xi[targetIdx]!;
    const coverRoll = r.next();
    const cover: Cover = coverRoll < 0.3 ? "covered" : coverRoll < 0.5 ? "unaware" : "neutral";
    const needVision = 4 + 9 * r.next();
    const needRead = 6 + 9 * r.next();
    const execRoll = r.next();
    const comfort = comfortOf(carrier.attrs.passing, t.need);
    const odds = clamp(arrival.getAwayOdds * t.mult * COVER[cover].mult * comfortMult[comfort], 0.03, 0.95);
    const expected = clamp(arrival.getAwayOdds * t.mult * 0.97 * comfortMult[comfort], 0.03, 0.95);
    const visible = i < 2 || carrier.attrs.vision >= needVision;
    const intentRevealed = read >= needRead;
    const chanceXg = Math.min(0.85, arrival.xg * t.xgMult);
    const shotOdds = goalOdds(chanceXg, finishingOf(target), arrival.finishAdj.keeper, arrival.finishAdj.fatigue);
    options.push({
      id: t.id,
      label: t.label(target.name),
      detail: t.detail,
      comfort,
      visible,
      shownOdds: visible ? (intentRevealed ? odds : expected) : null,
      intentRevealed: visible && intentRevealed,
      odds,
      execRoll,
      xgMult: t.xgMult,
      chanceXg,
      shotOdds: visible ? shotOdds : null,
      target: targetIdx,
      hidden: COVER[cover].note,
      baseOdds: expected,
      skill: { attr: "passing", have: carrier.attrs.passing, need: t.need },
    });
    scene.push({ id: `a-${t.id}`, name: target.name, role: "attacker", x: t.x, y: t.y, optionId: t.id });
    // A covering defender sits next to the runner when the option is covered; others hover.
    const dx = cover === "covered" ? 4 : cover === "unaware" ? 22 : 12;
    scene.push({ id: `d-${t.id}`, name: "Defender", role: "defender", x: clamp(t.x + (t.x > 50 ? -dx : dx), 4, 96), y: clamp(t.y + 6, 4, 66), optionId: t.id });
  });
  scene.push({ id: "gk", name: "Keeper", role: "keeper", x: 50, y: 4 });

  const timing = { enabled: false, target: 0.3 + 0.4 * r.next(), window: clamp((0.06 + 0.012 * carrier.attrs.composure) * arrival.finishAdj.fatigue, 0.08, 0.35) };
  const body = { kind: "final_ball" as const, arrivalIndex: arrival.index, minute: arrival.minute, side: arrival.side, carrier: carrierIdx, carrierName: carrier.name, xg: arrival.xg, scene, options, timing };
  return { ...body, hash: hashSetup(body) };
}

/** Build and commit a Finish moment, from an auto chance or from a successful final ball. */
export function buildFinish(plan: MatchPlan, arrival: Arrival, carrierIdx: number, rawXg: number): MomentSetup {
  const xg = Math.min(0.85, rawXg);
  const r = stream(plan.seed, "match", plan.id, "moment", arrival.index, "finish", carrierIdx);
  const xi = xiOf(plan, arrival.side, arrival);
  const shooter = xi[carrierIdx]!;
  const leanRoll = r.weighted([0.35, 0.35, 0.3]);
  const lean = (["near", "far", "set"] as const)[leanRoll]!;
  const rushing = r.next() < 0.25;
  const needRead = 7 + 8 * r.next();
  const revealed = reading(shooter) >= needRead;
  const baseP = goalOdds(xg, finishingOf(shooter), arrival.finishAdj.keeper, arrival.finishAdj.fatigue);

  const defs = [
    { id: "far", label: "Far corner", detail: "Placed, across the keeper", need: 13, mult: lean === "near" ? 1.3 : lean === "far" ? 0.7 : 1, exp: 1, hidden: lean === "near" ? "the keeper had leaned to the near post" : lean === "far" ? "the keeper had read it and covered the far side" : "the keeper was set in the middle" },
    { id: "near", label: "Near post", detail: "Driven low and hard", need: 9, mult: lean === "far" ? 1.3 : lean === "near" ? 0.7 : 1, exp: 1, hidden: lean === "far" ? "the keeper had leaned to the far post" : lean === "near" ? "the keeper had the near post covered" : "the keeper was set in the middle" },
    { id: "chip", label: "Chip the keeper", detail: "Needs him off his line", need: 12, mult: rushing ? 1.5 : 0.8, exp: 0.975, hidden: rushing ? "the keeper had rushed off his line" : "the keeper stayed big on his line" },
  ] as const;

  const options: MomentOption[] = defs.map((d) => {
    const comfort = comfortOf(shooter.attrs.finishing, d.need);
    const cm = comfortMult[comfort];
    const odds = clamp(baseP * d.mult * cm, 0.02, 0.95);
    const expected = clamp(baseP * d.exp * cm, 0.02, 0.95);
    return {
      id: d.id,
      label: d.label,
      detail: d.detail,
      comfort,
      visible: true,
      shownOdds: revealed ? odds : expected,
      intentRevealed: revealed,
      odds,
      execRoll: r.next(),
      xgMult: 1,
      chanceXg: xg,
      shotOdds: null,
      hidden: d.hidden,
      baseOdds: expected,
      skill: { attr: "finishing", have: shooter.attrs.finishing, need: d.need },
    };
  });

  const scene: ScenePlayer[] = [
    { id: "carrier", name: shooter.name, role: "carrier", x: 50, y: 44 },
    { id: "gk", name: "Keeper", role: "keeper", x: rushing ? 50 : lean === "near" ? 45 : lean === "far" ? 55 : 50, y: rushing ? 14 : 4 },
    { id: "d1", name: "Defender", role: "defender", x: 36, y: 40 },
    { id: "d2", name: "Defender", role: "defender", x: 62, y: 48 },
  ];
  const timing = {
    enabled: false,
    target: 0.3 + 0.4 * r.next(),
    window: clamp((0.06 + 0.012 * shooter.attrs.composure) * arrival.finishAdj.fatigue * 0.95, 0.08, 0.35),
  };
  const body = { kind: "finish" as const, arrivalIndex: arrival.index, minute: arrival.minute, side: arrival.side, carrier: carrierIdx, carrierName: shooter.name, xg, scene, options, timing, keeper: { lean, rushing, revealed } };
  return { ...body, hash: hashSetup(body) };
}


/** Build and commit a Take-on: beat the defender, then shoot or lay it off. */
export function buildTakeOn(plan: MatchPlan, arrival: Arrival): MomentSetup {
  const r = stream(plan.seed, "match", plan.id, "moment", arrival.index, "take_on");
  const xi = xiOf(plan, arrival.side, arrival);
  const attackers = xi.map((_, i) => i).filter((i) => xi[i]!.pos === "FW" || xi[i]!.pos === "MF");
  const carrierIdx = attackers[r.weighted(attackers.map((i) => xi[i]!.attrs.dribbling ** 2))]!;
  const carrier = xi[carrierIdx]!;
  // The lay-off goes to the arrival's own finisher, or the next best option if that is the carrier.
  const supportIdx = arrival.shooter !== carrierIdx ? arrival.shooter : attackers.find((i) => i !== carrierIdx)!;
  const support = xi[supportIdx]!;
  const lean = (["inside", "outside", "set"] as const)[r.weighted([0.35, 0.35, 0.3])]!;
  const revealed = reading(carrier) >= 6 + 9 * r.next();
  const defs = [
    { id: "inside", label: "Cut inside", detail: "Toward goal, into traffic", need: 12, mult: lean === "outside" ? 1.3 : lean === "inside" ? 0.7 : 1, exp: 1, xgMult: 1.3, hidden: lean === "outside" ? "the defender had shown him the inside" : lean === "inside" ? "the defender had shut the inside" : "the defender was square and flat-footed" },
    { id: "outside", label: "Go outside", detail: "Round the full-back", need: 9, mult: lean === "inside" ? 1.3 : lean === "outside" ? 0.7 : 1, exp: 1, xgMult: 1.0, hidden: lean === "inside" ? "the defender had overcommitted inside" : lean === "outside" ? "the defender had shut the outside" : "the defender was square and flat-footed" },
    { id: "feint", label: "Feint and burst", detail: "Sell it one way, go the other", need: 13, mult: lean === "set" ? 1.3 : 0.93, exp: 1.04, xgMult: 1.15, hidden: lean === "set" ? "the defender was flat-footed and bit on the feint" : "the defender stayed on his feet and did not bite" },
    { id: "layoff", label: `Lay it off to ${support.name}`, detail: "Safe, but a worse chance", need: 6, mult: 1.1, exp: 1.1, xgMult: 0.8, hidden: "the defender never got near the pass" },
  ] as const;
  const options: MomentOption[] = defs.map((d) => {
    const comfort = comfortOf(carrier.attrs.dribbling, d.need);
    const cm = comfortMult[comfort];
    const odds = clamp(arrival.getAwayOdds * d.mult * cm, 0.03, 0.95);
    const expected = clamp(arrival.getAwayOdds * d.exp * cm, 0.03, 0.95);
    const chanceXg = Math.min(0.85, arrival.xg * d.xgMult);
    const next = d.id === "layoff" ? support : carrier;
    return {
      id: d.id,
      label: d.label,
      detail: d.detail,
      comfort,
      visible: true,
      shownOdds: revealed ? odds : expected,
      intentRevealed: revealed,
      odds,
      execRoll: r.next(),
      xgMult: d.xgMult,
      chanceXg,
      shotOdds: goalOdds(chanceXg, finishingOf(next), arrival.finishAdj.keeper, arrival.finishAdj.fatigue),
      target: d.id === "layoff" ? supportIdx : carrierIdx,
      hidden: d.hidden,
      baseOdds: expected,
      skill: { attr: "dribbling", have: carrier.attrs.dribbling, need: d.need },
    };
  });
  const scene: ScenePlayer[] = [
    { id: "carrier", name: carrier.name, role: "carrier", x: 50, y: 48 },
    { id: "d", name: "Defender", role: "defender", x: 50, y: 38 },
    { id: "gk", name: "Keeper", role: "keeper", x: 50, y: 4 },
  ];
  const timing = { enabled: false, target: 0.3 + 0.4 * r.next(), window: clamp((0.06 + 0.012 * carrier.attrs.composure) * arrival.finishAdj.fatigue, 0.08, 0.35) };
  const body = { kind: "take_on" as const, arrivalIndex: arrival.index, minute: arrival.minute, side: arrival.side, carrier: carrierIdx, carrierName: carrier.name, xg: arrival.xg, scene, options, timing, defender: { lean, revealed } };
  return { ...body, hash: hashSetup(body) };
}

/** Build and commit a Penalty: placement against the keeper's scouted tendencies. */
export function buildPenalty(plan: MatchPlan, arrival: Arrival): MomentSetup {
  const r = stream(plan.seed, "match", plan.id, "moment", arrival.index, "penalty");
  const xi = xiOf(plan, arrival.side, arrival);
  const taker = xi[arrival.shooter]!;
  const w = [0.2 + 0.5 * r.next(), 0.05 + 0.15 * r.next(), 0.2 + 0.5 * r.next()];
  const total = w[0]! + w[1]! + w[2]!;
  const tendency = { left: w[0]! / total, center: w[1]! / total, right: w[2]! / total };
  const dive = (["left", "center", "right"] as const)[r.weighted(w)]!;
  const revealed = reading(taker) >= 8 + 8 * r.next();
  const SAME = 0.78;
  const OTHER = (3 - SAME) / 2; // equal weight over three guesses averages to the base price
  const defs = [
    { id: "left", label: "Place it left", detail: "Low to the corner", need: 9 },
    { id: "center", label: "Power down the middle", detail: "Hit it and hope", need: 6 },
    { id: "right", label: "Place it right", detail: "Low to the corner", need: 9 },
  ] as const;
  const options: MomentOption[] = defs.map((d) => {
    const comfort = comfortOf(taker.attrs.composure, d.need);
    const cm = comfortMult[comfort] / COMFORT_NORM;
    const p = tendency[d.id];
    const odds = clamp(arrival.pGoal * (dive === d.id ? SAME : OTHER) * cm, 0.05, 0.97);
    // The honest price before the dive is known: the tendency is the keeper's real dive distribution.
    const expected = clamp(arrival.pGoal * (p * SAME + (1 - p) * OTHER) * cm, 0.05, 0.97);
    return {
      id: d.id,
      label: d.label,
      detail: d.detail,
      comfort,
      visible: true,
      shownOdds: revealed ? odds : expected,
      intentRevealed: revealed,
      odds,
      execRoll: r.next(),
      xgMult: 1,
      chanceXg: arrival.xg,
      shotOdds: null,
      hidden: dive === d.id ? "the keeper guessed right and dived that way" : dive === "center" ? "the keeper stayed in the middle" : `the keeper dived ${dive}`,
      baseOdds: expected,
      skill: { attr: "composure", have: taker.attrs.composure, need: d.need },
    };
  });
  const scene: ScenePlayer[] = [
    { id: "carrier", name: taker.name, role: "carrier", x: 50, y: 24 },
    { id: "gk", name: "Keeper", role: "keeper", x: 50, y: 2 },
  ];
  const timing = { enabled: false, target: 0.3 + 0.4 * r.next(), window: clamp((0.06 + 0.012 * taker.attrs.composure) * arrival.finishAdj.fatigue * 0.95, 0.08, 0.35) };
  const body = { kind: "penalty" as const, arrivalIndex: arrival.index, minute: arrival.minute, side: arrival.side, carrier: arrival.shooter, carrierName: taker.name, xg: arrival.xg, scene, options, timing, penalty: { tendency, dive, revealed } };
  return { ...body, hash: hashSetup(body) };
}

/** Turn the timing bar on or off for a setup. The hash covers the committed rolls, not the setting. */
export function withTiming(setup: MomentSetup, enabled: boolean): MomentSetup {
  return { ...setup, timing: { ...setup.timing, enabled } };
}

export function timingMultiplier(tap: Tap, window: number): number {
  if (tap.error <= window / 6) return 1.15;
  if (tap.error <= window / 2) return 1.0;
  return 0.7;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const whole = (p: number) => Math.round(p * 100);

/** Why a move failed, in tiny words. Every line comes from a committed value, so none of it is invented after the fact. */
export function explainMiss(setup: MomentSetup, opt: MomentOption, odds: number, tm: number): string[] {
  const why: string[] = [];
  const who = setup.carrierName.split(" ").slice(-1)[0];
  const edge = opt.odds / opt.baseOdds;
  if (edge < 0.97) {
    why.push(`${cap(opt.hidden)}. That cut the odds (x${edge.toFixed(2)}). ${opt.intentRevealed ? "You had read it, so the odds you saw already showed it." : "You could not see it."}`);
  } else if (edge > 1.03) {
    why.push(`${cap(opt.hidden)}. That helped (x${edge.toFixed(2)}), but not enough.`);
  }
  if (opt.comfort !== "comfortable") {
    why.push(`${who} found it hard: ${opt.skill.attr} ${opt.skill.have}, move needs ${opt.skill.need}. Odds x${comfortMult[opt.comfort]}.`);
  }
  if (tm < 1) why.push(`The timing was off. Odds x${tm.toFixed(2)}.`);
  if ((setup.kind === "finish" || setup.kind === "penalty") && setup.xg < 0.3) {
    why.push(`${CHANCE_LABEL[chanceTier(setup.xg)]} (xG ${setup.xg.toFixed(2)}). Most of these do not go in.`);
  }
  if ((setup.kind === "save" || setup.kind === "penalty_save") && setup.xg >= 0.3) {
    why.push(`${CHANCE_LABEL[chanceTier(setup.xg)]} (xG ${setup.xg.toFixed(2)}). Even the right call only saves about ${whole(odds)} in 100 of these.`);
  }
  const gap = whole(opt.execRoll) - whole(odds);
  const closeness = gap <= 8 ? "a near miss" : gap <= 25 ? "a clear miss" : "it was never close";
  const luck = `Roll ${whole(opt.execRoll)}, needed under ${whole(odds)}: ${closeness}.`;
  if (why.length === 0) why.push(`Nothing went wrong. At ${whole(odds)}%, about ${100 - whole(odds)} in 100 tries ${isDefensive(setup.kind) ? "fail" : "miss"}, and this was one.`);
  why.push(luck);
  return why;
}

/** Pure function of setup, choice and tap. It reads only committed values. */
export function resolveMoment(setup: MomentSetup, optionId: string, tap: Tap | null): MomentResult {
  const opt = setup.options.find((o) => o.id === optionId);
  if (!opt || !opt.visible) throw new Error(`Unknown or hidden option ${optionId}`);
  const tm = setup.timing.enabled && tap ? timingMultiplier(tap, setup.timing.window) : 1;
  const odds = clamp(opt.odds * tm, 0.02, 0.97);
  const success = opt.execRoll < odds;
  const pct = `${Math.round(odds * 100)}%`;
  const why = success ? [] : explainMiss(setup, opt, odds, tm);
  const shown = opt.shownOdds;
  const tapNote = setup.timing.enabled && tap ? (tm > 1 ? " Perfect timing." : tm < 1 ? " The timing was off." : " Good timing.") : "";

  if (isDefensive(setup.kind)) {
    const stopRun = setup.kind === "stop_run";
    const reason = success
      ? `${opt.label} at ${pct}, and ${stopRun ? "you stop the move" : "it is saved"}.${tapNote}`
      : `${opt.label} at ${pct}, and ${stopRun ? "they get through" : "it goes in"}.${tapNote}`;
    const extra = setup.penalty ? [`It was placed ${setup.penalty.dive}.`] : [];
    return {
      success, chosen: opt.id, odds, roll: opt.execRoll, timingMult: tm, reason, shown, why,
      reveal: [`Reveal: ${opt.hidden}.`, ...extra],
      // Failing to stop the run lets the attacker shoot, and that shot becomes a save to make.
      next: stopRun && !success ? { carrier: setup.carrier, xg: setup.xg } : undefined,
    };
  }

  if (setup.kind === "finish" || setup.kind === "penalty") {
    const reason = success
      ? `${opt.label} at ${pct}, and it goes in.${tapNote}`
      : `${opt.label} at ${pct}, and it does not go in.${tapNote}`;
    const extra = setup.keeper ? [`Keeper lean: ${setup.keeper.lean}${setup.keeper.rushing ? ", rushing out" : ""}.`] : setup.penalty ? [`Keeper dived ${setup.penalty.dive}.`] : [];
    return { success, chosen: opt.id, odds, roll: opt.execRoll, timingMult: tm, reason, shown, why, reveal: [`Reveal: ${opt.hidden}.`, ...extra] };
  }

  const others = setup.kind === "take_on" ? [] : setup.options.filter((o) => o.id !== opt.id && o.visible).map((o) => `${o.label}: ${o.hidden}`);
  const takeOn = setup.kind === "take_on";
  const reason = success
    ? `${opt.label} at ${pct}, and ${takeOn ? "it works" : "it arrives"}.${tapNote}`
    : `${opt.label} at ${pct}, and ${takeOn ? "the defender stops it" : "it is cut out"}.${tapNote}`;
  return {
    success,
    chosen: opt.id,
    odds,
    roll: opt.execRoll,
    timingMult: tm,
    reason,
    shown,
    why,
    reveal: [`Reveal: ${opt.hidden}.`, ...others.map((o) => `Also: ${o}.`)],
    next: success && opt.target !== undefined ? { carrier: opt.target, xg: setup.xg * opt.xgMult } : undefined,
  };
}

/**
 * The director: score every user chance by quality, time left and how close
 * the score is, then take the top N with at least two per half where possible.
 * It only decides who executes a moment, never any odds. Closeness uses the
 * auto scoreline, so every setup can be committed before kickoff.
 */
export function selectMoments(plan: MatchPlan, userSide: Side, count: number, after = -1): Set<number> {
  return pickMoments(plan, userSide, count, true, after);
}

/**
 * The same director for the rival's chances. It looks only at how dangerous a chance is, the
 * clock and the score, never at whether the engine's own roll let a shot through, so picking a
 * chance cannot favor either result.
 */
export function selectDefenseMoments(plan: MatchPlan, userSide: Side, count: number, after = -1): Set<number> {
  return pickMoments(plan, userSide === "home" ? "away" : "home", count, false, after);
}

/** `after` leaves out chances at or before that minute, for a match that is already under way. */
function pickMoments(plan: MatchPlan, side: Side, count: number, shotBump: boolean, after = -1): Set<number> {
  const userSide = side;
  const score = { home: 0, away: 0 };
  const scored: { index: number; value: number; half: 0 | 1 }[] = [];
  for (const a of plan.arrivals) {
    if (a.side === side && a.minute > after) {
      const diff = score[userSide] - score[userSide === "home" ? "away" : "home"];
      const value = (a.xg + (shotBump && a.shotAway ? 0.02 : 0)) ** 1.5 * (0.7 + 0.6 * (a.minute / 90)) * (1 / (1 + 0.5 * Math.abs(diff)));
      scored.push({ index: a.index, value, half: a.minute < 45 ? 0 : 1 });
    }
    if (a.autoGoal) score[a.side]++;
  }
  const picked = new Set<number>();
  const byValue = [...scored].sort((x, y) => y.value - x.value);
  const perHalf = Math.min(2, Math.floor(count / 2));
  for (const half of [0, 1] as const) {
    for (const s of byValue.filter((s) => s.half === half).slice(0, perHalf)) picked.add(s.index);
  }
  for (const s of byValue) {
    if (picked.size >= count) break;
    picked.add(s.index);
  }
  return picked;
}

/** Which kind of moment an arrival becomes. Penalties are always penalties, and arrivals with no shot cannot be finishes. */
export function momentKindFor(plan: MatchPlan, arrival: Arrival): MomentKind {
  if (arrival.penalty) return "penalty";
  const u = stream(plan.seed, "match", plan.id, "moment", arrival.index, "type").next();
  if (!arrival.shotAway) return u < 0.5 ? "final_ball" : "take_on";
  return u < 0.4 ? "finish" : u < 0.7 ? "final_ball" : "take_on";
}

export function buildMoment(plan: MatchPlan, arrival: Arrival): MomentSetup {
  switch (momentKindFor(plan, arrival)) {
    case "penalty": return buildPenalty(plan, arrival);
    case "finish": return buildFinish(plan, arrival, arrival.shooter, arrival.xg);
    case "take_on": return buildTakeOn(plan, arrival);
    default: return buildFinalBall(plan, arrival);
  }
}


// ---------------------------------------------------------------------------------------------
// Defending. Each of these is the mirror of an attacking moment, with one rule kept throughout:
// an option's odds, averaged over what the rival might do, equal what the engine would have
// rolled. Reading the play and picking well beats autoplay, and a blind guess does not.
// ---------------------------------------------------------------------------------------------

type Triple = [number, number, number];
const INTENT_W: Triple = [0.35, 0.35, 0.3];

/** Scouted habits of a rival: random around the average, and honest, because the committed intent is drawn from them. */
function habits(r: ReturnType<typeof stream>): Triple {
  const w = [0.3 + 0.4 * r.next(), 0.3 + 0.4 * r.next(), 0.3 + 0.4 * r.next()];
  const t = w[0]! + w[1]! + w[2]!;
  return [w[0]! / t, w[1]! / t, w[2]! / t];
}

/** The reading skill of a defender and of a keeper. */
const readingDef = (p: Player) => (p.attrs.positioning + p.attrs.vision) / 2;
const readingKeeper = (p: Player) => (p.attrs.composure + p.attrs.reflexes) / 2;

/**
 * How much each option multiplies the rival's chance of getting away, for each intent.
 * Every row averages 1 across the average intent mix, and every column averages 1 across options,
 * so no option is better than another unless you know what he will do.
 */
const STOP_M: Record<string, Triple> = {
  tackle: [1.35, 1.05, 0.5],
  jockey: [0.65, 1.35, 1.0],
  intercept: [1.0, 0.6, 1.5],
  drop: [1.0, 1.0, 1.0],
};
/** The same for a shot: how an option multiplies the chance it goes in, for shooter intents near, far, chip. */
const SAVE_M: Record<string, Triple> = {
  near: [0.65, 1.55, 0.77],
  far: [1.55, 0.65, 0.77],
  rush: [0.8, 0.8, 1.47],
  set: [1.0, 1.0, 1.0],
};

/** Pull every multiplier toward 1 so that reading the play matters, without deciding the chance. Row and column averages stay 1. */
const SPREAD = 0.4;
/** The safe options (drop off, stay big) cost this much more, and the active ones are cheaper by a third of it, so a random pick is still fair. Without it, the always-comfortable option would simply be best. */
const SAFE_COST = 1.12;
const ACTIVE_COST = (4 - SAFE_COST) / 3;
const damp = (t: Triple): Triple => [1 + SPREAD * (t[0] - 1), 1 + SPREAD * (t[1] - 1), 1 + SPREAD * (t[2] - 1)];
const priced = (t: Triple, safe: boolean): Triple => { const k = safe ? SAFE_COST : ACTIVE_COST; return [t[0] * k, t[1] * k, t[2] * k]; };
const mix = (m: Triple, p: Triple) => m[0] * p[0] + m[1] * p[1] + m[2] * p[2];

/**
 * Which kind of defensive moment a rival chance becomes. It never looks at the engine's roll: every
 * open-play chance starts as a run to stop, and a shot to save only follows if the run is not stopped.
 */
export function defenseKindFor(_plan: MatchPlan, arrival: Arrival): MomentKind {
  return arrival.penalty ? "penalty_save" : "stop_run";
}

export function buildDefenseMoment(plan: MatchPlan, arrival: Arrival): MomentSetup {
  return defenseKindFor(plan, arrival) === "penalty_save" ? buildPenaltySave(plan, arrival) : buildStopRun(plan, arrival);
}

/** Average comfort multiplier across a typical squad. Dividing by it keeps comfort from being a free edge when defending. */
const COMFORT_NORM = 1.03;

const userXi = (plan: MatchPlan, arrival: Arrival) => xiOf(plan, arrival.side === "home" ? "away" : "home", arrival);
const keeperIdx = (xi: Player[]) => Math.max(0, xi.findIndex((p) => p.pos === "GK"));

/** Stop the run: the rival is through on you and has not shot yet. */
export function buildStopRun(plan: MatchPlan, arrival: Arrival): MomentSetup {
  const r = stream(plan.seed, "match", plan.id, "moment", arrival.index, "stop_run");
  const att = xiOf(plan, arrival.side, arrival);
  const mine = userXi(plan, arrival);
  const attacker = att[arrival.shooter]!;
  const pool = mine.map((_, i) => i).filter((i) => mine[i]!.pos === "DF" || mine[i]!.pos === "MF");
  const defIdx = pool[r.weighted(pool.map((i) => (mine[i]!.pos === "DF" ? 2 : 1) * mine[i]!.attrs.tackling ** 2))]!;
  const defender = mine[defIdx]!;
  const tendency = habits(r);
  const intent = (["drive", "pass", "hold"] as const)[r.weighted(tendency)]!;
  const revealed = readingDef(defender) >= 9 + 9 * r.next();
  const g = arrival.getAwayOdds;
  const iIdx = ["drive", "pass", "hold"].indexOf(intent);
  const shotOdds = goalOdds(arrival.xg, finishingOf(attacker), arrival.finishAdj.keeper, arrival.finishAdj.fatigue);

  const defs = [
    { id: "tackle", label: "Step in and tackle", detail: "Win it now, or be beaten", attr: "tackling", need: 12, hidden: ["they drove straight at you and went past the lunge", "they played it off before you arrived", "they stopped to shield it and you took it cleanly"] },
    { id: "jockey", label: "Stand him up", detail: "Delay him, do not dive in", attr: "positioning", need: 8, hidden: ["they ran at you and you held your ground", "they slipped the pass while you stood off", "they waited it out and you gave them time"] },
    { id: "intercept", label: "Cut out the pass", detail: "Read it and step across", attr: "vision", need: 12, hidden: ["they kept it and ran past your gamble", "you read the pass and stepped across", "they held it and you were out of position"] },
    { id: "drop", label: "Drop off and cover", detail: "Safe, but it gives them room", attr: "positioning", need: 6, hidden: ["they ran at you, but you had cover", "they played the pass into the space you left", "they waited, and you had time to set"] },
  ] as const;
  const options: MomentOption[] = defs.map((d) => {
    const m = priced(damp(STOP_M[d.id]!), d.id === "drop");
    const skill = defender.attrs[d.attr];
    const comfort = comfortOf(skill, d.need);
    const cm = comfortMult[comfort] / COMFORT_NORM;
    // The swing is applied to the chance of stopping them (the engine's own 1 - g), so the average is the engine's and a swing is worth a few points, not a few dozen.
    const stop = (mult: number) => clamp((1 - g) * (2 - mult) * cm, 0.03, 0.95);
    const odds = stop(m[iIdx]!);
    const expected = stop(mix(m, tendency));
    return {
      id: d.id, label: d.label, detail: d.detail, comfort,
      visible: true,
      shownOdds: revealed ? odds : expected,
      intentRevealed: revealed,
      odds, execRoll: r.next(),
      xgMult: 1, chanceXg: arrival.xg, shotOdds,
      hidden: d.hidden[iIdx]!,
      baseOdds: expected,
      skill: { attr: d.attr, have: skill, need: d.need },
    };
  });
  const scene: ScenePlayer[] = [
    { id: "carrier", name: attacker.name, role: "carrier", x: 50, y: 44 },
    { id: "d", name: defender.name, role: "defender", x: 50, y: 30 },
    { id: "gk", name: "Keeper", role: "keeper", x: 50, y: 4 },
  ];
  const timing = { enabled: false, target: 0.3 + 0.4 * r.next(), window: clamp((0.06 + 0.012 * defender.attrs.composure) * arrival.finishAdj.fatigue, 0.08, 0.35) };
  const body = {
    kind: "stop_run" as const, arrivalIndex: arrival.index, minute: arrival.minute, side: arrival.side, carrier: arrival.shooter, carrierName: attacker.name,
    xg: arrival.xg, scene, options, timing, defenderName: defender.name,
    attackerIntent: { intent, tendency: { drive: tendency[0], pass: tendency[1], hold: tendency[2] }, revealed },
  };
  return { ...body, hash: hashSetup(body) };
}

/** Save: the rival has the shot. The keeper decides where to be. */
export function buildSave(plan: MatchPlan, arrival: Arrival, shooterIdx: number, rawXg: number): MomentSetup {
  const xg = Math.min(0.85, rawXg);
  const r = stream(plan.seed, "match", plan.id, "moment", arrival.index, "save", shooterIdx);
  const att = xiOf(plan, arrival.side, arrival);
  const mine = userXi(plan, arrival);
  const shooter = att[shooterIdx]!;
  const gkI = keeperIdx(mine);
  const keeper = mine[gkI]!;
  const tendency = habits(r);
  const intent = (["near", "far", "chip"] as const)[r.weighted(tendency)]!;
  const revealed = readingKeeper(keeper) >= 9 + 9 * r.next();
  const iIdx = ["near", "far", "chip"].indexOf(intent);
  const baseP = goalOdds(xg, finishingOf(shooter), arrival.finishAdj.keeper, arrival.finishAdj.fatigue);

  const defs = [
    { id: "near", label: "Cover the near post", detail: "Narrow the angle on the short side", need: 9, hidden: ["they went for the near post and you were there", "they went far post and you were beaten", "they chipped it over you"] },
    { id: "far", label: "Cover the far post", detail: "Stay wide of the short side", need: 11, hidden: ["they went near post and you were beaten", "they went far post and you were there", "they chipped it over you"] },
    { id: "rush", label: "Come off your line", detail: "Close the shooter down, risk the chip", need: 12, hidden: ["they hit it at you and you closed the angle", "they hit it at you and you closed the angle", "they chipped it over you as you came"] },
    { id: "set", label: "Stay big in the middle", detail: "Safe, no big gamble", need: 6, hidden: ["they picked a corner and you stayed central", "they picked a corner and you stayed central", "they chipped it, but you were set"] },
  ] as const;
  const options: MomentOption[] = defs.map((d) => {
    const m = priced(damp(SAVE_M[d.id]!), d.id === "set");
    const skill = keeper.attrs.reflexes;
    const comfort = comfortOf(skill, d.need);
    const cm = comfortMult[comfort] / COMFORT_NORM;
    const save = (mult: number) => clamp(1 - clamp((baseP * mult) / cm, 0.02, 0.97), 0.03, 0.97);
    const odds = save(m[iIdx]!);
    const expected = save(mix(m, tendency));
    return {
      id: d.id, label: d.label, detail: d.detail, comfort,
      visible: true,
      shownOdds: revealed ? odds : expected,
      intentRevealed: revealed,
      odds, execRoll: r.next(),
      xgMult: 1, chanceXg: xg, shotOdds: null,
      hidden: d.hidden[iIdx]!,
      baseOdds: expected,
      skill: { attr: "reflexes", have: skill, need: d.need },
    };
  });
  const scene: ScenePlayer[] = [
    { id: "carrier", name: shooter.name, role: "carrier", x: 50, y: 44 },
    { id: "d1", name: "Defender", role: "defender", x: 38, y: 24 },
    { id: "d2", name: "Defender", role: "defender", x: 62, y: 28 },
    { id: "gk", name: keeper.name, role: "keeper", x: 50, y: 4 },
  ];
  const timing = { enabled: false, target: 0.3 + 0.4 * r.next(), window: clamp((0.06 + 0.012 * keeper.attrs.composure) * arrival.finishAdj.fatigue * 0.95, 0.08, 0.35) };
  const body = {
    kind: "save" as const, arrivalIndex: arrival.index, minute: arrival.minute, side: arrival.side, carrier: shooterIdx, carrierName: shooter.name,
    xg, scene, options, timing, defenderName: keeper.name,
    shooterIntent: { intent, tendency: { near: tendency[0], far: tendency[1], chip: tendency[2] }, revealed },
  };
  return { ...body, hash: hashSetup(body) };
}

/** Penalty against you: guess the dive against the taker's scouted habits. */
export function buildPenaltySave(plan: MatchPlan, arrival: Arrival): MomentSetup {
  const r = stream(plan.seed, "match", plan.id, "moment", arrival.index, "penalty_save");
  const att = xiOf(plan, arrival.side, arrival);
  const mine = userXi(plan, arrival);
  const taker = att[arrival.shooter]!;
  const keeper = mine[keeperIdx(mine)]!;
  const w = [0.2 + 0.5 * r.next(), 0.05 + 0.15 * r.next(), 0.2 + 0.5 * r.next()];
  const total = w[0]! + w[1]! + w[2]!;
  const tendency = { left: w[0]! / total, center: w[1]! / total, right: w[2]! / total };
  const placement = (["left", "center", "right"] as const)[r.weighted(w)]!;
  const revealed = readingKeeper(keeper) >= 10 + 8 * r.next();
  const SAME = 0.78;
  const OTHER = (3 - SAME) / 2;
  const defs = [
    { id: "left", label: "Dive left", detail: "Commit to the left-hand corner", need: 9 },
    { id: "center", label: "Stay central", detail: "Hold your ground", need: 6 },
    { id: "right", label: "Dive right", detail: "Commit to the right-hand corner", need: 9 },
  ] as const;
  const options: MomentOption[] = defs.map((d) => {
    const skill = keeper.attrs.reflexes;
    const comfort = comfortOf(skill, d.need);
    const cm = comfortMult[comfort] / COMFORT_NORM;
    const p = tendency[d.id];
    const goal = (mult: number) => clamp((arrival.pGoal * mult) / cm, 0.03, 0.97);
    const odds = 1 - goal(placement === d.id ? SAME : OTHER);
    const expected = 1 - goal(p * SAME + (1 - p) * OTHER);
    return {
      id: d.id, label: d.label, detail: d.detail, comfort,
      visible: true,
      shownOdds: revealed ? odds : expected,
      intentRevealed: revealed,
      odds, execRoll: r.next(),
      xgMult: 1, chanceXg: arrival.xg, shotOdds: null,
      hidden: placement === d.id ? "you guessed right and went the way it was placed" : `it was placed ${placement}`,
      baseOdds: expected,
      skill: { attr: "reflexes", have: skill, need: d.need },
    };
  });
  const scene: ScenePlayer[] = [
    { id: "carrier", name: taker.name, role: "carrier", x: 50, y: 24 },
    { id: "gk", name: keeper.name, role: "keeper", x: 50, y: 2 },
  ];
  const timing = { enabled: false, target: 0.3 + 0.4 * r.next(), window: clamp((0.06 + 0.012 * keeper.attrs.composure) * arrival.finishAdj.fatigue * 0.95, 0.08, 0.35) };
  const body = {
    kind: "penalty_save" as const, arrivalIndex: arrival.index, minute: arrival.minute, side: arrival.side, carrier: arrival.shooter, carrierName: taker.name,
    xg: arrival.xg, scene, options, timing, defenderName: keeper.name, penalty: { tendency, dive: placement, revealed },
  };
  return { ...body, hash: hashSetup(body) };
}
