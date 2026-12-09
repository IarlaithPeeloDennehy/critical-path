import { nodeLabel } from '@/components/graph/node-label';
import { row } from './rows';

test('names the task, status, and blocker counts', () => {
  expect(
    nodeLabel(
      row('a', {
        name: 'Ship it',
        status: 'blocked',
        depth: 2,
        blockedBy: ['x', 'y'],
        blocks: ['z'],
      }),
    ),
  ).toBe('Ship it, Blocked (depth 2), blocked by 2, blocks 1');
});

test('uses the placeholder for an untitled task and plain status text', () => {
  expect(nodeLabel(row('a', { name: '  ', status: 'ready' }))).toBe(
    '(untitled task), Ready, blocked by 0, blocks 0',
  );
  expect(nodeLabel(row('b', { status: 'complete', depth: null, completed: true }))).toBe(
    'Task b, Done, blocked by 0, blocks 0',
  );
});

test('flags unknown completion like the status label does', () => {
  expect(nodeLabel(row('a', { completed: 'unknown', status: 'blocked', depth: 1 }))).toBe(
    'Task a, Blocked (depth 1) (status unknown), blocked by 0, blocks 0',
  );
});
