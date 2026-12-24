import { Alert, Badge, Button, Card, Group, Kbd, Progress, SegmentedControl, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { useSpace } from "./keys";
import { TIER_NAMES, checklistProgress, money, nextSeason, offseasonChecklist, ord, overall, releasePlayer, renewContract, renewalAsk, userTeam, wageBill, type OffseasonStep, type SeasonState, type Settings } from "@lets-fm/engine";
import { useState } from "react";
import { act } from "./act";
import { ExportButton } from "./SaveManager";
import { lastExport } from "./storage";

const STATUS: Record<OffseasonStep["status"], { color: string; label: string }> = {
  done: { color: "green", label: "Done" },
  todo: { color: "yellow", label: "To do" },
  warn: { color: "red", label: "Check" },
  info: { color: "gray", label: "Optional" },
};

/** What still needs a decision, worked out from the squad as it will be when the season starts. */
function Checklist({ steps, goTo }: { steps: OffseasonStep[]; goTo?: (tab: NonNullable<OffseasonStep["tab"]>) => void }) {
  const { done, total } = checklistProgress(steps);
  return (
    <Card withBorder padding="md" data-testid="offseason-checklist">
      <Group justify="space-between" mb={4}>
        <Title order={5}>Before the new season</Title>
        <Text size="sm" c="dimmed">{done} of {total} settled</Text>
      </Group>
      <Progress value={total ? (100 * done) / total : 100} color={done === total ? "green" : "yellow"} size="sm" mb="sm" />
      <Stack gap="xs">
        {steps.map((st) => (
          <Group key={st.id} wrap="nowrap" align="flex-start" gap="sm">
            <Badge variant="light" color={STATUS[st.status].color} miw={72}>{STATUS[st.status].label}</Badge>
            <div style={{ flex: 1 }}>
              <Text size="sm" fw={600}>{st.title}</Text>
              <Text size="sm" c="dimmed">{st.detail}</Text>
            </div>
            {st.tab && st.status !== "done" && goTo && <Button size="compact-xs" variant="default" onClick={() => goTo(st.tab!)}>Open {st.tab}</Button>}
          </Group>
        ))}
      </Stack>
    </Card>
  );
}

export function OffseasonView({ season, setSeason, settings, goTo }: { season: SeasonState; setSeason: (s: SeasonState) => void; settings: Settings; goTo?: (tab: "Club" | "Youth" | "Market") => void }) {
  const o = season.offseason!;
  const sum = o.summary;
  const me = userTeam(season);
  const [years, setYears] = useState("2");
  const [note, setNote] = useState("");
  const pending = o.expiring.filter((id) => !o.renewed.includes(id) && me.players.some((p) => p.id === id));
  const steps = offseasonChecklist(season);
  const open = steps.filter((x) => x.status === "todo" || x.status === "warn");
  // With open items the first press only asks. A second press starts the season, so Space cannot skip decisions by accident.
  const [armed, setArmed] = useState(false);
  const go = () => {
    if (open.length > 0 && !armed) { setArmed(true); return; }
    setSeason(nextSeason(season));
  };
  useSpace(go);
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <div>
            <Text size="xs" c="dimmed">Season {sum.year} complete</Text>
            <Title order={3}>{sum.position}{ord(sum.position)} in the {TIER_NAMES[sum.tier]} tier, {sum.points} points</Title>
          </div>
          {sum.outcome === "promoted" && <Badge size="lg" color="green">Promoted</Badge>}
          {sum.outcome === "relegated" && <Badge size="lg" color="red">Relegated</Badge>}
        </Group>
        <Group gap="xs" mt="sm">
          <Badge color={sum.met ? "green" : "red"} variant="light">Objective {sum.met ? "met" : "missed"}</Badge>
          <Text size="sm" c="dimmed">The board asked: {sum.objective}.</Text>
        </Group>
        <Text size="sm" mt="xs">Board confidence {Math.round(sum.confidenceBefore)} to {Math.round(sum.confidenceAfter)}. Season profit {money(sum.profit)}, including {money(sum.prize)} prize money.</Text>
      </Card>

      {(lastExport()?.year ?? 0) < season.year && (
        <Alert color="teal" title={`Season ${sum.year} is done`} data-testid="backup-nudge">
          <Text size="sm" mb="xs">A good moment for a backup. The file is yours: keep it, and you can reopen this career in any browser.</Text>
          <ExportButton season={season} settings={settings} label="Download a backup" variant="light" />
        </Alert>
      )}
      <Checklist steps={steps} goTo={goTo} />

      <Card withBorder padding="md">
        <Title order={5} mb="xs">Around the leagues</Title>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <div>
            <Text size="sm" fw={600}>Champions</Text>
            {sum.champions.map((c, i) => <Text key={i} size="sm" c="dimmed">{TIER_NAMES[i]}: {c}</Text>)}
          </div>
          <div>
            <Text size="sm" fw={600}>Promoted</Text>
            <Text size="sm" c="dimmed">{sum.promoted.join(", ")}</Text>
            <Text size="sm" fw={600} mt="xs">Relegated</Text>
            <Text size="sm" c="dimmed">{sum.relegated.join(", ")}</Text>
          </div>
        </SimpleGrid>
        {sum.retired.length > 0 && <Text size="sm" mt="sm"><Text span fw={600}>Retired from your squad:</Text> <Text span c="dimmed">{sum.retired.join(", ")}</Text></Text>}
      </Card>

      <Card withBorder padding="md">
        <Title order={5}>Contracts</Title>
        <Text size="sm" c="dimmed">These players are out of contract. Anyone you do not renew leaves when the new season starts. Wage bill {money(wageBill(me))} of {money(season.club.wageBudget)}.</Text>
        <SegmentedControl mt="sm" size="xs" value={years} onChange={setYears} data={[{ value: "1", label: "1 year" }, { value: "2", label: "2 years" }, { value: "3", label: "3 years" }, { value: "4", label: "4 years" }]} />
        {note && <Alert mt="sm" p="xs">{note}</Alert>}
        {o.expiring.length === 0 ? <Text size="sm" mt="sm">Nobody is out of contract.</Text> : (
          <div style={{ overflowX: "auto" }}>
            <Table fz="sm" verticalSpacing={4} mt="sm">
              <Table.Thead><Table.Tr><Table.Th>Player</Table.Th><Table.Th>Pos</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th ta="right">Ovr</Table.Th><Table.Th ta="right">Now</Table.Th><Table.Th ta="right">Asks</Table.Th><Table.Th /></Table.Tr></Table.Thead>
              <Table.Tbody>
                {o.expiring.map((id) => {
                  const p = me.players.find((x) => x.id === id);
                  if (!p) return <Table.Tr key={id}><Table.Td colSpan={7}><Text size="sm" c="dimmed">Left the club.</Text></Table.Td></Table.Tr>;
                  const ask = renewalAsk(season, p);
                  const done = o.renewed.includes(id);
                  return (
                    <Table.Tr key={id}>
                      <Table.Td>{p.name}</Table.Td><Table.Td c="dimmed">{p.pos}</Table.Td><Table.Td ta="right">{p.age}</Table.Td><Table.Td ta="right">{overall(p).toFixed(1)}</Table.Td>
                      <Table.Td ta="right">{money(p.contract?.wage ?? 0)}</Table.Td>
                      <Table.Td ta="right">{ask.accepts ? money(ask.wage) : <Text span size="xs" c="red.7">Refuses</Text>}</Table.Td>
                      <Table.Td ta="right">
                        {done ? <Badge color="green" variant="light">Renewed</Badge> : (
                          <Group gap={4} wrap="nowrap" justify="flex-end">
                            <Button size="compact-xs" onClick={() => { const r = act(season, (s) => renewContract(s, id, Number(years))); setNote(r.result.note); setSeason(r.season); }}>Renew</Button>
                            <Button size="compact-xs" variant="default" onClick={() => { const r = act(season, (s) => releasePlayer(s, id)); setNote(r.result); setSeason(r.season); }}>Let go</Button>
                          </Group>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </div>
        )}
        <Text size="xs" c="dimmed" mt="xs">A player who is unhappy, or who is too good for this tier, will refuse. The Youth tab has your academy and the Market tab has free agents. Do those before you start the season.</Text>
      </Card>

      {armed && open.length > 0 && (
        <Alert color="yellow" title={`${open.length} ${open.length === 1 ? "thing is" : "things are"} still open`}>
          {open.map((x) => x.title).join(", ")}. Press again to start the season anyway.
        </Alert>
      )}
      <Button size="md" color={armed && open.length > 0 ? "red" : undefined} onClick={go} rightSection={<Kbd visibleFrom="sm">Space</Kbd>}>
        {armed && open.length > 0 ? "Start anyway" : `Start season ${season.year + 1}`}{!armed && pending.length > 0 ? ` (${pending.length} unrenewed will leave)` : ""}
      </Button>
    </Stack>
  );
}
