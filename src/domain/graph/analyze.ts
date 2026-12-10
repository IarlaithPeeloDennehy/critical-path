import { blockingStates } from './blocking';
import { criticalPath } from './critical-path';
import type { CriticalPath } from './critical-path';
import { findCycles } from './cycles';
import type { Cycle } from './cycles';
import { findOrphans } from './orphans';
import type { Completion, DependencyGraph, Diagnostic, TaskId, TaskNode } from './types';

export type RowStatus = 'complete' | 'ready' | 'blocked' | 'deadlocked';

export interface TaskRow {
  id: TaskId;
  name: string;
  url?: string;
  origin: TaskNode['origin'];
  completed: Completion;
  isMilestone: boolean;
  dueOn?: string;
  assignee?: string;
  status: RowStatus;
  /** 0 when ready, n when blocked, null when complete or deadlocked. */
  depth: number | null;
  /** Sorted. */
  blockedBy: TaskId[];
  /** Sorted. */
  blocks: TaskId[];
  /** 0-based position on the critical path. */
  criticalPathIndex: number | null;
  cycleIds: string[];
  isOrphan: boolean;
}

export interface ProjectAnalysis {
  /** Project tasks first (input order), then other nodes by id. */
  tasks: TaskRow[];
  cycles: Cycle[];
  criticalPath: CriticalPath;
  diagnostics: Diagnostic[];
  /**
   * Task counts (`taskCount`, `blockedCount`, `deadlockedCount`, `orphanCount`) cover project-origin rows
   * only. `cycleCount`, `activeCycleCount` and `criticalPathLength` describe the whole graph, so a cycle or
   * the critical path may include tasks outside the project.
   */
  summary: {
    taskCount: number;
    cycleCount: number;
    activeCycleCount: number;
    /** Tasks on the critical path, external ones included. */
    criticalPathLength: number;
    /** Status `blocked` or `deadlocked` (depth >= 1, or deadlocked), matching the Blocked filter. */
    blockedCount: number;
    /** The deadlocked subset of `blockedCount`. */
    deadlockedCount: number;
    orphanCount: number;
  };
}

export function analyze(graph: DependencyGraph): ProjectAnalysis {
  const cycles = findCycles(graph);
  const states = blockingStates(graph);
  const critical = criticalPath(graph);
  const orphans = new Set(findOrphans(graph));
  const pathIndex = new Map(critical.path.map((id, i) => [id, i]));

  const cycleIdsOf = new Map<TaskId, string[]>();
  for (const cycle of cycles) {
    for (const member of cycle.members) {
      cycleIdsOf.set(member, [...(cycleIdsOf.get(member) ?? []), cycle.id]);
    }
  }

  const nodes = [...graph.nodes.values()];
  const ordered = [
    ...nodes.filter((n) => n.origin === 'project'),
    ...nodes
      .filter((n) => n.origin !== 'project')
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  ];

  const tasks = ordered.map((node): TaskRow => {
    const state = states.get(node.id)!;
    return {
      id: node.id,
      name: node.name,
      ...(node.url !== undefined && { url: node.url }),
      origin: node.origin,
      completed: node.completed,
      isMilestone: node.isMilestone,
      ...(node.dueOn !== undefined && { dueOn: node.dueOn }),
      ...(node.assignee !== undefined && { assignee: node.assignee }),
      status: state.kind,
      depth: state.kind === 'ready' ? 0 : state.kind === 'blocked' ? state.depth : null,
      blockedBy: [...(graph.predecessors.get(node.id) ?? [])].sort(),
      blocks: [...(graph.successors.get(node.id) ?? [])].sort(),
      criticalPathIndex: pathIndex.get(node.id) ?? null,
      cycleIds: [...(cycleIdsOf.get(node.id) ?? [])].sort(),
      isOrphan: orphans.has(node.id),
    };
  });

  const projectRows = tasks.filter((t) => t.origin === 'project');
  return {
    tasks,
    cycles,
    criticalPath: critical,
    diagnostics: graph.diagnostics,
    summary: {
      taskCount: projectRows.length,
      cycleCount: cycles.length,
      activeCycleCount: cycles.filter((c) => c.active).length,
      criticalPathLength: critical.length,
      blockedCount: projectRows.filter((t) => t.status === 'blocked' || t.status === 'deadlocked')
        .length,
      deadlockedCount: projectRows.filter((t) => t.status === 'deadlocked').length,
      orphanCount: projectRows.filter((t) => t.isOrphan).length,
    },
  };
}
