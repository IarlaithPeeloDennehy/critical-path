import { analyze, buildGraph, type TaskInput } from '@/domain/graph';
import { layoutGraph } from '@/components/graph/layout';

function task(id: string, dependsOn: string[] = [], completed = false): TaskInput {
  return { id, name: id, completed, dependsOn, dependedOnBy: [], isMilestone: false };
}

function analysisOf(tasks: TaskInput[]) {
  return analyze(buildGraph(tasks));
}

/** Small deterministic PRNG so the performance test is reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('every row becomes a node and every blocker relation an edge', () => {
  const analysis = analysisOf([task('a'), task('b', ['a']), task('c', ['a', 'b'])]);
  const { nodes, edges } = layoutGraph(analysis);
  expect(nodes.map((n) => n.id).sort()).toEqual(['a', 'b', 'c']);
  expect(nodes.every((n) => n.row.id === n.id)).toBe(true);
  expect(edges.map((e) => `${e.source}>${e.target}`).sort()).toEqual(['a>b', 'a>c', 'b>c']);
  expect(new Set(edges.map((e) => e.id)).size).toBe(3);
});

test('blocker is left of blocked (rankdir LR)', () => {
  const { nodes, edges } = layoutGraph(
    analysisOf([task('a'), task('b', ['a']), task('c', ['b']), task('d', ['a'])]),
  );
  const x = new Map(nodes.map((n) => [n.id, n.x]));
  for (const e of edges) expect(x.get(e.source)!).toBeLessThan(x.get(e.target)!);
});

test.each([
  ['default settings', 40],
  ['fast settings', 400],
])('blocker is left of blocked on the %s branch', (_label, size) => {
  const rand = mulberry32(7);
  const tasks: TaskInput[] = [];
  for (let i = 0; i < size; i++) {
    const deps = new Set<string>();
    if (i > 0) for (let k = 0; k < 2; k++) deps.add(`t${Math.floor(rand() * i)}`);
    tasks.push(task(`t${i}`, [...deps]));
  }
  const { nodes, edges } = layoutGraph(analysisOf(tasks));
  expect(edges.length).toBeGreaterThan(size / 2);
  const x = new Map(nodes.map((n) => [n.id, n.x]));
  for (const e of edges) expect(x.get(e.source)!).toBeLessThan(x.get(e.target)!);
});

test('positions are finite top-left corners', () => {
  const { nodes } = layoutGraph(analysisOf([task('a'), task('b', ['a'])]));
  for (const n of nodes) {
    expect(Number.isFinite(n.x)).toBe(true);
    expect(Number.isFinite(n.y)).toBe(true);
  }
  // dagre centres nodes; top-left of the first rank is non-negative after the 220-wide shift.
  expect(Math.min(...nodes.map((n) => n.x))).toBeGreaterThanOrEqual(0);
});

test('critical-path edges are flagged', () => {
  // a -> b -> c is the longest chain; a -> d is a short branch.
  const { edges } = layoutGraph(
    analysisOf([task('a'), task('b', ['a']), task('c', ['b']), task('d', ['a'])]),
  );
  const flagged = edges.filter((e) => e.onCriticalPath).map((e) => `${e.source}>${e.target}`);
  expect(flagged.sort()).toEqual(['a>b', 'b>c']);
});

test('cycle edges are flagged and layout does not throw on cycles', () => {
  const analysis = analysisOf([
    task('a', ['c']),
    task('b', ['a']),
    task('c', ['b']),
    task('d', ['c']),
  ]);
  const { nodes, edges } = layoutGraph(analysis);
  expect(nodes).toHaveLength(4);
  const cycle = edges.filter((e) => e.inCycle).map((e) => `${e.source}>${e.target}`);
  expect(cycle.sort()).toEqual(['a>b', 'b>c', 'c>a']);
  expect(edges.find((e) => e.target === 'd')?.inCycle).toBe(false);
});

test('cycle edges say whether their cycle is still active', () => {
  const analysis = analysisOf([
    // Active: a -> b -> c -> a, all incomplete.
    task('a', ['c']),
    task('b', ['a']),
    task('c', ['b']),
    // Inactive: x -> y -> z -> x, with x completed.
    task('x', ['z'], true),
    task('y', ['x']),
    task('z', ['y']),
  ]);
  const { edges } = layoutGraph(analysis);
  const flag = (id: string) => edges.find((e) => e.id === id)!;
  for (const id of ['a->b', 'b->c', 'c->a']) {
    expect(flag(id)).toMatchObject({ inCycle: true, inActiveCycle: true });
  }
  for (const id of ['x->y', 'y->z', 'z->x']) {
    expect(flag(id)).toMatchObject({ inCycle: true, inActiveCycle: false });
  }
});

test('edges outside any cycle are not in an active cycle', () => {
  const { edges } = layoutGraph(analysisOf([task('a'), task('b', ['a'])]));
  expect(edges[0]).toMatchObject({ inCycle: false, inActiveCycle: false });
});

test('self-reference does not throw', () => {
  expect(() => layoutGraph(analysisOf([task('a', ['a'])]))).not.toThrow();
});

test('empty analysis gives an empty layout', () => {
  expect(layoutGraph(analysisOf([]))).toEqual({ nodes: [], edges: [] });
});
