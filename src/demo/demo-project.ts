import { analyze, buildGraph } from '@/domain/graph';
import type { ExternalTaskInput, TaskInput } from '@/domain/graph';
import type { LoadedProject } from '@/server/load-project';

/**
 * A small product launch that exercises every case the analysis handles.
 * Neither a self-reference nor a 2-task loop appears here. A user in an Asana community thread reported
 * that Asana refuses a direct 2-task loop (see the README's "Why"); self-references are assumed to be
 * refused too, unverified. The analysis still handles both.
 */

const gid = (n: number): string => `1999${String(n).padStart(12, '0')}`;

type Spec = Pick<TaskInput, 'name' | 'completed' | 'dueOn' | 'isMilestone' | 'assignee'>;

const spec = (
  name: string,
  opts: { done?: boolean; due?: string; milestone?: boolean; assignee?: string } = {},
): Spec => ({
  name,
  completed: opts.done ?? false,
  isMilestone: opts.milestone ?? false,
  ...(opts.due !== undefined && { dueOn: opts.due }),
  ...(opts.assignee !== undefined && { assignee: opts.assignee }),
});

const specs: Array<[number, Spec]> = [
  // Two completed tasks upstream of incomplete ones.
  [1, spec('Draft launch brief', { done: true, due: '2026-11-02', assignee: 'Priya Nair' })],
  [2, spec('Approve launch budget', { done: true, due: '2026-11-04', assignee: 'Marcus Webb' })],
  // The critical path: 3 -> 4 -> 5 -> 7 -> 8 -> 9 -> 10, with a diamond at 4 / 5 / 6 / 7.
  [3, spec('Finalize launch messaging', { due: '2026-11-12', assignee: 'Priya Nair' })],
  [4, spec('Write pricing page copy', { due: '2026-11-16', assignee: 'Dana Ortiz' })],
  [5, spec('Legal review of pricing page', { due: '2026-11-20', assignee: 'Tom Hale' })],
  [6, spec('Design pricing page visuals', { assignee: 'Lena Fischer' })],
  [7, spec('Build pricing page', { due: '2026-11-27', assignee: 'Sam Okafor' })],
  [8, spec('QA pass on pricing page', { assignee: 'Aiko Tanaka' })],
  [9, spec('Launch go/no-go', { due: '2026-12-03', milestone: true })],
  [10, spec('Announce launch', { due: '2026-12-04', assignee: 'Priya Nair' })],
  // Created in Asana without a title.
  [11, spec('', { assignee: 'Dana Ortiz' })],
  // Active cycle: 12 -> 13 -> 14 -> 12, plus a task stuck behind it.
  [12, spec('Sign payment provider contract', { due: '2026-11-18', assignee: 'Tom Hale' })],
  [13, spec('Confirm launch budget with finance', { assignee: 'Marcus Webb' })],
  [14, spec('Get revised provider quote', { assignee: 'Sam Okafor' })],
  [15, spec('Send launch email to waitlist', { assignee: 'Dana Ortiz' })],
  // Cycle broken by a completed task: 16 -> 17 -> 18 -> 16.
  [16, spec('Prepare press kit', { done: true, due: '2026-11-09', assignee: 'Lena Fischer' })],
  [17, spec('Review press kit')],
  [18, spec('Schedule press embargo')],
  // Orphans, one of them completed.
  [19, spec('Order launch swag', { due: '2026-12-01', assignee: 'Aiko Tanaka' })],
  [20, spec('Archive beta feedback', { done: true })],
];

/** [blocker, blocked] between project tasks. */
const edges: Array<[number, number]> = [
  [1, 3],
  [2, 3],
  [3, 4],
  [4, 5],
  [4, 6],
  [5, 7],
  [6, 7],
  [7, 8],
  [8, 9],
  [9, 10],
  [8, 11],
  [12, 13],
  [13, 14],
  [14, 12],
  [13, 15],
  [16, 17],
  [17, 18],
  [18, 16],
];

const RESOLVED_BLOCKER = gid(9001);
const INACCESSIBLE_BLOCKER = gid(9002);

/** [external blocker, blocked project task]. */
const externalEdges: Array<[string, number]> = [
  [RESOLVED_BLOCKER, 7],
  [INACCESSIBLE_BLOCKER, 8],
];

const tasks: TaskInput[] = specs.map(([n, s]) => ({
  id: gid(n),
  ...s,
  dependsOn: [
    ...edges.filter(([, blocked]) => blocked === n).map(([blocker]) => gid(blocker)),
    ...externalEdges.filter(([, blocked]) => blocked === n).map(([blocker]) => blocker),
  ],
  dependedOnBy: edges.filter(([blocker]) => blocker === n).map(([, blocked]) => gid(blocked)),
}));

const externals: ExternalTaskInput[] = [
  {
    id: RESOLVED_BLOCKER,
    status: 'resolved',
    name: 'Provision production analytics',
    completed: false,
  },
  { id: INACCESSIBLE_BLOCKER, status: 'inaccessible' },
];

export const demoProject: { name: string; tasks: TaskInput[]; externals: ExternalTaskInput[] } = {
  name: 'Pricing Page Launch (demo)',
  tasks,
  externals,
};

export function loadDemo(): LoadedProject {
  return {
    project: { gid: 'demo', name: demoProject.name },
    analysis: analyze(buildGraph(demoProject.tasks, demoProject.externals)),
  };
}
