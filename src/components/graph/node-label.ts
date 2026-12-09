import type { TaskRow } from '@/domain/graph';
import { statusText } from '@/components/status-label';
import { displayName } from '@/components/task-table/sort-filter';

/** Accessible name of a graph node: `{name}, {status}, blocked by {n}, blocks {m}`. */
export function nodeLabel(row: TaskRow): string {
  const status =
    row.completed === 'unknown'
      ? `${statusText(row.status, row.depth)} (status unknown)`
      : statusText(row.status, row.depth);
  return `${displayName(row)}, ${status}, blocked by ${row.blockedBy.length}, blocks ${row.blocks.length}`;
}
