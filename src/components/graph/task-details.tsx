import type { TaskId, TaskRow } from '@/domain/graph';
import { StatusLabel } from '@/components/status-label';
import { focusRing, TaskLink } from '@/components/task-link';
import { displayName } from '@/components/task-table/sort-filter';

interface Props {
  rowsById: ReadonlyMap<TaskId, TaskRow>;
  selectedId: TaskId | null;
  onSelect: (id: TaskId) => void;
}

function Links({
  title,
  ids,
  rowsById,
  onSelect,
}: {
  title: string;
  ids: TaskId[];
  rowsById: ReadonlyMap<TaskId, TaskRow>;
  onSelect: (id: TaskId) => void;
}) {
  return (
    <div>
      <h3 className="text-xs font-semibold tracking-wide text-zinc-600 uppercase dark:text-zinc-400">
        {title}
      </h3>
      {ids.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">None</p>
      ) : (
        <ul className="space-y-0.5 text-sm">
          {ids.map((id) => (
            <li key={id}>
              <TaskLink id={id} rowsById={rowsById} onSelect={onSelect} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Details for the selected graph node, with the same blocker and blocked links as the list. */
export function TaskDetails({ rowsById, selectedId, onSelect }: Props) {
  const row = selectedId === null ? undefined : rowsById.get(selectedId);
  return (
    <section
      aria-labelledby="task-details-heading"
      className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <h2 id="task-details-heading" className="mb-2 text-sm font-semibold">
        Selected task
      </h2>
      <div aria-live="polite" className="space-y-3">
        {row === undefined ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Select a task in the graph to see what it depends on and what it blocks.
          </p>
        ) : (
          <>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-medium">{displayName(row)}</span>
              <span className="text-sm">
                <StatusLabel status={row.status} depth={row.depth} completed={row.completed} />
              </span>
              {row.url !== undefined && (
                <a
                  href={row.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`rounded-sm text-sm text-blue-800 underline underline-offset-2 dark:text-blue-300 ${focusRing}`}
                >
                  Open in Asana<span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Links
                title="Depends on"
                ids={row.blockedBy}
                rowsById={rowsById}
                onSelect={onSelect}
              />
              <Links title="Blocks" ids={row.blocks} rowsById={rowsById} onSelect={onSelect} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}
