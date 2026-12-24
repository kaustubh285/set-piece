import { Button, Card, Container, Stack, Text, TextInput, Title } from "@mantine/core";
import { createSeason, finishWeek, userMatchInput, type MatchInput, type SeasonState, type Side } from "@lets-fm/engine";
import { useEffect, useState } from "react";
import { Hub } from "./Hub";
import { MatchScreen, type MatchSummary } from "./MatchScreen";
import { Report } from "./Report";
import { clearSeason, loadSeason, loadSettings, saveSeason, saveSettings } from "./storage";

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

  useEffect(() => {
    if (season) saveSeason(season);
  }, [season]);
  useEffect(() => saveSettings(settings), [settings]);

  if (!season) {
    return (
      <Container size="xs" py="xl">
        <Stack gap="lg">
          <div>
            <Title order={2}>Let's FM</Title>
            <Text c="dimmed">Take a small club up a fictional league. Your squad and tactics create the chances, and you decide the big moments.</Text>
          </div>
          <Card withBorder padding="lg">
            <Stack gap="md">
              <TextInput label="Career seed" description="The same seed builds the same league." value={seed} onChange={(e) => setSeed(e.currentTarget.value)} />
              <Button size="md" onClick={() => setSeason(createSeason(seed.trim() || newSeed()))}>Start a career</Button>
            </Stack>
          </Card>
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
