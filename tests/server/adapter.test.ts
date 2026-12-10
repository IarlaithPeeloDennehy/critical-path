import { toExternalInput, toTaskInput } from '@/adapters/asana-to-domain';
import { AsanaTaskSchema } from '@/lib/asana/schemas';

const parse = (raw: unknown) => AsanaTaskSchema.parse(raw);

test('milestone subtype, assignee name and edges map correctly', () => {
  const task = parse({
    gid: '1',
    name: 'Ship',
    completed: false,
    resource_subtype: 'milestone',
    assignee: { name: 'Ada' },
    dependencies: [{ gid: '2' }],
    dependents: [{ gid: '3' }, { gid: '4' }],
    due_on: '2026-01-02',
    start_on: '2026-01-01',
    permalink_url: 'https://app.asana.com/0/9/1',
  });
  expect(toTaskInput(task)).toEqual({
    id: '1',
    name: 'Ship',
    completed: false,
    isMilestone: true,
    assignee: 'Ada',
    dependsOn: ['2'],
    dependedOnBy: ['3', '4'],
    dueOn: '2026-01-02',
    startOn: '2026-01-01',
    url: 'https://app.asana.com/0/9/1',
  });
});

test('null and missing optional fields are omitted entirely', () => {
  const input = toTaskInput(
    parse({
      gid: '1',
      name: 'x',
      completed: true,
      due_on: null,
      start_on: null,
      assignee: null,
      resource_subtype: 'default_task',
    }),
  );
  expect(input.isMilestone).toBe(false);
  expect(Object.keys(input).sort()).toEqual([
    'completed',
    'dependedOnBy',
    'dependsOn',
    'id',
    'isMilestone',
    'name',
  ]);
});

test('a resolved external carries its due date; a null one is omitted', () => {
  const dated = parse({ gid: '9', name: 'Ext', completed: false, due_on: '2026-02-01' });
  expect(toExternalInput({ gid: '9', status: 'resolved', task: dated })).toEqual({
    id: '9',
    status: 'resolved',
    name: 'Ext',
    completed: false,
    dueOn: '2026-02-01',
  });
  const undated = parse({ gid: '9', name: 'Ext', completed: false, due_on: null });
  expect(toExternalInput({ gid: '9', status: 'resolved', task: undated })).not.toHaveProperty(
    'dueOn',
  );
});

test('resolved externals carry name, completion and url; others carry only id and status', () => {
  const task = parse({
    gid: '9',
    name: 'Ext',
    completed: true,
    permalink_url: 'https://app.asana.com/0/1/9',
  });
  expect(toExternalInput({ gid: '9', status: 'resolved', task })).toEqual({
    id: '9',
    status: 'resolved',
    name: 'Ext',
    completed: true,
    url: 'https://app.asana.com/0/1/9',
  });
  expect(toExternalInput({ gid: '8', status: 'inaccessible' })).toEqual({
    id: '8',
    status: 'inaccessible',
  });
  expect(toExternalInput({ gid: '7', status: 'not_fetched' })).toEqual({
    id: '7',
    status: 'not_fetched',
  });
});
