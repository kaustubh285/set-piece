import { Alert, Badge, Button, Card, Drawer, Group, NumberInput, SegmentedControl, Select, Stack, Switch, Table, Text, Title } from "@mantine/core";
import {
  MAX_BIDS, SQUAD_MAX, TIER_NAMES, listMarket, makeOffer, money, overall, scoutedOutside, sellPlayer, sellQuote, signFreeAgent, transferAsk, userTeam, wageBill, windowNote,
  type MarketFilter, type Pos, type SeasonState,
} from "@lets-fm/engine";
import { useState } from "react";
import { act } from "./act";

type Mode = "buy" | "free" | "sell";
const left = (s: SeasonState, expires: number | undefined) => Math.max(0, (expires ?? s.year) - s.year + (s.phase === "offseason" ? 0 : 1));

function Header({ season }: { season: SeasonState }) {
  const me = userTeam(season);
  const win = windowNote(season);
  const counts = (["GK", "DF", "MF", "FW"] as Pos[]).map((p) => `${p} ${me.players.filter((x) => x.pos === p).length}`).join(", ");
  return (
    <Card withBorder padding="md">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div>
          <Title order={5}>Transfers</Title>
          <Text size="sm" c="dimmed">{win.note}</Text>
        </div>
        <Badge color={win.open ? "green" : "gray"} variant="light">{win.open ? "Window open" : "Window shut"}</Badge>
      </Group>
      <Text size="xs" c="dimmed" mt={4}>Squad {me.players.length} of {SQUAD_MAX} ({counts}). Cash {money(season.club.cash)}. Wage bill {money(wageBill(me))} of {money(season.club.wageBudget)}.</Text>
    </Card>
  );
}

function Negotiation({ season, setSeason, playerId, onClose }: { season: SeasonState; setSeason: (s: SeasonState) => void; playerId: string | null; onClose: () => void }) {
  const ask = playerId ? transferAsk(season, playerId) : null;
  const [bid, setBid] = useState<number | string>(0);
  const [years, setYears] = useState("2");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [forId, setForId] = useState<string | null>(null);
  if (playerId !== forId) {
    setForId(playerId);
    setNote(null);
    setBid(ask ? Math.round((ask.fee * 0.9) / 1000) * 1000 : 0);
  }
  if (!ask) return <Drawer opened={false} onClose={onClose} />;
  const p = ask.player;
  const sp = scoutedOutside(p);
  const submit = () => {
    const r = act(season, (s) => makeOffer(s, p.id, Number(bid) || 0, Number(years)));
    setNote({ ok: r.result.ok, text: r.result.note });
    setSeason(r.season);
    if (r.result.ok) setTimeout(onClose, 1400);
  };
  return (
    <Drawer opened onClose={onClose} position="right" size="md" title={<Text fw={700}>{p.name}</Text>}>
      <Stack gap="md">
        <Group gap="xs">
          <Badge>{p.pos}</Badge>
          <Badge variant="light">Age {p.age}</Badge>
          <Badge variant="light" color="gray">Overall {overall(p).toFixed(1)}</Badge>
          <Badge variant="light" color="teal">Potential {sp.lo.toFixed(0)} to {sp.hi.toFixed(0)}</Badge>
        </Group>
        <Text size="sm">{ask.seller.name} ({TIER_NAMES[ask.sellerTier]} tier). Contract {left(season, p.contract?.expires)} season{left(season, p.contract?.expires) === 1 ? "" : "s"} left.{ask.key ? " One of their best players, so they want about half as much again." : ""}</Text>
        <Text size="sm">Asking {money(ask.fee)}. A bid at that price is always accepted, and a lower one may be. He would want {money(ask.wage)} a year from you.</Text>
        {ask.blocked ? <Alert color="orange" p="xs">{ask.blocked}</Alert> : (
          <>
            <NumberInput label="Your bid" value={bid} onChange={setBid} min={0} step={5000} prefix="$" thousandSeparator="," />
            <div>
              <Text size="sm" mb={4}>Contract length</Text>
              <SegmentedControl value={years} onChange={setYears} data={[{ value: "1", label: "1 year" }, { value: "2", label: "2 years" }, { value: "3", label: "3 years" }, { value: "4", label: "4 years" }]} />
            </div>
            <Button onClick={submit}>Make the offer</Button>
            <Text size="xs" c="dimmed">{ask.bidsLeft} of {MAX_BIDS} bids left for him this window. After a rejection you are told only whether it was close or far.</Text>
          </>
        )}
        {note && <Alert color={note.ok ? "green" : "red"} p="xs">{note.text}</Alert>}
      </Stack>
    </Drawer>
  );
}

