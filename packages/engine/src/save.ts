import { DEFAULT_SETTINGS, type Settings } from "./moments";
import { TIERS, WEEKS, type SeasonState } from "./state";

/**
 * Saves are plain files the player owns. This is the one place that knows the file format.
 *
 * Rules that keep old saves loadable for good (also written up in docs/SAVE-FORMAT.md):
 *  1. `SAVE_VERSION` is a whole number that only ever goes up. It counts changes to the SHAPE of the data,
 *     not releases of the game.
 *  2. Changing the shape means: add one migration (from the old version to the next), bump the version,
 *     and commit a new frozen fixture. Never edit a migration that has shipped, and never delete a fixture.
 *  3. Unknown fields are kept, so a save passes through a version that does not know about them.
 *  4. A save from a NEWER version is refused with a clear message, never half-loaded.
 */
export const SAVE_FORMAT = "lets-fm-save";
export const SAVE_VERSION = 1;
/** A save larger than this is not a save. */
export const MAX_SAVE_BYTES = 64 * 1024 * 1024;

export interface SaveSummary {
  manager: string;
  club: string;
  year: number;
  /** Next round to play, 0 to 30. */
  week: number;
  /** Tier index, 0 the top. */
  tier: number;
  phase: SeasonState["phase"];
}

export interface SaveFile {
  format: typeof SAVE_FORMAT;
  version: number;
  /** ISO time the file was written. Informational. */
  savedAt: string;
  /** Readable at the top of the file, so a person can tell saves apart without loading them. */
  summary: SaveSummary;
  settings: Settings;
  /** Hash of the season exactly as written. Detects damage and hand edits. It is not a security feature. */
  checksum: string;
  season: SeasonState;
}

export type ImportResult =
  | { ok: true; season: SeasonState; settings: Settings; summary: SaveSummary; migratedFrom: number | null; warnings: string[] }
  | { ok: false; error: string; details: string[] };

// ---------------------------------------------------------------------------------------------
// Checksum: two 32-bit FNV-1a passes with different offsets, written as 16 hex digits.
// ---------------------------------------------------------------------------------------------
export function checksumOf(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ ((c << 8) | (c >>> 8)), 0x85ebca6b);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return `fnv32x2:${hex(a)}${hex(b)}`;
}

export function summaryOf(s: SeasonState): SaveSummary {
  const club = s.teams.find((t) => t.id === s.userTeamId);
  const tier = s.tiers.findIndex((ids) => ids.includes(s.userTeamId));
  return { manager: s.manager, club: club?.name ?? "Unknown club", year: s.year, week: s.week, tier, phase: s.phase };
}

/** Fill in any setting a file does not have, so an older file never leaves a gap. */
export function normalizeSettings(raw?: Partial<Settings> | null): Settings {
  if (!raw || typeof raw !== "object") return DEFAULT_SETTINGS;
  return { ...DEFAULT_SETTINGS, ...raw, timing: { ...DEFAULT_SETTINGS.timing, ...(raw.timing ?? {}) } };
}

/** The text of a save file. Pass the settings so restoring a career restores the way the player likes to play. */
export function exportSave(season: SeasonState, settings: Settings = DEFAULT_SETTINGS, now: Date = new Date()): string {
  const seasonText = JSON.stringify(season);
  const file: SaveFile = {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    savedAt: now.toISOString(),
    summary: summaryOf(season),
    settings,
    checksum: checksumOf(seasonText),
    season,
  };
  return JSON.stringify(file);
}

/** A file name that sorts well and is safe on every system: set-piece_Manager_Club_Y3-W12.json */
export function saveFileName(season: SeasonState): string {
  const { manager, club, year, week } = summaryOf(season);
  const clean = (t: string) => t.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "x";
  return `set-piece_${clean(manager)}_${clean(club)}_Y${year}-W${week}.json`;
}

// ---------------------------------------------------------------------------------------------
// Migrations. Index n upgrades a save from version n to version n + 1. Each gets and returns the
// whole payload so a migration can also adjust settings. NEVER edit one that has shipped.
// ---------------------------------------------------------------------------------------------
interface Payload {
  season: any;
  settings: any;
}
const MIGRATIONS: ((p: Payload) => Payload)[] = [
  // 0 to 1: the unversioned save the game kept in the browser before files existed. Fill in what older
  // builds did not have yet (transfers, ledger fees, the academy) so it plays like any other save.
  (p) => {
    const s = p.season;
    s.phase ??= "season";
    s.offseason ??= null;
    s.academy ??= [];
    s.freeAgents ??= [];
    s.devLog ??= [];
    s.news ??= [];
    s.history ??= [];
    s.results ??= [];
    s.market ??= { window: "", bids: {} };
    if (s.club) {
      s.club.alumni ??= [];
      s.club.upgrades ??= [];
      for (const l of [s.club.ledger, s.club.lastLedger]) if (l) { l.feesOut ??= 0; l.feesIn ??= 0; }
    }
    if (s.board) s.board.lastNote ??= 0;
    return p;
  },
];

