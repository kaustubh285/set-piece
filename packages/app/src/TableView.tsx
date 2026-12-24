import { Badge, Card, Stack, Table, Text, Title } from "@mantine/core";
import { WEEKS, leagueTable, teamById, userTeam, type SeasonState } from "@lets-fm/engine";

export function TableView({ season }: { season: SeasonState }) {
  const rows = leagueTable(season);
  const me = userTeam(season);
  const mine = season.results.filter((r) => r.home === me.id || r.away === me.id).slice(-6).reverse();
  const upcoming = season.fixtures.filter((f) => f.round >= season.week && (f.home === me.id || f.away === me.id)).slice(0, 5);
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Title order={5} mb="xs">League table, season {season.year}</Title>
        <div style={{ overflowX: "auto" }}>
          <Table fz="sm" verticalSpacing={3} highlightOnHover>
            <Table.Thead>
              <Table.Tr><Table.Th>#</Table.Th><Table.Th>Club</Table.Th><Table.Th ta="right">P</Table.Th><Table.Th ta="right">W</Table.Th><Table.Th ta="right">D</Table.Th><Table.Th ta="right">L</Table.Th><Table.Th ta="right">GD</Table.Th><Table.Th ta="right">Pts</Table.Th></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r, i) => (
                <Table.Tr key={r.team.id} bg={r.team.id === me.id ? "var(--mantine-color-blue-light)" : undefined}>
                  <Table.Td>{i + 1}</Table.Td>
                  <Table.Td fw={r.team.id === me.id ? 700 : 400}>{r.team.name}</Table.Td>
                  <Table.Td ta="right">{r.played}</Table.Td>
                  <Table.Td ta="right">{r.won}</Table.Td>
                  <Table.Td ta="right">{r.drawn}</Table.Td>
                  <Table.Td ta="right">{r.lost}</Table.Td>
                  <Table.Td ta="right">{r.gf - r.ga}</Table.Td>
                  <Table.Td ta="right" fw={700}>{r.points}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
        <Text size="xs" c="dimmed" mt="xs">{WEEKS} matches each. Board objective: {season.objective.text}.</Text>
      </Card>
      <Card withBorder padding="md">
        <Title order={5} mb="xs">Your results</Title>
        {mine.length === 0 && <Text size="sm" c="dimmed">Nothing played yet.</Text>}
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
