import { Alert, AppShell, Badge, Button, Card, Chip, Group, Kbd, Modal, NavLink, Stack, Table, Text, Title, Tooltip } from "@mantine/core";
import { useHotkeys, useMediaQuery } from "@mantine/hooks";
import { TIER_NAMES, WEEKS, leagueTable, money, ord, quickWeek, teamById, userFixture, userTeam, userTier, type SeasonState, type Settings } from "@lets-fm/engine";
import { useState } from "react";
import { FormGuide } from "./FormGuide";
import { formOf, xiStrength } from "./form";
import { ClubView } from "./ClubView";
import { useSpace } from "./keys";
import { SettingsView, TacticsView, TrainingView } from "./ManageViews";
import { MarketView } from "./MarketView";
import { OffseasonView } from "./OffseasonView";
import { YouthView } from "./YouthView";
import { SquadView } from "./SquadView";
import { TableView } from "./TableView";
import type { SaveStatus } from "./storage";

const TABS = ["Inbox", "Squad", "Tactics", "Training", "Table", "Club", "Youth", "Market", "Settings"] as const;
type Tab = (typeof TABS)[number];

const NEWS_FILTERS = [
  { value: "all", label: "All" },
  { value: "result", label: "Results" },
  { value: "injury", label: "Injuries" },
  { value: "money", label: "Money" },
  { value: "board", label: "Board" },
  { value: "youth", label: "Youth" },
] as const;

/** Always visible: where you stand and the one action that moves the game on. */
function StatusBar({ season, onPlay, goTo }: { season: SeasonState; onPlay: () => void; goTo: (t: Tab) => void }) {
  const me = userTeam(season);
  const over = season.phase === "offseason";
  const pos = leagueTable(season).findIndex((r) => r.team.id === me.id) + 1;
  const fixture = userFixture(season);
  const opp = fixture ? teamById(season, fixture.home === me.id ? fixture.away : fixture.home) : null;
  const broke = season.club.cash < 0;
  return (
    <Card withBorder padding="xs" mb="md" data-testid="status-bar">
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap="xs" wrap="wrap">
          <Text fw={700} size="sm">{me.name}</Text>
          <Badge variant="light" size="sm">{over ? "Off-season" : `Week ${season.week + 1} of ${WEEKS}`}</Badge>
          {!over && <Badge variant="light" color="gray" size="sm">{pos}{ord(pos)} in {TIER_NAMES[userTier(season)]}</Badge>}
          <Badge variant="light" size="sm" color={broke ? "red" : "teal"} style={{ cursor: "pointer" }} onClick={() => goTo("Club")}>Cash {money(season.club.cash)}</Badge>
        </Group>
        {!over && opp && <Button size="compact-sm" onClick={onPlay} rightSection={<Kbd size="xs" visibleFrom="sm">Space</Kbd>}>Play v {opp.name}</Button>}
        {over && <Button size="compact-sm" variant="light" onClick={() => goTo("Inbox")}>Off-season tasks</Button>}
      </Group>
    </Card>
  );
}

