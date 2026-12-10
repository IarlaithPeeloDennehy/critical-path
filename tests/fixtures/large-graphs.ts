import type { TaskInput } from '@/domain/graph';

const id = (i: number) => `n${String(i).padStart(5, '0')}`;

/** n tasks in one chain, n0 -> n1 -> ... (each blocks the next), with both sides of every edge recorded. */
export function chainTasks(n: number): TaskInput[] {
  return Array.from({ length: n }, (_, i) => ({
    id: id(i),
    name: id(i),
    completed: false,
    isMilestone: false,
    dependsOn: i > 0 ? [id(i - 1)] : [],
    dependedOnBy: i < n - 1 ? [id(i + 1)] : [],
  }));
}

/** n tasks in one loop: the chain plus an edge from the last task back to the first. */
export function ringTasks(n: number): TaskInput[] {
  return Array.from({ length: n }, (_, i) => ({
    id: id(i),
    name: id(i),
    completed: false,
    isMilestone: false,
    dependsOn: [id((i - 1 + n) % n)],
    dependedOnBy: [id((i + 1) % n)],
  }));
}
