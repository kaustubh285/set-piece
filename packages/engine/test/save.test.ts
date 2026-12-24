import { describe, expect, test } from "bun:test";
import { gunzipSync } from "bun";
import { readFileSync } from "node:fs";
import {
  DEFAULT_SETTINGS, SAVE_FORMAT, SAVE_VERSION, autoLineup, checksumOf, createSeason, exportSave, finishWeek, importSave, nextSeason, normalizeSettings,
  quickWeek, saveFileName, setLineup, userTeam, validateSeason, type SeasonState,
} from "../src";

const play = (s: SeasonState) => quickWeek(setLineup(s, autoLineup(userTeam(s))));
const fixture = (name: string) => new TextDecoder().decode(gunzipSync(readFileSync(new URL(`./fixtures/${name}.json.gz`, import.meta.url))));
const NOW = new Date("2026-03-04T05:06:07.000Z");
const mid = (() => {
  let s = createSeason("save-test", { manager: "Ada Lovelace", clubName: "Analytical FC", tier: 3, budget: "standard", canSack: false } as any);
  for (let i = 0; i < 6; i++) s = play(s);
  return s;
})();

describe("exporting and importing", () => {
  test("a career survives the round trip exactly, and plays on identically", () => {
    const text = exportSave(mid, { ...DEFAULT_SETTINGS, momentCount: 9 }, NOW);
    const r = importSave(text);
    if (!r.ok) throw new Error(r.error);
    expect(r.warnings).toEqual([]);
    expect(r.migratedFrom).toBeNull();
    expect(r.season).toEqual(mid);
    expect(r.settings.momentCount).toBe(9);
    expect(r.summary).toEqual({ manager: "Ada Lovelace", club: "Analytical FC", year: 1, week: 6, tier: 3, phase: "season" });
    // The restored career is the same world: the next week comes out the same.
    expect(finishWeek(r.season)).toEqual(finishWeek(mid));
  });

  test("the file is readable at the top and writing it twice gives the same bytes", () => {
    const text = exportSave(mid, DEFAULT_SETTINGS, NOW);
    expect(text.startsWith(`{"format":"${SAVE_FORMAT}","version":${SAVE_VERSION},"savedAt":"2026-03-04T05:06:07.000Z","summary":`)).toBe(true);
    expect(text.indexOf('"summary"')).toBeLessThan(text.indexOf('"season"'));
    const r = importSave(text);
    if (!r.ok) throw new Error(r.error);
    expect(exportSave(r.season, r.settings, NOW)).toBe(text);
  });

  test("unknown fields pass through, so a newer-but-compatible save is not stripped", () => {
    const s: any = structuredClone(mid);
    s.somethingNew = { a: 1 };
    s.club.newThing = [1, 2];
    const r = importSave(exportSave(s, DEFAULT_SETTINGS, NOW));
    if (!r.ok) throw new Error(r.error);
    expect((r.season as any).somethingNew).toEqual({ a: 1 });
    expect((r.season as any).club.newThing).toEqual([1, 2]);
  });

  test("a hand-edited file loads with a warning, and a wrecked one is refused with reasons", () => {
    const file = JSON.parse(exportSave(mid, DEFAULT_SETTINGS, NOW));
    file.season.club.cash += 1;
    const edited = importSave(JSON.stringify(file));
    expect(edited.ok).toBe(true);
    if (edited.ok) expect(edited.warnings[0]).toContain("checksum");

    const wrecked = JSON.parse(exportSave(mid, DEFAULT_SETTINGS, NOW));
    wrecked.season.tiers[0].pop();
    wrecked.season.userTeamId = "nobody";
    const r = importSave(JSON.stringify(wrecked));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain("damaged");
      expect(r.details.some((d) => d.includes("in no tier"))).toBe(true);
      expect(r.details.some((d) => d.includes("does not exist"))).toBe(true);
    }
  });

  test("things that are not saves get a plain reason", () => {
    const cases: [string, string][] = [
      ["", "empty"],
      ["not json at all", "not a save file"],
      ["{}", "not a Set Piece save"],
      ["[]", "not a Set Piece save"],
      ['{"teams": 5}', "not a Set Piece save"],
      [exportSave(mid, DEFAULT_SETTINGS, NOW).slice(0, 5000), "not a save file"],
    ];
    for (const [text, expected] of cases) {
      const r = importSave(text);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.toLowerCase()).toContain(expected.toLowerCase());
    }
  });

  test("a save from a newer version is refused, never half-loaded", () => {
    const file = JSON.parse(exportSave(mid, DEFAULT_SETTINGS, NOW));
    file.version = SAVE_VERSION + 1;
    const r = importSave(JSON.stringify(file));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("newer version");
  });

  test("the validator catches the damage that would crash the game", () => {
    const bad = (mutate: (s: any) => void) => {
      const s: any = structuredClone(mid);
      mutate(s);
      return validateSeason(s);
    };
    expect(validateSeason(mid)).toEqual([]);
    expect(bad((s) => { s.teams[1].players[0].id = s.teams[0].players[0].id; }).join()).toContain("appears twice");
    expect(bad((s) => { s.teams[0].players[0].attrs.pace = NaN; }).join()).toContain("invalid pace");
    expect(bad((s) => { s.teams[0].players[0].attrs.finishing = 99; }).join()).toContain("invalid finishing");
    expect(bad((s) => { delete s.club; }).join()).toContain("finances");
    expect(bad((s) => { s.week = 99; }).join()).toContain("week");
    expect(bad((s) => { s.fixtures[0].home = "ghost"; }).join()).toContain("fixture");
    expect(bad((s) => { s.phase = "offseason"; s.offseason = null; }).join()).toContain("off-season");
    expect(bad((s) => { s.club.ledger.tickets = "a lot"; }).join()).toContain("ledger");
  });

  test("file names are safe and sort well", () => {
    const s: any = structuredClone(mid);
    s.manager = "José O'Brien / <script>";
    s.teams.find((t: any) => t.id === s.userTeamId).name = "Ünited: Café & Co.";
    const name = saveFileName(s);
    expect(name).toMatch(/^set-piece_[A-Za-z0-9-]+_[A-Za-z0-9-]+_Y1-W6\.json$/);
    expect(saveFileName(mid)).toBe("set-piece_Ada-Lovelace_Analytical-FC_Y1-W6.json");
  });

  test("settings from an older file get today's defaults for anything missing", () => {
    const s = normalizeSettings({ momentCount: 3, timing: { finish: false } as any });
    expect(s.momentCount).toBe(3);
    expect(s.timing.finish).toBe(false);
    expect(s.timing.save).toBe(DEFAULT_SETTINGS.timing.save);
    expect(s.defenseCount).toBe(DEFAULT_SETTINGS.defenseCount);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

// These saves were written once and are frozen. They are the promise: a career saved by an old build
// still opens. If one of these fails, you changed the data shape. Add a migration and bump SAVE_VERSION,
// do NOT edit the fixture. Add a new fixture for the new version and keep every old one.
describe("frozen saves from earlier versions", () => {
  test("version 1, mid-season: opens clean, checksum matches, plays to the off-season", () => {
    const r = importSave(fixture("save-v1-midseason"));
    if (!r.ok) throw new Error(r.error + r.details.join());
    expect(r.warnings).toEqual([]);
    expect(r.summary).toEqual({ manager: "Test Manager", club: "Fixture United", year: 1, week: 9, tier: 2, phase: "season" });
    let s = r.season;
    for (let i = 0; i < 30 && s.phase === "season"; i++) s = play(s);
    expect(s.phase).toBe("offseason");
    expect(validateSeason(s)).toEqual([]);
  });

  test("version 1, off-season: opens clean and starts the next season", () => {
    const r = importSave(fixture("save-v1-offseason"));
    if (!r.ok) throw new Error(r.error + r.details.join());
    expect(r.warnings).toEqual([]);
    expect(r.summary.phase).toBe("offseason");
    const next = nextSeason(r.season);
    expect(next.phase).toBe("season");
    expect(next.year).toBe(2);
    expect(validateSeason(next)).toEqual([]);
  });

  test("version 0, the bare career from before save files, with no transfer data: upgrades and plays on", () => {
    const text = fixture("save-v0-legacy");
    expect((JSON.parse(text) as any).market).toBeUndefined();
    const r = importSave(text);
    if (!r.ok) throw new Error(r.error + r.details.join());
    expect(r.migratedFrom).toBe(0);
    expect(r.season.market).toEqual({ window: "", bids: {} });
    expect(r.season.club.ledger.feesOut).toBe(0);
    const after = finishWeek(r.season);
    for (const v of Object.values(after.club.ledger)) expect(Number.isFinite(v)).toBe(true);
    expect(Number.isFinite(after.club.cash)).toBe(true);
  });

  test("the checksum algorithm never changes", () => {
    // Pinned. If any of these moves, every checksum already written into a save in the wild stops matching.
    expect(checksumOf("")).toBe("fnv32x2:811c9dc55ad1e806");
    expect(checksumOf("lets-fm")).toBe("fnv32x2:a1446e4372617052");
    expect(checksumOf('{"a":1}')).toBe("fnv32x2:8b9e45118d9b6a52");
    expect(checksumOf("Zürich ⚽ 日本")).toBe("fnv32x2:6ef33083090d7134");
  });
});
