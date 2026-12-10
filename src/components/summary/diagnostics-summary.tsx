import type { Diagnostic } from '@/domain/graph';
import { SummarySection } from './section';

const LABELS: Record<Diagnostic['kind'], (n: number) => string> = {
  // The self-edge is kept: the task is a cycle of one, so it and everything downstream is deadlocked.
  self_reference: (n) =>
    n === 1
      ? '1 task depends on itself (shown as a cycle)'
      : `${n} tasks depend on themselves (shown as cycles)`,
  external_reference: (n) =>
    `${n} ${n === 1 ? 'reference' : 'references'} to tasks outside this project`,
  inaccessible_reference: (n) =>
    `${n} ${n === 1 ? 'reference' : 'references'} to tasks this token cannot access`,
  not_fetched_reference: (n) =>
    `${n} ${n === 1 ? 'reference' : 'references'} to outside tasks not looked up (lookup limit reached)`,
  asymmetric_edge: (n) =>
    `${n} ${n === 1 ? 'dependency' : 'dependencies'} recorded on only one of the two tasks`,
};

const ORDER = Object.keys(LABELS) as Diagnostic['kind'][];

export function DiagnosticsSummary({ diagnostics }: { diagnostics: Diagnostic[] }) {
  const counts = new Map<Diagnostic['kind'], number>();
  for (const d of diagnostics) counts.set(d.kind, (counts.get(d.kind) ?? 0) + 1);
  return (
    <SummarySection title="Diagnostics">
      {counts.size === 0 ? (
        <p className="text-sm">Nothing to report.</p>
      ) : (
        <ul className="list-disc space-y-0.5 pl-6 text-sm">
          {ORDER.filter((kind) => counts.has(kind)).map((kind) => (
            <li key={kind}>{LABELS[kind](counts.get(kind)!)}</li>
          ))}
        </ul>
      )}
    </SummarySection>
  );
}
