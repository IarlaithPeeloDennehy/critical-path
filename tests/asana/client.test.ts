import { z } from 'zod';
import { createAsanaClient } from '@/lib/asana/client';
import { mapErrorResponse } from '@/lib/asana/errors';
import { AsanaProjectSchema, envelope } from '@/lib/asana/schemas';
import { fakeFetch, type FakeResponse } from './fake-fetch';

const project = { status: 200, body: { data: { gid: '1', name: 'P' } } };
const schema = envelope(AsanaProjectSchema);

function setup(responses: Array<FakeResponse | Error>, random = () => 0) {
  const sleeps: number[] = [];
  const fetch = fakeFetch(responses);
  const client = createAsanaClient({
    token: 'tkn',
    fetch,
    random,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  return { client, fetch, sleeps };
}

test('sends bearer token, query params and no-store', async () => {
  const { client, fetch } = setup([project]);
  const r = await client.get('/projects/1', { opt_fields: 'name' }, schema);
  expect(r.ok).toBe(true);
  expect(fetch.calls[0].headers.authorization).toBe('Bearer tkn');
  expect(fetch.calls[0].url).toBe('https://app.asana.com/api/1.0/projects/1?opt_fields=name');
  expect(fetch.calls[0].init?.cache).toBe('no-store');
  expect(fetch.calls[0].init?.signal).toBeInstanceOf(AbortSignal);
});

test('401 maps to unauthorized without retry', async () => {
  const { client, fetch } = setup([{ status: 401, body: { errors: [{ message: 'no' }] } }]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({ ok: false, error: { kind: 'unauthorized' } });
  expect(fetch.calls.length).toBe(1);
});

test('403, 404, 402 map to their kinds', async () => {
  for (const [status, kind] of [
    [403, 'forbidden'],
    [404, 'not_found'],
    [402, 'payment_required'],
  ] as const) {
    const { client } = setup([{ status, body: { errors: [{ message: 'x' }] } }]);
    const r = await client.get('/p', {}, schema);
    expect(r).toEqual({ ok: false, error: { kind } });
  }
});

test('429 then 200: waits Retry-After seconds and succeeds', async () => {
  const { client, sleeps } = setup([{ status: 429, headers: { 'retry-after': '2' } }, project]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r.ok).toBe(true);
  expect(sleeps).toEqual([2000]);
});

test('429 without Retry-After waits 10 s', async () => {
  const { client, sleeps } = setup([{ status: 429 }, project]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r.ok).toBe(true);
  expect(sleeps).toEqual([10000]);
});

test('429 beyond the 30 s budget returns rate_limited without waiting past it', async () => {
  const { client, sleeps, fetch } = setup([{ status: 429, headers: { 'retry-after': '45' } }]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 45 } });
  expect(sleeps).toEqual([]);
  expect(fetch.calls.length).toBe(1);
});

test('cumulative 429 waits stop before exceeding 30 s', async () => {
  const h = { 'retry-after': '15' };
  const { client, sleeps } = setup([
    { status: 429, headers: h },
    { status: 429, headers: h },
    { status: 429, headers: h },
  ]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 15 } });
  expect(sleeps).toEqual([15000, 15000]);
});

test('429 four times returns rate_limited after 3 retries', async () => {
  const h = { 'retry-after': '1' };
  const { client, sleeps, fetch } = setup(
    [429, 429, 429, 429].map((status) => ({ status, headers: h })),
  );
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 1 } });
  expect(sleeps).toEqual([1000, 1000, 1000]);
  expect(fetch.calls.length).toBe(4);
});

test('500 then 200 retries with backoff and jitter', async () => {
  const { client, sleeps } = setup([{ status: 500 }, project], () => 0.5);
  const r = await client.get('/projects/1', {}, schema);
  expect(r.ok).toBe(true);
  expect(sleeps).toEqual([500 + 125]);
});

test('any status >= 500 retries up to 2 times then maps to upstream', async () => {
  const body = { errors: [{ message: 'boom', phrase: 'six_words_phrase' }] };
  const { client, sleeps, fetch } = setup([502, 502, 502].map((status) => ({ status, body })));
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({
    ok: false,
    error: { kind: 'upstream', status: 502, phrase: 'six_words_phrase', message: 'boom' },
  });
  expect(fetch.calls.length).toBe(3);
  expect(sleeps).toEqual([500, 1000]);
});

test('network error twice then success', async () => {
  const { client, sleeps } = setup([new Error('down'), new Error('down'), project]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r.ok).toBe(true);
  expect(sleeps).toEqual([500, 1000]);
});

