import { Alert, Button, Card, SegmentedControl, Stack, Table, Text, Title } from "@mantine/core";
import { SQUAD_MAX, money, overall, signFreeAgent, userTeam, wageBill, type Pos, type SeasonState } from "@lets-fm/engine";
import { useState } from "react";
import { act } from "./act";

export function MarketView({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const [note, setNote] = useState("");
  const [pos, setPos] = useState<"ALL" | Pos>("ALL");
  const [years, setYears] = useState("2");
  const me = userTeam(season);
  const counts = (["GK", "DF", "MF", "FW"] as Pos[]).map((p) => `${p} ${me.players.filter((x) => x.pos === p).length}`).join(", ");
  const list = season.freeAgents.filter((p) => pos === "ALL" || p.pos === pos).sort((a, b) => overall(b) - overall(a));
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Title order={5}>Free agents</Title>
        <Text size="sm" c="dimmed">Players without a club. They cost no fee, only wages, and every deal must fit the wage budget. A fresh pool appears each off-season.</Text>
        <Text size="xs" c="dimmed" mt={4}>Squad {me.players.length} of {SQUAD_MAX} ({counts}). Wage bill {money(wageBill(me))} of {money(season.club.wageBudget)}.</Text>
        <Stack gap="xs" mt="sm">
          <SegmentedControl size="xs" value={pos} onChange={(v) => setPos(v as typeof pos)} data={["ALL", "GK", "DF", "MF", "FW"]} />
          <SegmentedControl size="xs" value={years} onChange={setYears} data={[{ value: "1", label: "1 year" }, { value: "2", label: "2 years" }, { value: "3", label: "3 years" }, { value: "4", label: "4 years" }]} />
        </Stack>
        {note && <Alert mt="sm" p="xs">{note}</Alert>}
      </Card>
      <Card withBorder padding={0}>
        <div style={{ overflowX: "auto" }}>
          <Table fz="sm" verticalSpacing={4} highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Player</Table.Th><Table.Th>Pos</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th ta="right">Ovr</Table.Th><Table.Th ta="right">Wage</Table.Th><Table.Th /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {list.length === 0 && <Table.Tr><Table.Td colSpan={6}><Text size="sm" c="dimmed">Nobody left in this group.</Text></Table.Td></Table.Tr>}
              {list.map((p) => (
                <Table.Tr key={p.id}>
                  <Table.Td>{p.name}</Table.Td><Table.Td c="dimmed">{p.pos}</Table.Td><Table.Td ta="right">{p.age}</Table.Td><Table.Td ta="right">{overall(p).toFixed(1)}</Table.Td><Table.Td ta="right">{money(p.contract?.wage ?? 0)}</Table.Td>
                  <Table.Td ta="right"><Button size="compact-xs" onClick={() => { const r = act(season, (s) => signFreeAgent(s, p.id, Number(years))); setNote(r.result.note); setSeason(r.season); }}>Sign</Button></Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      </Card>
    </Stack>
  );
}
