import { buildGraph } from '@/domain/graph';
import type { TaskInput } from '@/domain/graph';
import { g } from '../fixtures/graph';

function t(id: string, partial: Partial<TaskInput> = {}): TaskInput {
  return {
    id,
    name: id,
    completed: false,
    dependsOn: [],
    dependedOnBy: [],
    isMilestone: false,
    ...partial,
  };
}

test('edge from dependsOn points blocker -> blocked', () => {
  const graph = buildGraph([t('A', { dependsOn: ['B'] }), t('B')]);
  expect([...graph.successors.get('B')!]).toEqual(['A']);
  expect([...graph.predecessors.get('A')!]).toEqual(['B']);
});

test('edge seen from both sides is stored once and is not asymmetric', () => {
  const graph = buildGraph([t('A', { dependsOn: ['B'] }), t('B', { dependedOnBy: ['A'] })]);
  expect([...graph.successors.get('B')!]).toEqual(['A']);
  expect([...graph.predecessors.get('A')!]).toEqual(['B']);
  expect(graph.diagnostics).toEqual([]);
});

test('edge seen from one side only between project tasks is asymmetric', () => {
  const graph = buildGraph([t('A', { dependsOn: ['B'] }), t('B')]);
  expect(graph.diagnostics).toEqual([{ kind: 'asymmetric_edge', blocker: 'B', blocked: 'A' }]);
  const other = buildGraph([t('A'), t('B', { dependedOnBy: ['A'] })]);
  expect(other.diagnostics).toEqual([{ kind: 'asymmetric_edge', blocker: 'B', blocked: 'A' }]);
});

test('duplicate task ids keep the first occurrence', () => {
  const graph = buildGraph([
    t('A', { name: 'first', dependsOn: ['B'] }),
    t('A', { name: 'second', dependsOn: ['C'] }),
    t('B'),
    t('C'),
  ]);
  expect(graph.nodes.get('A')!.name).toBe('first');
  expect(graph.nodes.size).toBe(3);
  expect([...graph.successors.get('B')!]).toEqual(['A']);
  expect([...graph.successors.get('C')!]).toEqual([]);
});

test('self reference keeps the edge and adds one diagnostic', () => {
  const graph = buildGraph([t('A', { dependsOn: ['A'], dependedOnBy: ['A'] })]);
  expect([...graph.successors.get('A')!]).toEqual(['A']);
  expect(graph.diagnostics.filter((d) => d.kind === 'self_reference')).toHaveLength(1);
  expect(graph.diagnostics).toHaveLength(1);
});

test('resolved external becomes an external node with its status', () => {
  const graph = buildGraph(
    [t('A', { dependsOn: ['X'] })],
    [{ id: 'X', status: 'resolved', name: 'Outside', completed: false, url: 'http://x' }],
  );
  expect(graph.nodes.get('X')).toMatchObject({
    origin: 'external',
    name: 'Outside',
    completed: false,
    url: 'http://x',
  });
  expect(graph.diagnostics).toEqual([{ kind: 'external_reference', from: 'A', to: 'X' }]);
});

test('a resolved external keeps its due date; one without a date omits it', () => {
  const graph = buildGraph(
    [t('A', { dependsOn: ['X', 'Y'] })],
    [
      { id: 'X', status: 'resolved', name: 'X', completed: false, dueOn: '2026-02-01' },
      { id: 'Y', status: 'resolved', name: 'Y', completed: false },
    ],
  );
  expect(graph.nodes.get('X')).toHaveProperty('dueOn', '2026-02-01');
  expect(graph.nodes.get('Y')).not.toHaveProperty('dueOn');
});

test('inaccessible and missing externals become unknown nodes', () => {
  const graph = buildGraph(
    [t('A', { dependsOn: ['X', 'Y', 'Z'] })],
    [
      { id: 'X', status: 'inaccessible' },
      { id: 'Y', status: 'not_fetched' },
    ],
  );
  for (const id of ['X', 'Y', 'Z']) {
    expect(graph.nodes.get(id)).toMatchObject({
      origin: 'inaccessible',
      completed: 'unknown',
      name: `Task ${id}`,
    });
  }
  expect(graph.diagnostics).toEqual([
    { kind: 'inaccessible_reference', from: 'A', to: 'X' },
    { kind: 'not_fetched_reference', from: 'A', to: 'Y' },
    { kind: 'not_fetched_reference', from: 'A', to: 'Z' },
  ]);
});

test('dependent outside the project is discovered from dependedOnBy', () => {
  const graph = buildGraph(
    [t('A', { dependedOnBy: ['Z'] })],
    [{ id: 'Z', status: 'resolved', name: 'Z', completed: true }],
  );
  expect([...graph.successors.get('A')!]).toEqual(['Z']);
  expect(graph.nodes.get('Z')!.origin).toBe('external');
});

test('empty input gives an empty graph', () => {
  const graph = buildGraph([]);
  expect(graph.nodes.size).toBe(0);
  expect(graph.diagnostics).toEqual([]);
});

test('every node has successor and predecessor sets, project nodes first then externals sorted', () => {
  const graph = buildGraph([t('B', { dependsOn: ['Z', 'Y'] }), t('A')]);
  expect([...graph.nodes.keys()]).toEqual(['B', 'A', 'Y', 'Z']);
  for (const id of graph.nodes.keys()) {
    expect(graph.successors.has(id)).toBe(true);
    expect(graph.predecessors.has(id)).toBe(true);
  }
});

test('g() builds graphs from a dependency spec', () => {
  const graph = g(
    { A: ['B'], B: ['X', 'U', 'D'] },
    { done: ['B'], external: ['X'], unknown: ['U'] },
  );
  expect(graph.nodes.get('B')!.completed).toBe(true);
  expect(graph.nodes.get('X')!.origin).toBe('external');
  expect(graph.nodes.get('U')!.origin).toBe('inaccessible');
  expect(graph.nodes.get('D')!.origin).toBe('inaccessible');
  expect([...graph.successors.get('B')!]).toEqual(['A']);
});

test('g() graphs between project tasks have no asymmetric diagnostics', () => {
  expect(g({ A: [], B: ['A'] }).diagnostics).toEqual([]);
});
