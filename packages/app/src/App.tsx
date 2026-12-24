import { Button, Card, Container, Group, SegmentedControl, Stack, Switch, Text, TextInput, Title } from "@mantine/core";
import { DEFAULT_SETTINGS, type Settings } from "@lets-fm/engine";
import { useState } from "react";
import { MatchScreen, type MatchSummary } from "./MatchScreen";
import { Report } from "./Report";

const newSeed = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!.toString(36);
};

type Screen =
  | { name: "setup" }
  | { name: "match"; seed: string; settings: Settings }
  | { name: "report"; seed: string; settings: Settings; summary: MatchSummary };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: "setup" });
  const [seed, setSeed] = useState(newSeed);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  if (screen.name === "match") {
    return <MatchScreen key={screen.seed} seed={screen.seed} settings={screen.settings} onFinish={(summary) => setScreen({ name: "report", seed: screen.seed, settings: screen.settings, summary })} />;
  }
  if (screen.name === "report") {
    return (
      <Report
        summary={screen.summary}
        onAgain={() => {
          const s = newSeed();
          setSeed(s);
          setScreen({ name: "match", seed: s, settings: screen.settings });
        }}
        onReplay={() => setScreen({ name: "match", seed: screen.seed, settings: screen.settings })}
        onSetup={() => setScreen({ name: "setup" })}
      />
    );
  }

  const momentChoice = settings.momentCount <= 3 ? "few" : settings.momentCount >= 8 ? "many" : "normal";
  return (
    <Container size="xs" py="xl">
      <Stack gap="lg">
        <div>
          <Title order={2}>Let's FM</Title>
          <Text c="dimmed">One match. You decide the big moments, and the game shows its work.</Text>
        </div>
        <Card withBorder padding="lg">
          <Stack gap="md">
            <TextInput label="Match seed" description="The same seed and the same choices replay the same match." value={seed} onChange={(e) => setSeed(e.currentTarget.value)} />
            <div>
              <Text size="sm" fw={500} mb={4}>Key moments</Text>
              <SegmentedControl
                fullWidth
                value={momentChoice}
                onChange={(v) => setSettings({ ...settings, momentCount: v === "few" ? 3 : v === "many" ? 9 : 5 })}
                data={[
                  { label: "2 to 3", value: "few" },
                  { label: "4 to 6", value: "normal" },
                  { label: "8 to 10", value: "many" },
                ]}
              />
            </div>
            <Switch label="Timing tap on finishes" checked={settings.timing.finish} onChange={(e) => setSettings({ ...settings, timing: { ...settings.timing, finish: e.currentTarget.checked } })} />
            <Switch label="Timing tap on final balls" checked={settings.timing.final_ball} onChange={(e) => setSettings({ ...settings, timing: { ...settings.timing, final_ball: e.currentTarget.checked } })} />
            <Group grow>
              <Button size="md" onClick={() => setScreen({ name: "match", seed: seed.trim() || newSeed(), settings })}>Kick off</Button>
              <Button size="md" variant="default" onClick={() => setSeed(newSeed())}>New seed</Button>
            </Group>
          </Stack>
        </Card>
      </Stack>
    </Container>
  );
}
