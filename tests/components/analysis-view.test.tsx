// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { runAxe } from './axe';
import { AnalysisView } from '@/components/analysis-view';
import { loadDemo } from '@/demo/demo-project';
import { analyze, buildGraph } from '@/domain/graph';

vi.mock('@/components/graph/dependency-graph', () => ({
  DependencyGraph: () => <p>Stub graph</p>,
}));

test('demo analysis renders with no axe violations', async () => {
  const { container } = render(<AnalysisView {...loadDemo()} />);
  await screen.findByRole('tab', { name: 'List' });
  const results = await runAxe(container);
  expect(results.violations).toEqual([]);
});

test('graph tab renders with no axe violations', async () => {
  const user = userEvent.setup();
  const { container } = render(<AnalysisView {...loadDemo()} />);
  await user.click(screen.getByRole('tab', { name: 'Graph' }));
  await screen.findByText('Stub graph');
  const results = await runAxe(container);
  expect(results.violations).toEqual([]);
});

test('summary shows project facts from the demo', () => {
  render(<AnalysisView {...loadDemo()} />);
  expect(
    screen.getByRole('heading', { level: 1, name: 'Pricing Page Launch (demo)' }),
  ).toBeInTheDocument();
  const cycles = screen.getByRole('region', { name: 'Cycles' });
  expect(within(cycles).getAllByRole('listitem')).toHaveLength(2);
  expect(within(cycles).getByText('active')).toBeInTheDocument();
  expect(within(cycles).getByText('inactive')).toBeInTheDocument();
  const path = screen.getByRole('region', { name: 'Critical path' });
  expect(within(path).getAllByRole('listitem').length).toBeGreaterThan(1);
  expect(screen.getByRole('region', { name: 'Diagnostics' })).toBeInTheDocument();
});

test('arrow keys move between tabs', async () => {
  const user = userEvent.setup();
  render(<AnalysisView {...loadDemo()} />);
  const list = screen.getByRole('tab', { name: 'List' });
  const graph = screen.getByRole('tab', { name: 'Graph' });
  expect(list).toHaveAttribute('aria-selected', 'true');
  expect(list).toHaveAttribute('tabindex', '0');
  expect(graph).toHaveAttribute('tabindex', '-1');

  list.focus();
  await user.keyboard('{ArrowRight}');
  expect(graph).toHaveFocus();
  expect(graph).toHaveAttribute('aria-selected', 'true');
  expect(await screen.findByText('Stub graph')).toBeVisible();
  expect(screen.getByRole('tabpanel', { name: 'Graph' })).toBeVisible();

  await user.keyboard('{ArrowRight}');
  expect(list).toHaveFocus();
  await user.keyboard('{ArrowLeft}');
  expect(graph).toHaveFocus();
  await user.keyboard('{Home}');
  expect(list).toHaveFocus();
  expect(screen.getByRole('table')).toBeVisible();
});

test('following a critical path link selects the task and shows the list', async () => {
  const user = userEvent.setup();
  render(<AnalysisView {...loadDemo()} />);
  await user.click(screen.getByRole('tab', { name: 'Graph' }));
  const path = screen.getByRole('region', { name: 'Critical path' });
  const first = within(path).getAllByRole('link')[0];
  await user.click(first);
  expect(screen.getByRole('tab', { name: 'List' })).toHaveAttribute('aria-selected', 'true');
  const target = document.getElementById(first.getAttribute('href')!.slice(1))!;
  expect(target).toHaveAttribute('aria-current', 'true');
});

test('empty project shows the empty state and no table', () => {
  const analysis = analyze(buildGraph([], []));
  render(<AnalysisView project={{ gid: '1', name: 'Nothing here' }} analysis={analysis} />);
  expect(screen.getByText(/has no tasks/)).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
});

test('links to Asana only when the project has a url', () => {
  const { rerender } = render(<AnalysisView {...loadDemo()} />);
  expect(screen.queryByRole('link', { name: /Open in Asana/ })).not.toBeInTheDocument();
  const demo = loadDemo();
  rerender(
    <AnalysisView
      project={{ ...demo.project, url: 'https://app.asana.com/0/1/1' }}
      analysis={demo.analysis}
    />,
  );
  expect(screen.getByRole('link', { name: /Open in Asana/ })).toHaveAttribute(
    'href',
    'https://app.asana.com/0/1/1',
  );
});

test('following a link to the already-selected task reveals it even when the filter hides it', async () => {
  const user = userEvent.setup();
  render(<AnalysisView {...loadDemo()} />);
  const firstOnPath = within(screen.getByRole('region', { name: 'Critical path' })).getAllByRole(
    'link',
  )[0];
  const rowId = firstOnPath.getAttribute('href')!.slice(1);
  const name = firstOnPath.textContent!;

  await user.click(within(document.getElementById(rowId)!).getByRole('button', { name }));
  await user.click(screen.getByRole('button', { name: 'In cycle' }));
  expect(document.getElementById(rowId)).toBeNull();

  await user.click(firstOnPath);
  expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  expect(document.getElementById(rowId)).toHaveAttribute('aria-current', 'true');
});
