'use client';

import dynamic from 'next/dynamic';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { ProjectAnalysis, TaskId } from '@/domain/graph';
import type { LoadedProject } from '@/server/load-project';
import { CriticalPathSummary } from '@/components/summary/critical-path-summary';
import { CyclesSummary } from '@/components/summary/cycles-summary';
import { DiagnosticsSummary } from '@/components/summary/diagnostics-summary';
import { SummaryStats } from '@/components/summary/summary-stats';
import { focusRing } from '@/components/task-link';
import { filterRows, type Filter } from '@/components/task-table/sort-filter';
import { TaskTable } from '@/components/task-table/task-table';

const DependencyGraph = dynamic(
  () => import('@/components/graph/dependency-graph').then((m) => m.DependencyGraph),
  { ssr: false, loading: () => <p className="text-sm">Loading graph…</p> },
);

type Tab = 'list' | 'graph';
const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'list', label: 'List' },
  { value: 'graph', label: 'Graph' },
];

interface Props {
  project: LoadedProject['project'];
  analysis: ProjectAnalysis;
}

export function AnalysisView({ project, analysis }: Props) {
  const [selectedId, setSelectedId] = useState<TaskId | null>(null);
  const [tab, setTab] = useState<Tab>('list');
  const [filter, setFilter] = useState<Filter>('all');
  // Bumped on every selection so re-selecting the same task still reveals its row.
  const [revealTick, setRevealTick] = useState(0);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ list: null, graph: null });
  const baseId = useId();
  const rowsById = useMemo(() => new Map(analysis.tasks.map((t) => [t.id, t])), [analysis.tasks]);

  // Selection is shared: reveal the selected task's row whenever the list is showing.
  useEffect(() => {
    if (selectedId !== null && tab === 'list') {
      document.getElementById(`task-${selectedId}`)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [selectedId, tab, revealTick]);

  // Every selection goes through here, so a row hidden by the filter is always brought back.
  const select = useCallback(
    (id: TaskId) => {
      setSelectedId(id);
      setRevealTick((n) => n + 1);
      if (!filterRows(analysis.tasks, filter).some((r) => r.id === id)) setFilter('all');
    },
    [analysis.tasks, filter],
  );

  // Summary links point at list rows, so following one shows the list.
  const selectFromSummary = useCallback(
    (id: TaskId) => {
      select(id);
      setTab('list');
    },
    [select],
  );

  const showList = useCallback(() => {
    setTab('list');
    tabRefs.current.list?.focus();
  }, []);

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = TABS.findIndex((t) => t.value === tab);
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (index + 1) % TABS.length;
        break;
      case 'ArrowLeft':
        next = (index - 1 + TABS.length) % TABS.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = TABS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setTab(TABS[next].value);
    tabRefs.current[TABS[next].value]?.focus();
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
        {project.url !== undefined && (
          <a
            href={project.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800 ${focusRing}`}
          >
            Open in Asana<span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </header>

      {analysis.summary.taskCount === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 p-8 text-center dark:border-zinc-700">
          <p className="font-medium">This project has no tasks.</p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Add tasks and dependencies in Asana, then reload to see the analysis.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
            <SummaryStats summary={analysis.summary} />
            <CyclesSummary
              cycles={analysis.cycles}
              rowsById={rowsById}
              onSelect={selectFromSummary}
            />
            <CriticalPathSummary
              criticalPath={analysis.criticalPath}
              rowsById={rowsById}
              onSelect={selectFromSummary}
            />
            <DiagnosticsSummary diagnostics={analysis.diagnostics} />
          </div>

          <div>
            <div
              role="tablist"
              aria-label="Views"
              className="flex gap-1 border-b border-zinc-200 dark:border-zinc-800"
            >
              {TABS.map(({ value, label }) => (
                <button
                  key={value}
                  ref={(el) => {
                    tabRefs.current[value] = el;
                  }}
                  role="tab"
                  type="button"
                  id={`${baseId}-tab-${value}`}
                  aria-selected={tab === value}
                  aria-controls={`${baseId}-panel-${value}`}
                  tabIndex={tab === value ? 0 : -1}
                  onClick={() => setTab(value)}
                  onKeyDown={onTabKeyDown}
                  className={`-mb-px rounded-t-md border-b-2 px-4 py-2 text-sm font-medium ${focusRing} ${
                    tab === value
                      ? 'border-blue-600 text-zinc-950 dark:border-blue-400 dark:text-zinc-50'
                      : 'border-transparent text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div
              role="tabpanel"
              id={`${baseId}-panel-list`}
              aria-labelledby={`${baseId}-tab-list`}
              hidden={tab !== 'list'}
              className="pt-4"
            >
              <TaskTable
                rows={analysis.tasks}
                selectedId={selectedId}
                onSelect={select}
                filter={filter}
                onFilterChange={setFilter}
              />
            </div>
            <div
              role="tabpanel"
              id={`${baseId}-panel-graph`}
              aria-labelledby={`${baseId}-tab-graph`}
              hidden={tab !== 'graph'}
              className="pt-4"
            >
              {tab === 'graph' && (
                <DependencyGraph
                  analysis={analysis}
                  selectedId={selectedId}
                  onSelect={select}
                  onShowList={showList}
                />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
