import { Alert, Badge, Button, Card, Group, Progress, SimpleGrid, Stack, Switch, Table, Text, Title } from "@mantine/core";
import {
  FACILITY_LABEL, MAX_LEVEL, TIER_NAMES, askForBudget, attendance, leagueTable, money, ord, projectedIncome, setSacking, startUpgrade, ticketPrice, upgradeCost, userTeam, userTier, wageBill,
  type FacilityKey, type Ledger, type SeasonState,
} from "@lets-fm/engine";
import { useState } from "react";
import { act } from "./act";

const confColor = (c: number) => (c >= 70 ? "green" : c >= 45 ? "yellow" : c >= 25 ? "orange" : "red");
const confWord = (c: number) => (c >= 80 ? "Delighted" : c >= 65 ? "Happy" : c >= 45 ? "Satisfied" : c >= 30 ? "Worried" : c >= 15 ? "Angry" : "Furious");

const EFFECT: Record<FacilityKey, (lv: number, s: SeasonState) => string> = {
  training: (lv) => `Player development ${Math.round(12 * (lv - 1))}% faster than baseline.`,
  youth: (lv) => `New academy prospects have a higher ceiling (level ${lv} of ${MAX_LEVEL}).`,
  stadium: (_, s) => `Capacity about ${(attendanceCap(s)).toLocaleString("en-US")}. Fuller stands mean more gate money.`,
  medical: (lv) => `Injuries ${Math.round(6 * (lv - 1))}% less likely, and shorter.`,
};
const attendanceCap = (s: SeasonState) => Math.round(([3000, 5000, 8000, 13000, 20000][s.club.facilities.stadium - 1] ?? 3000) * ([3, 2, 1.4, 1][userTier(s)] ?? 1));

function LedgerTable({ l, title }: { l: Ledger; title: string }) {
  const income = l.tickets + l.tv + l.sponsors + l.prize + l.feesIn;
  const spend = l.wages + l.staff + l.upkeep + l.facilities + l.feesOut;
  const row = (name: string, v: number, neg = false) => (
    <Table.Tr key={name}><Table.Td>{name}</Table.Td><Table.Td ta="right" c={neg ? "red.7" : undefined}>{neg ? "-" : ""}{money(v)}</Table.Td></Table.Tr>
  );
  return (
    <div>
      <Text size="sm" fw={600} mb={4}>{title}</Text>
      <Table fz="sm" verticalSpacing={2}>
        <Table.Tbody>
          {row("Ticket sales", l.tickets)}
          {row("TV money", l.tv)}
          {row("Sponsors", l.sponsors)}
          {row("Prize money", l.prize)}
          {row("Players sold", l.feesIn)}
          {row("Player wages", l.wages, true)}
          {row("Staff", l.staff, true)}
          {row("Upkeep", l.upkeep, true)}
          {row("Building work", l.facilities, true)}
          {row("Transfer fees", l.feesOut, true)}
          <Table.Tr><Table.Td fw={700}>Net</Table.Td><Table.Td ta="right" fw={700} c={income - spend < 0 ? "red.7" : "green.8"}>{money(income - spend)}</Table.Td></Table.Tr>
        </Table.Tbody>
      </Table>
    </div>
  );
}