test('network error three times returns network', async () => {
  const { client, fetch } = setup([new Error('a'), new Error('b'), new Error('c')]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({ ok: false, error: { kind: 'network', cause: 'c' } });
  expect(fetch.calls.length).toBe(3);
});

test('400 truncation message maps to truncated', async () => {
  const { client } = setup([
    { status: 400, body: { errors: [{ message: 'Results truncated at 10000' }] } },
  ]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({ ok: false, error: { kind: 'truncated' } });
});

test('other 400 maps to upstream carrying the message', async () => {
  const { client, fetch } = setup([
    { status: 400, body: { errors: [{ message: 'offset: Invalid' }] } },
  ]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({
    ok: false,
    error: { kind: 'upstream', status: 400, message: 'offset: Invalid' },
  });
  expect(fetch.calls.length).toBe(1);
});

test('schema mismatch maps to invalid_response', async () => {
  const { client } = setup([{ status: 200, body: { data: { gid: 1 } } }]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r.ok).toBe(false);
  if (!r.ok) {
    expect(r.error.kind).toBe('invalid_response');
    if (r.error.kind === 'invalid_response') expect(r.error.issues).toContain('gid');
  }
});

test('invalid_response details list at most 3 issues, then how many more', async () => {
  const wide = z.object({ a: z.string(), b: z.string(), c: z.string(), d: z.string(), e: z.string() });
  const { client } = setup([{ status: 200, body: {} }]);
  const r = await client.get('/projects/1', {}, wide);
  if (r.ok || r.error.kind !== 'invalid_response') throw new Error('expected invalid_response');
  for (const key of ['a', 'b', 'c']) expect(r.error.issues).toContain(`at ${key}`);
  for (const key of ['d', 'e']) expect(r.error.issues).not.toContain(`at ${key}`);
  expect(r.error.issues).toMatch(/and 2 more issues$/);
});

test('invalid_response with 3 or fewer issues has no "more" suffix', async () => {
  const narrow = z.object({ a: z.string(), b: z.string(), c: z.string() });
  const { client } = setup([{ status: 200, body: {} }]);
  const r = await client.get('/projects/1', {}, narrow);
  if (r.ok || r.error.kind !== 'invalid_response') throw new Error('expected invalid_response');
  expect(r.error.issues).toContain('at c');
  expect(r.error.issues).not.toContain('more');
});

test('non-JSON 200 body maps to invalid_response', async () => {
  const { client } = setup([{ status: 200, body: '<html>' }]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error.kind).toBe('invalid_response');
});

describe('mapErrorResponse', () => {
  test('non-JSON error body does not crash', () => {
    expect(mapErrorResponse(500, undefined, null)).toEqual({ kind: 'upstream', status: 500 });
    expect(mapErrorResponse(400, 'oops', null)).toEqual({ kind: 'upstream', status: 400 });
    expect(mapErrorResponse(400, { errors: 'x' }, null)).toEqual({ kind: 'upstream', status: 400 });
  });
  test('429 unparsable header falls back to 10', () => {
    expect(mapErrorResponse(429, undefined, 'soon')).toEqual({
      kind: 'rate_limited',
      retryAfterSeconds: 10,
    });
    expect(mapErrorResponse(429, undefined, '3')).toEqual({
      kind: 'rate_limited',
      retryAfterSeconds: 3,
    });
  });
});

test('mixed 500/429 sequence: transient and rate-limit budgets are independent', async () => {
  const { client, sleeps, fetch } = setup(
    [
      { status: 500 },
      { status: 429, headers: { 'retry-after': '1' } },
      { status: 500 },
      { status: 429, headers: { 'retry-after': '1' } },
      { status: 500 },
    ],
    () => 0.5,
  );
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({ ok: false, error: { kind: 'upstream', status: 500 } });
  expect(fetch.calls.length).toBe(5);
  expect(sleeps).toEqual([500 + 125, 1000, 1000 + 125, 1000]);
});

test('a timeout (TimeoutError) is retried as a network error and ends as network', async () => {
  const timeout = () => new DOMException('timed out', 'TimeoutError');
  const { client, fetch, sleeps } = setup([timeout(), timeout(), timeout()]);
  const r = await client.get('/projects/1', {}, schema);
  expect(r).toEqual({ ok: false, error: { kind: 'network', cause: 'timed out' } });
  expect(fetch.calls.length).toBe(3);
  expect(sleeps).toEqual([500, 1000]);
});

test('a path containing a query string is a programming error and throws', () => {
  const { client, fetch } = setup([project]);
  expect(() => client.get('/projects/1?offset=abc', {}, schema)).toThrow(/query string/);
  expect(fetch.calls.length).toBe(0);
});
