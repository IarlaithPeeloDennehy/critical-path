import { criticalPath } from '@/domain/graph';
import { g } from '../fixtures/graph';

test('linear chain is the whole chain', () =>
  expect(criticalPath(g({ A: [], B: ['A'], C: ['B'] }))).toEqual({
    path: ['A', 'B', 'C'],
    length: 3,
    excludedCount: 0,
  }));

test('diamond picks the longer branch', () =>
  expect(criticalPath(g({ A: [], B: ['A'], X: ['A'], Y: ['X'], D: ['B', 'Y'] }))).toEqual({
    path: ['A', 'X', 'Y', 'D'],
    length: 4,
    excludedCount: 0,
  }));

test('disconnected subgraphs: the longest component wins', () =>
  expect(criticalPath(g({ A: [], B: ['A'], P: [], Q: ['P'], R: ['Q'] }))).toEqual({
    path: ['P', 'Q', 'R'],
    length: 3,
    excludedCount: 0,
  }));

test('ties are broken by due date then id, independent of input order', () => {
  const due = { B: '2026-01-01', Y: '2026-02-01' };
  const forward = g({ A: [], B: ['A'], X: [], Y: ['X'] }, { due });
  const reversed = g({ Y: ['X'], X: [], B: ['A'], A: [] }, { due });
  expect(criticalPath(forward).path).toEqual(['A', 'B']);
  expect(criticalPath(reversed).path).toEqual(['A', 'B']);
  // no due dates: id ascending; a missing due date loses to a present one
  expect(criticalPath(g({ Y: ['X'], X: [], B: ['A'], A: [] })).path).toEqual(['A', 'B']);
  expect(
    criticalPath(g({ A: [], B: ['A'], X: [], Y: ['X'] }, { due: { Y: '2026-02-01' } })).path,
  ).toEqual(['X', 'Y']);
});

test('ties between equal-length predecessors use the same order', () => {
  const graph = g({ A: [], B: [], C: ['A', 'B'] }, { due: { B: '2026-01-01', A: '2026-03-01' } });
  expect(criticalPath(graph).path).toEqual(['B', 'C']);
});

test('completed tasks are dropped', () =>
  expect(criticalPath(g({ A: [], B: ['A'], C: ['B'] }, { done: ['A'] }))).toEqual({
    path: ['B', 'C'],
    length: 2,
    excludedCount: 0,
  }));

test('deadlocked tasks are excluded and counted', () =>
  expect(criticalPath(g({ A: ['C'], B: ['A'], C: ['B'], D: ['C'], E: ['F'], F: [] }))).toEqual({
    path: ['F', 'E'],
    length: 2,
    excludedCount: 4,
  }));

test('externals take part in the path', () =>
  expect(criticalPath(g({ B: ['E'] }, { external: ['E'] })).path).toEqual(['E', 'B']));

test('custom weight changes the winner', () => {
  const graph = g({ A: [], B: ['A'], X: [] });
  const weights: Record<string, number> = { A: 1, B: 1, X: 5 };
  expect(criticalPath(graph).path).toEqual(['A', 'B']);
  expect(criticalPath(graph, { weight: (n) => weights[n.id] })).toEqual({
    path: ['X'],
    length: 5,
    excludedCount: 0,
  });
});

test('empty graph', () =>
  expect(criticalPath(g({}))).toEqual({ path: [], length: 0, excludedCount: 0 }));

test('everything completed gives an empty path', () =>
  expect(criticalPath(g({ A: [] }, { done: ['A'] }))).toEqual({
    path: [],
    length: 0,
    excludedCount: 0,
  }));

test('single node', () =>
  expect(criticalPath(g({ A: [] }))).toEqual({ path: ['A'], length: 1, excludedCount: 0 }));
