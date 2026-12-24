import type { Rng } from "./rng";

/** Written templates, several variants per event type. Slots: {player} {team} {rival} {side}. */
export const LINES = {
  kickoff: [
    "We are underway. {team} get the ball rolling.",
    "Kick-off. {team} start with possession against {rival}.",
    "The whistle goes and {team} and {rival} are off.",
  ],
  buildUp: [
    "{team} work the ball into the final third.",
    "{team} string a few passes together and push forward.",
    "Patient build-up from {team}, probing for a gap.",
    "{team} are making ground down the {side}.",
  ],
  tackle: [
    "A firm tackle stops {team} in their tracks.",
    "{team} lose it in the middle of the pitch.",
    "Good defending, the move breaks down.",
  ],
  chance: [
    "{player} is in a dangerous spot for {team}.",
    "Chance! {player} has space in the box.",
    "{team} carve out an opening for {player}.",
  ],
  blocked: [
    "{player} goes to shoot and the defender gets across to block.",
    "The shot never gets away, a last-ditch block from {rival}.",
    "{team} reach the box but {rival} close the angle in time.",
    "Crowded out. {player} cannot find the room to hit it.",
  ],
  saved: [
    "{player} shoots and the keeper gets down to save.",
    "A good stop to deny {player}.",
    "{player} strikes it well, but the keeper is equal to it.",
    "Saved! The keeper holds firm for {rival}.",
  ],
  off: [
    "{player} drags it wide of the post.",
    "Over the bar from {player}, when that was a good chance.",
    "{player} snatches at it and it drifts away.",
    "Off target, and {team} have nothing to show for it.",
  ],
  goal: [
    "GOAL! {player} finds the net for {team}.",
    "It is in! {player} makes no mistake.",
    "{player} scores for {team}.",
    "Clinical from {player}, and {team} celebrate.",
    "GOAL for {team}! {player} with the finish.",
  ],
  rivalGoal: [
    "{rival} score. {player} gets on the end of it.",
    "A goal for {rival} through {player}.",
    "{player} puts {rival} on the board.",
  ],
  halftime: [
    "Half-time. A chance to reset and adjust.",
    "The whistle goes for the break.",
  ],
  fulltime: [
    "Full-time.",
    "That is the final whistle.",
  ],
  finalBallIntro: [
    "{player} breaks into the final third. Time to pick the pass.",
    "{player} looks up in the box. Options are opening up.",
    "{player} is on the ball with runners ahead.",
  ],
  finishIntro: [
    "{player} has a sight of goal. This is the moment.",
    "The ball falls to {player} in the box.",
    "{player} is through, with only the keeper to beat.",
  ],
  finalBallIntroHalf: [
    "{player} sees a sliver of an opening, nothing more.",
    "A scrappy moment in the box. {player} looks for something.",
    "{player} has the ball in a crowded area. It is a half chance at best.",
  ],
  finalBallIntroBig: [
    "{player} is in behind and the defence is split. This is a big one.",
    "The door swings open for {player}. Pick the right pass.",
    "{player} has runners everywhere and the goal is begging.",
  ],
  finishIntroHalf: [
    "A half chance falls to {player}, hardly a clear sight of goal.",
    "{player} gets a shot away from a tight spot. It is worth a go.",
    "Not much on for {player}, but the ball is there to be hit.",
  ],
  finishIntroBig: [
    "BIG CHANCE! {player} is clean through with the goal wide open.",
    "{player} has only the keeper to beat. This has to be a goal.",
    "It falls perfectly for {player}, right in front of goal.",
  ],
  bigMiss: [
    "{player} cannot believe it. That was a big chance gone.",
    "A huge opportunity goes begging for {team}.",
    "How has that not gone in? {player} will be furious.",
  ],
  takeOnIntro: [
    "{player} runs at the defender with the box ahead.",
    "{player} gets the ball out wide and it is one against one.",
    "{player} squares up the full-back. Which way will they go?",
  ],
  takeOnWin: [
    "{player} is past the defender, and the chance is on.",
    "Beaten! {player} leaves the defender for dead.",
    "A neat move and {player} has the space they wanted.",
  ],
  takeOnLose: [
    "The defender stands firm and wins it back.",
    "{player} runs into a brick wall, and the move is over.",
    "Stopped. {rival} get the ball clear.",
  ],
  penaltyIntro: [
    "PENALTY! {player} puts the ball on the spot.",
    "The referee points to the spot, and {player} steps up.",
    "A penalty for {team}. {player} takes responsibility.",
  ],
  penaltyScored: [
    "Penalty scored. {player} sends the keeper the wrong way.",
    "{player} converts from the spot, calm as you like.",
  ],
  penaltyMissed: [
    "Penalty saved! The keeper guesses right.",
    "{player} misses from the spot, and it stays level on the day for {rival}.",
  ],
  finalBallWin: [
    "The pass finds its man and the chance opens up.",
    "Perfectly weighted, and {player} is in on goal.",
    "It arrives, and now {team} have a real chance.",
  ],
  finalBallLose: [
    "Cut out. The move ends there.",
    "The pass is read and the danger is gone.",
    "Intercepted, and {rival} clear their lines.",
  ],
  stopRunIntro: [
    "{player} is clear of the midfield and running at your back line.",
    "Danger! {player} breaks through and your defence has to decide.",
    "{team} spring forward and {player} is on the ball with space ahead.",
  ],
  stopRunWin: [
    "Stopped! The danger is cleared and {team} have nothing to show for it.",
    "Your defender gets it right, and the move dies on the edge of the box.",
    "{player} is shut out, and the ball is yours.",
  ],
  stopRunLose: [
    "He is through! {player} has space and a shot is coming.",
    "Beaten. {player} gets past and lines up the goal.",
    "The defender is wrong-footed, and now it is down to the keeper.",
  ],
  saveIntro: [
    "{player} shoots! It is down to your keeper.",
    "{player} has a clear sight of goal and pulls the trigger.",
    "{team} have a chance, and {player} will not pass it up.",
  ],
  saveWin: [
    "Saved! Your keeper makes the right call.",
    "What a stop, and {team} are denied.",
    "{player} is beaten by the keeper, and the danger is gone.",
  ],
  penaltyAgainstIntro: [
    "PENALTY to {team}! {player} places the ball on the spot.",
    "The referee points to the spot. {player} will take it for {team}.",
    "A penalty against you. {player} steps up, and your keeper has to choose.",
  ],
  penaltySaved: [
    "Penalty saved! Your keeper goes the right way.",
    "{player} sees it kept out, and your keeper is the hero.",
    "Saved from the spot, and {team} are furious.",
  ],
} as const;

export type LineKey = keyof typeof LINES;

export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}

export function say(key: LineKey, rng: Rng, vars: Record<string, string>): string {
  const options = LINES[key];
  return fill(options[rng.int(options.length)]!, vars);
}

/** Total number of written variants, for the record. */
export const LINE_COUNT = Object.values(LINES).reduce((n, v) => n + v.length, 0);
