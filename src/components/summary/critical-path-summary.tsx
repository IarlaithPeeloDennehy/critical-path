import type { CriticalPath, TaskId, TaskRow } from '@/domain/graph';
import { TaskLink } from '@/components/task-link';
import { SummarySection } from './section';

interface Props {
  criticalPath: CriticalPath;
  rowsById: ReadonlyMap<TaskId, TaskRow>;
  onSelect: (id: TaskId) => void;
}

export function CriticalPathSummary({ criticalPath, rowsById, onSelect }: Props) {
  const { path, excludedCount } = criticalPath;
  return (
    <SummarySection title="Critical path">
      {path.length === 0 ? (
        <p className="text-sm">No incomplete tasks to put on a path.</p>
      ) : (
        <ol className="list-decimal space-y-0.5 pl-6 text-sm">
          {path.map((id) => (
            <li key={id}>
              <TaskLink id={id} rowsById={rowsById} onSelect={onSelect} />
            </li>
          ))}
        </ol>
      )}
      {excludedCount > 0 && (
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          {excludedCount} deadlocked {excludedCount === 1 ? 'task is' : 'tasks are'} excluded: they
          sit in or behind an active cycle, so no order is possible for them.
        </p>
      )}
    </SummarySection>
  );
}
