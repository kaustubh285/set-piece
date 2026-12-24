import { Alert, Badge, Button, Card, Drawer, Group, Progress, SegmentedControl, Stack, Table, Text, Title } from "@mantine/core";
import { MAX_SUBS, benchOf, clock, legsOf, overall, subProblem, swapped, teamRatings, type MatchPlan, type Side, type Sub, type TacticChange, type Tactics, type Team } from "@lets-fm/engine";
import { useMemo, useState } from "react";

const MENTALITY: Record<string, string> = { "-1": "Defensive", "0": "Balanced", "1": "Attacking" };
const PRESS: Record<string, string> = { "0": "Low", "1": "Medium", "2": "High" };

/** The XI as it stands now: the starters with every substitution made so far applied, and when each player came on. */
export function currentXi(team: Team, subs: Sub[], side: Side) {
  let xi = team.players.slice(0, 11);
  const entered = new Map<string, number>();
  for (const s of subs.filter((x) => x.side === side)) {
    const incoming = team.players.find((p) => p.id === s.in);
    if (incoming) {
      xi = swapped(xi, s.out, incoming);
      entered.set(incoming.id, s.minute);
    }
  }
  return { xi, entered };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const sign = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

export function SubPanel({ opened, onClose, plan, userSide, minute, subs, changes, tactics, onSub, onTactics }: {
  opened: boolean;
  onClose: () => void;
  plan: MatchPlan;
  userSide: Side;
  minute: number;
  subs: Sub[];
  changes: TacticChange[];
  tactics: Tactics;
  onSub: (out: string, inn: string) => void;
  onTactics: (t: Tactics) => void;
}) {
  const team = userSide === "home" ? plan.home : plan.away;
  const { xi, entered } = useMemo(() => currentXi(team, subs, userSide), [team, subs, userSide]);
  const bench = useMemo(() => benchOf(team).filter((p) => !xi.some((x) => x.id === p.id)), [team, xi]);
  const mine = subs.filter((s) => s.side === userSide);
  const left = MAX_SUBS - mine.length;
  const [out, setOut] = useState<string | null>(null);
  const [inn, setInn] = useState<string | null>(null);
  const [mentality, setMentality] = useState(String(tactics.mentality));
  const [press, setPress] = useState(String(tactics.press));
  const pressTerm = 2.5 * (tactics.press - 1);
  const legs = (p: (typeof xi)[number]) => legsOf(p, Math.max(0, minute - (entered.get(p.id) ?? 0)), pressTerm);

  const o = xi.find((p) => p.id === out);
  const i = bench.find((p) => p.id === inn);
  const problem = out && inn ? subProblem(xi, bench, mine.length, out, inn) : null;
  // What the swap does to the team's own ratings, using the engine's own formula.
  const effect = useMemo(() => {
    if (!o || !i || problem) return null;
    const rest = team.players.filter((p) => !xi.some((x) => x.id === p.id));
    const before = teamRatings({ ...team, tactics, players: [...xi, ...rest] });
    const after = teamRatings({ ...team, tactics, players: [...swapped(xi, o.id, i), ...rest] });
    return { attack: mean(after.attack.slice(1)) - mean(before.attack.slice(1)), defense: mean(after.defense.slice(0, 3)) - mean(before.defense.slice(0, 3)) };
  }, [o, i, problem, team, xi, tactics]);
  const tacticsChanged = Number(mentality) !== tactics.mentality || Number(press) !== tactics.press;

  return (
    <Drawer opened={opened} onClose={onClose} position="right" size="lg" title={<Text fw={700}>Changes at {clock(minute)}</Text>}>
      <Stack gap="md">
        <Group justify="space-between">
          <Title order={5}>Substitutions</Title>
          <Badge variant="light" color={left > 0 ? "teal" : "gray"}>{left} of {MAX_SUBS} left</Badge>
        </Group>
        <Text size="sm" c="dimmed">Pick who comes off, then who goes on. A keeper can only be replaced by a keeper. A player who comes off cannot return.</Text>

        <Card withBorder padding={0}>
          <Table fz="sm" verticalSpacing={3} highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Off</Table.Th><Table.Th>Pos</Table.Th><Table.Th ta="right">Ovr</Table.Th><Table.Th>Legs now</Table.Th><Table.Th ta="right">Cond</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {xi.map((p) => {
                const l = legs(p);
                const lc = Math.round(((l - 0.88) / 0.12) * 100);
                return (
                  <Table.Tr key={p.id} bg={out === p.id ? "var(--mantine-color-red-light)" : undefined} style={{ cursor: left > 0 ? "pointer" : "default" }} onClick={() => left > 0 && setOut(out === p.id ? null : p.id)}>
                    <Table.Td fw={out === p.id ? 700 : 400}>{p.name}{entered.has(p.id) ? <Badge size="xs" ml={6} variant="light" color="teal">on {clock(entered.get(p.id)!)}</Badge> : null}</Table.Td>
                    <Table.Td c="dimmed">{p.pos}</Table.Td>
                    <Table.Td ta="right">{overall(p).toFixed(1)}</Table.Td>
                    <Table.Td miw={90}><Progress value={Math.max(0, Math.min(100, lc))} size="md" color={lc >= 70 ? "green" : lc >= 40 ? "yellow" : "red"} /></Table.Td>
                    <Table.Td ta="right" c={(p.condition ?? 100) < 70 ? "orange.8" : "dimmed"}>{Math.round(p.condition ?? 100)}%</Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Card>

        <Card withBorder padding={0}>
          <Table fz="sm" verticalSpacing={3} highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>On (bench)</Table.Th><Table.Th>Pos</Table.Th><Table.Th ta="right">Ovr</Table.Th><Table.Th>Legs now</Table.Th><Table.Th ta="right">Cond</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {bench.length === 0 && <Table.Tr><Table.Td colSpan={5}><Text size="sm" c="dimmed">The bench is empty.</Text></Table.Td></Table.Tr>}
              {bench.map((p) => (
                <Table.Tr key={p.id} bg={inn === p.id ? "var(--mantine-color-green-light)" : undefined} style={{ cursor: left > 0 ? "pointer" : "default" }} onClick={() => left > 0 && setInn(inn === p.id ? null : p.id)}>
                  <Table.Td fw={inn === p.id ? 700 : 400}>{p.name}</Table.Td>
                  <Table.Td c="dimmed">{p.pos}</Table.Td>
                  <Table.Td ta="right">{overall(p).toFixed(1)}</Table.Td>
                  <Table.Td miw={90}><Progress value={100} size="md" color="green" /></Table.Td>
                  <Table.Td ta="right" c="dimmed">{Math.round(p.condition ?? 100)}%</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>

        {o && i && (
          <Alert color={problem ? "red" : "blue"} p="xs">
            {problem ?? (
              <>
                {i.name} ({i.pos}, {overall(i).toFixed(1)}, fresh) for {o.name} ({o.pos}, {overall(o).toFixed(1)}, legs {pct(legs(o))} of full).
                {effect && <> Effect on your ratings: attack {sign(effect.attack)}, defense {sign(effect.defense)}. These are small. A match is decided by a few chances, so no single change swings it.</>}
              </>
            )}
          </Alert>
        )}
        <Button disabled={!out || !inn || !!problem || left <= 0} onClick={() => { onSub(out!, inn!); setOut(null); setInn(null); }}>Make the substitution</Button>

        {mine.length > 0 && (
          <Stack gap={2}>
            <Text size="xs" c="dimmed">Made so far</Text>
            {mine.map((s, k) => <Text key={k} size="sm">{clock(s.minute)} {team.players.find((p) => p.id === s.in)?.name} for {team.players.find((p) => p.id === s.out)?.name}</Text>)}
          </Stack>
        )}

        <Title order={5} mt="xs">Tactics</Title>
        <Text size="sm" c="dimmed">Applies from now on. Pressing costs legs only while it is on.</Text>
        <SegmentedControl fullWidth value={mentality} onChange={setMentality} data={Object.entries(MENTALITY).map(([value, label]) => ({ value, label }))} />
        <SegmentedControl fullWidth value={press} onChange={setPress} data={Object.entries(PRESS).map(([value, label]) => ({ value, label: `${label} press` }))} />
        <Button variant="default" disabled={!tacticsChanged} onClick={() => onTactics({ mentality: Number(mentality) as Tactics["mentality"], press: Number(press) as Tactics["press"] })}>Change tactics</Button>
        {changes.filter((c) => c.side === userSide).map((c, k) => (
          <Text key={k} size="xs" c="dimmed">{clock(c.minute)}: {MENTALITY[String(c.tactics.mentality)]}, {PRESS[String(c.tactics.press)]!.toLowerCase()} press</Text>
        ))}
      </Stack>
    </Drawer>
  );
}