export function ClubView({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const [note, setNote] = useState("");
  const me = userTeam(season);
  const b = season.board;
  const bill = wageBill(me);
  const table = leagueTable(season);
  const pos = table.findIndex((r) => r.team.id === me.id) + 1;
  const used = Math.min(100, Math.round((100 * bill) / Math.max(1, season.club.wageBudget)));
  const legends = [...season.club.alumni, ...me.players.filter((p) => (p.apps ?? 0) > 0).map((p) => ({ name: p.name, pos: p.pos, apps: p.apps ?? 0, goals: p.goals ?? 0, firstYear: p.joinedYear ?? 1, lastYear: season.year, fromAcademy: !!p.fromAcademy }))]
    .sort((a, c) => c.apps - a.apps).slice(0, 8);
  function run(fn: (s: SeasonState) => { ok: boolean; note: string }) {
    const { season: next, result } = act(season, fn);
    setNote(result.note);
    setSeason(next);
  }
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <div>
            <Title order={5}>The board</Title>
            <Text size="sm" c="dimmed">Objective for season {season.year}: {season.objective.text}. You are {pos}{ord(pos)} in the {TIER_NAMES[userTier(season)]} tier.</Text>
          </div>
          <Badge size="lg" color={confColor(b.confidence)} variant="light">{confWord(b.confidence)}</Badge>
        </Group>
        <Progress value={b.confidence} color={confColor(b.confidence)} size="lg" mt="sm" />
        <Text size="xs" c="dimmed" mt={4}>
          Confidence {Math.round(b.confidence)} of 100. It moves with every result, with how the table compares to the objective, with the bank balance, and most of all with the season's verdict.
          {b.canSack ? " If it falls too low, you will be dismissed." : " Sacking is switched off."}
        </Text>
        <Switch mt="sm" label="The board can sack me" checked={b.canSack} onChange={(e) => setSeason(act(season, (s) => setSacking(s, e.currentTarget.checked)).season)} />
      </Card>

      <Card withBorder padding="md">
        <Title order={5} mb="xs">Money</Title>
        <SimpleGrid cols={{ base: 2, sm: 4 }} mb="sm">
          <div><Text size="xs" c="dimmed">Cash</Text><Text fw={700} c={season.club.cash < 0 ? "red.7" : undefined}>{money(season.club.cash)}</Text></div>
          <div><Text size="xs" c="dimmed">Wage bill</Text><Text fw={700}>{money(bill)}</Text></div>
          <div><Text size="xs" c="dimmed">Wage budget</Text><Text fw={700}>{money(season.club.wageBudget)}</Text></div>
          <div><Text size="xs" c="dimmed">Expected income</Text><Text fw={700}>{money(projectedIncome(season))}</Text></div>
        </SimpleGrid>
        <Progress value={used} color={used > 95 ? "red" : used > 80 ? "yellow" : "green"} />
        <Text size="xs" c="dimmed" mt={4}>{used}% of the wage budget used. Deals that break it are refused.</Text>
        <Group mt="sm">
          <Button size="xs" variant="default" disabled={season.club.budgetAsked || season.phase !== "season" && season.phase !== "offseason"} onClick={() => run(askForBudget)}>Ask for a 12% higher wage budget</Button>
          <Text size="xs" c="dimmed">{season.club.budgetAsked ? "Already asked this season." : "Needs board confidence of 55 and a club in the black."}</Text>
        </Group>
        {note && <Alert mt="sm" p="xs">{note}</Alert>}
        <SimpleGrid cols={{ base: 1, sm: 2 }} mt="md">
          <LedgerTable l={season.club.ledger} title={`Season ${season.year} so far`} />
          {season.club.lastLedger ? <LedgerTable l={season.club.lastLedger} title={`Season ${season.year - 1}`} /> : <Text size="sm" c="dimmed">Last season's books will appear here.</Text>}
        </SimpleGrid>
        <Text size="xs" c="dimmed" mt="sm">Matchday: about {attendance(season).toLocaleString("en-US")} fans at ${ticketPrice(season)} a ticket. Fan mood {Math.round(season.club.fans)} of 100 moves attendance and sponsors.</Text>
      </Card>

      <Card withBorder padding="md">
        <Title order={5} mb="xs">Facilities</Title>
        <Stack gap="sm">
          {(Object.keys(FACILITY_LABEL) as FacilityKey[]).map((f) => {
            const lv = season.club.facilities[f];
            const cost = upgradeCost(season, f);
            const building = season.club.upgrades.find((u) => u.facility === f);
            return (
              <Group key={f} justify="space-between" wrap="nowrap" align="flex-start">
                <div>
                  <Text fw={600} size="sm">{FACILITY_LABEL[f]} <Text span c="dimmed" size="xs">level {lv} of {MAX_LEVEL}</Text></Text>
                  <Text size="xs" c="dimmed">{EFFECT[f](lv, season)}</Text>
                </div>
                {building ? <Badge color="blue" variant="light">Opens next season</Badge> : cost === null ? <Badge color="green" variant="light">Top level</Badge> : (
                  <Button size="xs" variant="default" onClick={() => run((s) => startUpgrade(s, f))}>Upgrade {money(cost)}</Button>
                )}
              </Group>
            );
          })}
        </Stack>
        <Text size="xs" c="dimmed" mt="sm">Upgrades are paid up front and open next season. The board needs confidence of 45 to approve them.</Text>
      </Card>

      <Card withBorder padding="md">
        <Title order={5} mb="xs">Your seasons</Title>
        {season.history.length === 0 ? <Text size="sm" c="dimmed">Your first season is under way.</Text> : (
          <Table fz="sm" verticalSpacing={2}>
            <Table.Thead><Table.Tr><Table.Th>Year</Table.Th><Table.Th>Tier</Table.Th><Table.Th ta="right">Finish</Table.Th><Table.Th ta="right">Pts</Table.Th><Table.Th>Board</Table.Th><Table.Th>Result</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {[...season.history].reverse().map((h) => (
                <Table.Tr key={h.year}>
                  <Table.Td>{h.year}</Table.Td><Table.Td>{TIER_NAMES[h.tier]}</Table.Td><Table.Td ta="right">{h.position}{ord(h.position)}</Table.Td><Table.Td ta="right">{h.points}</Table.Td>
                  <Table.Td><Badge size="xs" color={h.met ? "green" : "red"} variant="light">{h.met ? "Met" : "Missed"}</Badge></Table.Td>
                  <Table.Td><Text size="sm" c={h.outcome === "promoted" ? "green.8" : h.outcome === "relegated" ? "red.7" : "dimmed"}>{h.outcome === "stayed" ? "" : h.outcome}</Text></Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      <Card withBorder padding="md">
        <Title order={5} mb="xs">Club appearances</Title>
        {legends.length === 0 ? <Text size="sm" c="dimmed">Nobody has played yet.</Text> : (
          <Table fz="sm" verticalSpacing={2}>
            <Table.Thead><Table.Tr><Table.Th>Player</Table.Th><Table.Th>Pos</Table.Th><Table.Th ta="right">Apps</Table.Th><Table.Th ta="right">Goals</Table.Th><Table.Th>Years</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {legends.map((a, i) => (
                <Table.Tr key={i}><Table.Td>{a.name}{a.fromAcademy && <Badge ml={6} size="xs" variant="light" color="teal">Academy</Badge>}</Table.Td><Table.Td c="dimmed">{a.pos}</Table.Td><Table.Td ta="right">{a.apps}</Table.Td><Table.Td ta="right">{a.goals}</Table.Td><Table.Td c="dimmed">{a.firstYear}-{a.lastYear}</Table.Td></Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>
    </Stack>
  );
}
