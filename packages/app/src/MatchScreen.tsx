import { Badge, Button, Card, Container, Group, Kbd, Modal, ScrollArea, SegmentedControl, Stack, Text } from "@mantine/core";
import { useHotkeys, useMediaQuery } from "@mantine/hooks";
import {
  LINES,
  chainedMoment,
  buildScript,
  clock,
  fill,
  momentOutcomeItems,
  planMatch,
  withTiming,
  type GoalCard,
  type MatchInput,
  type MatchPlan,
  type Sub,
  type TacticChange,
  type Tactics,
  DEFAULT_TACTICS,
  MAX_SUBS,
  type MomentResult,
  type MomentSetup,
  type ScriptItem,
  type Settings,
  type Side,
} from "@lets-fm/engine";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSpace } from "./keys";
import { MomentView } from "./MomentView";
import { SubPanel } from "./SubPanel";

export interface MomentLogEntry {
  minute: number;
  kind: string;
  choice: string;
  odds: number;
  xg: number;
  success: boolean;
  reason: string;
  roll: number;
  why: string[];
}

export interface MatchSummary {
  plan: MatchPlan;
  userSide: Side;
  goals: GoalCard[];
  moments: MomentLogEntry[];
  /** What the match would have finished on if every moment had been left to the engine. */
  autoScore: { home: number; away: number };
  momentCount: number;
  subs: Sub[];
  changes: TacticChange[];
}

const SPEED_MS = { slow: 2200, normal: 1100, fast: 350 } as const;
type Speed = keyof typeof SPEED_MS;

const toneColor: Record<string, string> = { goal: "green", rival: "red", chance: "yellow", whistle: "gray", neutral: "gray" };

