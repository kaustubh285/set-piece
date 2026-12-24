import { Alert, Badge, Button, Card, Drawer, Group, Kbd, SimpleGrid, Stack, Tabs, Text, Title, UnstyledButton } from "@mantine/core";
import { useHotkeys, useMediaQuery } from "@mantine/hooks";
import { MAX_SUBS, benchOf, clock, legsOf, overall, subProblem, swapped, teamRatings, type MatchPlan, type Player, type Pos, type Side, type Sub, type TacticChange, type Tactics, type Team } from "@lets-fm/engine";
import { useMemo, useState } from "react";

const MENTALITY = [
  { value: -1, label: "Defensive", note: "Sit deeper. Fewer chances for both sides." },
  { value: 0, label: "Balanced", note: "No change to either rating." },
  { value: 1, label: "Attacking", note: "Push on. You create more and concede more." },
] as const;
const PRESS = [
  { value: 0, label: "Low press", note: "Drop off. Legs last longer." },
  { value: 1, label: "Medium press", note: "No change." },
  { value: 2, label: "High press", note: "Win it higher up. Legs fade sooner." },
] as const;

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

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
/** How one change moves the team's attack and defense, by the engine's own formula. */
export function ratingShift(team: Team, xiNow: Player[], tacticsNow: Tactics, xiAfter: Player[], tacticsAfter: Tactics) {
  const rest = (xi: Player[]) => team.players.filter((p) => !xi.some((x) => x.id === p.id));
  const a = teamRatings({ ...team, tactics: tacticsNow, players: [...xiNow, ...rest(xiNow)] });
  const b = teamRatings({ ...team, tactics: tacticsAfter, players: [...xiAfter, ...rest(xiAfter)] });
  return { attack: mean(b.attack.slice(1)) - mean(a.attack.slice(1)), defense: mean(b.defense.slice(0, 3)) - mean(a.defense.slice(0, 3)) };
}

/** Where the match stands, in words, and a stance a manager might take. The manager decides. */
export function situation(minute: number, mine: number, theirs: number) {
  const left = Math.max(0, Math.round(90 - minute));
  const diff = mine - theirs;
  const state = diff === 0 ? "Level" : diff > 0 ? `Leading by ${diff}` : `Trailing by ${-diff}`;
  const hint = left > 35 ? "Plenty of time left. Nothing forces your hand."
    : diff < 0 ? `${left} minutes left and you need a goal. Attacking mentality is the usual call.`
    : diff > 0 ? `${left} minutes left with a lead. A defensive mentality protects it.`
    : `${left} minutes left at level. Either side can take it.`;
  return { text: `${state}, ${left} minutes left`, hint, tone: diff < 0 ? "red" : diff > 0 ? "green" : "gray" };
}

/** The most tired outfield starter against the best fresh bench player of the same position, if anyone is worth swapping. */
export function suggestSub(xi: Player[], bench: Player[], legs: (p: Player) => number) {
  const load = (p: Player) => ((legs(p) - 0.88) / 0.12) * ((p.condition ?? 100) / 100);
  const tired = xi.filter((p) => p.pos !== "GK").sort((a, b) => load(a) - load(b))[0];
  if (!tired || load(tired) > 0.8) return null;
  const inn = bench.filter((p) => p.pos === tired.pos).sort((a, b) => overall(b) - overall(a))[0];
  return inn ? { out: tired, inn, load: load(tired) } : null;
}

const legsPct = (l: number) => Math.max(0, Math.min(100, Math.round(((l - 0.88) / 0.12) * 100)));
const legsColor = (pct: number) => (pct >= 75 ? "green" : pct >= 45 ? "yellow" : "red");
const surname = (name: string) => name.split(" ").slice(-1)[0] ?? name;
const POS_ROWS: Pos[] = ["FW", "MF", "DF", "GK"];

