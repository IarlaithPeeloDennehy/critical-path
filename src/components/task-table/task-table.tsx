'use client';

import { useMemo, useState } from 'react';
import type { TaskId, TaskRow } from '@/domain/graph';
import { StatusLabel } from '@/components/status-label';
import { focusRing, TaskLink } from '@/components/task-link';
import {
  displayName,
  filterRows,
  sortRows,
  type Filter,
  type SortDir,
  type SortKey,
} from './sort-filter';

interface TaskTableProps {
  rows: TaskRow[];
  selectedId: TaskId | null;
  onSelect: (id: TaskId) => void;
}

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'critical', label: 'Critical path' },
  { value: 'cycle', label: 'In cycle' },
  { value: 'orphan', label: 'Orphans' },
];

const COLUMNS: Array<{ key: SortKey; label: string }> = [
  { key: 'name', label: 'Task' },
  { key: 'status', label: 'Status' },
  { key: 'depth', label: 'Depth' },
  { key: 'blockedBy', label: 'Depends on' },
  { key: 'blocks', label: 'Blocks' },
  { key: 'dueOn', label: 'Due' },
];

function SortGlyph({ dir }: { dir: SortDir | null }) {
  return (
    <svg
      width="10"
      height="12"
      viewBox="0 0 10 12"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      <path d="M5 1L1.5 4.5h7z" fill="currentColor" opacity={dir === 'asc' ? 1 : 0.3} />
      <path d="M5 11L1.5 7.5h7z" fill="currentColor" opacity={dir === 'desc' ? 1 : 0.3} />
    </svg>
  );
}

const sortedByOrigin = (rows: TaskRow[], key: SortKey, dir: SortDir) => [
  ...sortRows(
    rows.filter((r) => r.origin === 'project'),
    key,
    dir,
  ),
  ...sortRows(
    rows.filter((r) => r.origin !== 'project'),
    key,
    dir,
  ),
];

const none = (
  <>
    <span aria-hidden="true">—</span>
    <span className="sr-only">none</span>
  </>
);

export function TaskTable({ rows, selectedId, onSelect }: TaskTableProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir } | null>(null);
  const [lastSelected, setLastSelected] = useState(selectedId);

  const rowsById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const filtered = useMemo(() => filterRows(rows, filter), [rows, filter]);
  const visible = useMemo(
    () => (sort ? sortedByOrigin(filtered, sort.key, sort.dir) : filtered),
    [filtered, sort],
  );

  // A newly selected task that the current filter hides would have no row to highlight.
  if (selectedId !== lastSelected) {
    setLastSelected(selectedId);
    if (selectedId !== null && !filtered.some((r) => r.id === selectedId)) setFilter('all');
  }

  const toggleSort = (key: SortKey) =>
    setSort((current) => {
      if (current === null || current.key !== key) return { key, dir: 'asc' };
      if (current.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });

  const renderLinks = (ids: TaskId[]) =>
    ids.length === 0 ? (
      none
    ) : (
      <ul className="space-y-0.5">
        {ids.map((id) => (
          <li key={id}>
            <TaskLink id={id} rowsById={rowsById} onSelect={onSelect} />
          </li>
        ))}
      </ul>
    );

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Filter tasks" className="flex flex-wrap gap-2">
        {FILTERS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={`rounded-md border px-3 py-1 text-sm ${focusRing} ${
              filter === value
                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                : 'border-zinc-300 bg-transparent text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">
        Showing {visible.length} of {rows.length} tasks
      </p>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
          <caption className="sr-only">Tasks with status, depth, dependencies and due date</caption>
          <thead className="bg-zinc-50 dark:bg-zinc-900">
            <tr>
              {COLUMNS.map(({ key, label }) => {
                const dir = sort?.key === key ? sort.dir : null;
                return (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
                    className="px-3 py-2 font-medium"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(key)}
                      className={`inline-flex items-center gap-1.5 rounded-sm ${focusRing}`}
                    >
                      {label}
                      <SortGlyph dir={dir} />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {visible.map((row) => {
              const selected = row.id === selectedId;
              return (
                <tr
                  key={row.id}
                  id={`task-${row.id}`}
                  aria-selected={selected || undefined}
                  className={`scroll-mt-16 align-top ${
                    selected ? 'bg-blue-50 shadow-[inset_4px_0_0_#2563eb] dark:bg-blue-950/60' : ''
                  }`}
                >
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <button
                      type="button"
                      onClick={() => onSelect(row.id)}
                      className={`rounded-sm text-left font-medium hover:underline ${focusRing}`}
                    >
                      {displayName(row)}
                    </button>
                    <TaskMeta row={row} />
                  </th>
                  <td className="px-3 py-2">
                    <StatusLabel status={row.status} depth={row.depth} completed={row.completed} />
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    {row.depth === null ? none : row.depth}
                  </td>
                  <td className="px-3 py-2">{renderLinks(row.blockedBy)}</td>
                  <td className="px-3 py-2">{renderLinks(row.blocks)}</td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    {row.dueOn === undefined ? none : <time dateTime={row.dueOn}>{row.dueOn}</time>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {visible.length === 0 && <p className="text-sm">No tasks match this filter.</p>}
    </div>
  );
}

function TaskMeta({ row }: { row: TaskRow }) {
  const tags = [
    row.origin === 'external' && 'Outside project',
    row.origin === 'inaccessible' && 'Outside project (inaccessible)',
    row.isMilestone && 'Milestone',
    row.criticalPathIndex !== null && `Critical path, step ${row.criticalPathIndex + 1}`,
    row.cycleIds.length > 0 && 'In cycle',
    row.isOrphan && 'Orphan',
  ].filter((t): t is string => t !== false);
  if (tags.length === 0 && row.assignee === undefined) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
      {row.assignee !== undefined && <span>{row.assignee}</span>}
      {tags.map((tag) => (
        <span
          key={tag}
          className="rounded border border-zinc-300 px-1.5 py-px dark:border-zinc-700"
        >
          {tag}
        </span>
      ))}
    </div>
  );
}
