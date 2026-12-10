import { createAsanaClient } from '@/lib/asana/client';
import { fallbackProjectName, resolveProjectNames } from '@/server/project-names';
import { fakeFetch, type FakeResponse } from '../asana/fake-fetch';

function clientFor(responses: Array<FakeResponse | Error>) {
  const fetch = fakeFetch(responses);
  const client = createAsanaClient({ token: 't', fetch, random: () => 0, sleep: async () => {} });
  return { client, fetch };
}

test('resolves each gid to its Asana project name, in input order', async () => {
  const { client, fetch } = clientFor([
    { status: 200, body: { data: { gid: '1', name: 'Launch' } } },
    { status: 200, body: { data: { gid: '22', name: 'Roadmap' } } },
  ]);
  expect(await resolveProjectNames(client, ['1', '22'])).toEqual([
    { gid: '1', name: 'Launch' },
    { gid: '22', name: 'Roadmap' },
  ]);
  expect(fetch.calls.map((c) => new URL(c.url).pathname)).toEqual([
    '/api/1.0/projects/1',
    '/api/1.0/projects/22',
  ]);
});

test('any failure falls back to "Project {gid}" for that gid only', async () => {
  const { client } = clientFor([
    { status: 200, body: { data: { gid: '1', name: 'Launch' } } },
    { status: 404, body: { errors: [{ message: 'Not found' }] } },
    { status: 401, body: { errors: [{ message: 'Not authorized' }] } },
  ]);
  expect(await resolveProjectNames(client, ['1', '2', '3'])).toEqual([
    { gid: '1', name: 'Launch' },
    { gid: '2', name: 'Project 2' },
    { gid: '3', name: 'Project 3' },
  ]);
});

test('a blank name falls back too', async () => {
  const { client } = clientFor([{ status: 200, body: { data: { gid: '1', name: '  ' } } }]);
  expect(await resolveProjectNames(client, ['1'])).toEqual([{ gid: '1', name: 'Project 1' }]);
});

test('a thrown error falls back instead of rejecting', async () => {
  const client = {
    get: () => Promise.reject(new Error('boom')),
  };
  expect(await resolveProjectNames(client, ['1'])).toEqual([{ gid: '1', name: 'Project 1' }]);
});

test('without a client (no token) every gid falls back without a request', async () => {
  expect(await resolveProjectNames(null, ['1', '2'])).toEqual([
    { gid: '1', name: fallbackProjectName('1') },
    { gid: '2', name: 'Project 2' },
  ]);
});
