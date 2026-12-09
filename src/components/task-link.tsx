import type { TaskId, TaskRow } from '@/domain/graph';
import { displayName } from '@/components/task-table/sort-filter';

export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400';

interface TaskLinkProps {
  id: TaskId;
  rowsById: ReadonlyMap<TaskId, TaskRow>;
  onSelect: (id: TaskId) => void;
}

/** In-page link to a task's row. Completed tasks get a text "done" marker. */
export function TaskLink({ id, rowsById, onSelect }: TaskLinkProps) {
  const row = rowsById.get(id);
  if (row === undefined) return <span>{`Task ${id}`}</span>;
  return (
    <>
      <a
        href={`#task-${id}`}
        onClick={() => onSelect(id)}
        className={`rounded-sm text-blue-800 underline decoration-blue-800/40 underline-offset-2 hover:decoration-current dark:text-blue-300 dark:decoration-blue-300/40 ${focusRing}`}
      >
        {displayName(row)}
      </a>
      {row.completed === true && (
        <span className="ml-1 text-xs text-emerald-800 dark:text-emerald-300">(done)</span>
      )}
    </>
  );
}