function Shortcuts({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const rows: [string, string][] = [
    ["Space", "The main action: play the match, continue, or skip ahead"],
    ["P", "Play the match (inbox)"],
    ["Q", "Quick week: the engine plays the match"],
    ["1 to 9", "Jump to a tab. In a key moment they pick an option instead"],
    ["1 to 3", "Match speed, between key moments"],
    ["S", "In a match: open substitutions and tactics (pauses the match)"],
    ["S, T, C", "In that panel: substitutions tab, tactics tab, confirm"],
    ["?", "Show this list"],
  ];
  return (
    <Modal opened={opened} onClose={onClose} title="Keyboard shortcuts" size="md">
      <Table fz="sm" verticalSpacing={6}>
        <Table.Tbody>
          {rows.map(([k, d]) => <Table.Tr key={k}><Table.Td w={90}><Kbd>{k}</Kbd></Table.Td><Table.Td>{d}</Table.Td></Table.Tr>)}
        </Table.Tbody>
      </Table>
    </Modal>
  );
}

const kindColor = { result: "blue", injury: "red", development: "green", board: "yellow", season: "grape", money: "orange", youth: "teal" } as const;

function Inbox({ season, setSeason, settings, onPlay, goTo }: { season: SeasonState; setSeason: (s: SeasonState) => void; settings: Settings; onPlay: () => void; goTo: (t: Tab) => void }) {
  const fixture = userFixture(season);
  const me = userTeam(season);
  const over = season.phase === "offseason";
  const opp = fixture ? teamById(season, fixture.home === me.id ? fixture.away : fixture.home) : null;
  const table = leagueTable(season);
  const pos = table.findIndex((r) => r.team.id === me.id) + 1;
  const injured = me.players.filter((p) => (p.injuredWeeks ?? 0) > 0);
  const [filter, setFilter] = useState<string>("all");
  const news = [...season.news].reverse().filter((n) => filter === "all" || n.kind === filter).slice(0, 25);
  const myForm = formOf(season, me.id);
  const oppForm = opp ? formOf(season, opp.id) : [];
  const oppPos = opp ? table.findIndex((r) => r.team.id === opp.id) + 1 : 0;
  const gap = opp ? xiStrength(me) - xiStrength(opp) : 0;
  useHotkeys([
    ["p", () => { if (!over && opp) onPlay(); }],
    ["q", () => { if (!over && opp) setSeason(quickWeek(season)); }],
  ]);
  // Space is the main action: play the match. In the off-season the same key starts the next season.
  useSpace(() => { if (!over && opp) onPlay(); }, !over && !!opp);
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Stack gap={2}>
            <Text size="xs" c="dimmed">{season.manager} · Season {season.year}{over ? "" : `, week ${season.week + 1} of ${WEEKS}`}</Text>
            <Title order={3}>{me.name}</Title>
            <Text size="sm" c="dimmed">{over ? "Season complete" : `${pos}${ord(pos)} in the ${TIER_NAMES[userTier(season)]} tier`} · Board: {season.objective.text} · Cash {money(season.club.cash)}</Text>
          </Stack>
          {injured.length > 0 && <Badge color="red" variant="light">{injured.length} injured</Badge>}
        </Group>
      </Card>

      {!over && opp && fixture && (
        <Card withBorder padding="md">
          <Text size="xs" c="dimmed">Next match, {fixture.home === me.id ? "home" : "away"}</Text>
          <Title order={4} mb="xs">{fixture.home === me.id ? `${me.name} v ${opp.name}` : `${opp.name} v ${me.name}`}</Title>
          <Group gap="lg" mb="sm" wrap="wrap">
            <Stack gap={2}><Text size="xs" c="dimmed">Your form</Text><FormGuide marks={myForm} /></Stack>
            <Stack gap={2}><Text size="xs" c="dimmed">{opp.name}, {oppPos}{ord(oppPos)}</Text><FormGuide marks={oppForm} /></Stack>
            <Stack gap={2}><Text size="xs" c="dimmed">Strength (best XI)</Text><Badge variant="light" color={gap > 0.3 ? "green" : gap < -0.3 ? "red" : "gray"}>{gap > 0.3 ? "You are stronger" : gap < -0.3 ? "They are stronger" : "Evenly matched"} ({gap >= 0 ? "+" : ""}{gap.toFixed(1)})</Badge></Stack>
          </Group>
          <Group grow>
            <Button size="md" onClick={onPlay} rightSection={<Kbd visibleFrom="sm">P</Kbd>}>Play the match</Button>
            <Button size="md" variant="default" onClick={() => setSeason(quickWeek(season))} rightSection={<Kbd visibleFrom="sm">Q</Kbd>}>Quick week</Button>
          </Group>
          <Text size="xs" c="dimmed" mt="xs">Space also plays the match. Quick week lets your assistant pick the XI and the engine play your match, with no key moments.</Text>
        </Card>
      )}
      {over && <OffseasonView season={season} setSeason={setSeason} settings={settings} goTo={goTo} />}

      <Card withBorder padding="md">
        <Group justify="space-between" mb="xs" wrap="wrap">
          <Title order={5}>News</Title>
          <Chip.Group multiple={false} value={filter} onChange={(v) => setFilter(v as string)}>
            <Group gap={4}>{NEWS_FILTERS.map((f) => <Chip key={f.value} value={f.value} size="xs" variant="light">{f.label}</Chip>)}</Group>
          </Chip.Group>
        </Group>
        {news.length === 0 && <Text size="sm" c="dimmed">Nothing here yet.</Text>}
        <Stack gap="xs">
          {news.map((n, i) => (
            <Group key={i} gap="sm" wrap="nowrap" align="flex-start">
              <Badge variant="light" color={kindColor[n.kind]} miw={64}>{n.kind === "season" ? "Season" : `Y${n.year} W${n.week + 1}`}</Badge>
              <Text size="sm">{n.text}</Text>
            </Group>
          ))}
        </Stack>
      </Card>
    </Stack>
  );
}

