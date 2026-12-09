import { createAsanaClient } from '@/lib/asana/client';
import { paginate } from '@/lib/asana/paginate';
import { PROJECT_TASK_FIELDS, getProjectTasks } from '@/lib/asana/tasks';
import { AsanaTaskSchema } from '@/lib/asana/schemas';
import page1 from '../fixtures/asana/tasks-page-1.json';
import page2 from '../fixtures/asana/tasks-page-2.json';
import { fakeFetch, type FakeResponse } from './fake-fetch';

function setup(responses: Array<FakeResponse | Error>) {
  const fetch = fakeFetch(responses);
  const client = createAsanaClient({ token: 't', fetch, random: () => 0, sleep: async () => {} });
  return { client, fetch };
}

const expiredOffset: FakeResponse = {
  status: 400,
  body: { errors: [{ message: 'offset: Your pagination token has expired' }] },
};
const PATH = '/projects/1999000000000001/tasks';

test('follows next_page.offset across two pages and concatenates', async () => {
  const { client, fetch } = setup([
    { status: 200, body: page1 },
    { status: 200, body: page2 },
  ]);
  const r = await paginate(client, PATH, {}, AsanaTaskSchema);
  expect(r.ok && r.value.map((t) => t.gid)).toEqual([
    '1999000000000101',
    '1999000000000102',
    '1999000000000103',
  ]);
  expect(fetch.calls.length).toBe(2);
  expect(new URL(fetch.calls[0].url).searchParams.has('offset')).toBe(false);
  expect(new URL(fetch.calls[1].url).searchParams.get('offset')).toBe(page1.next_page.offset);
  expect(new URL(fetch.calls[1].url).pathname).toBe(`/api/1.0${PATH}`);
});

test('sends limit=100 and the task opt_fields', async () => {
  const { client, fetch } = setup([{ status: 200, body: page2 }]);
  const r = await getProjectTasks(client, '1999000000000001');
  expect(r.ok).toBe(true);
  const params = new URL(fetch.calls[0].url).searchParams;
  expect(params.get('limit')).toBe('100');
  expect(params.get('opt_fields')).toBe(PROJECT_TASK_FIELDS);
  expect(PROJECT_TASK_FIELDS).toBe(
    'name,completed,dependencies,dependents,due_on,start_on,resource_subtype,permalink_url,assignee.name',
  );
});

test('restarts once on an expired offset, then succeeds', async () => {
  const { client, fetch } = setup([
    { status: 200, body: page1 },
    expiredOffset,
    { status: 200, body: page1 },
    { status: 200, body: page2 },
  ]);
  const r = await paginate(client, PATH, {}, AsanaTaskSchema);
  expect(r.ok && r.value.length).toBe(3);
  expect(fetch.calls.length).toBe(4);
  expect(new URL(fetch.calls[2].url).searchParams.has('offset')).toBe(false);
});

test('second expired offset returns the error', async () => {
  const { client, fetch } = setup([
    { status: 200, body: page1 },
    expiredOffset,
    { status: 200, body: page1 },
    expiredOffset,
  ]);
  const r = await paginate(client, PATH, {}, AsanaTaskSchema);
  expect(r).toEqual({
    ok: false,
    error: { kind: 'upstream', status: 400, message: 'offset: Your pagination token has expired' },
  });
  expect(fetch.calls.length).toBe(4);
});

test('error on page 2 propagates', async () => {
  const { client } = setup([{ status: 200, body: page1 }, { status: 403 }]);
  const r = await paginate(client, PATH, {}, AsanaTaskSchema);
  expect(r).toEqual({ ok: false, error: { kind: 'forbidden' } });
});

test('a 400 that is not about the offset is not restarted', async () => {
  const { client, fetch } = setup([
    { status: 400, body: { errors: [{ message: 'opt_fields: bad' }] } },
  ]);
  const r = await paginate(client, PATH, {}, AsanaTaskSchema);
  expect(r.ok).toBe(false);
  expect(fetch.calls.length).toBe(1);
});

test('a repeated next_page offset stops with a pagination error', async () => {
  const { client, fetch } = setup([
    { status: 200, body: page1 },
    { status: 200, body: page1 },
  ]);
  const r = await paginate(client, PATH, {}, AsanaTaskSchema);
  expect(r).toEqual({
    ok: false,
    error: { kind: 'upstream', status: 200, message: 'pagination did not advance' },
  });
  expect(fetch.calls.length).toBe(2);
});

test('an empty page with a next_page stops with a pagination error', async () => {
  const { client, fetch } = setup([
    { status: 200, body: { data: [], next_page: { offset: 'abc' } } },
  ]);
  const r = await paginate(client, PATH, {}, AsanaTaskSchema);
  expect(r).toEqual({
    ok: false,
    error: { kind: 'upstream', status: 200, message: 'pagination did not advance' },
  });
  expect(fetch.calls.length).toBe(1);
});
