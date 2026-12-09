import { isIncomplete } from './build';
import { stronglyConnectedComponents } from './scc';
import type { DependencyGraph, TaskId } from './types';

export interface Cycle {
  id: string;
  members: TaskId[];
  /** Closed loop starting and ending at members[0], following blocker -> blocked edges. */
  witness: TaskId[];
  active: boolean;
}

function successorsOf(graph: DependencyGraph) {
  return (id: TaskId): Iterable<TaskId> => graph.successors.get(id) ?? [];
}

function isCycle(graph: DependencyGraph, component: readonly TaskId[]): boolean {
  return component.length >= 2 || (graph.successors.get(component[0])?.has(component[0]) ?? false);
}

/** Cyclic components of the subgraph induced by `nodeIds`. */
function cyclicComponents(graph: DependencyGraph, nodeIds: readonly TaskId[]): TaskId[][] {
  return stronglyConnectedComponents(nodeIds, successorsOf(graph)).filter((c) => isCycle(graph, c));
}

/** Shortest loop through `start` using only edges inside `component`. */
function shortestLoop(graph: DependencyGraph, component: readonly TaskId[], start: TaskId): TaskId[] {
  const inside = new Set(component);
  const parent = new Map<TaskId, TaskId>();
  const seen = new Set<TaskId>([start]);
  const queue: TaskId[] = [start];
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head];
    for (const next of [...(graph.successors.get(node) ?? [])].sort()) {
      if (!inside.has(next)) continue;
      if (next === start) {
        const loop = [start];
        for (let at = node; at !== start; at = parent.get(at)!) loop.push(at);
        loop.push(start);
        return loop.reverse();
      }
      if (seen.has(next)) continue;
      seen.add(next);
      parent.set(next, node);
      queue.push(next);
    }
  }
  throw new Error(`no loop through ${start}`);
}

export function findCycles(graph: DependencyGraph): Cycle[] {
  const allIds = [...graph.nodes.keys()];
  const incompleteIds = allIds.filter((id) => isIncomplete(graph.nodes.get(id)!));
  const activeComponents = cyclicComponents(graph, incompleteIds);

  return cyclicComponents(graph, allIds)
    .map((members): Cycle => {
      const memberSet = new Set(members);
      return {
        id: members.join('|'),
        members,
        witness: shortestLoop(graph, members, members[0]),
        active: activeComponents.some((c) => c.every((id) => memberSet.has(id))),
      };
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function activeCycleMembers(graph: DependencyGraph): Set<TaskId> {
  const incompleteIds = [...graph.nodes.keys()].filter((id) => isIncomplete(graph.nodes.get(id)!));
  return new Set(cyclicComponents(graph, incompleteIds).flat());
}
