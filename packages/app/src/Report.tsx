import { Accordion, Badge, Button, Card, Container, Group, Stack, Table, Text, Title } from "@mantine/core";
import { CHANCE_LABEL, chanceTier, clock } from "@lets-fm/engine";
import type { MatchSummary } from "./MatchScreen";

export function Report({ summary, onAgain, onReplay, onSetup }: { summary: MatchSummary; onAgain: () => void; onReplay: () => void; onSetup: () => void }) {
  const { plan, goals, moments, autoScore } = summary;
  const score = { home: goals.filter((g) => g.side === "home").length, away: goals.filter((g) => g.side === "away").length };
  const name = (side: "home" | "away") => (side === "home" ? plan.home.name : plan.away.name);
  const result = score.home > score.away ? "Win" : score.home < score.away ? "Defeat" : "Draw";
  const luck = (side: "home" | "away") => score[side] - plan.xg[side];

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
          <Title order={4} mb="xs">Your key moments</Title>
          <Text size="sm" c="dimmed" mb="xs">
            If you had left every moment to the engine, this match would have finished {autoScore.home}-{autoScore.away}.
          </Text>
          <Stack gap="xs">
            {moments.map((m, i) => (
              <Group key={i} justify="space-between" wrap="nowrap" align="flex-start">
                <Stack gap={0}>
                  <Text size="sm" fw={600}>{Math.ceil(m.minute)}' {m.kind === "finish" ? "Finish" : "Final ball"}: {m.choice} ({CHANCE_LABEL[chanceTier(m.xg)].toLowerCase()}, {m.xg.toFixed(2)} xG)</Text>
                  <Text size="xs" c="dimmed">{m.reason}</Text>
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
                        <Table.Td>{e.kind.replace("_", " ")}</Table.Td>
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

        <Group grow>
          <Button size="md" onClick={onAgain}>Play another match</Button>
          <Button size="md" variant="default" onClick={onReplay}>Replay this seed</Button>
          <Button size="md" variant="subtle" onClick={onSetup}>Settings</Button>
        </Group>
      </Stack>
    </Container>
  );
}