export function MatchScreen({ input, userSide, settings, onFinish }: { input: MatchInput; userSide: Side; settings: Settings; onFinish: (s: MatchSummary) => void }) {
  const isMobile = useMediaQuery("(max-width: 48em)");
  // The plan and script change when the manager makes a substitution or a tactical change, from that minute on.
  const [live, setLive] = useState(() => {
    const plan = planMatch({ ...input, userSide, logEvents: true });
    return { plan, script: buildScript(plan, userSide, settings) };
  });
  const { plan, script } = live;
  const [subs, setSubs] = useState<Sub[]>([]);
  const [changes, setChanges] = useState<TacticChange[]>([]);
  const [subOpen, setSubOpen] = useState(false);

  const [cursor, setCursor] = useState(0);
  const [feed, setFeed] = useState<ScriptItem[]>([]);
  const [pending, setPending] = useState<{ setup: MomentSetup; intro: string } | null>(null);
  const [halftime, setHalftime] = useState(false);
  const [done, setDone] = useState(false);
  const [speed, setSpeed] = useState<Speed>("normal");
  const [skipping, setSkipping] = useState(false);
  const [moments, setMoments] = useState<MomentLogEntry[]>([]);
  const feedEnd = useRef<HTMLDivElement>(null);

  const goals = feed.flatMap((i) => (i.t === "line" && i.goal ? [i.goal] : []));
  const score = { home: goals.filter((g) => g.side === "home").length, away: goals.filter((g) => g.side === "away").length };
  const lastLine = [...feed].reverse().find((i) => i.t === "line");
  const minute = lastLine && lastLine.t === "line" ? lastLine.minute : 0;
  const paused = pending !== null || halftime || done || subOpen;
  const userTeamNow = userSide === "home" ? input.home : input.away;
  const tacticsNow: Tactics = changes.filter((c) => c.side === userSide).at(-1)?.tactics ?? userTeamNow.tactics ?? DEFAULT_TACTICS;
  const subsLeft = MAX_SUBS - subs.filter((s) => s.side === userSide).length;
  const canChange = pending === null && !done;
  // Once half-time has been shown the clock is at least 45, even before the first second-half line appears.
  const halfDone = script.items.slice(0, cursor).some((i) => i.t === "halftime");
  const nowMinute = halfDone ? Math.max(45, minute) : minute;

  useEffect(() => {
    if (paused) return;
    const item = script.items[cursor];
    if (!item) return;
    const t = setTimeout(() => {
      setCursor((c) => c + 1);
      if (item.t === "line") {
        setFeed((f) => [...f, item]);
      } else if (item.t === "moment") {
        setSkipping(false);
        setFeed((f) => [...f, { t: "line", minute: item.setup.minute, text: item.intro, tone: "chance" }]);
        setPending({ setup: withTiming(item.setup, settings.timing[item.setup.kind]), intro: item.intro });
      } else if (item.t === "halftime") {
        setSkipping(false);
        setHalftime(true);
        setFeed((f) => [...f, { t: "line", minute: 45, text: `Half-time. ${plan.home.name} ${score.home}, ${plan.away.name} ${score.away}.`, tone: "whistle" }]);
      } else {
        setDone(true);
        setFeed((f) => [...f, { t: "line", minute: 90, text: `Full-time. ${plan.home.name} ${score.home}, ${plan.away.name} ${score.away}.`, tone: "whistle" }]);
      }
    }, skipping ? 50 : SPEED_MS[speed]);
    return () => clearTimeout(t);
  }, [cursor, paused, skipping, speed, script, settings, plan, score.home, score.away]);

  useEffect(() => {
    feedEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [feed.length]);

  /** Re-plan from the minute on the screen. Everything already shown stays exactly as it was. */
  function change(nextSubs: Sub[], nextChanges: TacticChange[]) {
    const at = nowMinute;
    const nextPlan = planMatch({ ...input, userSide, logEvents: true, subs: nextSubs, changes: nextChanges });
    const shown = script.items.slice(0, cursor);
    const moments = shown.filter((i) => i.t === "moment");
    const rest = buildScript(nextPlan, userSide, settings, {
      minute: at,
      moments: moments.filter((i) => i.t === "moment" && i.setup.side === userSide).length,
      defense: moments.filter((i) => i.t === "moment" && i.setup.side !== userSide).length,
    });
    setLive({ plan: nextPlan, script: { items: [...shown, ...rest.items], momentArrivals: [...script.momentArrivals.filter((a) => (script.items.slice(0, cursor).some((i) => i.t === "moment" && i.arrivalIndex === a))), ...rest.momentArrivals] } });
    setSubs(nextSubs);
    setChanges(nextChanges);
  }
  const note = (text: string) => setFeed((f) => [...f, { t: "line", minute: nowMinute, text, tone: "whistle" }]);
  const nameOf = (id: string) => userTeamNow.players.find((p) => p.id === id)?.name ?? "";
  const makeSub = (out: string, inn: string) => {
    change([...subs, { side: userSide, minute: nowMinute, out, in: inn }], changes);
    note(`Substitution for ${userTeamNow.name}: ${nameOf(inn)} on, ${nameOf(out)} off.`);
  };
  const changeTactics = (t: Tactics) => {
    change(subs, [...changes, { side: userSide, minute: nowMinute, tactics: t }]);
    note(`${userTeamNow.name} change their approach.`);
  };

  useHotkeys(canChange ? [["s", () => setSubOpen(true)]] : []);

  function onMomentDone(result: MomentResult) {
    if (!pending) return;
    const { setup } = pending;
    setFeed((f) => [...f, ...momentOutcomeItems(plan, setup, result)]);
    setMoments((m) => [...m, { minute: setup.minute, kind: setup.kind, choice: setup.options.find((o) => o.id === result.chosen)?.label ?? result.chosen, odds: result.odds, xg: setup.xg, success: result.success, reason: result.reason, roll: result.roll, why: result.why }]);
    const chained = chainedMoment(plan, setup, result);
    if (chained) {
      setPending({ setup: withTiming(chained.setup, settings.timing[chained.setup.kind]), intro: chained.intro });
    } else {
      setPending(null);
    }
  }

  // 1 to 3 pick the speed, but only while no moment is open: inside a moment they pick options.
  useHotkeys(pending || subOpen ? [] : [
    ["1", () => setSpeed("slow")],
    ["2", () => setSpeed("normal")],
    ["3", () => setSpeed("fast")],
  ]);
  // Space is the single action key. During a moment it belongs to the moment.
  useSpace(() => {
    if (halftime) setHalftime(false);
    else if (done) finish();
    else if (!paused) setSkipping(true);
  }, pending === null && !subOpen, 250);

  function finish() {
    onFinish({ plan, userSide, goals, moments, autoScore: { home: plan.homeGoals, away: plan.awayGoals }, momentCount: script.momentArrivals.length, subs: plan.subs, changes: plan.changes });
  }

  return (
    <Container size="sm" py="md">
      <Stack gap="md">
        <Card withBorder padding="md">
          <Group justify="space-between" wrap="nowrap" align="center">
            <Stack gap={0} style={{ flex: 1 }}>
              <Text fw={700} size="lg" lineClamp={1}>{plan.home.name}</Text>
              <Text size="xs" c="dimmed">{userSide === "home" ? "Your team" : "Home"}</Text>
            </Stack>
            <Stack gap={0} align="center">
              <Text fw={800} fz={32} lh={1}>{score.home} - {score.away}</Text>
              <Text size="xs" c="dimmed">{done ? "FT" : halftime ? "HT" : clock(minute)}</Text>
            </Stack>
            <Stack gap={0} align="flex-end" style={{ flex: 1 }}>
              <Text fw={700} size="lg" lineClamp={1}>{plan.away.name}</Text>
              <Text size="xs" c="dimmed">{userSide === "away" ? "Your team" : "Away"}</Text>
            </Stack>
          </Group>
        </Card>

        <Group justify="space-between">
          <SegmentedControl size="xs" value={speed} onChange={(v) => setSpeed(v as Speed)} data={[{ label: "Slow", value: "slow" }, { label: "Normal", value: "normal" }, { label: "Fast", value: "fast" }]} />
          <Button size="xs" variant="default" disabled={!canChange} onClick={() => setSubOpen(true)} rightSection={<Kbd size="xs" visibleFrom="sm">S</Kbd>}>Subs and tactics ({subsLeft} left)</Button>
          <Button size="xs" variant="default" disabled={paused} onClick={() => setSkipping(true)} rightSection={<Kbd size="xs" visibleFrom="sm">Space</Kbd>}>Skip to next moment</Button>
        </Group>

        <Card withBorder padding={0}>
          <ScrollArea h={isMobile ? 360 : 440} type="auto">
            <Stack gap={0}>
              {feed.map((item, i) =>
                item.t === "line" ? (
                  <Group key={i} gap="sm" wrap="nowrap" align="flex-start" p="sm" style={{ borderBottom: "1px solid var(--mantine-color-dark-5)" }}>
                    <Badge variant="light" color={toneColor[item.tone]} miw={46}>{item.tone === "whistle" ? "" : clock(item.minute)}</Badge>
                    <Text size="sm" fw={item.tone === "goal" || item.tone === "rival" ? 700 : 400}>{item.text}</Text>
                  </Group>
                ) : null,
              )}
              <div ref={feedEnd} />
            </Stack>
          </ScrollArea>
        </Card>

        {halftime && (
          <Card withBorder padding="md">
            <Group justify="space-between">
              <Text>Half-time. Change the plan, or play on as you are.</Text>
              <Button variant="default" onClick={() => setSubOpen(true)} rightSection={<Kbd size="xs" visibleFrom="sm">S</Kbd>}>Subs and tactics</Button>
              <Button onClick={() => setHalftime(false)} rightSection={<Kbd visibleFrom="sm">Space</Kbd>}>Second half</Button>
            </Group>
          </Card>
        )}
        {done && (
          <Button size="lg" onClick={finish} rightSection={<Kbd visibleFrom="sm">Space</Kbd>}>See the full-time report</Button>
        )}
      </Stack>

      <SubPanel opened={subOpen} onClose={() => setSubOpen(false)} plan={plan} userSide={userSide} minute={nowMinute} score={{ mine: score[userSide], theirs: score[userSide === "home" ? "away" : "home"] }} subs={subs} changes={changes} tactics={tacticsNow} onSub={makeSub} onTactics={changeTactics} />
      <Modal opened={pending !== null} onClose={() => {}} fullScreen={isMobile ?? false} size="lg" withCloseButton={false} closeOnClickOutside={false} closeOnEscape={false} centered>
        {pending && <MomentView key={`${pending.setup.arrivalIndex}-${pending.setup.kind}`} setup={pending.setup} intro={pending.intro} homeName={plan.home.name} awayName={plan.away.name} onDone={onMomentDone} />}
      </Modal>
    </Container>
  );
}
