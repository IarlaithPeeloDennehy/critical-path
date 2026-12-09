import { buildGraph } from '@/domain/graph';
import type { DependencyGraph, ExternalTaskInput, TaskInput } from '@/domain/graph';

/**
 * Build a graph from a spec mapping each task id to the ids it depends on.
 * Ids that only appear as dependencies are dangling (not_fetched) unless listed
 * in `opts.external` (resolved) or `opts.unknown` (inaccessible).
 */
export function g(
  spec: Record<string, string[]>,
  opts: {
    done?: string[];
    unknown?: string[];
    external?: string[];
    due?: Record<string, string>;
  } = {},
): DependencyGraph {
  const done = new Set(opts.done ?? []);
  const dependents = new Map<string, string[]>();
  for (const [id, dependsOn] of Object.entries(spec)) {
    for (const dep of dependsOn) {
      if (!Object.hasOwn(spec, dep)) continue; // only project->project edges are mirrored
      dependents.set(dep, [...(dependents.get(dep) ?? []), id]);
    }
  }
  const tasks: TaskInput[] = Object.entries(spec).map(([id, dependsOn]) => ({
    id,
    name: id,
    completed: done.has(id),
    dependsOn,
    dependedOnBy: dependents.get(id) ?? [],
    isMilestone: false,
    ...(opts.due?.[id] !== undefined && { dueOn: opts.due[id] }),
  }));
  const externals: ExternalTaskInput[] = [
    ...(opts.external ?? []).map((id): ExternalTaskInput => ({
      id,
      status: 'resolved',
      name: id,
      completed: done.has(id),
    })),
    ...(opts.unknown ?? []).map((id): ExternalTaskInput => ({ id, status: 'inaccessible' })),
  ];
  return buildGraph(tasks, externals);
}
