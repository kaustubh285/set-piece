import { Badge, Button, Group, Kbd, Stack, Text } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { CHANCE_LABEL, chanceTier, resolveMoment, type ChanceTier, type MomentOption, type MomentResult, type MomentSetup } from "@lets-fm/engine";
import { useEffect, useRef, useState } from "react";

const comfortColor = { comfortable: "green", stretching: "yellow", beyond: "red" } as const;
const tierColor: Record<ChanceTier, string> = { half: "gray", chance: "blue", good: "yellow", big: "red" };
const pct = (p: number) => `${Math.round(p * 100)}%`;
export const KIND_LABEL = { finish: "Finish", final_ball: "Final ball", take_on: "Take-on", penalty: "Penalty" } as const;

/** Top-down snapshot. Only what the player can see is drawn: hidden options are question marks and unrevealed intentions are neutral. */
function Pitch({ setup, chosen }: { setup: MomentSetup; chosen: string | null }) {
  const optionById = new Map(setup.options.map((o) => [o.id, o]));
  const runner = (optionId: string) => setup.scene.find((p) => p.role === "attacker" && p.optionId === optionId);
  return (
    <svg viewBox="0 -6 100 80" style={{ width: "100%", maxHeight: 320, background: "#1f5130", borderRadius: 8 }} role="img" aria-label="Snapshot of the chance">
      <g stroke="#ffffff55" strokeWidth="0.4" fill="none">
        <rect x="18" y="0" width="64" height="34" />
        <rect x="36" y="0" width="28" height="12" />
        <path d="M 38 34 A 12 12 0 0 0 62 34" />
        <line x1="0" y1="0" x2="100" y2="0" />
      </g>
      <rect x="44" y="-3" width="12" height="3" fill="none" stroke="#fff" strokeWidth="0.6" />
      {setup.kind === "penalty" && <circle cx="50" cy="24" r="0.7" fill="#fff" />}
      {setup.scene.map((p) => {
        const opt = p.optionId ? optionById.get(p.optionId) : undefined;
        if (p.role === "attacker" && opt && !opt.visible) {
          return (
            <g key={p.id}>
              <circle cx={p.x} cy={p.y} r="2.6" fill="none" stroke="#ffffff99" strokeDasharray="1 1" strokeWidth="0.4" />
              <text x={p.x} y={p.y + 1.2} fontSize="3.4" textAnchor="middle" fill="#ffffffcc">?</text>
            </g>
          );
        }
        let { x, y } = p;
        if (p.role === "defender" && opt && !opt.intentRevealed) {
          const r = runner(p.optionId!);
          if (r) {
            x = r.x + (r.x > 50 ? -12 : 12);
            y = Math.min(66, r.y + 6);
          }
        }
        if (p.role === "defender" && !opt) return <circle key={p.id} cx={x} cy={y} r="2.3" fill="#ff6b6b" />;
        if (p.role === "keeper") {
          const k = setup.keeper;
          if (k?.revealed) {
            x = k.lean === "near" ? 45 : k.lean === "far" ? 55 : 50;
            y = k.rushing ? 14 : 4;
          } else if (k) {
            x = 50;
            y = 4;
          }
        }
        const color = p.role === "carrier" ? "#4dabf7" : p.role === "attacker" ? "#74c0fc" : p.role === "defender" ? "#ff6b6b" : "#ffd43b";
        const picked = p.optionId !== undefined && p.optionId === chosen;
        return (
          <g key={p.id}>
            <circle cx={x} cy={y} r={p.role === "carrier" ? 3 : 2.5} fill={color} stroke={picked ? "#fff" : "none"} strokeWidth="0.8" />
            {(p.role === "carrier" || p.role === "attacker") && (
              <text x={x} y={y - 4} fontSize="2.8" textAnchor="middle" fill="#fff">{p.name.split(" ")[1] ?? p.name}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function TimingBar({ target, width, onTap }: { target: number; width: number; onTap: (error: number) => void }) {
  const [pos, setPos] = useState(0);
  const posRef = useRef(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      const t = ((now - start) / 1500) % 2;
      posRef.current = t < 1 ? t : 2 - t;
      setPos(posRef.current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const tap = () => onTap(Math.min(0.5, Math.abs(posRef.current - target)));
  const tapRef = useRef(tap);
  tapRef.current = tap;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        tapRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Stack gap="xs">
      <div style={{ position: "relative", height: 28, background: "var(--mantine-color-dark-5)", borderRadius: 14, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: `${(target - width / 2) * 100}%`, width: `${width * 100}%`, top: 0, bottom: 0, background: "#37b24d88" }} />
        <div style={{ position: "absolute", left: `${pos * 100}%`, top: 0, bottom: 0, width: 4, background: "#fff", transform: "translateX(-2px)" }} />
      </div>
      <Button size="lg" onClick={tap} rightSection={<Kbd visibleFrom="sm">Space</Kbd>}>Tap in the green</Button>
      <Text size="xs" c="dimmed" ta="center">A tap in the green gives your odds. A clean tap in the middle improves them a little, and a miss costs you.</Text>
    </Stack>
  );
}

function OptionButton({ opt, kind, timingOn, disabled, hotkey, onPick }: { opt: MomentOption; kind: MomentSetup["kind"]; timingOn: boolean; disabled: boolean; hotkey: number; onPick: () => void }) {
  if (!opt.visible) {
    return (
      <Button variant="default" disabled size="md" justify="space-between" fullWidth>
        <Text c="dimmed">{hotkey} ? Not spotted</Text>
      </Button>
    );
  }
  return (
    <Button variant="light" size="md" h="auto" py="xs" fullWidth justify="space-between" disabled={disabled} onClick={onPick} styles={{ label: { whiteSpace: "normal", width: "100%" } }}>
      <Group justify="space-between" wrap="nowrap" w="100%">
        <Kbd size="xs" visibleFrom="sm">{hotkey}</Kbd>
        <Stack gap={2} align="flex-start" style={{ flex: 1 }}>
          <Text fw={600} size="sm" ta="left">{opt.label}</Text>
          <Group gap={6}>
            <Badge size="xs" variant="light" color={comfortColor[opt.comfort]}>{opt.comfort}</Badge>
            <Text size="xs" c="dimmed">{opt.detail}</Text>
          </Group>
          {opt.intentRevealed && <Text size="xs" c="teal" ta="left">Read: {opt.hidden}</Text>}
          {(kind === "final_ball" || kind === "take_on") && (
            <Text size="xs" ta="left">
              Leads to a <Text span fw={700} c={tierColor[chanceTier(opt.chanceXg)]}>{CHANCE_LABEL[chanceTier(opt.chanceXg)].toLowerCase()}</Text>
              {opt.shotOdds !== null && <> (about {pct(opt.shotOdds)} to score)</>}
            </Text>
          )}
        </Stack>
        {!timingOn && opt.shownOdds !== null && (
          <Stack gap={0} align="flex-end">
            <Text fw={700} size="lg">{pct(opt.shownOdds)}{opt.intentRevealed ? "" : "*"}</Text>
            {(kind === "final_ball" || kind === "take_on") && opt.shotOdds !== null && (
              <Text size="xs" c="dimmed">goal about {pct(opt.shownOdds * opt.shotOdds)}</Text>
            )}
          </Stack>
        )}
      </Group>
    </Button>
  );
}

export function MomentView({ setup, intro, homeName, awayName, onDone }: { setup: MomentSetup; intro: string; homeName: string; awayName: string; onDone: (r: MomentResult) => void }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [result, setResult] = useState<MomentResult | null>(null);
  const pick = (id: string) => {
    setChosen(id);
    if (!setup.timing.enabled) setResult(resolveMoment(setup, id, null));
  };
  const anyGuess = setup.options.some((o) => o.visible && !o.intentRevealed);
  useHotkeys([
    ...setup.options.map((o, i) => [String(i + 1), () => { if (!chosen && !result && o.visible) pick(o.id); }] as [string, () => void]),
    ["Enter", () => { if (result) onDone(result); }],
  ]);

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Badge size="lg" variant="filled">{KIND_LABEL[setup.kind]}</Badge>
        <Text size="sm" c="dimmed">{Math.ceil(setup.minute)}' · {homeName} v {awayName}</Text>
      </Group>
      <Group gap="xs">
        <Badge color={tierColor[chanceTier(setup.xg)]} variant="light">{CHANCE_LABEL[chanceTier(setup.xg)]}</Badge>
        <Text size="xs" c="dimmed">{setup.kind === "finish" || setup.kind === "penalty" ? "xG" : "If it works, up to"} {setup.xg.toFixed(2)} {setup.kind === "finish" || setup.kind === "penalty" ? "" : "xG"}</Text>
      </Group>
      <Text fw={600}>{intro}</Text>
      {setup.penalty && (
        <Text size="sm" c="dimmed">
          Scouting on the keeper: dives left {pct(setup.penalty.tendency.left)}, stays central {pct(setup.penalty.tendency.center)}, dives right {pct(setup.penalty.tendency.right)} of the time.
          {setup.penalty.revealed ? ` Your taker has read it: the keeper goes ${setup.penalty.dive}.` : ""}
        </Text>
      )}
      <Pitch setup={setup} chosen={chosen} />

      {!result && !chosen && (
        <Stack gap="xs">
          {setup.options.map((o) => (
            <OptionButton key={o.id} opt={o} kind={setup.kind} timingOn={setup.timing.enabled} disabled={false} hotkey={setup.options.indexOf(o) + 1} onPick={() => pick(o.id)} />
          ))}
          {anyGuess && !setup.timing.enabled && <Text size="xs" c="dimmed">* Odds are an average: your player has not read what the opponent intends.{setup.kind === "final_ball" || setup.kind === "take_on" ? " The goal figure is the odds of this move times a rough price of the shot that follows." : ""}</Text>}
        </Stack>
      )}

      {!result && chosen && setup.timing.enabled && (
        <TimingBar target={setup.timing.target} width={setup.timing.window} onTap={(error) => setResult(resolveMoment(setup, chosen, { error }))} />
      )}

      {result && (
        <Stack gap="xs">
          <Text fw={700} c={result.success ? "green" : "red"}>{result.reason}</Text>
          {result.reveal.map((r) => (
            <Text key={r} size="sm" c="dimmed">{r}</Text>
          ))}
          <Text size="xs" c="dimmed">Committed roll {result.roll.toFixed(2)} against {result.odds.toFixed(2)}. Setup {setup.hash}.</Text>
          <Button size="lg" onClick={() => onDone(result)} rightSection={<Kbd visibleFrom="sm">Enter</Kbd>}>Continue</Button>
        </Stack>
      )}
    </Stack>
  );
}
