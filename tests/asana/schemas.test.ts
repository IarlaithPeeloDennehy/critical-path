import { AsanaTaskSchema, AsanaProjectSchema, envelope } from '@/lib/asana/schemas';

test('task with empty name parses', () => {
  const r = AsanaTaskSchema.safeParse({ gid: '1', name: '', completed: false });
  expect(r.success).toBe(true);
});

test('missing dependencies default to []', () => {
  const r = AsanaTaskSchema.parse({ gid: '1', name: 'a', completed: true });
  expect(r.dependencies).toEqual([]);
  expect(r.dependents).toEqual([]);
});

test('task accepts optional fields and null assignee', () => {
  const r = AsanaTaskSchema.parse({
    gid: '1',
    name: 'a',
    completed: false,
    due_on: '2026-01-01',
    start_on: null,
    resource_subtype: 'default_task',
    permalink_url: 'https://x',
    assignee: null,
    dependencies: [{ gid: '2', resource_type: 'task' }],
  });
  expect(r.dependencies).toEqual([{ gid: '2' }]);
  expect(r.assignee).toBeNull();
});

test('envelope accepts next_page null, absent, or with offset', () => {
  const schema = envelope(AsanaProjectSchema);
  expect(schema.safeParse({ data: { gid: '1', name: 'P' } }).success).toBe(true);
  expect(schema.safeParse({ data: { gid: '1', name: 'P' }, next_page: null }).success).toBe(true);
  const r = schema.parse({
    data: { gid: '1', name: 'P' },
    next_page: { offset: 'o', path: '/p', uri: 'u' },
  });
  expect(r.next_page?.offset).toBe('o');
});
