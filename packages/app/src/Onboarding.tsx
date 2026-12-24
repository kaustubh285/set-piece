import { Badge, Button, Card, Collapse, Container, Group, Kbd, Progress, SimpleGrid, Stack, Switch, Text, TextInput, Title, UnstyledButton } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { BUDGETS, TIERS, TIER_NAMES, createSeason, money, overall, projectedIncome, userTeam, wageBill, type BudgetKey, type SeasonState, type Settings } from "@lets-fm/engine";
import { useMemo, useState } from "react";
import { useSpace } from "./keys";
import { ImportPanel } from "./SaveManager";

const TIER_BLURB = [
  "The top flight. Huge income and wage bills, and the board wants a real push. Slipping into the bottom two means relegation.",
  "One step from the top. Decent money, a tough league, and promotion within reach if you build well.",
  "A hard-working league. Modest budgets, so youth and smart contracts matter.",
  "The bottom of the pyramid. Small budgets and a long road up, with the most room to build a story.",
];
const TIER_HARDNESS = ["Hardest", "Hard", "Medium", "Gentle"];
const BUDGET_KEYS = Object.keys(BUDGETS) as BudgetKey[];
const STEPS = ["You", "Level", "Money and rules", "Review"] as const;

function Choice({ active, onClick, keyHint, children }: { active: boolean; onClick: () => void; keyHint: number; children: React.ReactNode }) {
  return (
    <UnstyledButton onClick={onClick} aria-pressed={active} style={{ display: "block", width: "100%" }}>
      <Card withBorder padding="md" style={{ borderColor: active ? "var(--mantine-color-blue-6)" : undefined, borderWidth: active ? 2 : 1, background: active ? "var(--mantine-color-blue-light)" : undefined }}>
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <div style={{ flex: 1 }}>{children}</div>
          <Kbd size="xs" visibleFrom="sm">{keyHint}</Kbd>
        </Group>
      </Card>
    </UnstyledButton>
  );
}

