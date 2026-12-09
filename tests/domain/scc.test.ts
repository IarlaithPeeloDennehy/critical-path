import { stronglyConnectedComponents } from '@/domain/graph';

function fromEdges(edges: Record<string, string[]>) {
  return (id: string) => edges[id] ?? [];
}

test('10 000-node chain completes without stack overflow', () => {
  const ids = Array.from({ length: 10_000 }, (_, i) => `n${String(i).padStart(5, '0')}`);
  const next = new Map<string, string[]>();
  ids.forEach((id, i) => next.set(id, i < ids.length - 1 ? [ids[i + 1]] : []));
  const components = stronglyConnectedComponents(ids, (id) => next.get(id) ?? []);
  expect(components).toHaveLength(10_000);
});

test('10 000-node ring is a single component', () => {
  const ids = Array.from({ length: 10_000 }, (_, i) => `n${String(i).padStart(5, '0')}`);
  const next = new Map<string, string[]>();
  ids.forEach((id, i) => next.set(id, [ids[(i + 1) % ids.length]]));
  const components = stronglyConnectedComponents(ids, (id) => next.get(id) ?? []);
  expect(components).toHaveLength(1);
  expect(components[0]).toEqual(ids);
});

test('ignores successors outside the given node set', () => {
  const components = stronglyConnectedComponents(
    ['A', 'B'],
    fromEdges({ A: ['B', 'X'], B: ['A', 'X'], X: ['A'] }),
  );
  expect(components).toEqual([['A', 'B']]);
});

test('components are sorted by id internally', () => {
  const components = stronglyConnectedComponents(
    ['C', 'A', 'B'],
    fromEdges({ C: ['A'], A: ['B'], B: ['C'] }),
  );
  expect(components).toEqual([['A', 'B', 'C']]);
});

test('separates distinct components and singletons', () => {
  const components = stronglyConnectedComponents(
    ['A', 'B', 'C', 'D'],
    fromEdges({ A: ['B'], B: ['A', 'C'], C: ['D'] }),
  );
  const sorted = components.map((c) => c.join(',')).sort();
  expect(sorted).toEqual(['A,B', 'C', 'D']);
});

test('empty input gives no components', () => {
  expect(stronglyConnectedComponents([], () => [])).toEqual([]);
});

test('cross edge into an already-finished component keeps singletons', () => {
  const components = stronglyConnectedComponents(
    ['A', 'B', 'C'],
    fromEdges({ A: ['C'], B: ['C'] }),
  );
  expect(components.map((c) => c.join(',')).sort()).toEqual(['A', 'B', 'C']);
});
