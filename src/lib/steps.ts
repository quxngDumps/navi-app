import { addDays, dayKey } from './days';

/** Keep calendar gaps visible; a missing day is different from a reported zero. */
export function stepWindow(rows: { day: string; steps: number | null }[], end: Date, count: number) {
  const reported = new Map(rows.map(row => [row.day, row.steps]));
  return Array.from({ length: count }, (_, i) => {
    const day = dayKey(addDays(end, i - count + 1));
    return { day, steps: reported.get(day) ?? null };
  });
}

/** Baseline uses up to 14 complete reported days; null/missing readings never count as zero. */
export function typicalSteps(rows: { day: string; steps: number | null }[], today: string): number | null {
  const days = new Map<string, number>();
  for (const row of rows) if (row.day < today && row.steps !== null && Number.isFinite(row.steps) && row.steps >= 0) days.set(row.day, row.steps);
  const values = [...days].sort(([a], [b]) => b.localeCompare(a)).slice(0, 14).map(([, n]) => n).sort((a, b) => a - b);
  if (!values.length) return null;
  const mid = Math.floor(values.length / 2);
  return Math.round(values.length % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2);
}