function Buy({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const [tier, setTier] = useState<string>("all");
  const [pos, setPos] = useState<string>("ALL");
  const [maxAge, setMaxAge] = useState<number | string>("");
  const [maxFee, setMaxFee] = useState<number | string>("");
  const [sort, setSort] = useState<string>("overall");
  const [open, setOpen] = useState<string | null>(null);
  const [onlyOpen, setOnlyOpen] = useState(true);
  const f: MarketFilter = { tier: tier === "all" ? null : Number(tier), pos: pos === "ALL" ? null : (pos as Pos), maxAge: maxAge === "" ? null : Number(maxAge), maxFee: maxFee === "" ? null : Number(maxFee), sort: sort as MarketFilter["sort"], limit: 2000 };
  const rows = listMarket(season, f).filter((r) => !onlyOpen || !transferAsk(season, r.player.id)!.blocked).slice(0, 40);
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Group gap="sm" align="flex-end">
          <Select label="Level" size="xs" w={120} allowDeselect={false} value={tier} onChange={(v) => setTier(v ?? "all")} data={[{ value: "all", label: "All" }, ...TIER_NAMES.map((n, i) => ({ value: String(i), label: n }))]} />
          <Select label="Position" size="xs" w={90} allowDeselect={false} value={pos} onChange={(v) => setPos(v ?? "ALL")} data={["ALL", "GK", "DF", "MF", "FW"]} />
          <NumberInput label="Max age" size="xs" w={90} value={maxAge} onChange={setMaxAge} min={16} max={40} />
          <NumberInput label="Max fee" size="xs" w={130} value={maxFee} onChange={setMaxFee} min={0} step={50000} prefix="$" thousandSeparator="," />
          <Select label="Sort" size="xs" w={120} allowDeselect={false} value={sort} onChange={(v) => setSort(v ?? "overall")} data={[{ value: "overall", label: "Best first" }, { value: "fee", label: "Cheapest" }, { value: "age", label: "Youngest" }]} />
        </Group>
        <Switch mt="sm" size="xs" label="Only players I can bid for" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.currentTarget.checked)} />
        <Text size="xs" c="dimmed" mt="xs">Fees use one price scale for everyone: a player costs what he is worth, whoever sells him. Showing the top {rows.length}.</Text>
      </Card>
      <Card withBorder padding={0}>
        <div style={{ overflowX: "auto" }}>
          <Table fz="sm" verticalSpacing={4} highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Player</Table.Th><Table.Th>Club</Table.Th><Table.Th>Pos</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th ta="right">Ovr</Table.Th><Table.Th>Potential</Table.Th><Table.Th ta="right">Left</Table.Th><Table.Th ta="right">Asking</Table.Th><Table.Th /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {rows.length === 0 && <Table.Tr><Table.Td colSpan={9}><Text size="sm" c="dimmed">Nobody matches these filters.</Text></Table.Td></Table.Tr>}
              {rows.map((r) => {
                const sp = scoutedOutside(r.player);
                const a = transferAsk(season, r.player.id)!;
                return (
                  <Table.Tr key={r.player.id}>
                    <Table.Td>{r.player.name}</Table.Td>
                    <Table.Td><Text size="sm">{r.team.name} <Text span size="xs" c="dimmed">{TIER_NAMES[r.tier]}</Text></Text></Table.Td>
                    <Table.Td c="dimmed">{r.player.pos}</Table.Td>
                    <Table.Td ta="right">{r.player.age}</Table.Td>
                    <Table.Td ta="right">{overall(r.player).toFixed(1)}</Table.Td>
                    <Table.Td c="dimmed">{sp.lo.toFixed(0)} to {sp.hi.toFixed(0)}</Table.Td>
                    <Table.Td ta="right">{left(season, r.player.contract?.expires)}y</Table.Td>
                    <Table.Td ta="right">{money(r.fee)}</Table.Td>
                    <Table.Td ta="right"><Button size="compact-xs" variant={a.blocked ? "default" : "filled"} onClick={() => setOpen(r.player.id)}>{a.blocked ? "Details" : "Bid"}</Button></Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </div>
      </Card>
      <Negotiation season={season} setSeason={setSeason} playerId={open} onClose={() => setOpen(null)} />
    </Stack>
  );
}

function Free({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const [note, setNote] = useState("");
  const [pos, setPos] = useState<"ALL" | Pos>("ALL");
  const [years, setYears] = useState("2");
  const list = season.freeAgents.filter((p) => pos === "ALL" || p.pos === pos).sort((a, b) => overall(b) - overall(a));
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Text size="sm" c="dimmed">Players without a club cost no fee, only wages, and every deal must fit the wage budget. A fresh pool appears each off-season. Free agents can be signed at any time.</Text>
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

function Sell({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const me = userTeam(season);
  const rows = [...me.players].map((p) => ({ p, q: sellQuote(season, p.id) })).sort((a, b) => overall(b.p) - overall(a.p));
  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Text size="sm" c="dimmed">Pick a player and a club that suits his level makes an offer. You get less than he would cost to buy, so selling is a choice, not a trick. Recent signings and fresh graduates cannot be sold, and you must keep at least 18 players.</Text>
        {note && <Alert mt="sm" p="xs">{note}</Alert>}
      </Card>
      <Card withBorder padding={0}>
        <div style={{ overflowX: "auto" }}>
          <Table fz="sm" verticalSpacing={4} highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Player</Table.Th><Table.Th>Pos</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th ta="right">Ovr</Table.Th><Table.Th ta="right">Left</Table.Th><Table.Th>Offer from</Table.Th><Table.Th ta="right">Fee</Table.Th><Table.Th /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {rows.map(({ p, q }) => (
                <Table.Tr key={p.id}>
                  <Table.Td>{p.name}</Table.Td><Table.Td c="dimmed">{p.pos}</Table.Td><Table.Td ta="right">{p.age}</Table.Td><Table.Td ta="right">{overall(p).toFixed(1)}</Table.Td>
                  <Table.Td ta="right">{left(season, p.contract?.expires)}y</Table.Td>
                  <Table.Td c="dimmed">{q.buyer?.name ?? ""}</Table.Td>
                  <Table.Td ta="right">{money(q.fee)}</Table.Td>
                  <Table.Td ta="right">
                    {q.blocked ? <Text size="xs" c="dimmed" maw={180} ta="right">{q.blocked}</Text> : confirm === p.id ? (
                      <Group gap={4} wrap="nowrap" justify="flex-end">
                        <Button size="compact-xs" color="red" onClick={() => { const r = act(season, (s) => sellPlayer(s, p.id)); setNote(r.result.note); setSeason(r.season); setConfirm(null); }}>Confirm</Button>
                        <Button size="compact-xs" variant="default" onClick={() => setConfirm(null)}>Cancel</Button>
                      </Group>
                    ) : <Button size="compact-xs" variant="default" onClick={() => setConfirm(p.id)}>Sell</Button>}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      </Card>
    </Stack>
  );
}

export function MarketView({ season, setSeason }: { season: SeasonState; setSeason: (s: SeasonState) => void }) {
  const [mode, setMode] = useState<Mode>("buy");
  return (
    <Stack gap="md">
      <Header season={season} />
      <SegmentedControl value={mode} onChange={(v) => setMode(v as Mode)} data={[{ value: "buy", label: "Buy from clubs" }, { value: "free", label: "Free agents" }, { value: "sell", label: "Sell" }]} />
      {mode === "buy" && <Buy season={season} setSeason={setSeason} />}
      {mode === "free" && <Free season={season} setSeason={setSeason} />}
      {mode === "sell" && <Sell season={season} setSeason={setSeason} />}
    </Stack>
  );
}
