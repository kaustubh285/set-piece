import { Alert, Badge, Button, Card, FileButton, Group, List, Stack, Text, Title } from "@mantine/core";
import { TIER_NAMES, WEEKS, exportSave, importSave, saveFileName, type SaveSummary, type SeasonState, type Settings } from "@lets-fm/engine";
import { useState } from "react";
import { downloadText } from "./download";
import { markExported, savedSize, type SaveStatus } from "./storage";

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

/** Download the career as a file the player keeps. */
export function ExportButton({ season, settings, label = "Download a backup", variant = "default", onDone }: { season: SeasonState; settings: Settings; label?: string; variant?: string; onDone?: (name: string) => void }) {
  const [done, setDone] = useState<string | null>(null);
  return (
    <Stack gap={4} align="flex-start">
      <Button
        variant={variant}
        onClick={() => {
          const name = saveFileName(season);
          downloadText(name, exportSave(season, settings));
          markExported(season.year);
          setDone(name);
          onDone?.(name);
        }}
      >
        {label}
      </Button>
      {done && <Text size="xs" c="teal">Downloaded {done}. Keep it somewhere safe.</Text>}
    </Stack>
  );
}

const describe = (s: SaveSummary) => `${s.manager} at ${s.club}, ${TIER_NAMES[s.tier] ?? "?"} tier, season ${s.year}${s.phase === "offseason" ? " (off-season)" : s.phase === "sacked" ? " (dismissed)" : `, week ${Math.min(s.week + 1, WEEKS)}`}`;

type Loaded = Extract<ReturnType<typeof importSave>, { ok: true }>;

/** Choose a save file, read it, say what is in it, and only then load it. */
export function ImportPanel({ onLoaded, replacing, label = "Load a career from a file" }: { onLoaded: (season: SeasonState, settings: Settings) => void; replacing: boolean; label?: string }) {
  const [error, setError] = useState<{ error: string; details: string[] } | null>(null);
  const [loaded, setLoaded] = useState<{ file: string; result: Loaded } | null>(null);

  async function read(file: File | null) {
    setError(null);
    setLoaded(null);
    if (!file) return;
    try {
      const r = importSave(await file.text());
      if (r.ok) setLoaded({ file: file.name, result: r });
      else setError({ error: r.error, details: r.details });
    } catch {
      setError({ error: "The file could not be read.", details: [] });
    }
  }

  return (
    <Stack gap="xs" align="flex-start">
      <FileButton onChange={read} accept="application/json,.json">
        {(props) => <Button variant="default" {...props}>{label}</Button>}
      </FileButton>
      {error && (
        <Alert color="red" title={error.error} w="100%">
          {error.details.length > 0 && <List size="sm" spacing={2}>{error.details.map((d, i) => <List.Item key={i}>{d}</List.Item>)}</List>}
        </Alert>
      )}
      {loaded && (
        <Card withBorder padding="sm" w="100%">
          <Text size="xs" c="dimmed">{loaded.file}</Text>
          <Text fw={600}>{describe(loaded.result.summary)}</Text>
          {loaded.result.migratedFrom !== null && <Badge mt={4} variant="light" color="grape">Upgraded from an older save format</Badge>}
          {loaded.result.warnings.map((w, i) => <Text key={i} size="xs" c="orange.8" mt={4}>{w}</Text>)}
          {replacing && <Text size="sm" c="red.7" mt="xs">This replaces the career you have open now. Download a backup of it first if you want to keep it.</Text>}
          <Group mt="xs">
            <Button color={replacing ? "red" : undefined} onClick={() => { onLoaded(loaded.result.season, loaded.result.settings); setLoaded(null); }}>{replacing ? "Replace my career with this" : "Load this career"}</Button>
            <Button variant="default" onClick={() => setLoaded(null)}>Cancel</Button>
          </Group>
        </Card>
      )}
    </Stack>
  );
}

/** The Settings card: where the data lives, backup, restore. */
export function DataCard({ season, settings, status, onLoaded }: { season: SeasonState; settings: Settings; status: SaveStatus | null; onLoaded: (season: SeasonState, settings: Settings) => void }) {
  return (
    <Card withBorder padding="md" data-testid="data-card">
      <Title order={5} mb={4}>Your career data</Title>
      <Text size="sm" c="dimmed" mb="xs">
        Your career is saved in this browser only. It is not sent anywhere, and no server holds it. A backup file is yours to keep, move to another browser or computer, or share. Clearing this site's data, or switching browsers, removes the browser copy, so download a backup now and then.
      </Text>
      <Group gap="xs" mb="sm">
        {status?.ok ? <Badge variant="light" color="teal">Saved {new Date(status.at).toLocaleTimeString()} ({kb(savedSize())})</Badge> : status ? <Badge color="red">Not saving: {status.reason}</Badge> : null}
      </Group>
      <Stack gap="sm">
        <ExportButton season={season} settings={settings} label="Download a backup file" variant="light" />
        <ImportPanel replacing onLoaded={onLoaded} label="Restore from a backup file" />
      </Stack>
    </Card>
  );
}
