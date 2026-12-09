import { activeCycleMembers, buildGraph, findCycles } from '@/domain/graph';
import type { DependencyGraph } from '@/domain/graph';
import { g } from '../fixtures/graph';

function expectValidLoop(graph: DependencyGraph, witness: string[]) {
  expect(witness.length).toBeGreaterThanOrEqual(2);
  expect(witness[0]).toBe(witness[witness.length - 1]);
  for (let i = 0; i < witness.length - 1; i++) {
    expect(graph.successors.get(witness[i])!.has(witness[i + 1])).toBe(true);
  }
}

test('length-1 cycle: self reference', () =>
  expect(findCycles(g({ A: ['A'] }))).toEqual([
    { id: 'A', members: ['A'], witness: ['A', 'A'], active: true },
  ]));

test('length-2 cycle', () => {
  const graph = g({ A: ['B'], B: ['A'] });
  const cycles = findCycles(graph);
  expect(cycles).toHaveLength(1);
  expect(cycles[0].members).toEqual(['A', 'B']);
  expect(cycles[0].id).toBe('A|B');
  expect(cycles[0].witness).toHaveLength(3);
  expect(cycles[0].witness[0]).toBe('A');
  expectValidLoop(graph, cycles[0].witness);
});

test('length-n cycle (5)', () => {
  const graph = g({ A: ['E'], B: ['A'], C: ['B'], D: ['C'], E: ['D'] });
  const cycles = findCycles(graph);
  expect(cycles).toHaveLength(1);
  expect(cycles[0].members).toHaveLength(5);
  expect(cycles[0].witness).toHaveLength(6);
  expectValidLoop(graph, cycles[0].witness);
});

test('no cycles in a DAG (diamond)', () => {
  expect(findCycles(g({ B: ['A'], C: ['A'], D: ['B', 'C'], A: [] }))).toEqual([]);
});

test('two disjoint cycles are reported separately', () => {
  const graph = g({ A: ['B'], B: ['A'], C: ['D'], D: ['C'] });
  const cycles = findCycles(graph);
  expect(cycles.map((c) => c.id)).toEqual(['A|B', 'C|D']);
  for (const c of cycles) expectValidLoop(graph, c.witness);
});

test('cycle with a tail reports only the loop members', () => {
  const graph = g({ A: ['C'], B: ['A'], C: ['B'], D: ['C'] });
  const cycles = findCycles(graph);
  expect(cycles).toHaveLength(1);
  expect(cycles[0].members).toEqual(['A', 'B', 'C']);
  expectValidLoop(graph, cycles[0].witness);
});

test('figure-8: two loops sharing a node form one component', () => {
  // loops A->B->C->A and A->D->E->A (edges blocker -> blocked)
  const graph = g({ B: ['A'], C: ['B'], A: ['C', 'E'], D: ['A'], E: ['D'] });
  const cycles = findCycles(graph);
  expect(cycles).toHaveLength(1);
  expect(cycles[0].members).toEqual(['A', 'B', 'C', 'D', 'E']);
  expect(cycles[0].witness).toHaveLength(4); // shortest loop through A
  expectValidLoop(graph, cycles[0].witness);
});

test('cycle broken by a completed task is inactive', () => {
  const cycles = findCycles(g({ A: ['C'], B: ['A'], C: ['B'] }, { done: ['B'] }));
  expect(cycles).toHaveLength(1);
  expect(cycles[0].active).toBe(false);
});

test('a cycle of completed tasks is inactive; an incomplete one is active', () => {
  const cycles = findCycles(g({ A: ['B'], B: ['A'], C: ['D'], D: ['C'] }, { done: ['A', 'B'] }));
  expect(cycles.map((c) => [c.id, c.active])).toEqual([
    ['A|B', false],
    ['C|D', true],
  ]);
});

test('an inner incomplete cycle makes a larger component active', () => {
  // component {A,B,C,D}: A<->B stays incomplete while C, D are done
  const cycles = findCycles(g({ A: ['B', 'D'], B: ['A'], C: ['B'], D: ['C'] }, { done: ['C'] }));
  expect(cycles).toHaveLength(1);
  expect(cycles[0].members).toEqual(['A', 'B', 'C', 'D']);
  expect(cycles[0].active).toBe(true);
});

test('activeCycleMembers excludes inactive cycles', () => {
  const graph = g({ A: ['B'], B: ['A'], C: ['D'], D: ['C'], E: ['D'] }, { done: ['A'] });
  expect([...activeCycleMembers(graph)].sort()).toEqual(['C', 'D']);
});

test('activeCycleMembers is empty for a DAG', () => {
  expect(activeCycleMembers(g({ B: ['A'], A: [] })).size).toBe(0);
});

test('results are sorted and deterministic across input orderings', () => {
  const a = g({ D: ['C'], C: ['D'], B: ['A'], A: ['B'], E: ['E'] });
  const b = g({ E: ['E'], A: ['B'], B: ['A'], C: ['D'], D: ['C'] });
  expect(findCycles(a)).toEqual(findCycles(b));
  expect(findCycles(a).map((c) => c.id)).toEqual(['A|B', 'C|D', 'E']);
});

test('cycle through an inaccessible (unknown-completion) node stays active', () => {
  const task = (id: string, dependsOn: string[], dependedOnBy: string[]) => ({
    id,
    name: id,
    completed: false,
    dependsOn,
    dependedOnBy,
    isMilestone: false,
  });
  const graph = buildGraph(
    [task('A', ['X'], ['B']), task('B', ['A'], ['X'])],
    [{ id: 'X', status: 'inaccessible' }],
  );
  // A blocks B blocks X blocks A
  expect(graph.nodes.get('X')!.completed).toBe('unknown');
  const cycles = findCycles(graph);
  expect(cycles).toHaveLength(1);
  expect(cycles[0].members).toEqual(['A', 'B', 'X']);
  expect(cycles[0].active).toBe(true);
});
