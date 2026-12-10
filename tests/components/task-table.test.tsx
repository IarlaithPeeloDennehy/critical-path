// @vitest-environment jsdom
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TaskTable } from '@/components/task-table/task-table';
import type { Filter } from '@/components/task-table/sort-filter';
import { row } from './rows';

const rows = [
  row('a', { name: 'Alpha', blocks: ['b'], depth: 0 }),
  row('b', { name: 'Bravo', status: 'blocked', depth: 2, blockedBy: ['a', 'd'], blocks: ['c'] }),
  row('c', {
    name: 'Charlie',
    status: 'blocked',
    depth: 1,
    blockedBy: ['b'],
    criticalPathIndex: 0,
  }),
  row('d', { name: 'Delta', status: 'complete', completed: true, depth: null, blocks: ['b'] }),
  row('x', { name: 'Elsewhere', origin: 'external', isOrphan: false }),
];

const bodyNames = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('button')[0].textContent);

type Props = Partial<Parameters<typeof TaskTable>[0]>;
function Harness(props: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  return (
    <TaskTable
      rows={rows}
      selectedId={null}
      onSelect={() => {}}
      {...props}
      filter={filter}
      onFilterChange={setFilter}
    />
  );
}
const renderTable = (props: Props = {}) => render(<Harness {...props} />);

test('clicking a column header sorts and updates aria-sort', async () => {
  const user = userEvent.setup();
  renderTable();
  const header = screen.getByRole('columnheader', { name: /^Depth/ });
  expect(header).toHaveAttribute('aria-sort', 'none');

  await user.click(within(header).getByRole('button'));
  expect(header).toHaveAttribute('aria-sort', 'ascending');
  expect(bodyNames()).toEqual(['Alpha', 'Charlie', 'Bravo', 'Delta', 'Elsewhere']);

  await user.click(within(header).getByRole('button'));
  expect(header).toHaveAttribute('aria-sort', 'descending');
  expect(bodyNames()).toEqual(['Bravo', 'Charlie', 'Alpha', 'Delta', 'Elsewhere']);

  await user.click(within(screen.getByRole('columnheader', { name: /^Task/ })).getByRole('button'));
  expect(header).toHaveAttribute('aria-sort', 'none');
});

test('outside-project rows stay after project rows when sorted', async () => {
  const user = userEvent.setup();
  renderTable();
  await user.click(within(screen.getByRole('columnheader', { name: /^Task/ })).getByRole('button'));
  await user.click(within(screen.getByRole('columnheader', { name: /^Task/ })).getByRole('button'));
  expect(bodyNames().at(-1)).toBe('Elsewhere');
});

test('blocker link selects that task', async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  renderTable({ onSelect });
  const bravo = document.getElementById('task-b')!;
  const link = within(bravo).getByRole('link', { name: 'Alpha' });
  expect(link).toHaveAttribute('href', '#task-a');
  await user.click(link);
  expect(onSelect).toHaveBeenCalledWith('a');
});

test('completed dependencies carry a text "done" marker', () => {
  renderTable();
  const bravo = document.getElementById('task-b')!;
  const items = within(bravo).getAllByRole('listitem');
  const delta = items.find((li) => li.textContent?.includes('Delta'))!;
  const alpha = items.find((li) => li.textContent?.includes('Alpha'))!;
  expect(delta).toHaveTextContent('done');
  expect(alpha).not.toHaveTextContent('done');
});

test('the selected row is announced with hidden text and aria-current', () => {
  renderTable({ selectedId: 'b' });
  const selected = document.getElementById('task-b')!;
  expect(selected).toHaveAttribute('aria-current', 'true');
  expect(selected).not.toHaveAttribute('aria-selected');
  expect(within(selected).getByText('(selected)')).toBeInTheDocument();
  expect(document.getElementById('task-a')).not.toHaveAttribute('aria-current');
  expect(
    within(document.getElementById('task-a')!).queryByText('(selected)'),
  ).not.toBeInTheDocument();
});

test('clicking a task name selects it', async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  renderTable({ onSelect });
  await user.click(screen.getByRole('button', { name: 'Charlie' }));
  expect(onSelect).toHaveBeenCalledWith('c');
});

test('filter buttons use aria-pressed and narrow the rows', async () => {
  const user = userEvent.setup();
  renderTable();
  expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  await user.click(screen.getByRole('button', { name: 'Critical path' }));
  expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: 'Critical path' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(bodyNames()).toEqual(['Charlie']);
  expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 5 tasks');
});

test('the count line says how many shown rows are outside the project', async () => {
  const user = userEvent.setup();
  renderTable();
  expect(screen.getByRole('status')).toHaveTextContent(
    /^Showing 5 of 5 tasks \(1 outside the project\)$/,
  );
  await user.click(screen.getByRole('button', { name: 'Blocked' }));
  expect(screen.getByRole('status')).toHaveTextContent(/^Showing 2 of 5 tasks$/);
});

test('a filter with no matches says so instead of showing an empty table body', async () => {
  const user = userEvent.setup();
  renderTable();
  await user.click(screen.getByRole('button', { name: 'Orphans' }));
  expect(screen.getByText('No tasks match this filter.')).toBeInTheDocument();
});

test('keyboard: Tab reaches filter buttons, header buttons, then names and links in order', async () => {
  const user = userEvent.setup();
  const pair = [
    row('a', { name: 'Alpha', blocks: ['b'] }),
    row('b', { name: 'Bravo', status: 'blocked', depth: 1, blockedBy: ['a'] }),
  ];
  renderTable({ rows: pair });
  const seen: string[] = [];
  for (let i = 0; i < 15; i++) {
    await user.tab();
    seen.push(document.activeElement?.textContent ?? '');
  }
  expect(seen).toEqual([
    'All',
    'Blocked',
    'Critical path',
    'In cycle',
    'Orphans',
    'Task',
    'Status',
    'Depth',
    'Depends on',
    'Blocks',
    'Due',
    'Alpha', // row a: name button
    'Bravo', // row a: blocks link
    'Bravo', // row b: name button
    'Alpha', // row b: depends-on link
  ]);
});