if (MIGRATIONS.length !== SAVE_VERSION) throw new Error("SAVE_VERSION and the migration list are out of step. Add a migration for every version bump.");

// ---------------------------------------------------------------------------------------------
// Validation: is this really a career the game can run? Unknown fields are fine. Missing or wrong
// ones are reported in plain words.
// ---------------------------------------------------------------------------------------------
const ATTRS = ["passing", "dribbling", "finishing", "tackling", "positioning", "pace", "vision", "composure", "stamina", "reflexes"];
const POSITIONS = ["GK", "DF", "MF", "FW"];
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isObj = (x: unknown): x is Record<string, any> => typeof x === "object" && x !== null && !Array.isArray(x);

export function validateSeason(s: any): string[] {
  const e: string[] = [];
  const need = (ok: boolean, msg: string) => { if (!ok) e.push(msg); return ok; };
  if (!need(isObj(s), "The career data is missing.")) return e;
  need(typeof s.seed === "string", "The world seed is missing.");
  need(typeof s.manager === "string" && s.manager.length > 0, "The manager's name is missing.");
  need(Number.isInteger(s.year) && s.year >= 1, "The season year is not valid.");
  need(Number.isInteger(s.week) && s.week >= 0 && s.week <= WEEKS, `The week must be between 0 and ${WEEKS}.`);
  need(["season", "offseason", "sacked"].includes(s.phase), "The game phase is not valid.");

  // Clubs and players.
  const teamIds = new Set<string>();
  const playerIds = new Set<string>();
  if (need(Array.isArray(s.teams) && s.teams.length >= 2, "The list of clubs is missing.")) {
    for (const t of s.teams) {
      if (!isObj(t) || typeof t.id !== "string" || typeof t.name !== "string" || !Array.isArray(t.players)) { e.push("A club is damaged."); continue; }
      if (teamIds.has(t.id)) e.push(`The club id ${t.id} appears twice.`);
      teamIds.add(t.id);
      for (const p of t.players) {
        if (!isObj(p) || typeof p.id !== "string" || typeof p.name !== "string" || !POSITIONS.includes(p.pos) || !isObj(p.attrs)) { e.push(`A player at ${t.name} is damaged.`); continue; }
        if (playerIds.has(p.id)) e.push(`The player id ${p.id} appears twice.`);
        playerIds.add(p.id);
        for (const k of ATTRS) if (!num(p.attrs[k]) || p.attrs[k] < 0 || p.attrs[k] > 25) { e.push(`${p.name} has an invalid ${k} rating.`); break; }
      }
    }
  }
  if (e.length > 12) return e.slice(0, 12);

  // Tiers: every club in exactly one.
  if (need(Array.isArray(s.tiers) && s.tiers.length === TIERS && s.tiers.every((t: unknown) => Array.isArray(t)), `The league system must have ${TIERS} tiers.`)) {
    const seen = new Set<string>();
    for (const id of s.tiers.flat()) {
      if (!teamIds.has(id)) e.push(`A tier lists a club (${id}) that does not exist.`);
      else if (seen.has(id)) e.push(`The club ${id} is in two tiers.`);
      seen.add(id);
    }
    for (const id of teamIds) if (!seen.has(id)) e.push(`The club ${id} is in no tier.`);
  }
  need(typeof s.userTeamId === "string" && teamIds.has(s.userTeamId), "The club you manage does not exist in this save.");
  need(Array.isArray(s.lineup), "The lineup is missing.");
  need(isObj(s.training) && ["balanced", "attack", "defense", "fitness"].includes(s.training.focus) && ["low", "normal", "high"].includes(s.training.intensity), "The training plan is not valid.");

  for (const key of ["fixtures", "results"] as const) {
    if (!need(Array.isArray(s[key]), `The ${key} are missing.`)) continue;
    for (const r of s[key]) if (!isObj(r) || !teamIds.has(r.home) || !teamIds.has(r.away)) { e.push(`A ${key === "fixtures" ? "fixture" : "result"} refers to a club that does not exist.`); break; }
  }
  for (const key of ["news", "devLog", "history", "academy", "freeAgents"] as const) need(Array.isArray(s[key]), `The ${key} list is missing.`);
  if (Array.isArray(s.academy) && s.academy.some((p: any) => !isObj(p) || !isObj(p.attrs))) e.push("An academy player is damaged.");
  if (Array.isArray(s.freeAgents) && s.freeAgents.some((p: any) => !isObj(p) || !isObj(p.attrs))) e.push("A free agent is damaged.");
  need(isObj(s.objective) && typeof s.objective.text === "string" && num(s.objective.targetPosition), "The board objective is missing.");

  // Money and the board.
  const c = s.club;
  if (need(isObj(c), "The club finances are missing.")) {
    need(num(c.cash) && num(c.wageBudget), "The cash or wage budget is not a number.");
    need(isObj(c.facilities) && ["training", "youth", "stadium", "medical"].every((k) => num(c.facilities[k])), "The club facilities are missing.");
    need(isObj(c.ledger) && ["tickets", "tv", "sponsors", "prize", "wages", "staff", "upkeep", "facilities", "feesOut", "feesIn"].every((k) => num(c.ledger[k])), "The club ledger is not valid.");
    need(Array.isArray(c.upgrades) && Array.isArray(c.alumni), "The club upgrades or alumni list is missing.");
  }
  need(isObj(s.board) && num(s.board.confidence) && typeof s.board.canSack === "boolean", "The board data is missing.");
  need(isObj(s.market) && typeof s.market.window === "string" && isObj(s.market.bids), "The transfer market data is missing.");

  // The off-season only makes sense with its data.
  if (s.phase === "offseason") {
    const o = s.offseason;
    need(isObj(o) && isObj(o.summary) && Array.isArray(o.expiring) && Array.isArray(o.renewed) && isObj(o.moves) && Array.isArray(o.moves.promoted) && Array.isArray(o.moves.relegated), "This save is in the off-season but its off-season data is missing.");
  }
  return e.slice(0, 12);
}

