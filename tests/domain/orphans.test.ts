import { expect, test } from 'vitest';
import { findOrphans } from '@/domain/graph';
import { g } from '../fixtures/graph';

test('isolated project tasks are orphans', () => {
  expect(findOrphans(g({ C: [], A: [], B: ['A'] }))).toEqual(['C']);
});

test('a task linked only to an external node is not an orphan', () => {
  expect(findOrphans(g({ A: ['X'] }, { external: ['X'] }))).toEqual([]);
});

test('external nodes are never orphans', () => {
  const graph = g({ A: ['Z', 'Y'], B: [] }, { external: ['Z'], unknown: ['Y'] });
  expect(graph.nodes.get('Z')?.origin).toBe('external');
  expect(graph.nodes.get('Y')?.origin).toBe('inaccessible');
  expect(findOrphans(graph)).toEqual(['B']);
});

test('orphans are sorted', () => {
  expect(findOrphans(g({ b: [], a: [], c: [] }))).toEqual(['a', 'b', 'c']);
});