function Chip({ p, legs, selected, dimmed, tag, onClick }: { p: Player; legs: number; selected?: "off" | "on"; dimmed?: boolean; tag?: string; onClick?: () => void }) {
  const pct = legsPct(legs);
  const ring = selected === "off" ? "#fa5252" : selected === "on" ? "#40c057" : "#ffffff33";
  return (
    <UnstyledButton
      onClick={onClick}
      disabled={dimmed}
      aria-pressed={!!selected}
      aria-label={`${p.name}, ${p.pos}, overall ${overall(p).toFixed(1)}, legs ${pct} percent`}
      style={{ width: 76, padding: "4px 3px", borderRadius: 8, background: "#0b2314cc", border: `2px solid ${ring}`, opacity: dimmed ? 0.35 : 1, textAlign: "center", position: "relative" }}
    >
      <Text size="xs" fw={700} c="white" lineClamp={1}>{surname(p.name)}</Text>
      <Text size="10px" c="gray.4">{p.pos} {overall(p).toFixed(1)}</Text>
      <div style={{ height: 4, borderRadius: 2, background: "#ffffff22", marginTop: 3 }}>
        <div style={{ width: `${pct}%`, height: 4, borderRadius: 2, background: `var(--mantine-color-${legsColor(pct)}-6)` }} />
      </div>
      {tag && <Badge size="xs" color="teal" variant="filled" style={{ position: "absolute", top: -8, right: -6 }}>{tag}</Badge>}
    </UnstyledButton>
  );
}

/** One side-by-side line: off on the left, on on the right, with the difference coloured. */
function Compare({ label, off, on, better }: { label: string; off: string; on: string; better: number }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Text size="sm" c="dimmed" w={70}>{label}</Text>
      <Text size="sm">{off}</Text>
      <Text size="sm" c="dimmed">to</Text>
      <Text size="sm" fw={600} c={better > 0.001 ? "green.7" : better < -0.001 ? "red.7" : undefined}>{on}</Text>
    </Group>
  );
}

