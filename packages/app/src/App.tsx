import { Badge, Button, Card, Container, Stack, Table, Text, Title } from "@mantine/core";
import { TIER_NAMES, finishWeek, ord, userMatchInput, userTeam, type MatchInput, type SeasonState, type Settings, type Side } from "@lets-fm/engine";
import { useEffect, useState } from "react";
import { Onboarding } from "./Onboarding";
import { Hub } from "./Hub";
import { MatchScreen, type MatchSummary } from "./MatchScreen";
import { Report } from "./Report";
import { ExportButton } from "./SaveManager";
import { clearSeason, loadSeason, loadSettings, saveSeason, saveSettings, type SaveStatus } from "./storage";

const newSeed = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!.toString(36);
};

type Screen = { name: "hub" } | { name: "match"; input: MatchInput; userSide: Side } | { name: "report"; summary: MatchSummary };

export function App() {
  const [season, setSeason] = useState<SeasonState | null>(loadSeason);
  const [settings, setSettings] = useState(loadSettings);
  const [screen, setScreen] = useState<Screen>({ name: "hub" });
  const [seed, setSeed] = useState(newSeed);

  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null);

  // The browser copy follows every change. If it cannot be written, the player is told, not left to lose a career quietly.
  useEffect(() => {
    if (season) setSaveStatus(saveSeason(season, settings));
  }, [season, settings]);
  useEffect(() => saveSettings(settings), [settings]);
  // A loaded career replaces what is open, and starts on the hub.
  const load = (s: SeasonState, st: Settings) => {
    setSettings(st);
    setSeason(s);
    setScreen({ name: "hub" });
  };

  if (!season) return <Onboarding seed={seed} setSeed={setSeed} onStart={setSeason} onLoad={load} />;

  if (season.phase === "sacked") {
    const me = userTeam(season);
    return (
      <Container size="xs" py="xl">
        <Stack gap="lg">
          <div>
            <Text size="xs" c="dimmed">Season {season.year}, week {season.week}</Text>
            <Title order={2}>You have been dismissed</Title>
            <Text c="dimmed">{season.news.filter((n) => n.kind === "board").slice(-1)[0]?.text}</Text>
          </div>
          <Card withBorder padding="md">
            <Title order={5} mb="xs">{season.manager} at {me.name}</Title>
            {season.history.length === 0 ? <Text size="sm" c="dimmed">You did not finish a full season.</Text> : (
              <Table fz="sm" verticalSpacing={2}>
                <Table.Thead><Table.Tr><Table.Th>Year</Table.Th><Table.Th>Tier</Table.Th><Table.Th ta="right">Finish</Table.Th><Table.Th>Board</Table.Th></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {season.history.map((h) => (
                    <Table.Tr key={h.year}><Table.Td>{h.year}</Table.Td><Table.Td>{TIER_NAMES[h.tier]}</Table.Td><Table.Td ta="right">{h.position}{ord(h.position)}</Table.Td><Table.Td><Badge size="xs" variant="light" color={h.met ? "green" : "red"}>{h.met ? "Met" : "Missed"}</Badge></Table.Td></Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </Card>
          <ExportButton season={season} settings={settings} label="Keep a copy of this career" />
          <Button size="md" onClick={() => { clearSeason(); setSeason(null); setSeed(newSeed()); }}>Start a new career</Button>
        </Stack>
      </Container>
    );
  }

  if (screen.name === "match") {
    return <MatchScreen key={screen.input.id} input={screen.input} userSide={screen.userSide} settings={settings} onFinish={(summary) => setScreen({ name: "report", summary })} />;
  }
  if (screen.name === "report") {
    const { summary } = screen;
    return (
      <Report
        summary={summary}
        season={season}
        onContinue={() => {
          setSeason(finishWeek(season, { plan: summary.plan, goals: summary.goals.map((g) => ({ side: g.side, playerId: g.playerId })) }));
          setScreen({ name: "hub" });
        }}
      />
    );
  }

  return (
    <Hub
      season={season}
      setSeason={setSeason}
      settings={settings}
      setSettings={setSettings}
      saveStatus={saveStatus}
      onLoad={load}
      onPlay={() => {
        const input = userMatchInput(season);
        if (input) setScreen({ name: "match", input, userSide: input.userSide });
      }}
      onNewCareer={() => {
        clearSeason();
        setSeason(null);
        setSeed(newSeed());
      }}
    />
  );
}
