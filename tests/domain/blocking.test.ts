import { blockingStates, deadlockedTasks } from '@/domain/graph';
import { g } from '../fixtures/graph';

test('chain A→B→C: depths 0,1,2', () => {
  const s = blockingStates(g({ A: [], B: ['A'], C: ['B'] }));
  expect(s.get('A')).toEqual({ kind: 'ready' });
  expect(s.get('B')).toEqual({ kind: 'blocked', depth: 1 });
  expect(s.get('C')).toEqual({ kind: 'blocked', depth: 2 });
});

test('diamond takes the longer branch', () => {
  const s = blockingStates(g({ A: [], B: ['A'], X: ['A'], C: ['X'], D: ['B', 'C'] }));
  expect(s.get('B')).toEqual({ kind: 'blocked', depth: 1 });
  expect(s.get('X')).toEqual({ kind: 'blocked', depth: 1 });
  expect(s.get('C')).toEqual({ kind: 'blocked', depth: 2 });
  expect(s.get('D')).toEqual({ kind: 'blocked', depth: 3 });
});

test('completed blocker does not block', () => {
  const s = blockingStates(g({ A: [], B: ['A'] }, { done: ['A'] }));
  expect(s.get('A')).toEqual({ kind: 'complete' });
  expect(s.get('B')).toEqual({ kind: 'ready' });
});

test('incomplete external blocker blocks', () => {
  const s = blockingStates(g({ B: ['E'] }, { external: ['E'] }));
  expect(s.get('E')).toEqual({ kind: 'ready' });
  expect(s.get('B')).toEqual({ kind: 'blocked', depth: 1 });
});

test('unknown-status blocker blocks', () => {
  const s = blockingStates(g({ B: ['E'] }, { unknown: ['E'] }));
  expect(s.get('B')).toEqual({ kind: 'blocked', depth: 1 });
});

test('cycle members and their descendants are deadlocked', () => {
  const graph = g({ A: ['C'], B: ['A'], C: ['B'], D: ['C'], F: [] });
  const s = blockingStates(graph);
  for (const id of ['A', 'B', 'C', 'D']) expect(s.get(id)).toEqual({ kind: 'deadlocked' });
  expect(s.get('F')).toEqual({ kind: 'ready' });
  expect(deadlockedTasks(graph)).toEqual(new Set(['A', 'B', 'C', 'D']));
});

test('task downstream of an inactive cycle is not deadlocked', () => {
  const graph = g({ A: ['B'], B: ['A'], D: ['B'] }, { done: ['A'] });
  const s = blockingStates(graph);
  expect(s.get('A')).toEqual({ kind: 'complete' });
  expect(s.get('B')).toEqual({ kind: 'ready' });
  expect(s.get('D')).toEqual({ kind: 'blocked', depth: 1 });
  expect(deadlockedTasks(graph).size).toBe(0);
});

test('a completed task downstream of a cycle is complete, not deadlocked', () => {
  const graph = g({ A: ['C'], B: ['A'], C: ['B'], D: ['C'] }, { done: ['D'] });
  const s = blockingStates(graph);
  expect(s.get('D')).toEqual({ kind: 'complete' });
  expect(s.get('A')).toEqual({ kind: 'deadlocked' });
  expect(deadlockedTasks(graph)).toEqual(new Set(['A', 'B', 'C']));
});

test('completing one member of a 3-cycle breaks the deadlock', () => {
  const graph = g({ A: ['C'], B: ['A'], C: ['B'] }, { done: ['A'] });
  const s = blockingStates(graph);
  expect(s.get('A')).toEqual({ kind: 'complete' });
  expect(s.get('B')).not.toEqual({ kind: 'deadlocked' });
  expect(s.get('C')).not.toEqual({ kind: 'deadlocked' });
  expect(deadlockedTasks(graph).size).toBe(0);
});

test('deadlock does not propagate through a completed task', () => {
  const graph = g({ A: ['A'], M: ['A'], N: ['M'] }, { done: ['M'] });
  const s = blockingStates(graph);
  expect(s.get('M')).toEqual({ kind: 'complete' });
  expect(s.get('N')).toEqual({ kind: 'ready' });
});

test('every node has an entry', () => {
  const graph = g({ A: [], B: ['A'], C: ['E'] }, { unknown: ['E'], done: ['A'] });
  expect([...blockingStates(graph).keys()].sort()).toEqual(['A', 'B', 'C', 'E']);
});
