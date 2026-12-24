import { Badge, Button, Card, Checkbox, Drawer, Group, Progress, SegmentedControl, Select, Stack, Table, Text, Title } from "@mantine/core";
import { FORMATIONS, effective, money, overall, setFormation, toggleStarter, userTeam, validLineup, type Attrs, type Formation, type Player, type Pos, type SeasonState } from "@lets-fm/engine";
import { useMemo, useState } from "react";

const POS_ORDER: Record<Pos, number> = { GK: 0, DF: 1, MF: 2, FW: 3 };
const condColor = (c: number) => (c >= 80 ? "green" : c >= 60 ? "yellow" : "red");
const ATTRS: (keyof Attrs)[] = ["passing", "dribbling", "finishing", "tackling", "positioning", "pace", "vision", "composure", "stamina", "reflexes"];
const label = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);

type SortKey = "pos" | "ovr" | "age" | "cond" | "form" | "wage";
const SORT_LABEL: Record<SortKey, string> = { pos: "Position", ovr: "Overall", age: "Age", cond: "Condition", form: "Form", wage: "Wage" };
const SORTS: Record<SortKey, (s: SeasonState) => (a: Player, b: Player) => number> = {
  pos: () => (a, b) => POS_ORDER[a.pos] - POS_ORDER[b.pos] || overall(b) - overall(a),
  ovr: () => (a, b) => overall(b) - overall(a),
  age: () => (a, b) => (a.age ?? 0) - (b.age ?? 0),
  cond: () => (a, b) => (a.condition ?? 100) - (b.condition ?? 100),
  form: () => (a, b) => (b.form ?? 6) - (a.form ?? 6),
  wage: () => (a, b) => (b.contract?.wage ?? 0) - (a.contract?.wage ?? 0),
};

function Profile({ season, player, onClose }: { season: SeasonState; player: Player | null; onClose: () => void }) {
  if (!player) return <Drawer opened={false} onClose={onClose} />;
  const eff = effective(player);
  const cond = Math.round(player.condition ?? 100);
  const log = season.devLog.filter((d) => d.playerId === player.id).slice(-10).reverse();
  return (
    <Drawer opened onClose={onClose} position="right" size="md" title={<Text fw={700}>{player.name}</Text>}>
      <Stack gap="md">
        <Group gap="xs">
          <Badge>{player.pos}</Badge>
          <Badge variant="light">Age {player.age}</Badge>
          <Badge variant="light" color="gray">Overall {overall(player).toFixed(1)}</Badge>
          <Badge variant="light" color="teal">Potential about {player.potential}</Badge>
          {(player.injuredWeeks ?? 0) > 0 && <Badge color="red">Injured, {player.injuredWeeks} wk</Badge>}
          {player.fromAcademy && <Badge variant="light" color="teal">Academy graduate</Badge>}
        </Group>
        <Text size="sm">
          {player.contract ? `${money(player.contract.wage)} a year, contract to ${player.contract.expires}. ` : ""}
          {player.apps ?? 0} appearances, {player.goals ?? 0} goals for the club.
        </Text>
        {(player.hist?.length ?? 0) > 0 && <Text size="xs" c="dimmed">Overall by season: {player.hist!.map((h) => `Y${h.year} ${h.ovr.toFixed(1)}`).join(", ")}</Text>}
        <Group grow>
          <Stack gap={2}><Text size="xs" c="dimmed">Condition {cond}%</Text><Progress value={cond} color={condColor(cond)} /></Stack>
          <Stack gap={2}><Text size="xs" c="dimmed">Morale {Math.round(player.morale ?? 50)}</Text><Progress value={player.morale ?? 50} color="blue" /></Stack>
          <Stack gap={2}><Text size="xs" c="dimmed">Form {(player.form ?? 6).toFixed(1)}</Text><Progress value={((player.form ?? 6) - 3) * (100 / 7)} color="grape" /></Stack>
        </Group>
        <Text size="xs" c="dimmed">
          Condition and morale change what they bring today: all attributes scale with condition, and morale moves composure. Today's value is in brackets.
        </Text>
        <Stack gap={6}>
          {ATTRS.filter((k) => player.pos === "GK" || k !== "reflexes").map((k) => (
            <Group key={k} gap="sm" wrap="nowrap">
              <Text size="sm" w={96}>{label(k)}</Text>
              <Progress value={(player.attrs[k] / 20) * 100} style={{ flex: 1 }} />
              <Text size="sm" w={72} ta="right">{player.attrs[k]} <Text span c="dimmed" size="xs">({eff[k].toFixed(1)})</Text></Text>
            </Group>
          ))}
        </Stack>
        <div>
          <Title order={6} mb={4}>Development log</Title>
          {log.length === 0 && <Text size="sm" c="dimmed">No changes yet.</Text>}
          {log.map((d, i) => <Text key={i} size="sm">Wk {d.week + 1}: {d.text}</Text>)}
        </div>
      </Stack>
    </Drawer>
  );
}

