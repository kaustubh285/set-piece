import { DEFAULT_SETTINGS, exportSave, importSave, normalizeSettings, type SeasonState, type Settings } from "@lets-fm/engine";

// The browser copy is the same file format as an exported save, so there is one format to keep alive.
const SAVE = "lets-fm:save";
/** The bare career the game kept here before save files existed. Read once, upgraded, then removed. */
const LEGACY = "lets-fm-save-v2";
const SETTINGS = "lets-fm-settings-v1";
const LAST_EXPORT = "lets-fm:last-export";
const hasStorage = () => typeof localStorage !== "undefined";

export type SaveStatus = { ok: true; bytes: number; at: number } | { ok: false; reason: string };

let askedForPersistence = false;
/** Ask the browser not to clear this site's data when space is tight. Harmless if refused. */
function requestPersistence() {
  if (askedForPersistence || typeof navigator === "undefined") return;
  askedForPersistence = true;
  void navigator.storage?.persist?.().catch(() => {});
}

/** Save to the browser. It can fail (storage full, private window, blocked), and the player is told, not left to find out. */
export function saveSeason(s: SeasonState, settings: Settings = DEFAULT_SETTINGS): SaveStatus {
  if (!hasStorage()) return { ok: false, reason: "This browser has no storage available." };
  try {
    const text = exportSave(s, settings);
    localStorage.setItem(SAVE, text);
    requestPersistence();
    return { ok: true, bytes: text.length, at: Date.now() };
  } catch (e) {
    const full = e instanceof DOMException && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED");
    return { ok: false, reason: full ? "The browser's storage is full." : "The browser would not let the game save (a private window, or storage blocked)." };
  }
}

export function loadSeason(): SeasonState | null {
  if (!hasStorage()) return null;
  try {
    const current = localStorage.getItem(SAVE);
    if (current) {
      const r = importSave(current);
      return r.ok ? r.season : null;
    }
    const legacy = localStorage.getItem(LEGACY);
    if (!legacy) return null;
    const r = importSave(legacy);
    if (!r.ok) return null;
    // Move it to the new format, and only remove the old copy once the new one reads back the same.
    if (saveSeason(r.season, loadSettings()).ok) {
      const back = importSave(localStorage.getItem(SAVE) ?? "");
      if (back.ok && back.season.year === r.season.year && back.season.week === r.season.week) localStorage.removeItem(LEGACY);
    }
    return r.season;
  } catch {
    return null;
  }
}

export const clearSeason = () => {
  if (!hasStorage()) return;
  localStorage.removeItem(SAVE);
  localStorage.removeItem(LEGACY);
};

/** Size of the browser copy, in characters (that is what browsers count against the limit). */
export const savedSize = (): number => (hasStorage() ? (localStorage.getItem(SAVE)?.length ?? 0) : 0);

export function loadSettings(): Settings {
  if (!hasStorage()) return DEFAULT_SETTINGS;
  try {
    return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS) ?? "null") as Partial<Settings> | null);
  } catch {
    return DEFAULT_SETTINGS;
  }
}
export const saveSettings = (s: Settings) => {
  try {
    if (hasStorage()) localStorage.setItem(SETTINGS, JSON.stringify(s));
  } catch {
    /* settings are not worth interrupting the game for */
  }
};

/** When the player last downloaded a backup, so the game can gently remind them. */
export function lastExport(): { year: number; at: number } | null {
  if (!hasStorage()) return null;
  try {
    const x = JSON.parse(localStorage.getItem(LAST_EXPORT) ?? "null");
    return x && Number.isFinite(x.year) && Number.isFinite(x.at) ? x : null;
  } catch {
    return null;
  }
}
export const markExported = (year: number) => {
  try {
    if (hasStorage()) localStorage.setItem(LAST_EXPORT, JSON.stringify({ year, at: Date.now() }));
  } catch {
    /* not worth interrupting the game for */
  }
};
