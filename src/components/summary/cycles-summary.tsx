import { Fragment } from 'react';
import type { Cycle, TaskId, TaskRow } from '@/domain/graph';
import { TaskLink } from '@/components/task-link';
import { SummarySection } from './section';

interface Props {
  cycles: Cycle[];
  rowsById: ReadonlyMap<TaskId, TaskRow>;
  onSelect: (id: TaskId) => void;
}

export function CyclesSummary({ cycles, rowsById, onSelect }: Props) {
  return (
    <SummarySection title="Cycles">
      {cycles.length === 0 ? (
        <p className="text-sm">No dependency cycles.</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {cycles.map((cycle) => (
            <li key={cycle.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span>
                {cycle.witness.map((id, i) => (
                  <Fragment key={i}>
                    {i > 0 && <span aria-hidden="true"> → </span>}
                    {i > 0 && <span className="sr-only"> then </span>}
                    <TaskLink id={id} rowsById={rowsById} onSelect={onSelect} />
                  </Fragment>
                ))}
              </span>
              <span
                className={`rounded border px-1.5 py-px text-xs ${
                  cycle.active
                    ? 'border-red-700 text-red-800 dark:border-red-400 dark:text-red-300'
                    : 'border-zinc-400 text-zinc-700 dark:border-zinc-600 dark:text-zinc-300'
                }`}
              >
                {cycle.active ? 'active' : 'inactive'}
              </span>
              {!cycle.active && (
                <span className="text-xs text-zinc-600 dark:text-zinc-400">
                  a completed task breaks this loop
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </SummarySection>
  );
}