export function SquadView({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const team = userTeam(season);
  const lineup = validLineup(season);
  const xi = new Set(lineup);
  const formation = team.formation ?? "4-4-2";
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sort, setSort] = useState<SortKey>("pos");
  const [posFilter, setPosFilter] = useState<string>("all");
  const all = useMemo(() => [...team.players].sort(SORTS[sort](season)), [team.players, sort, season]);
  const players = posFilter === "all" ? all : all.filter((p) => p.pos === posFilter);
  const need = { GK: 1, ...FORMATIONS[formation] } as Record<Pos, number>;
  const count = (pos: Pos) => players.filter((p) => xi.has(p.id) && p.pos === pos).length;

  function toggle(p: Player) {
    const r = toggleStarter(season, p.id);
    setNote(r.note);
    if (r.season !== season) setSeason(r.season);
  }

  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Group justify="space-between" wrap="wrap">
          <SegmentedControl value={formation} onChange={(v) => setSeason(setFormation(season, v as Formation))} data={Object.keys(FORMATIONS)} />
          <Button size="xs" variant="default" onClick={() => setSeason(setFormation(season, formation))}>Auto pick XI</Button>
        </Group>
        <Group gap="xs" mt="xs">
          {(["GK", "DF", "MF", "FW"] as Pos[]).map((pos) => (
            <Badge key={pos} variant="light" color={count(pos) === need[pos] ? "green" : "yellow"}>{pos} {count(pos)}/{need[pos]}</Badge>
          ))}
        </Group>
        {note && <Text size="xs" c="dimmed" mt={4}>{note}</Text>}
      </Card>
      <Group justify="space-between" wrap="wrap" gap="xs">
        <SegmentedControl size="xs" value={posFilter} onChange={setPosFilter} data={[{ value: "all", label: `All ${team.players.length}` }, ...(["GK", "DF", "MF", "FW"] as Pos[]).map((p) => ({ value: p, label: `${p} ${team.players.filter((x) => x.pos === p).length}` }))]} />
        <Group gap={6}>
          <Text size="xs" c="dimmed">Sort by</Text>
          <Select size="xs" w={120} allowDeselect={false} value={sort} onChange={(v) => v && setSort(v as SortKey)} data={Object.entries(SORT_LABEL).map(([value, label]) => ({ value, label }))} />
        </Group>
      </Group>
      <Card withBorder padding={0}>
        <div style={{ overflowX: "auto" }}>
          <Table fz="sm" verticalSpacing={4} highlightOnHover>
            <Table.Thead>
              <Table.Tr><Table.Th>XI</Table.Th><Table.Th>Player</Table.Th><Table.Th>Pos</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th ta="right">Ovr</Table.Th><Table.Th>Condition</Table.Th><Table.Th ta="right">Form</Table.Th><Table.Th ta="right">Wage</Table.Th><Table.Th>Status</Table.Th></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {players.map((p) => {
                const cond = Math.round(p.condition ?? 100);
                const hurt = (p.injuredWeeks ?? 0) > 0;
                return (
                  <Table.Tr key={p.id}>
                    <Table.Td><Checkbox checked={xi.has(p.id)} disabled={hurt} onChange={() => toggle(p)} aria-label={`Start ${p.name}`} /></Table.Td>
                    <Table.Td><Text size="sm" fw={xi.has(p.id) ? 700 : 400} style={{ cursor: "pointer" }} onClick={() => setOpen(p.id)}>{p.name}</Text></Table.Td>
                    <Table.Td c="dimmed">{p.pos}</Table.Td>
                    <Table.Td ta="right">{p.age}</Table.Td>
                    <Table.Td ta="right">{overall(p).toFixed(1)}</Table.Td>
                    <Table.Td miw={90}><Progress value={cond} color={condColor(cond)} size="md" /></Table.Td>
                    <Table.Td ta="right">{(p.form ?? 6).toFixed(1)}</Table.Td>
                    <Table.Td ta="right" c={(p.contract?.expires ?? 99) <= season.year ? "orange.8" : "dimmed"}>{p.contract ? money(p.contract.wage) : ""}</Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        {hurt ? <Badge size="xs" color="red">Out {p.injuredWeeks}wk</Badge> : cond < 60 ? <Badge size="xs" color="yellow">Tired</Badge> : null}
                        {(p.contract?.expires ?? 99) <= season.year ? <Badge size="xs" variant="light" color="orange">Contract ends</Badge> : null}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </div>
      </Card>
      <Text size="xs" c="dimmed">Tap a name for the full profile. Tired starters play worse and get hurt more, so rotate. The assistant's Quick week picks by fitness.</Text>
      <Profile season={season} player={players.find((p) => p.id === open) ?? null} onClose={() => setOpen(null)} />
    </Stack>
  );
}
