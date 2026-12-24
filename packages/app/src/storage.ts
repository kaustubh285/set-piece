import { DEFAULT_SETTINGS, type SeasonState, type Settings } from "@lets-fm/engine";

const SAVE = "lets-fm-save-v2";
const SETTINGS = "lets-fm-settings-v1";
const hasStorage = () => typeof localStorage !== "undefined";

export function loadSeason(): SeasonState | null {
  if (!hasStorage()) return null;
  try {
    const raw = localStorage.getItem(SAVE);
    if (!raw) return null;
    const s = JSON.parse(raw) as SeasonState;
    return s && Array.isArray(s.teams) && Array.isArray(s.tiers) && s.club && s.board && typeof s.seed === "string" ? s : null;
  } catch {
    return null;
  }
}

export const saveSeason = (s: SeasonState) => {
  if (hasStorage()) localStorage.setItem(SAVE, JSON.stringify(s));
};
export const clearSeason = () => {
  if (hasStorage()) localStorage.removeItem(SAVE);
};

export function loadSettings(): Settings {
  if (!hasStorage()) return DEFAULT_SETTINGS;
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS) ?? "null") as Partial<Settings> | null;
    return raw ? { ...DEFAULT_SETTINGS, ...raw, timing: { ...DEFAULT_SETTINGS.timing, ...raw.timing } } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}
export const saveSettings = (s: Settings) => {
  if (hasStorage()) localStorage.setItem(SETTINGS, JSON.stringify(s));
};