// ---------------------------------------------------------------------------------------------
// Import.
// ---------------------------------------------------------------------------------------------
const fail = (error: string, details: string[] = []): ImportResult => ({ ok: false, error, details });

/**
 * Read a save from text: a save file, or the bare career the game used to keep in the browser before
 * files existed. Returns a career that has been migrated to the current format and checked, or the reason it is not one.
 */
export function importSave(text: string): ImportResult {
  if (typeof text !== "string" || text.length === 0) return fail("The file is empty.");
  if (text.length > MAX_SAVE_BYTES) return fail("The file is far larger than any save. It is probably not a Set Piece save.");
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail("This is not a save file. It could not be read as JSON, so it may be cut off or damaged.");
  }
  if (!isObj(raw)) return fail("This is not a Set Piece save.");

  let version: number;
  let payload: Payload;
  let checksum: string | null = null;
  if (raw.format === SAVE_FORMAT) {
    if (!Number.isInteger(raw.version) || raw.version < 1) return fail("The save has no valid version number.");
    version = raw.version;
    payload = { season: raw.season, settings: raw.settings };
    checksum = typeof raw.checksum === "string" ? raw.checksum : null;
  } else if (Array.isArray(raw.teams) && Array.isArray(raw.tiers) && isObj(raw.club)) {
    version = 0; // the bare career from before save files
    payload = { season: raw, settings: undefined };
  } else {
    return fail("This is not a Set Piece save.");
  }
  if (version > SAVE_VERSION) {
    return fail(`This save was made by a newer version of the game (save format ${version}, this copy understands up to ${SAVE_VERSION}). Update the game, then open it again.`);
  }

  const warnings: string[] = [];
  if (checksum && isObj(payload.season) && checksum !== checksumOf(JSON.stringify(payload.season))) {
    warnings.push("The file does not match its checksum. It was edited, or it was damaged in transit. It will load if it passes the checks below.");
  }

  const migratedFrom = version < SAVE_VERSION ? version : null;
  try {
    for (let v = version; v < SAVE_VERSION; v++) payload = MIGRATIONS[v]!(payload);
  } catch {
    return fail("This save is from an older version and could not be upgraded. It may be damaged.");
  }

  const problems = validateSeason(payload.season);
  if (problems.length > 0) return fail("This save is damaged or incomplete, so it was not loaded.", problems);
  return { ok: true, season: payload.season as SeasonState, settings: normalizeSettings(payload.settings), summary: summaryOf(payload.season), migratedFrom, warnings };
}
