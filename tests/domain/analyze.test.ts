import { expect, test } from 'vitest';
import { analyze } from '@/domain/graph';
import { g } from '../fixtures/graph';

test('analysis survives a JSON round trip unchanged', () => {
  const a = analyze(g({ A: [], B: ['A'], C: ['C'] }));
  expect(JSON.parse(JSON.stringify(a))).toEqual(a);
});

test('rows carry status, depth, critical-path index and cycle ids', () => {
  const a = analyze(
    g({ A: [], B: ['A'], C: ['B'], D: ['E'], E: ['D'], F: ['E'], G: [], H: [] }, { done: ['H'] }),
  );
  const row = (id: string) => a.tasks.find((t) => t.id === id)!;
  expect(a.tasks.map((t) => t.id)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  expect(row('A')).toMatchObject({
    status: 'ready',
    depth: 0,
    criticalPathIndex: 0,
    blockedBy: [],
    blocks: ['B'],
  });
  expect(row('B')).toMatchObject({
    status: 'blocked',
    depth: 1,
    criticalPathIndex: 1,
    blockedBy: ['A'],
    blocks: ['C'],
  });
  expect(row('C')).toMatchObject({ status: 'blocked', depth: 2, criticalPathIndex: 2 });
  expect(row('D')).toMatchObject({
    status: 'deadlocked',
    depth: null,
    criticalPathIndex: null,
    cycleIds: [a.cycles[0].id],
  });
  expect(row('E').cycleIds).toEqual([a.cycles[0].id]);
  expect(row('F')).toMatchObject({ status: 'deadlocked', depth: null, cycleIds: [] });
  expect(row('G')).toMatchObject({
    status: 'ready',
    depth: 0,
    criticalPathIndex: null,
    isOrphan: true,
  });
  expect(row('H')).toMatchObject({
    status: 'complete',
    depth: null,
    criticalPathIndex: null,
    isOrphan: true,
  });
  expect(row('A').isOrphan).toBe(false);
});

test('rows list project tasks in input order, then non-project nodes by id', () => {
  const a = analyze(g({ Z: ['y', 'x'], B: [] }, { external: ['y'], unknown: ['x'] }));
  expect(a.tasks.map((t) => t.id)).toEqual(['Z', 'B', 'x', 'y']);
  expect(a.tasks.map((t) => t.origin)).toEqual(['project', 'project', 'inaccessible', 'external']);
});

test('optional fields are omitted rather than undefined', () => {
  const a = analyze(g({ A: [] }, { due: { A: '2026-01-02' } }));
  expect(a.tasks[0]).toHaveProperty('dueOn', '2026-01-02');
  expect(a.tasks[0]).not.toHaveProperty('url');
  expect(a.tasks[0]).not.toHaveProperty('assignee');
});

test('summary counts only project tasks; blocked includes deadlocked', () => {
  const a = analyze(g({ A: ['X'], B: ['A'], C: ['D'], D: ['C'], E: [] }, { external: ['X'] }));
  expect(a.tasks).toHaveLength(6);
  expect(a.summary).toEqual({
    taskCount: 5,
    cycleCount: 1,
    activeCycleCount: 1,
    // X -> A -> B: the external blocker is on the path, so it counts.
    criticalPathLength: 3,
    blockedCount: 4,
    deadlockedCount: 2,
    orphanCount: 1,
  });
});

test('empty project gives zero counts and no rows', () => {
  const a = analyze(g({}));
  expect(a.tasks).toEqual([]);
  expect(a.cycles).toEqual([]);
  expect(a.summary).toEqual({
    taskCount: 0,
    cycleCount: 0,
    activeCycleCount: 0,
    criticalPathLength: 0,
    blockedCount: 0,
    deadlockedCount: 0,
    orphanCount: 0,
  });
});
