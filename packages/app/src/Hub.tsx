import { AppShell, Badge, Button, Card, Group, Kbd, NavLink, Stack, Text, Title } from "@mantine/core";
import { useHotkeys, useMediaQuery } from "@mantine/hooks";
import { WEEKS, leagueTable, nextSeason, quickWeek, teamById, userFixture, userTeam, type SeasonState, type Settings } from "@lets-fm/engine";
import { useState } from "react";
import { SettingsView, TacticsView, TrainingView } from "./ManageViews";
import { SquadView } from "./SquadView";
import { TableView } from "./TableView";

const TABS = ["Inbox", "Squad", "Tactics", "Training", "Table", "Settings"] as const;
type Tab = (typeof TABS)[number];

const kindColor = { result: "blue", injury: "red", development: "green", board: "yellow", season: "grape" } as const;

function Inbox({ season, setSeason, onPlay }: { season: SeasonState; setSeason: (s: SeasonState) => void; onPlay: () => void }) {
  const fixture = userFixture(season);
  const me = userTeam(season);
  const over = season.week >= WEEKS;
  const opp = fixture ? teamById(season, fixture.home === me.id ? fixture.away : fixture.home) : null;
  const table = leagueTable(season);
  const pos = table.findIndex((r) => r.team.id === me.id) + 1;
  const injured = me.players.filter((p) => (p.injuredWeeks ?? 0) > 0);
  const news = [...season.news].reverse().slice(0, 25);
  useHotkeys([
    ["p", () => { if (!over && opp) onPlay(); }],
    ["q", () => { if (!over && opp) setSeason(quickWeek(season)); }],
    ["n", () => { if (over) setSeason(nextSeason(season)); }],
  ]);
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Stack gap={2}>
            <Text size="xs" c="dimmed">Season {season.year}{over ? "" : `, week ${season.week + 1} of ${WEEKS}`}</Text>
            <Title order={3}>{me.name}</Title>
            <Text size="sm" c="dimmed">{over ? "Season complete" : `${pos}${pos % 10 === 1 && pos !== 11 ? "st" : pos % 10 === 2 && pos !== 12 ? "nd" : pos % 10 === 3 && pos !== 13 ? "rd" : "th"} in the table`} · Board: {season.objective.text}</Text>
          </Stack>
          {injured.length > 0 && <Badge color="red" variant="light">{injured.length} injured</Badge>}
        </Group>
      </Card>

      {!over && opp && fixture && (
        <Card withBorder padding="md">
          <Text size="xs" c="dimmed">Next match, {fixture.home === me.id ? "home" : "away"}</Text>
          <Title order={4} mb="sm">{fixture.home === me.id ? `${me.name} v ${opp.name}` : `${opp.name} v ${me.name}`}</Title>
          <Group grow>
            <Button size="md" onClick={onPlay} rightSection={<Kbd visibleFrom="sm">P</Kbd>}>Play the match</Button>
            <Button size="md" variant="default" onClick={() => setSeason(quickWeek(season))} rightSection={<Kbd visibleFrom="sm">Q</Kbd>}>Quick week</Button>
          </Group>
          <Text size="xs" c="dimmed" mt="xs">Quick week lets your assistant pick the XI and the engine play your match, with no key moments.</Text>
        </Card>
      )}
      {over && (
        <Card withBorder padding="md">
          <Text mb="sm">{season.news.filter((n) => n.kind === "season").slice(-1)[0]?.text}</Text>
          <Button size="md" onClick={() => setSeason(nextSeason(season))} rightSection={<Kbd visibleFrom="sm">N</Kbd>}>Start season {season.year + 1}</Button>
        </Card>
      )}

      <Card withBorder padding="md">
        <Title order={5} mb="xs">News</Title>
        <Stack gap="xs">
          {news.map((n, i) => (
            <Group key={i} gap="sm" wrap="nowrap" align="flex-start">
              <Badge variant="light" color={kindColor[n.kind]} miw={64}>{n.kind === "season" ? "Season" : `Wk ${n.week + 1}`}</Badge>
              <Text size="sm">{n.text}</Text>
            </Group>
          ))}
        </Stack>
      </Card>
    </Stack>
  );
}

export function Hub({ season, setSeason, settings, setSettings, onPlay, onNewCareer }: { season: SeasonState; setSeason: (s: SeasonState) => void; settings: Settings; setSettings: (s: Settings) => void; onPlay: () => void; onNewCareer: () => void }) {
  const [tab, setTab] = useState<Tab>("Inbox");
  const isMobile = useMediaQuery("(max-width: 48em)");
  useHotkeys(TABS.map((t, i) => [String(i + 1), () => setTab(t)] as [string, () => void]));
  const content = (
    <>
      {tab === "Inbox" && <Inbox season={season} setSeason={setSeason} onPlay={onPlay} />}
      {tab === "Squad" && <SquadView season={season} setSeason={setSeason} />}
      {tab === "Tactics" && <TacticsView season={season} setSeason={setSeason} />}
      {tab === "Training" && <TrainingView season={season} setSeason={setSeason} />}
      {tab === "Table" && <TableView season={season} />}
      {tab === "Settings" && <SettingsView season={season} settings={settings} setSettings={setSettings} onNewCareer={onNewCareer} />}
    </>
  );
  return (
    <AppShell navbar={{ width: 200, breakpoint: "sm", collapsed: { mobile: true } }} footer={{ height: 56 }} padding="md">
      <AppShell.Navbar p="sm">
        <Title order={4} mb="md">Let's FM</Title>
        {TABS.map((t, i) => <NavLink key={t} label={t} active={tab === t} onClick={() => setTab(t)} rightSection={<Kbd size="xs">{i + 1}</Kbd>} />)}
      </AppShell.Navbar>
      <AppShell.Main pb={isMobile ? 72 : undefined} maw={900}>{content}</AppShell.Main>
      {isMobile && (
        <AppShell.Footer>
          <Group grow gap={0} h="100%" wrap="nowrap">
            {TABS.map((t) => (
              <Button key={t} variant={tab === t ? "light" : "subtle"} radius={0} h="100%" px={2} size="compact-xs" onClick={() => setTab(t)}>{t}</Button>
            ))}
          </Group>
        </AppShell.Footer>
      )}
    </AppShell>
  );
}
