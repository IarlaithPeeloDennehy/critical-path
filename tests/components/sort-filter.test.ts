import type { TaskRow } from '@/domain/graph';
import { displayName, filterRows, sortRows } from '@/components/task-table/sort-filter';

function row(id: string, over: Partial<TaskRow> = {}): TaskRow {
  return {
    id,
    name: id,
    origin: 'project',
    completed: false,
    isMilestone: false,
    status: 'ready',
    depth: 0,
    blockedBy: [],
    blocks: [],
    criticalPathIndex: null,
    cycleIds: [],
    isOrphan: false,
    ...over,
  };
}

const ids = (rows: TaskRow[]) => rows.map((r) => r.id);

test('sort by depth desc puts null last', () => {
  const rows = [row('a', { depth: 1 }), row('b', { depth: null }), row('c', { depth: 3 })];
  expect(ids(sortRows(rows, 'depth', 'desc'))).toEqual(['c', 'a', 'b']);
});

test('sort by depth asc also puts null last', () => {
  const rows = [row('a', { depth: 1 }), row('b', { depth: null }), row('c', { depth: 0 })];
  expect(ids(sortRows(rows, 'depth', 'asc'))).toEqual(['c', 'a', 'b']);
});

test('undefined due dates sort last in both directions', () => {
  const rows = [row('a'), row('b', { dueOn: '2026-01-02' }), row('c', { dueOn: '2026-01-01' })];
  expect(ids(sortRows(rows, 'dueOn', 'asc'))).toEqual(['c', 'b', 'a']);
  expect(ids(sortRows(rows, 'dueOn', 'desc'))).toEqual(['b', 'c', 'a']);
});

test('sort is stable for equal keys, in both directions', () => {
  const rows = [row('a', { depth: 1 }), row('b', { depth: 1 }), row('c', { depth: 1 })];
  expect(ids(sortRows(rows, 'depth', 'asc'))).toEqual(['a', 'b', 'c']);
  expect(ids(sortRows(rows, 'depth', 'desc'))).toEqual(['a', 'b', 'c']);
});

test('sort does not mutate its input', () => {
  const rows = [row('b', { name: 'B' }), row('a', { name: 'A' })];
  sortRows(rows, 'name', 'asc');
  expect(ids(rows)).toEqual(['b', 'a']);
});

test('sort by name is case-insensitive and sorts by the display name (untitled first)', () => {
  const rows = [row('a', { name: 'banana' }), row('b', { name: 'Apple' }), row('c', { name: '' })];
  expect(ids(sortRows(rows, 'name', 'asc'))).toEqual(['c', 'b', 'a']);
});

test('sort by status orders ready, blocked, deadlocked, complete', () => {
  const rows = [
    row('a', { status: 'complete' }),
    row('b', { status: 'deadlocked' }),
    row('c', { status: 'blocked' }),
    row('d', { status: 'ready' }),
  ];
  expect(ids(sortRows(rows, 'status', 'asc'))).toEqual(['d', 'c', 'b', 'a']);
});

test('sort by blockedBy and blocks uses link counts', () => {
  const rows = [
    row('a', { blockedBy: ['x', 'y'] }),
    row('b', { blockedBy: ['x'], blocks: ['q', 'r'] }),
  ];
  expect(ids(sortRows(rows, 'blockedBy', 'asc'))).toEqual(['b', 'a']);
  expect(ids(sortRows(rows, 'blocks', 'desc'))).toEqual(['b', 'a']);
});

describe('filterRows', () => {
  const rows = [
    row('ready'),
    row('blocked', { status: 'blocked', depth: 1 }),
    row('dead', { status: 'deadlocked', depth: null }),
    row('crit', { criticalPathIndex: 0 }),
    row('cyc', { cycleIds: ['c1'] }),
    row('orph', { isOrphan: true }),
  ];
  test('all returns everything', () => expect(filterRows(rows, 'all')).toHaveLength(6));
  test('blocked includes deadlocked', () =>
    expect(ids(filterRows(rows, 'blocked'))).toEqual(['blocked', 'dead']));
  test('critical', () => expect(ids(filterRows(rows, 'critical'))).toEqual(['crit']));
  test('cycle', () => expect(ids(filterRows(rows, 'cycle'))).toEqual(['cyc']));
  test('orphan', () => expect(ids(filterRows(rows, 'orphan'))).toEqual(['orph']));
});

describe('displayName', () => {
  test('of empty name is "(untitled task)"', () =>
    expect(displayName(row('a', { name: '' }))).toBe('(untitled task)'));
  test('of whitespace-only name is "(untitled task)"', () =>
    expect(displayName(row('a', { name: '   ' }))).toBe('(untitled task)'));
  test('returns the name otherwise', () =>
    expect(displayName(row('a', { name: 'Ship it' }))).toBe('Ship it'));
});
