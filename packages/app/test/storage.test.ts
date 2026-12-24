import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { gunzipSync } from "bun";
import { readFileSync } from "node:fs";
import { DEFAULT_SETTINGS, createSeason } from "@lets-fm/engine";
import { clearSeason, lastExport, loadSeason, markExported, saveSeason, savedSize } from "../src/storage";

/** A stand-in for the browser's localStorage, with a size limit so a full disk can be tested. */
function fakeStorage(limit = Infinity) {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new DOMException("full", "QuotaExceededError");
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  };
}
const g = globalThis as any;
const legacyText = new TextDecoder().decode(gunzipSync(readFileSync(new URL("../../engine/test/fixtures/save-v0-legacy.json.gz", import.meta.url))));
let store: ReturnType<typeof fakeStorage>;
beforeEach(() => { store = fakeStorage(); g.localStorage = store; });
afterEach(() => { delete g.localStorage; });

describe("browser storage", () => {
  test("a career saved is a career loaded", () => {
    const s = createSeason("store-1");
    const r = saveSeason(s, DEFAULT_SETTINGS);
    expect(r.ok).toBe(true);
    expect(savedSize()).toBeGreaterThan(100_000);
    expect(loadSeason()).toEqual(s);
  });

  test("the browser copy is the same format as a downloaded file", () => {
    saveSeason(createSeason("store-2"));
    const raw = JSON.parse(store.getItem("lets-fm:save")!);
    expect(raw.format).toBe("lets-fm-save");
    expect(raw.summary.manager).toBeTruthy();
  });

  test("a career from before save files is upgraded in place and the old copy is removed", () => {
    store.setItem("lets-fm-save-v2", legacyText);
    const s = loadSeason();
    expect(s).not.toBeNull();
    expect(s!.market).toEqual({ window: "", bids: {} });
    expect(store.getItem("lets-fm:save")).not.toBeNull();
    expect(store.getItem("lets-fm-save-v2")).toBeNull();
    expect(loadSeason()).toEqual(s);
  });

  test("when the browser is full the player is told, and the last good save is kept", () => {
    const first = createSeason("store-3");
    expect(saveSeason(first).ok).toBe(true);
    g.localStorage = fakeStorage(10);
    g.localStorage.m.set("lets-fm:save", store.getItem("lets-fm:save")!);
    const r = saveSeason(createSeason("store-4"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("full");
    expect(loadSeason()).toEqual(first);
  });

  test("a damaged browser copy never crashes the game, and is not deleted", () => {
    store.setItem("lets-fm:save", "{ this is not json");
    expect(loadSeason()).toBeNull();
    expect(store.getItem("lets-fm:save")).toBe("{ this is not json");
  });

  test("clearing removes both copies, and the backup reminder remembers the year", () => {
    store.setItem("lets-fm-save-v2", legacyText);
    saveSeason(createSeason("store-5"));
    clearSeason();
    expect(loadSeason()).toBeNull();
    expect(lastExport()).toBeNull();
    markExported(4);
    expect(lastExport()!.year).toBe(4);
  });

  test("with no storage at all (a locked-down browser) nothing throws", () => {
    delete g.localStorage;
    expect(saveSeason(createSeason("store-6")).ok).toBe(false);
    expect(loadSeason()).toBeNull();
    expect(() => clearSeason()).not.toThrow();
  });
});
