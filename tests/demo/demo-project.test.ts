import { demoProject, loadDemo } from '@/demo/demo-project';
import { filterRows } from '@/components/task-table/sort-filter';

const { project, analysis } = loadDemo();
const row = (id: string) => analysis.tasks.find((t) => t.id === id)!;

test('loads under the gid "demo" with a name and no url', () => {
  expect(project.gid).toBe('demo');
  expect(project.name).toBe(demoProject.name);
  expect(project).not.toHaveProperty('url');
});

test('about 20 project tasks with 16-digit gids starting 1999', () => {
  expect(demoProject.tasks.length).toBeGreaterThanOrEqual(18);
  expect(demoProject.tasks.length).toBeLessThanOrEqual(24);
  for (const id of [
    ...demoProject.tasks.map((t) => t.id),
    ...demoProject.externals.map((e) => e.id),
  ]) {
    expect(id).toMatch(/^1999\d{12}$/);
  }
});

test('has no self-reference and no 2-cycle, which Asana is reported or assumed to refuse', () => {
  expect(analysis.diagnostics.filter((d) => d.kind === 'self_reference')).toEqual([]);
  expect(analysis.cycles.every((c) => c.members.length >= 3)).toBe(true);
});

test('has one active 3-cycle and one 3-cycle broken by a completed task', () => {
  expect(analysis.cycles).toHaveLength(2);
  expect(analysis.summary.activeCycleCount).toBe(1);
  const active = analysis.cycles.find((c) => c.active)!;
  const broken = analysis.cycles.find((c) => !c.active)!;
  expect(active.members).toHaveLength(3);
  expect(broken.members).toHaveLength(3);
  expect(broken.members.filter((id) => row(id).completed === true)).toHaveLength(1);
  expect(active.members.every((id) => row(id).status === 'deadlocked')).toBe(true);
});

test('has a critical path of at least 6 tasks', () => {
  expect(analysis.criticalPath.path.length).toBeGreaterThanOrEqual(6);
  expect(analysis.summary.criticalPathLength).toBe(analysis.criticalPath.length);
  expect(analysis.criticalPath.excludedCount).toBeGreaterThan(0);
});

test('has a diamond: one task fans out to two that rejoin', () => {
  const diamond = analysis.tasks.some(
    (top) =>
      top.blocks.length === 2 &&
      analysis.tasks.some(
        (bottom) =>
          bottom.blockedBy.length >= 2 && top.blocks.every((mid) => bottom.blockedBy.includes(mid)),
      ),
  );
  expect(diamond).toBe(true);
});

test('has two completed tasks upstream of incomplete ones', () => {
  const doneUpstream = analysis.tasks.filter(
    (t) => t.completed === true && t.blocks.some((id) => row(id).completed === false),
  );
  expect(doneUpstream.length).toBeGreaterThanOrEqual(2);
});

test('has a resolved incomplete external blocker and an inaccessible one', () => {
  const resolved = analysis.tasks.filter((t) => t.origin === 'external');
  expect(resolved).toHaveLength(1);
  expect(resolved[0].completed).toBe(false);
  expect(resolved[0].blocks.length).toBeGreaterThan(0);
  const inaccessible = analysis.tasks.filter((t) => t.origin === 'inaccessible');
  expect(inaccessible).toHaveLength(1);
  const kinds = analysis.diagnostics.map((d) => d.kind);
  expect(kinds).toContain('external_reference');
  expect(kinds).toContain('inaccessible_reference');
});

test('has two orphans, one of them completed', () => {
  expect(analysis.summary.orphanCount).toBe(2);
  const orphans = analysis.tasks.filter((t) => t.isOrphan);
  expect(orphans.filter((t) => t.completed === true)).toHaveLength(1);
});

test('has a milestone, an empty-named task, and due dates on about half the tasks', () => {
  expect(analysis.tasks.some((t) => t.isMilestone)).toBe(true);
  expect(demoProject.tasks.some((t) => t.name === '')).toBe(true);
  const share =
    demoProject.tasks.filter((t) => t.dueOn !== undefined).length / demoProject.tasks.length;
  expect(share).toBeGreaterThan(0.35);
  expect(share).toBeLessThan(0.65);
});

test('keeps both sides of every project-to-project edge consistent', () => {
  expect(analysis.diagnostics.filter((d) => d.kind === 'asymmetric_edge')).toEqual([]);
  expect(analysis.diagnostics.filter((d) => d.kind === 'not_fetched_reference')).toEqual([]);
});

test('the summary Blocked count equals the rows the Blocked filter shows', () => {
  const shown = filterRows(analysis.tasks, 'blocked');
  expect(analysis.summary.blockedCount).toBe(13);
  expect(analysis.summary.deadlockedCount).toBe(4);
  expect(shown).toHaveLength(analysis.summary.blockedCount);
  expect(shown.every((t) => t.origin === 'project')).toBe(true);
});