const shiftText = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}`;
function Effect({ attack, defense }: { attack: number; defense: number }) {
  const color = (x: number) => (x > 0.004 ? "green" : x < -0.004 ? "red" : "gray");
  return (
    <Group gap="xs">
      <Badge variant="light" color={color(attack)}>Attack {shiftText(attack)}</Badge>
      <Badge variant="light" color={color(defense)}>Defense {shiftText(defense)}</Badge>
    </Group>
  );
}

export function SubPanel({ opened, onClose, plan, userSide, minute, score, subs, changes, tactics, onSub, onTactics }: {
  opened: boolean;
  onClose: () => void;
  plan: MatchPlan;
  userSide: Side;
  minute: number;
  score: { mine: number; theirs: number };
  subs: Sub[];
  changes: TacticChange[];
  tactics: Tactics;
  onSub: (out: string, inn: string) => void;
  onTactics: (t: Tactics) => void;
}) {
  const isMobile = useMediaQuery("(max-width: 48em)");
  const team = userSide === "home" ? plan.home : plan.away;
  const { xi, entered } = useMemo(() => currentXi(team, subs, userSide), [team, subs, userSide]);
  const bench = useMemo(() => benchOf(team).filter((p) => !xi.some((x) => x.id === p.id)), [team, xi]);
  const mine = subs.filter((s) => s.side === userSide);
  const left = MAX_SUBS - mine.length;
  const [tab, setTab] = useState<string>("subs");
  const [out, setOut] = useState<string | null>(null);
  const [inn, setInn] = useState<string | null>(null);
  const [mentality, setMentality] = useState<number>(tactics.mentality);
  const [press, setPress] = useState<number>(tactics.press);
  const pressTerm = 2.5 * (tactics.press - 1);
  const legs = (p: Player) => legsOf(p, Math.max(0, minute - (entered.get(p.id) ?? 0)), pressTerm);

  const o = xi.find((p) => p.id === out);
  const i = bench.find((p) => p.id === inn);
  const problem = out && inn ? subProblem(xi, bench, mine.length, out, inn) : null;
  const subEffect = useMemo(() => (o && i && !problem ? ratingShift(team, xi, tactics, swapped(xi, o.id, i), tactics) : null), [o, i, problem, team, xi, tactics]);
  const next: Tactics = { mentality: mentality as Tactics["mentality"], press: press as Tactics["press"] };
  const tacticsChanged = next.mentality !== tactics.mentality || next.press !== tactics.press;
  const tacticsEffect = useMemo(() => (tacticsChanged ? ratingShift(team, xi, tactics, xi, next) : null), [tacticsChanged, team, xi, tactics, mentality, press]);
  const suggestion = useMemo(() => (left > 0 ? suggestSub(xi, bench, legs) : null), [left, xi, bench, minute]);
  const state = situation(minute, score.mine, score.theirs);

  const canSub = !!o && !!i && !problem && left > 0;
  const doSub = () => { if (canSub) { onSub(out!, inn!); setOut(null); setInn(null); } };
  const doTactics = () => { if (tacticsChanged) onTactics(next); };
  // Keys only while the panel is open: S and T switch tabs, C confirms what is on screen.
  useHotkeys(opened ? [["s", () => setTab("subs")], ["t", () => setTab("tactics")], ["c", () => (tab === "subs" ? doSub() : doTactics())]] : []);

  return (
    <Drawer opened={opened} onClose={onClose} position="right" size={isMobile ? "100%" : "lg"} title={<Group gap="xs"><Text fw={700}>Changes at {clock(minute)}</Text><Badge variant="light" color={state.tone}>{state.text}</Badge></Group>}>
      <Stack gap="md">
        <Text size="sm" c="dimmed">{state.hint}</Text>
        <Tabs value={tab} onChange={(v) => setTab(v ?? "subs")}>
          <Tabs.List grow>
            <Tabs.Tab value="subs" rightSection={<Kbd size="xs">S</Kbd>}>Substitutions <Badge size="xs" ml={4} variant="light" color={left > 0 ? "teal" : "gray"}>{left} left</Badge></Tabs.Tab>
            <Tabs.Tab value="tactics" rightSection={<Kbd size="xs">T</Kbd>}>Tactics</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="subs" pt="md">
            <Stack gap="md">
              {suggestion && !out && !inn && (
                <Alert color="yellow" p="xs" title="Suggestion">
                  <Group justify="space-between" wrap="nowrap">
                    <Text size="sm">{suggestion.out.name} is tired ({legsPct(legs(suggestion.out))}% legs, {Math.round(suggestion.out.condition ?? 100)}% condition). {suggestion.inn.name} ({suggestion.inn.pos}, {overall(suggestion.inn).toFixed(1)}) is fresh.</Text>
                    <Button size="compact-sm" variant="light" onClick={() => { setOut(suggestion.out.id); setInn(suggestion.inn.id); }}>Use it</Button>
                  </Group>
                </Alert>
              )}

              <div>
                <Text size="xs" c="dimmed" mb={4}>{left > 0 ? "1. Tap the player coming off" : "All substitutions are used."}</Text>
                <div style={{ background: "linear-gradient(#1f5130, #174026)", borderRadius: 10, padding: "12px 6px", display: "flex", flexDirection: "column", gap: 14 }} role="group" aria-label="Your team on the pitch">
                  {POS_ROWS.map((pos) => (
                    <Group key={pos} justify="center" gap={8} wrap="nowrap">
                      {xi.filter((p) => p.pos === pos).map((p) => (
                        <Chip key={p.id} p={p} legs={legs(p)} selected={out === p.id ? "off" : undefined} dimmed={left <= 0} tag={entered.has(p.id) ? `${clock(entered.get(p.id)!)}` : undefined} onClick={() => setOut(out === p.id ? null : p.id)} />
                      ))}
                    </Group>
                  ))}
                </div>
                <Text size="xs" c="dimmed" mt={4}>The bar under each name is legs: full means fresh, empty means spent.</Text>
              </div>

              <div>
                <Text size="xs" c="dimmed" mb={4}>2. Tap who comes on{o ? (o.pos === "GK" ? " (only the spare keeper can)" : "") : ""}</Text>
                <div style={{ background: "#12311d", borderRadius: 10, padding: 10 }}>
                  {bench.length === 0 ? <Text size="sm" c="dimmed">The bench is empty.</Text> : (
                    <Group gap={8} justify="center">
                      {bench.map((p) => (
                        <Chip key={p.id} p={p} legs={1} selected={inn === p.id ? "on" : undefined}
                          dimmed={left <= 0 || (o ? (o.pos === "GK") !== (p.pos === "GK") : false)}
                          onClick={() => setInn(inn === p.id ? null : p.id)} />
                      ))}
                    </Group>
                  )}
                </div>
              </div>

              {o && i && (
                <Card withBorder padding="sm">
                  {problem ? <Text size="sm" c="red.7">{problem}</Text> : (
                    <Stack gap={6}>
                      <Group justify="space-between"><Text fw={700} size="sm">{o.name} off, {i.name} on</Text><Badge variant="light">{o.pos === i.pos ? "Like for like" : `${o.pos} to ${i.pos}`}</Badge></Group>
                      <Compare label="Overall" off={overall(o).toFixed(1)} on={overall(i).toFixed(1)} better={overall(i) - overall(o)} />
                      <Compare label="Legs" off={`${legsPct(legs(o))}%`} on="100%" better={100 - legsPct(legs(o))} />
                      <Compare label="Condition" off={`${Math.round(o.condition ?? 100)}%`} on={`${Math.round(i.condition ?? 100)}%`} better={(i.condition ?? 100) - (o.condition ?? 100)} />
                      {subEffect && <Effect {...subEffect} />}
                      <Text size="xs" c="dimmed">Ratings are on the engine's own scale. One swap moves them a little. {o.name} will also play fewer minutes, so tires less and carries less injury risk.</Text>
                    </Stack>
                  )}
                </Card>
              )}
              <Button size="md" disabled={!canSub} onClick={doSub} rightSection={<Kbd size="xs" visibleFrom="sm">C</Kbd>}>
                {left <= 0 ? "No substitutions left" : canSub ? `Bring on ${i!.name}` : "Pick a player to come off, then one to come on"}
              </Button>

              {mine.length > 0 && (
                <Stack gap={2}>
                  <Text size="xs" c="dimmed">Made so far</Text>
                  {mine.map((s, k) => <Text key={k} size="sm">{clock(s.minute)}  {team.players.find((p) => p.id === s.in)?.name} on for {team.players.find((p) => p.id === s.out)?.name}</Text>)}
                </Stack>
              )}
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="tactics" pt="md">
            <Stack gap="md">
              <div>
                <Title order={6} mb={4}>Mentality</Title>
                <SimpleGrid cols={3} spacing="xs">
                  {MENTALITY.map((m) => (
                    <OptionCard key={m.value} active={mentality === m.value} current={tactics.mentality === m.value} label={m.label} note={m.note} onClick={() => setMentality(m.value)} />
                  ))}
                </SimpleGrid>
              </div>
              <div>
                <Title order={6} mb={4}>Pressing</Title>
                <SimpleGrid cols={3} spacing="xs">
                  {PRESS.map((m) => (
                    <OptionCard key={m.value} active={press === m.value} current={tactics.press === m.value} label={m.label} note={m.note} onClick={() => setPress(m.value)} />
                  ))}
                </SimpleGrid>
              </div>
              {tacticsEffect ? (
                <Card withBorder padding="sm">
                  <Text size="sm" fw={600} mb={4}>If you change now</Text>
                  <Effect {...tacticsEffect} />
                  <Text size="xs" c="dimmed" mt={4}>Late changes move the odds a little. Pressing costs legs only while it is on, so a short burst at the end is cheap.</Text>
                </Card>
              ) : <Text size="sm" c="dimmed">Pick a different mentality or pressing to see what it does to your ratings.</Text>}
              <Button size="md" disabled={!tacticsChanged} onClick={doTactics} rightSection={<Kbd size="xs" visibleFrom="sm">C</Kbd>}>Change tactics</Button>
              {changes.filter((c) => c.side === userSide).length > 0 && (
                <Stack gap={2}>
                  <Text size="xs" c="dimmed">Made so far</Text>
                  {changes.filter((c) => c.side === userSide).map((c, k) => (
                    <Text key={k} size="sm">{clock(c.minute)}  {MENTALITY.find((m) => m.value === c.tactics.mentality)!.label}, {PRESS.find((m) => m.value === c.tactics.press)!.label.toLowerCase()}</Text>
                  ))}
                </Stack>
              )}
            </Stack>
          </Tabs.Panel>
        </Tabs>
      </Stack>
    </Drawer>
  );
}

function OptionCard({ active, current, label, note, onClick }: { active: boolean; current: boolean; label: string; note: string; onClick: () => void }) {
  return (
    <UnstyledButton onClick={onClick} aria-pressed={active} style={{ padding: 8, borderRadius: 8, border: `2px solid ${active ? "var(--mantine-color-blue-5)" : "var(--mantine-color-dark-4)"}`, background: active ? "var(--mantine-color-blue-light)" : undefined }}>
      <Group justify="space-between" gap={4} wrap="nowrap" mb={2}>
        <Text size="sm" fw={700}>{label}</Text>
        {current && <Badge size="xs" variant="light" color="gray">Now</Badge>}
      </Group>
      <Text size="xs" c="dimmed">{note}</Text>
    </UnstyledButton>
  );
}
