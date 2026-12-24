import { Badge, Card, SegmentedControl, Stack, Table, Text, Title } from "@mantine/core";
import { MOVES, TIERS, TIER_NAMES, WEEKS, leagueTable, teamById, userTeam, userTier, type SeasonState } from "@lets-fm/engine";
import { useState } from "react";
import { FormGuide } from "./FormGuide";
import { formOf } from "./form";

export function TableView({ season }: { season: SeasonState }) {
  const mineTier = userTier(season);
  const [tier, setTier] = useState(String(mineTier));
  const t = Number(tier);
  const rows = leagueTable(season, t);
  const me = userTeam(season);
  const mine = season.results.filter((r) => r.home === me.id || r.away === me.id).slice(-6).reverse();
  const upcoming = season.phase !== "season" ? [] : season.fixtures.filter((f) => f.round >= season.week && (f.home === me.id || f.away === me.id)).slice(0, 5);
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Title order={5} mb="xs">{TIER_NAMES[t]} tier, season {season.year}</Title>
        <SegmentedControl size="xs" mb="sm" value={tier} onChange={setTier} data={Array.from({ length: TIERS }, (_, i) => ({ value: String(i), label: i === mineTier ? `${TIER_NAMES[i]} (you)` : TIER_NAMES[i]! }))} />
        <div style={{ overflowX: "auto" }}>
          <Table fz="sm" verticalSpacing={3} highlightOnHover>
            <Table.Thead>
              <Table.Tr><Table.Th>#</Table.Th><Table.Th>Club</Table.Th><Table.Th ta="right">P</Table.Th><Table.Th ta="right">W</Table.Th><Table.Th ta="right">D</Table.Th><Table.Th ta="right">L</Table.Th><Table.Th ta="right" visibleFrom="sm">GF</Table.Th><Table.Th ta="right" visibleFrom="sm">GA</Table.Th><Table.Th ta="right">GD</Table.Th><Table.Th ta="right">Pts</Table.Th><Table.Th visibleFrom="sm">Form</Table.Th></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r, i) => (
                <Table.Tr key={r.team.id} bg={r.team.id === me.id ? "var(--mantine-color-blue-light)" : undefined}>
                  <Table.Td style={{ borderLeft: `3px solid ${t > 0 && i < MOVES ? "var(--mantine-color-green-6)" : t < TIERS - 1 && i >= rows.length - MOVES ? "var(--mantine-color-red-6)" : "transparent"}` }}>{i + 1}</Table.Td>
                  <Table.Td fw={r.team.id === me.id ? 700 : 400}>{r.team.name}{r.team.id === me.id ? <Badge size="xs" ml={6} variant="light">You</Badge> : null}</Table.Td>
                  <Table.Td ta="right">{r.played}</Table.Td>
                  <Table.Td ta="right">{r.won}</Table.Td>
                  <Table.Td ta="right">{r.drawn}</Table.Td>
                  <Table.Td ta="right">{r.lost}</Table.Td>
                  <Table.Td ta="right" visibleFrom="sm">{r.gf}</Table.Td>
                  <Table.Td ta="right" visibleFrom="sm">{r.ga}</Table.Td>
                  <Table.Td ta="right">{r.gf - r.ga > 0 ? "+" : ""}{r.gf - r.ga}</Table.Td>
                  <Table.Td ta="right" fw={700}>{r.points}</Table.Td>
                  <Table.Td visibleFrom="sm"><FormGuide marks={formOf(season, r.team.id)} /></Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
        <Text size="xs" c="dimmed" mt="xs">{WEEKS} matches each.{t > 0 ? ` Green: top ${MOVES} are promoted.` : ""}{t < TIERS - 1 ? ` Red: bottom ${MOVES} are relegated.` : ""} Board objective: {season.objective.text}.</Text>
      </Card>
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Your results</Title>
        {mine.length === 0 && <Text size="sm" c="dimmed">Nothing played yet. Your results will list here, newest first.</Text>}
        <Stack gap={4}>
          {mine.map((r, i) => {
            const home = r.home === me.id;
            const gf = home ? r.homeGoals : r.awayGoals;
            const ga = home ? r.awayGoals : r.homeGoals;
            return (
              <Text key={i} size="sm">
                <Badge size="xs" mr="xs" color={gf > ga ? "green" : gf < ga ? "red" : "gray"}>{gf > ga ? "W" : gf < ga ? "L" : "D"}</Badge>
                {teamById(season, r.home).name} {r.homeGoals}-{r.awayGoals} {teamById(season, r.away).name}
              </Text>
            );
          })}
        </Stack>
      </Card>
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Upcoming</Title>
        {upcoming.length === 0 && <Text size="sm" c="dimmed">Season complete.</Text>}
        <Stack gap={4}>
          {upcoming.map((f, i) => (
            <Text key={i} size="sm" c="dimmed">Wk {f.round + 1}: {teamById(season, f.home).name} v {teamById(season, f.away).name}</Text>
          ))}
        </Stack>
      </Card>
    </Stack>
  );
}
