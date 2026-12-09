import { isIncomplete } from './build';
import { deadlockedTasks } from './blocking';
import type { DependencyGraph, TaskId, TaskNode } from './types';

export interface CriticalPath {
  /** From first blocker to final task. */
  path: TaskId[];
  /** Sum of weights along `path`. */
  length: number;
  /** Deadlocked incomplete tasks left out of the analysis. */
  excludedCount: number;
}

export interface CriticalPathOptions {
  /**
   * Cost of a task. Must return a finite number. Ties are compared exactly,
   * so prefer integer weights.
   */
  weight?: (node: TaskNode) => number;
}

/** dueOn ascending (missing last), then id ascending. */
function compareNodes(a: TaskNode, b: TaskNode): number {
  if (a.dueOn !== b.dueOn) {
    if (a.dueOn === undefined) return 1;
    if (b.dueOn === undefined) return -1;
    return a.dueOn < b.dueOn ? -1 : 1;
  }
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/** Minimal binary min-heap, so the ready queue pops in tie-break order. */
class Heap {
  private items: TaskNode[] = [];
  get size(): number {
    return this.items.length;
  }
  push(node: TaskNode): void {
    const items = this.items;
    let i = items.length;
    items.push(node);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (compareNodes(items[parent], items[i]) <= 0) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }
  pop(): TaskNode {
    const items = this.items;
    const top = items[0];
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let min = i;
        if (l < items.length && compareNodes(items[l], items[min]) < 0) min = l;
        if (r < items.length && compareNodes(items[r], items[min]) < 0) min = r;
        if (min === i) break;
        [items[min], items[i]] = [items[i], items[min]];
        i = min;
      }
    }
    return top;
  }
}

export function criticalPath(
  graph: DependencyGraph,
  options: CriticalPathOptions = {},
): CriticalPath {
  const weight = options.weight ?? (() => 1);
  const deadlocked = deadlockedTasks(graph);

  // Incomplete, non-deadlocked nodes (externals included).
  const inScope = (id: TaskId): boolean => {
    const node = graph.nodes.get(id);
    return node !== undefined && isIncomplete(node) && !deadlocked.has(id);
  };

  const pending = new Map<TaskId, number>();
  const ready = new Heap();
  for (const [id, node] of graph.nodes) {
    if (!inScope(id)) continue;
    let count = 0;
    for (const pred of graph.predecessors.get(id) ?? []) if (inScope(pred)) count++;
    pending.set(id, count);
    if (count === 0) ready.push(node);
  }

  const dist = new Map<TaskId, number>();
  const via = new Map<TaskId, TaskId>();
  let end: TaskNode | undefined;

  while (ready.size > 0) {
    const node = ready.pop();
    let best: TaskNode | undefined;
    for (const predId of graph.predecessors.get(node.id) ?? []) {
      if (!inScope(predId)) continue;
      const pred = graph.nodes.get(predId)!;
      const d = dist.get(predId)!;
      if (
        !best ||
        d > dist.get(best.id)! ||
        (d === dist.get(best.id)! && compareNodes(pred, best) < 0)
      ) {
        best = pred;
      }
    }
    const total = weight(node) + (best ? dist.get(best.id)! : 0);
    dist.set(node.id, total);
    if (best) via.set(node.id, best.id);

    if (
      !end ||
      total > dist.get(end.id)! ||
      (total === dist.get(end.id)! && compareNodes(node, end) < 0)
    ) {
      end = node;
    }

    for (const next of graph.successors.get(node.id) ?? []) {
      if (!pending.has(next)) continue;
      const left = pending.get(next)! - 1;
      pending.set(next, left);
      if (left === 0) ready.push(graph.nodes.get(next)!);
    }
  }

  let excludedCount = 0;
  for (const id of deadlocked) if (isIncomplete(graph.nodes.get(id)!)) excludedCount++;

  if (!end) return { path: [], length: 0, excludedCount };

  const path: TaskId[] = [];
  for (let id: TaskId | undefined = end.id; id !== undefined; id = via.get(id)) path.push(id);
  path.reverse();
  return { path, length: dist.get(end.id)!, excludedCount };
}
