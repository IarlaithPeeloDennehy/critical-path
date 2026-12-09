import fc from 'fast-check';
import { expect, test } from 'vitest';
import {
  blockingStates,
  criticalPath,
  deadlockedTasks,
  findCycles,
  isIncomplete,
} from '@/domain/graph';
import type { DependencyGraph } from '@/domain/graph';
import { g } from '../fixtures/graph';

/** 0-8 nodes, each possible edge present with probability ~0.3, random completion. */
const graphArb = fc.integer({ min: 0, max: 8 }).chain((n) =>
  fc
    .tuple(
      fc.array(
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: n, maxLength: n }),
        {
          minLength: n,
          maxLength: n,
        },
      ),
      fc.array(fc.boolean(), { minLength: n, maxLength: n }),
    )
    .map(([rolls, done]) => {
      const ids = Array.from({ length: n }, (_, i) => `t${i}`);
      const spec: Record<string, string[]> = {};
      ids.forEach((id, i) => {
        spec[id] = ids.filter((_, j) => rolls[i][j] < 0.3);
      });
      return g(spec, { done: ids.filter((_, i) => done[i]) });
    }),
);

function hasTopologicalOrder(graph: DependencyGraph): boolean {
  const pending = new Map(
    [...graph.nodes.keys()].map((id) => [id, graph.predecessors.get(id)?.size ?? 0]),
  );
  const queue = [...pending].filter(([, c]) => c === 0).map(([id]) => id);
  let seen = 0;
  for (let head = 0; head < queue.length; head++) {
    seen++;
    for (const next of graph.successors.get(queue[head]) ?? []) {
      const left = pending.get(next)! - 1;
      pending.set(next, left);
      if (left === 0) queue.push(next);
    }
  }
  return seen === graph.nodes.size;
}

function inScope(graph: DependencyGraph) {
  const deadlocked = deadlockedTasks(graph);
  return (id: string) => isIncomplete(graph.nodes.get(id)!) && !deadlocked.has(id);
}

test('findCycles is empty iff a topological sort of the full graph succeeds', () => {
  fc.assert(
    fc.property(graphArb, (graph) => {
      expect(findCycles(graph).length === 0).toBe(hasTopologicalOrder(graph));
    }),
  );
});

test('critical path is a valid path in the incomplete subgraph', () => {
  fc.assert(
    fc.property(graphArb, (graph) => {
      const { path, length } = criticalPath(graph);
      const ok = inScope(graph);
      expect(length).toBe(path.length);
      for (const id of path) expect(ok(id)).toBe(true);
      for (let i = 1; i < path.length; i++) {
        expect(graph.successors.get(path[i - 1])?.has(path[i])).toBe(true);
      }
    }),
  );
});

test('critical path length equals brute-force longest path over incomplete, non-deadlocked tasks', () => {
  fc.assert(
    fc.property(graphArb, (graph) => {
      const ok = inScope(graph);
      let best = 0;
      const walk = (id: string, visited: Set<string>): void => {
        best = Math.max(best, visited.size);
        for (const next of graph.successors.get(id) ?? []) {
          if (!ok(next) || visited.has(next)) continue;
          visited.add(next);
          walk(next, visited);
          visited.delete(next);
        }
      };
      for (const id of graph.nodes.keys()) if (ok(id)) walk(id, new Set([id]));
      expect(criticalPath(graph).length).toBe(best);
    }),
  );
});

test('blocking depth never exceeds critical path length - 1', () => {
  fc.assert(
    fc.property(graphArb, (graph) => {
      const { length } = criticalPath(graph);
      for (const state of blockingStates(graph).values()) {
        if (state.kind === 'blocked') expect(state.depth).toBeLessThanOrEqual(length - 1);
        if (state.kind === 'ready') expect(length).toBeGreaterThanOrEqual(1);
      }
    }),
  );
});
