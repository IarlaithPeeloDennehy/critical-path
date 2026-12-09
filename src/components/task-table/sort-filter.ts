import type { RowStatus, TaskRow } from '@/domain/graph';

export type SortKey = 'name' | 'status' | 'depth' | 'blockedBy' | 'blocks' | 'dueOn';
export type SortDir = 'asc' | 'desc';
export type Filter = 'all' | 'blocked' | 'critical' | 'cycle' | 'orphan';

const STATUS_ORDER: Record<RowStatus, number> = {
  ready: 0,
  blocked: 1,
  deadlocked: 2,
  complete: 3,
};

export function displayName(row: TaskRow): string {
  return row.name.trim() === '' ? '(untitled task)' : row.name;
}

type SortValue = string | number | null | undefined;

function valueOf(row: TaskRow, key: SortKey): SortValue {
  switch (key) {
    case 'name':
      return displayName(row).toLowerCase();
    case 'status':
      return STATUS_ORDER[row.status];
    case 'depth':
      return row.depth;
    case 'blockedBy':
      return row.blockedBy.length;
    case 'blocks':
      return row.blocks.length;
    case 'dueOn':
      return row.dueOn;
  }
}

function compareValues(a: NonNullable<SortValue>, b: NonNullable<SortValue>): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'en');
}

/** Stable. Null and undefined values go last in both directions. */
export function sortRows(rows: readonly TaskRow[], key: SortKey, dir: SortDir): TaskRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: valueOf(row, key) }))
    .sort((a, b) => {
      const aMissing = a.value === null || a.value === undefined;
      const bMissing = b.value === null || b.value === undefined;
      if (aMissing || bMissing)
        return aMissing === bMissing ? a.index - b.index : aMissing ? 1 : -1;
      return sign * compareValues(a.value!, b.value!) || a.index - b.index;
    })
    .map(({ row }) => row);
}

export function filterRows(rows: readonly TaskRow[], filter: Filter): TaskRow[] {
  switch (filter) {
    case 'all':
      return [...rows];
    case 'blocked':
      return rows.filter((r) => r.status === 'blocked' || r.status === 'deadlocked');
    case 'critical':
      return rows.filter((r) => r.criticalPathIndex !== null);
    case 'cycle':
      return rows.filter((r) => r.cycleIds.length > 0);
    case 'orphan':
      return rows.filter((r) => r.isOrphan);
  }
}
