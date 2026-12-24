import { Alert, Button, Card, SegmentedControl, Stack, Switch, Text, Title } from "@mantine/core";
import { WEEKS, overall, ordered, setTactics, setTraining, teamById, userFixture, userTeam, type Intensity, type SeasonState, type Settings, type Tactics, type TrainingFocus } from "@lets-fm/engine";
import { useState } from "react";
import { DataCard, ExportButton } from "./SaveManager";
import type { SaveStatus } from "./storage";

const MENTALITY = { "-1": "Defensive", "0": "Balanced", "1": "Attacking" } as const;
const MENTALITY_NOTE = {
  "-1": "Sit deeper: about 0.4 points more defense and 0.4 less attack. Fewer chances for both sides.",
  "0": "No change to either rating.",
  "1": "Push on: about 0.4 points more attack and 0.4 less defense. You create more and concede more.",
} as const;
const PRESS_NOTE = ["Drop off: about 0.25 points less defense in the middle and final thirds, but the team tires slower.", "No change.", "Press high: about 0.25 points more defense in the middle and final thirds, but the team tires sooner and late-game ratings drop."];

function strength(team: ReturnType<typeof userTeam>) {
  const xi = team.players.slice(0, 11);
  return xi.reduce((n, p) => n + overall(p), 0) / 11;
}

export function TacticsView({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const me = userTeam(season);
  const t: Tactics = me.tactics ?? { mentality: 0, press: 1 };
  const f = userFixture(season);
  const opp = f ? teamById(season, f.home === me.id ? f.away : f.home) : null;
  const mine = strength(ordered(season, me));
  const theirs = opp ? strength(ordered(season, opp)) : null;
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Mentality</Title>
        <SegmentedControl fullWidth value={String(t.mentality)} onChange={(v) => setSeason(setTactics(season, { ...t, mentality: Number(v) as Tactics["mentality"] }))} data={Object.entries(MENTALITY).map(([value, label]) => ({ value, label }))} />
        <Text size="sm" c="dimmed" mt="xs">{MENTALITY_NOTE[String(t.mentality) as keyof typeof MENTALITY_NOTE]}</Text>
      </Card>
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Pressing</Title>
        <SegmentedControl fullWidth value={String(t.press)} onChange={(v) => setSeason(setTactics(season, { ...t, press: Number(v) as Tactics["press"] }))} data={[{ value: "0", label: "Low" }, { value: "1", label: "Medium" }, { value: "2", label: "High" }]} />
        <Text size="sm" c="dimmed" mt="xs">{PRESS_NOTE[t.press]}</Text>
      </Card>
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Next opponent</Title>
        {opp && theirs !== null ? (
          <>
            <Text size="sm">{opp.name}: average XI rating {theirs.toFixed(1)} against your {mine.toFixed(1)}.</Text>
            <Text size="xs" c="dimmed" mt={4}>Their manager picks the best fit XI by condition and plays balanced. Home advantage is one small fixed bonus.</Text>
          </>
        ) : (
          <Text size="sm" c="dimmed">No fixture left this season.</Text>
        )}
        <Text size="xs" c="dimmed" mt="xs">Formation and the starting XI are on the Squad tab. Changing them changes who stands in each part of the pitch.</Text>
      </Card>
    </Stack>
  );
}

const FOCUS_NOTE: Record<TrainingFocus, string> = {
  balanced: "Spread across every attribute.",
  attack: "Passing, dribbling, finishing and vision.",
  defense: "Tackling, positioning and composure.",
  fitness: "Pace and stamina, and a little extra recovery each week.",
};
const INTENSITY_NOTE: Record<Intensity, string> = {
  low: "Development at 60% speed, full recovery, injuries 30% less likely.",
  normal: "Standard development, recovery and injury risk.",
  high: "Development 50% faster, but recovery drops by 9 condition a week and injuries are 50% more likely.",
};

