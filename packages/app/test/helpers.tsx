import { DEFAULT_SETTINGS, type SeasonState } from "@lets-fm/engine";
import { SettingsView, TacticsView, TrainingView } from "../src/ManageViews";

const noop = () => {};
export function ManageViewsTest({ season }: { season: SeasonState }) {
  return (
    <>
      <TacticsView season={season} setSeason={noop} />
      <TrainingView season={season} setSeason={noop} />
      <SettingsView season={season} settings={DEFAULT_SETTINGS} setSettings={noop} onLoad={noop} onNewCareer={noop} />
    </>
  );
}
