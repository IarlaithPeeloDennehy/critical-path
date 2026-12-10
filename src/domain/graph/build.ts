import type {
  DependencyGraph,
  Diagnostic,
  ExternalTaskInput,
  TaskId,
  TaskInput,
  TaskNode,
} from './types';

export function isIncomplete(node: TaskNode): boolean {
  return node.completed !== true;
}

export function incompleteIds(graph: DependencyGraph): TaskId[] {
  return [...graph.nodes.values()].filter(isIncomplete).map((node) => node.id);
}

interface EdgeSeen {
  blocker: TaskId;
  blocked: TaskId;
  fromBlocked: boolean; // listed in the blocked task's dependsOn
  fromBlocker: boolean; // listed in the blocker's dependedOnBy
}

function diagnosticKey(d: Diagnostic): [string, string, string] {
  switch (d.kind) {
    case 'self_reference':
      return [d.kind, d.task, ''];
    case 'asymmetric_edge':
      return [d.kind, d.blocker, d.blocked];
    default:
      return [d.kind, d.from, d.to];
  }
}

function compareDiagnostics(a: Diagnostic, b: Diagnostic): number {
  const ka = diagnosticKey(a);
  const kb = diagnosticKey(b);
  for (let i = 0; i < 3; i++) {
    if (ka[i] < kb[i]) return -1;
    if (ka[i] > kb[i]) return 1;
  }
  return 0;
}

export function buildGraph(
  tasks: readonly TaskInput[],
  externals: readonly ExternalTaskInput[] = [],
): DependencyGraph {
  const nodes = new Map<TaskId, TaskNode>();
  const projectTasks: TaskInput[] = [];
  for (const task of tasks) {
    if (nodes.has(task.id)) continue;
    projectTasks.push(task);
    nodes.set(task.id, {
      id: task.id,
      name: task.name,
      completed: task.completed,
      origin: 'project',
      isMilestone: task.isMilestone,
      ...(task.dueOn !== undefined && { dueOn: task.dueOn }),
      ...(task.startOn !== undefined && { startOn: task.startOn }),
      ...(task.url !== undefined && { url: task.url }),
      ...(task.assignee !== undefined && { assignee: task.assignee }),
    });
  }

  // Edges in insertion order, keyed by blocker -> blocked.
  const edges = new Map<string, EdgeSeen>();
  const touch = (blocker: TaskId, blocked: TaskId, side: 'fromBlocked' | 'fromBlocker') => {
    const key = JSON.stringify([blocker, blocked]);
    let edge = edges.get(key);
    if (!edge) {
      edge = { blocker, blocked, fromBlocked: false, fromBlocker: false };
      edges.set(key, edge);
    }
    edge[side] = true;
  };
  // [referencing project task, referenced id], deduplicated
  const references = new Map<string, [TaskId, TaskId]>();
  const reference = (from: TaskId, to: TaskId) => {
    if (!nodes.has(to)) references.set(JSON.stringify([from, to]), [from, to]);
  };

  for (const task of projectTasks) {
    for (const dep of task.dependsOn) {
      touch(dep, task.id, 'fromBlocked');
      reference(task.id, dep);
    }
    for (const dependent of task.dependedOnBy) {
      touch(task.id, dependent, 'fromBlocker');
      reference(task.id, dependent);
    }
  }

  const externalById = new Map<TaskId, ExternalTaskInput>();
  for (const ext of externals) {
    if (!externalById.has(ext.id)) externalById.set(ext.id, ext);
  }

  const referencedIds = [...new Set([...references.values()].map(([, to]) => to))].sort();
  for (const id of referencedIds) {
    const ext = externalById.get(id);
    if (ext && ext.status === 'resolved') {
      nodes.set(id, {
        id,
        name: ext.name ?? `Task ${id}`,
        completed: ext.completed ?? 'unknown',
        origin: 'external',
        isMilestone: false,
        ...(ext.dueOn !== undefined && { dueOn: ext.dueOn }),
        ...(ext.url !== undefined && { url: ext.url }),
      });
    } else {
      nodes.set(id, {
        id,
        name: `Task ${id}`,
        completed: 'unknown',
        origin: 'inaccessible',
        isMilestone: false,
        ...(ext?.url !== undefined && { url: ext.url }),
      });
    }
  }

  const successors = new Map<TaskId, Set<TaskId>>();
  const predecessors = new Map<TaskId, Set<TaskId>>();
  for (const id of nodes.keys()) {
    successors.set(id, new Set());
    predecessors.set(id, new Set());
  }

  const diagnostics: Diagnostic[] = [];
  for (const { blocker, blocked, fromBlocked, fromBlocker } of edges.values()) {
    successors.get(blocker)!.add(blocked);
    predecessors.get(blocked)!.add(blocker);
    if (blocker === blocked) {
      diagnostics.push({ kind: 'self_reference', task: blocker });
    } else if (
      nodes.get(blocker)!.origin === 'project' &&
      nodes.get(blocked)!.origin === 'project' &&
      fromBlocked !== fromBlocker
    ) {
      diagnostics.push({ kind: 'asymmetric_edge', blocker, blocked });
    }
  }

  for (const [from, to] of references.values()) {
    const origin = nodes.get(to)!.origin;
    if (origin === 'external') {
      diagnostics.push({ kind: 'external_reference', from, to });
    } else if (externalById.get(to)?.status === 'inaccessible') {
      diagnostics.push({ kind: 'inaccessible_reference', from, to });
    } else {
      diagnostics.push({ kind: 'not_fetched_reference', from, to });
    }
  }

  diagnostics.sort(compareDiagnostics);
  return { nodes, successors, predecessors, diagnostics };
}