export function TrainingView({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const { focus, intensity } = season.training;
  const byId = new Map(userTeam(season).players.map((p) => [p.id, p]));
  const recent = season.devLog.filter((d) => d.year === season.year).slice(-12).reverse();
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Focus</Title>
        <SegmentedControl fullWidth value={focus} onChange={(v) => setSeason(setTraining(season, v as TrainingFocus, intensity))} data={[{ value: "balanced", label: "Balanced" }, { value: "attack", label: "Attack" }, { value: "defense", label: "Defense" }, { value: "fitness", label: "Fitness" }]} />
        <Text size="sm" c="dimmed" mt="xs">{FOCUS_NOTE[focus]}</Text>
      </Card>
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Intensity</Title>
        <SegmentedControl fullWidth value={intensity} onChange={(v) => setSeason(setTraining(season, focus, v as Intensity))} data={[{ value: "low", label: "Low" }, { value: "normal", label: "Normal" }, { value: "high", label: "High" }]} />
        <Text size="sm" c="dimmed" mt="xs">{INTENSITY_NOTE[intensity]}</Text>
        <Text size="xs" c="dimmed" mt="xs">Young players grow fastest (16 to 21), and regular minutes help. Players decline from about 30.</Text>
      </Card>
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Recent development</Title>
        {recent.length === 0 && <Text size="sm" c="dimmed">No changes yet this season.</Text>}
        <Stack gap={2}>
          {recent.map((d, i) => <Text key={i} size="sm">Wk {d.week + 1}: {byId.get(d.playerId)?.name}, {d.text}</Text>)}
        </Stack>
      </Card>
    </Stack>
  );
}

export function SettingsView({ season, settings, setSettings, status = null, onLoad, onNewCareer }: { season: SeasonState; settings: Settings; setSettings: (s: Settings) => void; status?: SaveStatus | null; onLoad?: (s: SeasonState, st: Settings) => void; onNewCareer: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const choice = settings.momentCount <= 3 ? "few" : settings.momentCount >= 8 ? "many" : "normal";
  const t = settings.timing;
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Key moments per match</Title>
        <SegmentedControl fullWidth value={choice} onChange={(v) => setSettings({ ...settings, momentCount: v === "few" ? 3 : v === "many" ? 9 : 5 })} data={[{ label: "2 to 3", value: "few" }, { label: "4 to 6", value: "normal" }, { label: "8 to 10", value: "many" }]} />
      </Card>
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Defending moments per match</Title>
        <SegmentedControl fullWidth value={String(settings.defenseCount)} onChange={(v) => setSettings({ ...settings, defenseCount: Number(v) })} data={[{ label: "Off", value: "0" }, { label: "1 to 2", value: "2" }, { label: "3 to 4", value: "4" }, { label: "6 or more", value: "7" }]} />
        <Text size="xs" c="dimmed" mt="xs">Picked from the rival's most dangerous chances. Your keeper and defenders supply the skill.</Text>
      </Card>
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Timing tap</Title>
        <Stack gap="xs">
          <Switch label="Finishes" checked={t.finish} onChange={(e) => setSettings({ ...settings, timing: { ...t, finish: e.currentTarget.checked } })} />
          <Switch label="Penalties" checked={t.penalty} onChange={(e) => setSettings({ ...settings, timing: { ...t, penalty: e.currentTarget.checked } })} />
          <Switch label="Final balls" checked={t.final_ball} onChange={(e) => setSettings({ ...settings, timing: { ...t, final_ball: e.currentTarget.checked } })} />
          <Switch label="Take-ons" checked={t.take_on} onChange={(e) => setSettings({ ...settings, timing: { ...t, take_on: e.currentTarget.checked } })} />
          <Switch label="Stop the run" checked={t.stop_run} onChange={(e) => setSettings({ ...settings, timing: { ...t, stop_run: e.currentTarget.checked } })} />
          <Switch label="Saves" checked={t.save} onChange={(e) => setSettings({ ...settings, timing: { ...t, save: e.currentTarget.checked } })} />
          <Switch label="Penalties against" checked={t.penalty_save} onChange={(e) => setSettings({ ...settings, timing: { ...t, penalty_save: e.currentTarget.checked } })} />
        </Stack>
        <Text size="xs" c="dimmed" mt="xs">With timing off, the committed roll decides at the odds you are shown.</Text>
      </Card>
      {onLoad && <DataCard season={season} settings={settings} status={status} onLoaded={onLoad} />}
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Career</Title>
        <Text size="sm" c="dimmed">Seed {season.seed}, season {season.year}, week {Math.min(season.week + 1, WEEKS)} of {WEEKS}. Saved in this browser only.</Text>
        {!confirm ? (
          <Button mt="sm" variant="default" color="red" onClick={() => setConfirm(true)}>Start a new career</Button>
        ) : (
          <Alert color="red" mt="sm" title="Delete this career?">
            <Text size="sm" mb="xs">The saved career in this browser will be removed. This cannot be undone, unless you keep a backup file.</Text>
            <div style={{ marginBottom: 8 }}><ExportButton season={season} settings={settings} label="Download a backup first" variant="light" /></div>
            <Button color="red" mr="xs" onClick={onNewCareer}>Delete and start over</Button>
            <Button variant="default" onClick={() => setConfirm(false)}>Keep playing</Button>
          </Alert>
        )}
      </Card>
    </Stack>
  );
}
