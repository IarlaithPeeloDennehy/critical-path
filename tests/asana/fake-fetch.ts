export interface FakeResponse {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface FakeCall {
  url: string;
  headers: Record<string, string>;
  init: RequestInit | undefined;
}

export type FakeFetch = typeof fetch & { calls: FakeCall[] };

export function fakeFetch(responses: Array<FakeResponse | Error>): FakeFetch {
  const calls: FakeCall[] = [];
  let index = 0;
  const fn = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    calls.push({ url: String(input), headers, init });
    const next = responses[index++];
    if (next === undefined) throw new Error('fakeFetch: no more responses queued');
    if (next instanceof Error) throw next;
    const body =
      next.body === undefined
        ? null
        : typeof next.body === 'string'
          ? next.body
          : JSON.stringify(next.body);
    return new Response(body, { status: next.status, headers: next.headers });
  };
  return Object.assign(fn, { calls }) as FakeFetch;
}
