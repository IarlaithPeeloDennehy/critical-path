// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { DiagnosticsSummary } from '@/components/summary/diagnostics-summary';
import { SummaryStats } from '@/components/summary/summary-stats';

const stat = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling;

test('a self-reference is described as shown as a cycle, singular', () => {
  render(<DiagnosticsSummary diagnostics={[{ kind: 'self_reference', task: 'a' }]} />);
  expect(screen.getByText('1 task depends on itself (shown as a cycle)')).toBeInTheDocument();
  expect(screen.queryByText(/ignored/)).not.toBeInTheDocument();
});

test('self-references are described as shown as cycles, plural', () => {
  render(
    <DiagnosticsSummary
      diagnostics={[
        { kind: 'self_reference', task: 'a' },
        { kind: 'self_reference', task: 'b' },
      ]}
    />,
  );
  expect(screen.getByText('2 tasks depend on themselves (shown as cycles)')).toBeInTheDocument();
});

const summary = {
  taskCount: 20,
  cycleCount: 2,
  activeCycleCount: 1,
  criticalPathLength: 7,
  blockedCount: 13,
  deadlockedCount: 4,
  orphanCount: 2,
};

test('Blocked includes deadlocked tasks, shown as a subset', () => {
  render(<SummaryStats summary={summary} />);
  expect(stat('Blocked')).toHaveTextContent('13 (4 deadlocked)');
  expect(screen.queryByText('Deadlocked', { selector: 'dt' })).not.toBeInTheDocument();
});

test('Blocked shows a bare number when nothing is deadlocked', () => {
  render(<SummaryStats summary={{ ...summary, blockedCount: 3, deadlockedCount: 0 }} />);
  expect(stat('Blocked')).toHaveTextContent(/^3$/);
});
