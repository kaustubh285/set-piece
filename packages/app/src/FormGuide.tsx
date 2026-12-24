import { Badge, Group } from "@mantine/core";
import { formColor, type FormMark } from "./form";

export function FormGuide({ marks }: { marks: FormMark[] }) {
  if (marks.length === 0) return <Badge size="xs" variant="outline" color="gray">No games</Badge>;
  return (
    <Group gap={3} wrap="nowrap" aria-label={`Last results: ${marks.join(" ")}`}>
      {marks.map((m, i) => <Badge key={i} size="xs" circle color={formColor[m]}>{m}</Badge>)}
    </Group>
  );
}
