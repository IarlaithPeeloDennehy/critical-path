import { analyze, buildGraph, type TaskInput } from '@/domain/graph';
import { chainTasks, ringTasks } from '../fixtures/large-graphs';

/** Best of three, after one warm-up run: a real regression slows every run. */
function bestOfThree(tasks: TaskInput[]): number {
  analyze(buildGraph(tasks));
  let best = Infinity;
  for (let run = 0; run < 3; run++) {
    const start = performance.now();
    analyze(buildGraph(tasks));
    best = Math.min(best, performance.now() - start);
  }
  return best;
}

test('building and analysing a 10,000-task chain takes under 1 s', () => {
  expect(bestOfThree(chainTasks(10_000))).toBeLessThan(1000);
}, 30_000);

test('building and analysing a 10,000-task ring takes under 1 s', () => {
  expect(bestOfThree(ringTasks(10_000))).toBeLessThan(1000);
}, 30_000);
