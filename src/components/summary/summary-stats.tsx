import type { ProjectAnalysis } from '@/domain/graph';

export function SummaryStats({ summary }: { summary: ProjectAnalysis['summary'] }) {
  const stats: Array<[string, string]> = [
    ['Tasks', String(summary.taskCount)],
    [
      'Cycles',
      summary.cycleCount === 0 ? '0' : `${summary.cycleCount} (${summary.activeCycleCount} active)`,
    ],
    [
      'Critical path',
      `${summary.criticalPathLength} ${summary.criticalPathLength === 1 ? 'task' : 'tasks'}`,
    ],
    ['Blocked', String(summary.blockedCount)],
    ['Deadlocked', String(summary.deadlockedCount)],
    ['Orphaned', String(summary.orphanCount)],
  ];
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-zinc-600 dark:text-zinc-400">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
