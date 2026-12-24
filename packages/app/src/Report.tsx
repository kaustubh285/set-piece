import { Accordion, Badge, Button, Card, Container, Group, Kbd, Stack, Table, Text, Title } from "@mantine/core";
import { useSpace } from "./keys";
import { CHANCE_LABEL, chanceTier, clock, weekRatings, type SeasonState } from "@lets-fm/engine";
import type { MatchSummary } from "./MatchScreen";
import { KIND_LABEL } from "./MomentView";

export function Report({ summary, season, onContinue }: { summary: MatchSummary; season: SeasonState; onContinue: () => void }) {
  const { plan, goals, moments, autoScore, userSide } = summary;
  const score = { home: goals.filter((g) => g.side === "home").length, away: goals.filter((g) => g.side === "away").length };
  const name = (side: "home" | "away") => (side === "home" ? plan.home.name : plan.away.name);
  const mine = score[userSide];
  const theirs = score[userSide === "home" ? "away" : "home"];
  const result = mine > theirs ? "Win" : mine < theirs ? "Defeat" : "Draw";
  const luck = (side: "home" | "away") => score[side] - plan.xg[side];
  const ratings = weekRatings(season, plan, goals.map((g) => ({ side: g.side, playerId: g.playerId })));
  const myXi = (userSide === "home" ? plan.home : plan.away).players.slice(0, 11);
  const myBench = (userSide === "home" ? plan.home : plan.away).players.slice(11);
  useSpace(onContinue, true, 500);
  const best = [...myXi].sort((a, b) => (ratings.get(b.id) ?? 0) - (ratings.get(a.id) ?? 0))[0];

  return (
    <Container size="sm" py="md">
      <Stack gap="md">
        <Card withBorder padding="lg">
          <Stack align="center" gap={4}>
            <Badge size="lg" color={result === "Win" ? "green" : result === "Defeat" ? "red" : "gray"}>{result}</Badge>
            <Text fw={800} fz={40} lh={1.1}>{score.home} - {score.away}</Text>
            <Text c="dimmed">{plan.home.name} v {plan.away.name}</Text>
          </Stack>
        </Card>

        {(summary.subs.some((s) => s.side === userSide) || summary.changes.some((c) => c.side === userSide)) && (
          <Card withBorder padding="md">
            <Title order={4} mb="xs">Your changes</Title>
            <Stack gap={2}>
              {summary.subs.filter((s) => s.side === userSide).map((s, i) => (
                <Text key={i} size="sm">{clock(s.minute)} {myBench.find((p) => p.id === s.in)?.name} on for {myXi.find((p) => p.id === s.out)?.name}</Text>
              ))}
              {summary.changes.filter((c) => c.side === userSide).map((c, i) => (
                <Text key={`c${i}`} size="sm">{clock(c.minute)} {["Defensive", "Balanced", "Attacking"][c.tactics.mentality + 1]}, {["low", "medium", "high"][c.tactics.press]} press</Text>
              ))}
            </Stack>
            <Text size="xs" c="dimmed" mt="xs">Players who came off played fewer minutes, so they tire less and carry less injury risk. Late changes move the odds only a little.</Text>
          </Card>
        )}

        <Card withBorder padding="md">
          <Title order={4} mb="xs">Chance quality</Title>
          <Table withRowBorders={false} verticalSpacing={4}>
            <Table.Thead>
              <Table.Tr><Table.Th /><Table.Th ta="right">{plan.home.name}</Table.Th><Table.Th ta="right">{plan.away.name}</Table.Th></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              <Table.Tr><Table.Td>Goals</Table.Td><Table.Td ta="right">{score.home}</Table.Td><Table.Td ta="right">{score.away}</Table.Td></Table.Tr>
              <Table.Tr><Table.Td>Expected goals (xG)</Table.Td><Table.Td ta="right">{plan.xg.home.toFixed(2)}</Table.Td><Table.Td ta="right">{plan.xg.away.toFixed(2)}</Table.Td></Table.Tr>
              <Table.Tr><Table.Td>Shots</Table.Td><Table.Td ta="right">{plan.shots.home}</Table.Td><Table.Td ta="right">{plan.shots.away}</Table.Td></Table.Tr>
              <Table.Tr><Table.Td>Goals minus xG</Table.Td><Table.Td ta="right">{luck("home").toFixed(2)}</Table.Td><Table.Td ta="right">{luck("away").toFixed(2)}</Table.Td></Table.Tr>
            </Table.Tbody>
          </Table>
          <Text size="xs" c="dimmed" mt="xs">xG is the engine's own price for each shot before it was taken. Goals above xG is luck or finishing, below is the reverse.</Text>
        </Card>

        <Card withBorder padding="md">
          <Title order={4} mb="xs">Every goal, explained</Title>
          {goals.length === 0 && <Text c="dimmed">No goals.</Text>}
          <Stack gap="sm">
            {goals.map((g, i) => (
              <Card key={i} withBorder padding="sm" bg="var(--mantine-color-dark-6)">
                <Group justify="space-between" wrap="nowrap">
                  <Text fw={700}>{clock(g.minute)} {g.scorer}, {name(g.side)}</Text>
                  <Badge variant="light" color={g.via === "moment" ? "teal" : "gray"}>{g.via === "moment" ? "Your call" : "Engine"}</Badge>
                </Group>
                <Text size="sm" c="dimmed" mt={4}>{g.reason}</Text>
              </Card>
            ))}
          </Stack>
        </Card>

        <Card withBorder padding="md">
          <Group justify="space-between" mb="xs">
            <Title order={4}>Player ratings</Title>
            {best && <Badge variant="light" color="yellow">Best: {best.name} {(ratings.get(best.id) ?? 0).toFixed(1)}</Badge>}
          </Group>
          <Table fz="sm" verticalSpacing={2}>
            <Table.Tbody>
              {myXi.map((p) => (
                <Table.Tr key={p.id}>
                  <Table.Td>{p.name}</Table.Td>
                  <Table.Td c="dimmed">{p.pos}</Table.Td>
                  <Table.Td c="dimmed">{goals.filter((g) => g.playerId === p.id).length > 0 ? `${goals.filter((g) => g.playerId === p.id).length} goal${goals.filter((g) => g.playerId === p.id).length > 1 ? "s" : ""}` : ""}</Table.Td>
                  <Table.Td ta="right" fw={700}>{(ratings.get(p.id) ?? 0).toFixed(1)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <Text size="xs" c="dimmed" mt="xs">Ratings feed each player's form. Starters also lose condition, and some may pick up knocks, in the week's news.</Text>
        </Card>

        <Card withBorder padding="md">
          <Title order={4} mb="xs">Your key moments</Title>
          <Text size="sm" c="dimmed" mb="xs">
            If you had left every moment to the engine, this match would have finished {autoScore.home}-{autoScore.away}.
          </Text>
          <Stack gap="xs">
            {moments.map((m, i) => (
              <Group key={i} justify="space-between" wrap="nowrap" align="flex-start">
                <Stack gap={0}>
                  <Text size="sm" fw={600}>{Math.ceil(m.minute)}' {KIND_LABEL[m.kind as keyof typeof KIND_LABEL]}: {m.choice} ({CHANCE_LABEL[chanceTier(m.xg)].toLowerCase()}, {m.xg.toFixed(2)} xG)</Text>
                  <Text size="xs" c="dimmed">{m.reason}</Text>
                  <Text size="xs" c={m.success ? "green.8" : "red.7"}>Odds {Math.round(m.odds * 100)}, roll {Math.round(m.roll * 100)}: {m.success ? "under the odds, so it worked." : `over the odds, so it failed.`}</Text>
                  {!m.success && m.why.slice(0, -1).map((w, j) => <Text key={j} size="xs" c="dimmed">{w}</Text>)}
                </Stack>
                <Badge color={m.success ? "green" : "red"} variant="light">{Math.round(m.odds * 100)}%</Badge>
              </Group>
            ))}
          </Stack>
        </Card>

        <Accordion variant="contained">
          <Accordion.Item value="log">
            <Accordion.Control>Match log: every simulated event with its odds</Accordion.Control>
            <Accordion.Panel>
              <Text size="xs" c="dimmed" mb="xs">Seed {plan.seed}, log hash {plan.hash}. Key moments you played replace the engine's own roll for that chance.</Text>
              <div style={{ maxHeight: 320, overflow: "auto" }}>
                <Table fz="xs" verticalSpacing={2}>
                  <Table.Thead>
                    <Table.Tr><Table.Th>Min</Table.Th><Table.Th>Side</Table.Th><Table.Th>Event</Table.Th><Table.Th ta="right">Odds</Table.Th><Table.Th ta="right">Roll</Table.Th></Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {plan.events.map((e, i) => (
                      <Table.Tr key={i}>
                        <Table.Td>{clock(e.minute)}</Table.Td>
                        <Table.Td>{e.side}</Table.Td>
                        <Table.Td>{e.penalty ? "penalty " : ""}{e.kind.replace("_", " ")}</Table.Td>
                        <Table.Td ta="right">{e.odds.toFixed(2)}</Table.Td>
                        <Table.Td ta="right">{e.roll.toFixed(2)}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </div>
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>

        <Button size="lg" onClick={onContinue} rightSection={<Kbd visibleFrom="sm">Space</Kbd>}>Continue</Button>
      </Stack>
    </Container>
  );
}
