// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TaskDetails } from '@/components/graph/task-details';
import { row } from './rows';

const a = row('a', { name: 'Alpha', blocks: ['b'], url: 'https://app.asana.com/0/1/a' });
const b = row('b', { name: 'Beta', status: 'blocked', depth: 1, blockedBy: ['a'], blocks: ['c'] });
const c = row('c', { name: 'Gamma', blockedBy: ['b'] });
const rowsById = new Map([a, b, c].map((r) => [r.id, r]));

test('shows a hint when nothing is selected', () => {
  render(<TaskDetails rowsById={rowsById} selectedId={null} onSelect={() => {}} />);
  expect(screen.getByText(/Select a task in the graph/)).toBeInTheDocument();
});

test('renders the selected task with blocker and blocked links', () => {
  render(<TaskDetails rowsById={rowsById} selectedId="b" onSelect={() => {}} />);
  expect(screen.getByText('Beta')).toBeInTheDocument();
  expect(screen.getByText('Blocked (depth 1)')).toBeInTheDocument();
  const dependsOn = screen.getByRole('heading', { name: 'Depends on' }).parentElement!;
  expect(within(dependsOn).getByRole('link', { name: 'Alpha' })).toBeInTheDocument();
  const blocks = screen.getByRole('heading', { name: 'Blocks' }).parentElement!;
  expect(within(blocks).getByRole('link', { name: 'Gamma' })).toBeInTheDocument();
});

test('calls onSelect when a link is clicked', async () => {
  const onSelect = vi.fn();
  render(<TaskDetails rowsById={rowsById} selectedId="b" onSelect={onSelect} />);
  await userEvent.click(screen.getByRole('link', { name: 'Gamma' }));
  expect(onSelect).toHaveBeenCalledWith('c');
});

test('offers Open in Asana only when the task has a url', () => {
  const { rerender } = render(
    <TaskDetails rowsById={rowsById} selectedId="a" onSelect={() => {}} />,
  );
  expect(screen.getByRole('link', { name: /Open in Asana/ })).toHaveAttribute(
    'href',
    'https://app.asana.com/0/1/a',
  );
  rerender(<TaskDetails rowsById={rowsById} selectedId="b" onSelect={() => {}} />);
  expect(screen.queryByRole('link', { name: /Open in Asana/ })).not.toBeInTheDocument();
});

test('says None for empty lists', () => {
  render(<TaskDetails rowsById={rowsById} selectedId="a" onSelect={() => {}} />);
  const dependsOn = screen.getByRole('heading', { name: 'Depends on' }).parentElement!;
  expect(within(dependsOn).getByText('None')).toBeInTheDocument();
});
