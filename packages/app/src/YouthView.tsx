import { Alert, Badge, Button, Card, Group, Stack, Table, Text, Title } from "@mantine/core";
import { SQUAD_MAX, money, overall, promoteYouth, releaseYouth, scoutedPotential, userTeam, wageBill, type SeasonState } from "@lets-fm/engine";
import { useState } from "react";
import { act } from "./act";

export function YouthView({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const [note, setNote] = useState("");
  const me = userTeam(season);
  const list = [...season.academy].sort((a, b) => (b.potential ?? 0) - (a.potential ?? 0));
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Title order={5}>Academy</Title>
        <Text size="sm" c="dimmed">
          {list.length} prospects. A new group arrives each off-season, and a better youth academy raises their ceiling. The scouts only know a range for potential, and it narrows the longer a player is at the club. Prospects train with the squad and are released at 20 if not promoted.
        </Text>
        <Text size="xs" c="dimmed" mt={4}>First team {me.players.length} of {SQUAD_MAX}. Wage bill {money(wageBill(me))} of {money(season.club.wageBudget)}.</Text>
        {note && <Alert mt="sm" p="xs">{note}</Alert>}
      </Card>
      <Card withBorder padding={0}>
        <div style={{ overflowX: "auto" }}>
          <Table fz="sm" verticalSpacing={4} highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Player</Table.Th><Table.Th>Pos</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th ta="right">Ovr</Table.Th><Table.Th>Potential (scouts)</Table.Th><Table.Th /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {list.length === 0 && <Table.Tr><Table.Td colSpan={6}><Text size="sm" c="dimmed">The academy is empty. New prospects arrive at the end of the season.</Text></Table.Td></Table.Tr>}
              {list.map((p) => {
                const sp = scoutedPotential(p, season.year);
                return (
                  <Table.Tr key={p.id}>
                    <Table.Td>{p.name}</Table.Td><Table.Td c="dimmed">{p.pos}</Table.Td><Table.Td ta="right">{p.age}</Table.Td><Table.Td ta="right">{overall(p).toFixed(1)}</Table.Td>
                    <Table.Td><Badge variant="light" color="teal">{sp.lo.toFixed(0)} to {sp.hi.toFixed(0)}</Badge></Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap" justify="flex-end">
                        <Button size="compact-xs" onClick={() => { const r = act(season, (s) => promoteYouth(s, p.id)); setNote(r.result.note); setSeason(r.season); }}>Promote</Button>
                        <Button size="compact-xs" variant="default" onClick={() => { const r = act(season, (s) => releaseYouth(s, p.id)); setNote(r.result); setSeason(r.season); }}>Release</Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </div>
      </Card>
    </Stack>
  );
}
