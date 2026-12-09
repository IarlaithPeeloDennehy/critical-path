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

test('1,000-node layout completes in under 2 s', () => {
  const rand = mulberry32(12345);
  const n = 1000;
  const tasks: TaskInput[] = [];
  for (let i = 0; i < n; i++) {
    const deps = new Set<string>();
    const count = i === 0 ? 0 : Math.floor(rand() * 4);
    for (let k = 0; k < count; k++) deps.add(`t${Math.floor(rand() * i)}`);
    tasks.push(task(`t${i}`, [...deps]));
  }
  const analysis = analysisOf(tasks);
  // Best of three: the first run pays JIT warm-up, and the full suite runs files in parallel,
  // so a single sample is noisy. A real regression slows every run.
  let best = Infinity;
  let result = layoutGraph(analysis);
  for (let run = 0; run < 3; run++) {
    const start = performance.now();
    result = layoutGraph(analysis);
    best = Math.min(best, performance.now() - start);
  }
  expect(result.nodes).toHaveLength(n);
  expect(result.edges.length).toBeGreaterThan(n / 2);
  expect(best).toBeLessThan(2000);
}, 20_000);
