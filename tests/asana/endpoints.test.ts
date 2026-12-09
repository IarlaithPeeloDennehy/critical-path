import { createAsanaClient } from '@/lib/asana/client';
import { getProject } from '@/lib/asana/projects';
import { getTasksByGid } from '@/lib/asana/tasks';
import external from '../fixtures/asana/task-external.json';
import { fakeFetch, type FakeResponse } from './fake-fetch';

function mk(fetch: typeof globalThis.fetch) {
  return createAsanaClient({ token: 't', fetch, random: () => 0, sleep: async () => {} });
}
const gidOf = (url: string) => /\/tasks\/(\d+)/.exec(url)![1];

test('getProject requests name and permalink_url', async () => {
  const fetch = fakeFetch([
    {
      status: 200,
      body: { data: { gid: '1999000000000001', name: 'Sample', permalink_url: 'https://x' } },
    },
  ]);
  const r = await getProject(mk(fetch), '1999000000000001');
  expect(r).toEqual({
    ok: true,
    value: { gid: '1999000000000001', name: 'Sample', permalink_url: 'https://x' },
  });
  expect(fetch.calls[0].url).toBe(
    'https://app.asana.com/api/1.0/projects/1999000000000001?opt_fields=name%2Cpermalink_url',
  );
});

test('getTasksByGid: 404 and 403 become inaccessible, order preserved', async () => {
  const fetch = fakeFetch([
    { status: 200, body: external },
    { status: 404 },
    { status: 403 },
  ] as FakeResponse[]);
  const r = await getTasksByGid(
    mk(fetch),
    ['1999000000000201', '1999000000000202', '1999000000000203'],
    { concurrency: 1 },
  );
  expect(r).toEqual({
    ok: true,
    value: [
      {
        gid: '1999000000000201',
        status: 'resolved',
        task: expect.objectContaining({ name: 'External dependency' }),
      },
      { gid: '1999000000000202', status: 'inaccessible' },
      { gid: '1999000000000203', status: 'inaccessible' },
    ],
  });
  expect(new URL(fetch.calls[0].url).searchParams.get('opt_fields')).toBe(
    'name,completed,permalink_url,due_on',
  );
});

test('getTasksByGid: never more than 5 requests in flight', async () => {
  const pending: Array<() => void> = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const fetch = (async (input: RequestInfo | URL) => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise<void>((resolve) => pending.push(resolve));
    inFlight--;
    const gid = gidOf(String(input));
    return new Response(JSON.stringify({ data: { gid, name: `T${gid}`, completed: false } }), {
      status: 200,
    });
  }) as typeof globalThis.fetch;
  const gids = Array.from({ length: 12 }, (_, i) => String(1999000000000300 + i));
  const done = getTasksByGid(mk(fetch), gids);
  while (pending.length > 0 || inFlight > 0) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    pending.splice(0).forEach((release) => release());
  }
  const r = await done;
  expect(maxInFlight).toBe(5);
  expect(r.ok && r.value.map((l) => l.gid)).toEqual(gids);
  expect(r.ok && r.value.every((l) => l.status === 'resolved')).toBe(true);
});

test('getTasksByGid: beyond max become not_fetched without requests', async () => {
  const fetch = fakeFetch([
    { status: 200, body: external },
    { status: 200, body: external },
  ]);
  const r = await getTasksByGid(mk(fetch), ['a1', 'a2', 'a3'], { max: 2 });
  expect(fetch.calls.length).toBe(2);
  expect(r.ok && r.value.map((l) => [l.gid, l.status])).toEqual([
    ['a1', 'resolved'],
    ['a2', 'resolved'],
    ['a3', 'not_fetched'],
  ]);
});

test('getTasksByGid: 401 fails the whole lookup', async () => {
  const fetch = fakeFetch([{ status: 200, body: external }, { status: 401 }]);
  const r = await getTasksByGid(mk(fetch), ['a1', 'a2'], { concurrency: 1 });
  expect(r).toEqual({ ok: false, error: { kind: 'unauthorized' } });
});

test('getTasksByGid: empty input makes no requests', async () => {
  const fetch = fakeFetch([]);
  expect(await getTasksByGid(mk(fetch), [])).toEqual({ ok: true, value: [] });
  expect(fetch.calls.length).toBe(0);
});
