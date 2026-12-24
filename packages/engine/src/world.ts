import { stream, type Rng } from "./rng";
import type { Attrs, Player, Pos, Team } from "./types";

const FIRST = ["Alex", "Bruno", "Callum", "Dario", "Emil", "Farid", "Gus", "Hugo", "Ivan", "Jonas", "Kofi", "Luca", "Mateo", "Nico", "Omar", "Pavel", "Quinn", "Rafa", "Sami", "Tomas"];
const LAST = ["Okafor", "Varga", "Mensah", "Ortiz", "Lindqvist", "Haddad", "Novak", "Silva", "Kowalski", "Brandt", "Adeyemi", "Moreau", "Petrov", "Santos", "Yilmaz", "Costa", "Ferrari", "Larsen", "Duarte", "Weber"];
const TOWNS = ["Ashford", "Brenton", "Carrowby", "Dunmere", "Eastcliff", "Fenwick", "Garrowby", "Holcombe", "Ingleby", "Kestrel Bay", "Lowmoor", "Marlow Green", "Northam", "Oakhurst", "Pennick", "Quarrydale", "Ravenscar", "Stoneleigh", "Thornby", "Upton Vale"];
const SUFFIX = ["Rovers", "Athletic", "United", "Town", "City", "Wanderers"];

const clamp = (n: number, lo = 1, hi = 20) => Math.min(hi, Math.max(lo, Math.round(n)));

/** Role biases relative to a player's base level. */
const BIAS: Record<Pos, Partial<Attrs>> = {
  GK: { reflexes: 1, passing: -3, dribbling: -5, finishing: -6, tackling: -4, pace: -2 },
  DF: { tackling: 3, positioning: 2, finishing: -3, dribbling: -2, vision: -1 },
  MF: { passing: 2, vision: 2, dribbling: 1, finishing: -1 },
  FW: { finishing: 3, dribbling: 1, pace: 1, tackling: -3, positioning: -1 },
};

const SQUAD: Pos[] = ["GK", "DF", "DF", "DF", "DF", "MF", "MF", "MF", "MF", "FW", "FW", "GK", "DF", "DF", "MF", "MF", "MF", "FW", "FW", "DF", "MF", "FW"];

function makePlayer(rng: Rng, id: string, pos: Pos, quality: number): Player {
  const base = quality + rng.normal() * 1.2;
  const bias = BIAS[pos];
  const attr = (key: keyof Attrs) => clamp(base + (bias[key] ?? 0) + rng.normal() * 1.8);
  return {
    id,
    name: `${FIRST[rng.int(FIRST.length)]} ${LAST[rng.int(LAST.length)]}`,
    pos,
    attrs: {
      passing: attr("passing"),
      dribbling: attr("dribbling"),
      finishing: attr("finishing"),
      tackling: attr("tackling"),
      positioning: attr("positioning"),
      pace: attr("pace"),
      vision: attr("vision"),
      composure: attr("composure"),
      stamina: attr("stamina"),
      reflexes: attr("reflexes"),
    },
  };
}

/** A generated squad of 22 around a quality level (about 8 to 13 for a league). */
export function generateTeam(seed: string, id: string, name: string, quality: number): Team {
  const rng = stream(seed, "world", "team", id);
  return { id, name, players: SQUAD.map((pos, i) => makePlayer(rng, `${id}-p${i}`, pos, quality)) };
}

/** A fictional league of n teams with a spread of quality. */
export function generateLeague(seed: string, n = 16, meanQuality = 10, spread = 0.85): Team[] {
  const rng = stream(seed, "world", "league");
  const teams: Team[] = [];
  for (let i = 0; i < n; i++) {
    const name = `${TOWNS[i % TOWNS.length]} ${SUFFIX[rng.int(SUFFIX.length)]}`;
    teams.push(generateTeam(seed, `t${i}`, name, meanQuality + rng.normal() * spread));
  }
  return teams;
}