export function Hub({ season, setSeason, settings, setSettings, saveStatus = null, onLoad, onPlay, onNewCareer }: { season: SeasonState; setSeason: (s: SeasonState) => void; settings: Settings; setSettings: (s: Settings) => void; saveStatus?: SaveStatus | null; onLoad?: (s: SeasonState, st: Settings) => void; onPlay: () => void; onNewCareer: () => void }) {
  const [tab, setTab] = useState<Tab>("Inbox");
  const isMobile = useMediaQuery("(max-width: 48em)");
  const [help, setHelp] = useState(false);
  useHotkeys([
    ...TABS.map((t, i) => [String(i + 1), () => setTab(t)] as [string, () => void]),
    ["shift+/", () => setHelp(true)],
  ]);
  const me = userTeam(season);
  const hurt = me.players.filter((p) => (p.injuredWeeks ?? 0) > 0).length;
  const expiring = me.players.filter((p) => (p.contract?.expires ?? 99) <= season.year).length;
  // A small number beside a tab says something there needs you.
  const alerts: Partial<Record<Tab, { n: number; color: string; tip: string }>> = {
    Squad: hurt ? { n: hurt, color: "red", tip: `${hurt} injured` } : undefined,
    Club: season.club.cash < 0 ? { n: 1, color: "red", tip: "Cash is negative" } : expiring ? { n: expiring, color: "orange", tip: `${expiring} contracts end this year` } : undefined,
  };
  const content = (
    <>
      {tab === "Inbox" && <Inbox season={season} setSeason={setSeason} settings={settings} onPlay={onPlay} goTo={setTab} />}
      {tab === "Squad" && <SquadView season={season} setSeason={setSeason} />}
      {tab === "Tactics" && <TacticsView season={season} setSeason={setSeason} />}
      {tab === "Training" && <TrainingView season={season} setSeason={setSeason} />}
      {tab === "Table" && <TableView season={season} />}
      {tab === "Club" && <ClubView season={season} setSeason={setSeason} />}
      {tab === "Youth" && <YouthView season={season} setSeason={setSeason} />}
      {tab === "Market" && <MarketView season={season} setSeason={setSeason} />}
      {tab === "Settings" && <SettingsView season={season} settings={settings} setSettings={setSettings} status={saveStatus} onLoad={onLoad} onNewCareer={onNewCareer} />}
    </>
  );
  return (
    <AppShell navbar={{ width: 200, breakpoint: "sm", collapsed: { mobile: true } }} footer={{ height: 56 }} padding="md">
      <AppShell.Navbar p="sm">
        <Title order={4} mb="md">Set Piece</Title>
        {TABS.map((t, i) => (
          <NavLink key={t} label={t} active={tab === t} onClick={() => setTab(t)} rightSection={
            <Group gap={4} wrap="nowrap">
              {alerts[t] && <Tooltip label={alerts[t]!.tip}><Badge size="xs" circle color={alerts[t]!.color}>{alerts[t]!.n}</Badge></Tooltip>}
              <Kbd size="xs">{i + 1}</Kbd>
            </Group>
          } />
        ))}
        <Button mt="auto" variant="subtle" size="compact-sm" color="gray" onClick={() => setHelp(true)} rightSection={<Kbd size="xs">?</Kbd>}>Shortcuts</Button>
      </AppShell.Navbar>
      <AppShell.Main pb={isMobile ? 72 : undefined} maw={900}>
        {saveStatus && !saveStatus.ok && (
          <Alert color="red" mb="md" title="Your career is not being saved">
            {saveStatus.reason} Download a backup now from Settings so you do not lose your progress.
            <Button mt="xs" size="compact-sm" variant="light" color="red" onClick={() => setTab("Settings")}>Open Settings</Button>
          </Alert>
        )}
        <StatusBar season={season} onPlay={onPlay} goTo={setTab} />
        {content}
      </AppShell.Main>
      <Shortcuts opened={help} onClose={() => setHelp(false)} />
      {isMobile && (
        <AppShell.Footer>
          <Group gap={0} h="100%" wrap="nowrap" style={{ overflowX: "auto" }}>
            {TABS.map((t) => (
              <Button key={t} variant={tab === t ? "light" : "subtle"} radius={0} h="100%" px="sm" size="compact-sm" style={{ flex: "1 0 auto" }} onClick={() => setTab(t)} rightSection={alerts[t] ? <Badge size="xs" circle color={alerts[t]!.color}>{alerts[t]!.n}</Badge> : undefined}>{t}</Button>
            ))}
          </Group>
        </AppShell.Footer>
      )}
    </AppShell>
  );
}
