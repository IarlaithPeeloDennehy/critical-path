import { incompleteIds, isIncomplete } from './build';
import { activeCycleMembers } from './cycles';
import type { DependencyGraph, TaskId } from './types';

export type BlockingState =
  | { kind: 'complete' }
  | { kind: 'ready' }
  | { kind: 'blocked'; depth: number }
  | { kind: 'deadlocked' };

/** Active-cycle members plus everything downstream of them through incomplete tasks. */
export function deadlockedTasks(graph: DependencyGraph): Set<TaskId> {
  const deadlocked = activeCycleMembers(graph);
  const queue = [...deadlocked];
  for (let head = 0; head < queue.length; head++) {
    for (const next of graph.successors.get(queue[head]) ?? []) {
      if (deadlocked.has(next) || !isIncomplete(graph.nodes.get(next)!)) continue;
      deadlocked.add(next);
      queue.push(next);
    }
  }
  return deadlocked;
}

export function blockingStates(graph: DependencyGraph): Map<TaskId, BlockingState> {
  const deadlocked = deadlockedTasks(graph);
  const states = new Map<TaskId, BlockingState>();
  const depth = new Map<TaskId, number>();
  const pending = new Map<TaskId, number>(); // incomplete predecessors not yet resolved
  const queue: TaskId[] = [];

  for (const [id, node] of graph.nodes) {
    if (!isIncomplete(node)) states.set(id, { kind: 'complete' });
    else if (deadlocked.has(id)) states.set(id, { kind: 'deadlocked' });
  }

  for (const id of incompleteIds(graph)) {
    if (deadlocked.has(id)) continue;
    let count = 0;
    for (const pred of graph.predecessors.get(id) ?? []) {
      if (isIncomplete(graph.nodes.get(pred)!)) count++;
    }
    pending.set(id, count);
    if (count === 0) queue.push(id);
  }

  for (let head = 0; head < queue.length; head++) {
    const id = queue[head];
    const d = depth.get(id) ?? 0;
    states.set(id, d === 0 ? { kind: 'ready' } : { kind: 'blocked', depth: d });
    for (const next of graph.successors.get(id) ?? []) {
      if (!pending.has(next)) continue; // complete or deadlocked
      depth.set(next, Math.max(depth.get(next) ?? 0, d + 1));
      const left = pending.get(next)! - 1;
      pending.set(next, left);
      if (left === 0) queue.push(next);
    }
  }
  return states;
}