export function Onboarding({ seed, setSeed, onStart, onLoad, initialStep = 0, initialManager = "" }: { seed: string; setSeed: (s: string) => void; onStart: (s: SeasonState) => void; onLoad?: (s: SeasonState, settings: Settings) => void; initialStep?: number; initialManager?: string }) {
  const [step, setStep] = useState(initialStep);
  const [manager, setManager] = useState(initialManager);
  const [club, setClub] = useState("");
  const [tier, setTier] = useState(3);
  const [budget, setBudget] = useState<BudgetKey>("standard");
  const [sackable, setSackable] = useState(true);
  const [advanced, setAdvanced] = useState(false);

  // One real world per tier, so every figure on screen is the one you will actually get.
  const worlds = useMemo(() => Array.from({ length: TIERS }, (_, t) => createSeason(seed || "x", { tier: t })), [seed]);
  const world = worlds[tier]!;
  const income = projectedIncome(world);
  const clubOk = club.trim().length <= 28;
  const managerOk = manager.trim().length > 0 && manager.trim().length <= 24;
  const canNext = step === 0 ? managerOk && clubOk : true;
  const next = () => { if (canNext && step < STEPS.length - 1) setStep(step + 1); };
  const back = () => setStep(Math.max(0, step - 1));
  const start = () => onStart(createSeason(seed.trim() || "x", { manager, clubName: club, tier, budget, canSack: sackable }));

  useHotkeys([
    ...[0, 1, 2, 3].map((t) => [String(t + 1), () => { if (step === 1) setTier(t); }] as [string, () => void]),
    ...[0, 1, 2].map((b) => [String(b + 1), () => { if (step === 2) setBudget(BUDGET_KEYS[b]!); }] as [string, () => void]),
    ["ArrowRight", () => { if (step > 0) next(); }],
    ["ArrowLeft", () => { if (step > 0) back(); }],
  ]);
  // Space is the single action key here too: go on, and on the last step, start.
  useSpace(() => { if (step === STEPS.length - 1) start(); else next(); }, step > 0, 250);

  const defaultName = userTeam(world).name;
  const squad = userTeam(world);
  const ovr = squad.players.reduce((n, p) => n + overall(p), 0) / squad.players.length;

  return (
    <Container size="sm" py="xl">
      <Stack gap="lg">
        <div>
          <Title order={2}>Set Piece</Title>
          <Text c="dimmed">Take a club up a fictional four-tier pyramid. Your squad and tactics create the chances, and you decide the big moments.</Text>
        </div>
        <div>
          <Group justify="space-between" mb={4}>
            <Text size="sm" fw={600}>Step {step + 1} of {STEPS.length}: {STEPS[step]}</Text>
          </Group>
          <Progress value={((step + 1) / STEPS.length) * 100} size="sm" />
        </div>

        {step === 0 && (
          <Card withBorder padding="lg">
            <Stack gap="md">
              <TextInput label="Your name" description="Shown in the news and the board room." placeholder="Alex Rivera" data-autofocus autoFocus value={manager} maxLength={24} onChange={(e) => setManager(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") next(); }} error={manager.length > 0 && !managerOk ? "Pick a shorter name" : undefined} />
              <TextInput label="Your club's name" description="Optional. Leave it blank and we pick one for the level you choose. Another club with the same name gets renamed." placeholder="For example Lowmoor Town" value={club} maxLength={28} onChange={(e) => setClub(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") next(); }} error={!clubOk ? "28 letters at most" : undefined} />
              <Button size="md" disabled={!canNext} onClick={next}>Next</Button>
            </Stack>
          </Card>
        )}
        {step === 0 && onLoad && (
          <Card withBorder padding="md">
            <Text size="sm" fw={600} mb={4}>Already have a career?</Text>
            <Text size="sm" c="dimmed" mb="xs">Open a backup file you downloaded before, on this or any other computer.</Text>
            <ImportPanel replacing={false} onLoaded={onLoad} />
          </Card>
        )}

        {step === 1 && (
          <Stack gap="sm">
            <Text size="sm" c="dimmed">You take over a mid-table club at the level you pick. Money, the league and the board all follow from it. Press 1 to 4.</Text>
            {Array.from({ length: TIERS }, (_, t) => {
              const w = worlds[t]!;
              return (
                <Choice key={t} active={tier === t} onClick={() => setTier(t)} keyHint={t + 1}>
                  <Group gap="xs" mb={2}>
                    <Text fw={700}>{TIER_NAMES[t]} tier</Text>
                    <Badge size="xs" variant="light" color={t === 0 ? "red" : t === 1 ? "orange" : t === 2 ? "yellow" : "green"}>{TIER_HARDNESS[t]}</Badge>
                  </Group>
                  <Text size="sm" c="dimmed">{TIER_BLURB[t]}</Text>
                  <Text size="xs" mt={4}>Income about {money(projectedIncome(w))} a year. Board target: {w.objective.text}.</Text>
                </Choice>
              );
            })}
          </Stack>
        )}

        {step === 2 && (
          <Stack gap="md">
            <Stack gap="sm">
              <Text size="sm" c="dimmed">Starting money, for the {TIER_NAMES[tier]} tier. The wage budget is the most the squad's wages may add up to. Press 1 to 3.</Text>
              {BUDGET_KEYS.map((b, i) => {
                const cash = Math.round((world.club.cash * BUDGETS[b].cash) / 1000) * 1000;
                return (
                  <Choice key={b} active={budget === b} onClick={() => setBudget(b)} keyHint={i + 1}>
                    <Text fw={700}>{BUDGETS[b].label}</Text>
                    <Text size="sm" c="dimmed">{BUDGETS[b].note}</Text>
                    <Text size="xs" mt={4}>Cash {money(cash)}. Wage budget {money(Math.round((BUDGETS[b].wage * income) / 1000) * 1000)} against a current wage bill of {money(wageBill(squad))}.</Text>
                  </Choice>
                );
              })}
            </Stack>
            <Card withBorder padding="md">
              <Switch label="The board can sack me" description="Miss objectives and lose their trust, and you are dismissed. Turn it off to play without that risk. You can change it later in the Club tab." checked={sackable} onChange={(e) => setSackable(e.currentTarget.checked)} />
            </Card>
            <div>
              <Button variant="subtle" size="compact-sm" onClick={() => setAdvanced(!advanced)}>{advanced ? "Hide" : "Show"} career seed</Button>
              <Collapse expanded={advanced}>
                <TextInput mt="xs" label="Career seed" description="The same seed builds the same league and the same first season." value={seed} onChange={(e) => setSeed(e.currentTarget.value)} />
              </Collapse>
            </div>
          </Stack>
        )}

        {step === 3 && (
          <Card withBorder padding="lg">
            <Stack gap="sm">
              <Title order={4}>{manager.trim()}, manager of {club.trim() || defaultName}</Title>
              <SimpleGrid cols={2} spacing="xs">
                <Text size="sm" c="dimmed">Level</Text><Text size="sm">{TIER_NAMES[tier]} tier</Text>
                <Text size="sm" c="dimmed">Squad strength</Text><Text size="sm">{ovr.toFixed(1)} average overall</Text>
                <Text size="sm" c="dimmed">Board target</Text><Text size="sm">{world.objective.text}</Text>
                <Text size="sm" c="dimmed">Budget</Text><Text size="sm">{BUDGETS[budget].label}</Text>
                <Text size="sm" c="dimmed">Sacking</Text><Text size="sm">{sackable ? "On" : "Off"}</Text>
                <Text size="sm" c="dimmed">Seed</Text><Text size="sm">{seed}</Text>
              </SimpleGrid>
              <Button size="lg" onClick={start} rightSection={<Kbd visibleFrom="sm">Space</Kbd>}>Start the career</Button>
            </Stack>
          </Card>
        )}

        {step > 0 && (
          <Group justify="space-between">
            <Button variant="default" onClick={back}>Back</Button>
            {step < STEPS.length - 1 && <Button onClick={next} rightSection={<Kbd visibleFrom="sm">Space</Kbd>}>Next</Button>}
          </Group>
        )}
      </Stack>
    </Container>
  );
}
