import type { DependencyGraph, TaskId } from './types';

/** Project tasks with no dependency links in either direction, sorted by id. */
export function findOrphans(graph: DependencyGraph): TaskId[] {
  const orphans: TaskId[] = [];
  for (const [id, node] of graph.nodes) {
    if (node.origin !== 'project') continue;
    if ((graph.successors.get(id)?.size ?? 0) === 0 && (graph.predecessors.get(id)?.size ?? 0) === 0) {
      orphans.push(id);
    }
  }
  return orphans.sort();
}
