import type { z } from 'zod';
import { prettifyError, ZodError } from 'zod';
import { err, ok, type Result } from '@/lib/result';
import { mapErrorResponse, type AsanaError } from './errors';

export interface AsanaClientOptions {
  token: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  baseUrl?: string;
  timeoutMs?: number;
}

export interface AsanaClient {
  get<T>(path: string, query: Record<string, string>, schema: z.ZodType<T>): Promise<Result<T, AsanaError>>;
}

const DEFAULT_BASE_URL = 'https://app.asana.com/api/1.0';
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RETRIES_429 = 3;
const MAX_WAIT_429_MS = 30_000;
const MAX_RETRIES_TRANSIENT = 2;
const BACKOFF_BASE_MS = 500;
const JITTER_MS = 250;

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

const MAX_ISSUES_SHOWN = 3;

/** The first few schema issues, so one bad page of 100 tasks doesn't produce hundreds of lines. */
function describeIssues(error: ZodError): string {
  const { issues } = error;
  const shown = prettifyError(new ZodError(issues.slice(0, MAX_ISSUES_SHOWN)));
  const rest = issues.length - MAX_ISSUES_SHOWN;
  return rest > 0 ? `${shown}
and ${rest} more ${rest === 1 ? 'issue' : 'issues'}` : shown;
}

export function createAsanaClient(options: AsanaClientOptions): AsanaClient {
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const backoff = (attempt: number) => BACKOFF_BASE_MS * 2 ** attempt + random() * JITTER_MS;

  async function execute<T>(
    path: string,
    query: Record<string, string>,
    schema: z.ZodType<T>,
  ): Promise<Result<T, AsanaError>> {
    const qs = new URLSearchParams(query).toString();
    const url = `${baseUrl}${path}${qs ? `?${qs}` : ''}`;
    let transientRetries = 0;
    let rateLimitRetries = 0;
    let cumulativeWaitMs = 0;

    for (;;) {
      let response: Response;
      try {
        response = await doFetch(url, {
          method: 'GET',
          headers: { Authorization: `Bearer ${options.token}`, Accept: 'application/json' },
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (cause) {
        if (transientRetries < MAX_RETRIES_TRANSIENT) {
          await sleep(backoff(transientRetries++));
          continue;
        }
        return err({ kind: 'network', cause: cause instanceof Error ? cause.message : String(cause) });
      }

      if (response.ok) {
        const parsed = schema.safeParse(await readJson(response));
        return parsed.success ? ok(parsed.data) : err({ kind: 'invalid_response', issues: describeIssues(parsed.error) });
      }

      const mapped = mapErrorResponse(response.status, await readJson(response), response.headers.get('retry-after'));

      if (mapped.kind === 'rate_limited') {
        const waitMs = mapped.retryAfterSeconds * 1000;
        if (rateLimitRetries >= MAX_RETRIES_429 || cumulativeWaitMs + waitMs > MAX_WAIT_429_MS) return err(mapped);
        rateLimitRetries++;
        cumulativeWaitMs += waitMs;
        await sleep(waitMs);
        continue;
      }

      if (response.status >= 500 && transientRetries < MAX_RETRIES_TRANSIENT) {
        await sleep(backoff(transientRetries++));
        continue;
      }
      return err(mapped);
    }
  }

  function get<T>(
    path: string,
    query: Record<string, string>,
    schema: z.ZodType<T>,
  ): Promise<Result<T, AsanaError>> {
    // Programming error, not a runtime condition: pass query parameters (including paging offsets) via `query`.
    if (path.includes('?')) throw new Error('AsanaClient.get: path must not contain a query string');
    return execute(path, query, schema);
  }

  return { get };
}
