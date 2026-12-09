import { createAsanaClient } from '@/lib/asana/client';
import type { Config } from '@/server/config';
import { loadProject } from '@/server/load-project';
import { fakeFetch, type FakeResponse } from '../asana/fake-fetch';

const GID = '1999000000000001';
const config: Config = { token: 't', allowlist: null, isProduction: false };

function setup(responses: Array<FakeResponse | Error>, overrides: Partial<Config> = {}) {
  const fetch = fakeFetch(responses);
  const client = createAsanaClient({ token: 't', fetch, random: () => 0, sleep: async () => {} });
  return { fetch, client, config: { ...config, ...overrides } };
}

const projectBody = {
  data: { gid: GID, name: 'Launch', permalink_url: `https://app.asana.com/0/${GID}` },
};
const task = (gid: string, extra: Record<string, unknown> = {}) => ({
  gid,
  name: `Task ${gid}`,
  completed: false,
  dependencies: [],
  dependents: [],
  ...extra,
});
const ok200 = (body: unknown): FakeResponse => ({ status: 200, body });

test('happy path returns project name and analysis with external nodes', async () => {
  // 101 depends on 201 and 202 (outside the project); 102 blocks 999 (outside the project, listed first when unsorted).
  const { client, config, fetch } = setup([
    ok200(projectBody),
    ok200({
      data: [
        task('101', {
          dependencies: [{ gid: '202' }, { gid: '201' }],
          dependents: [{ gid: '102' }],
        }),
        task('102', { dependencies: [{ gid: '101' }], dependents: [{ gid: '201' }] }),
      ],
      next_page: null,
    }),
    ok200({
      data: {
        gid: '201',
        name: 'Ext one',
        completed: false,
        permalink_url: 'https://app.asana.com/0/1/201',
      },
    }),
    { status: 403 },
  ]);
  const r = await loadProject(GID, { config, client });
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r.error)}`);
  expect(r.value.project).toEqual({
    gid: GID,
    name: 'Launch',
    url: `https://app.asana.com/0/${GID}`,
  });
  const kinds = r.value.analysis.diagnostics.map((d) => d.kind);
  expect(kinds).toContain('external_reference');
  expect(kinds).toContain('inaccessible_reference');
  expect(r.value.analysis.tasks.map((row) => row.id)).toEqual(
    expect.arrayContaining(['101', '102']),
  );
  // project, tasks, then externals deduplicated (201 once, though referenced twice) and sorted ascending.
  expect(fetch.calls.map((c) => new URL(c.url).pathname)).toEqual([
    `/api/1.0/projects/${GID}`,
    `/api/1.0/projects/${GID}/tasks`,
    '/api/1.0/tasks/201',
    '/api/1.0/tasks/202',
  ]);
});

test('missing token short-circuits before any request', async () => {
  const { fetch, config } = setup([], { token: null });
  const r = await loadProject(GID, { config, client: null });
  expect(r).toEqual({ ok: false, error: { kind: 'missing_token' } });
  expect(fetch.calls).toHaveLength(0);
});

test('disallowed project short-circuits before any request', async () => {
  const { fetch, client, config } = setup([], { allowlist: new Set(['5']) });
  const r = await loadProject(GID, { config, client });
  expect(r).toEqual({ ok: false, error: { kind: 'project_not_allowed' } });
  expect(fetch.calls).toHaveLength(0);
});

test('production with no allowlist short-circuits before any request', async () => {
  const { fetch, client, config } = setup([], { isProduction: true });
  const r = await loadProject(GID, { config, client });
  expect(r).toEqual({ ok: false, error: { kind: 'project_not_allowed' } });
  expect(fetch.calls).toHaveLength(0);
});

test('non-numeric gid is invalid_project_ref', async () => {
  const { fetch, client, config } = setup([]);
  const r = await loadProject('../tasks', { config, client });
  expect(r).toEqual({ ok: false, error: { kind: 'invalid_project_ref' } });
  expect(fetch.calls).toHaveLength(0);
});

test('project 404 returns not_found and never fetches tasks', async () => {
  const { fetch, client, config } = setup([{ status: 404 }]);
  const r = await loadProject(GID, { config, client });
  expect(r).toEqual({ ok: false, error: { kind: 'not_found' } });
  expect(fetch.calls).toHaveLength(1);
});

test('empty project returns an analysis with zero tasks', async () => {
  const { fetch, client, config } = setup([
    ok200({ data: { gid: GID, name: 'Empty' } }),
    ok200({ data: [], next_page: null }),
  ]);
  const r = await loadProject(GID, { config, client });
  if (!r.ok) throw new Error('expected ok');
  expect(r.value.project).toEqual({ gid: GID, name: 'Empty' });
  expect(r.value.analysis.tasks).toHaveLength(0);
  expect(fetch.calls).toHaveLength(2);
});

test('rate limit during tasks propagates as rate_limited', async () => {
  const { client, config } = setup([
    ok200(projectBody),
    { status: 429, headers: { 'retry-after': '60' } },
  ]);
  const r = await loadProject(GID, { config, client });
  expect(r).toEqual({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 60 } });
});

const tasksWithExternal = ok200({
  data: [task('101', { dependencies: [{ gid: '201' }] })],
  next_page: null,
});

test('external lookup 401 propagates as unauthorized', async () => {
  const { client, config } = setup([ok200(projectBody), tasksWithExternal, { status: 401 }]);
  const r = await loadProject(GID, { config, client });
  expect(r).toEqual({ ok: false, error: { kind: 'unauthorized' } });
});

test('external lookup 429 beyond the retry budget propagates as rate_limited', async () => {
  const { client, config } = setup([
    ok200(projectBody),
    tasksWithExternal,
    { status: 429, headers: { 'retry-after': '60' } },
  ]);
  const r = await loadProject(GID, { config, client });
  expect(r).toEqual({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 60 } });
});
