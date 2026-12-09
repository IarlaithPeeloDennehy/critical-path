export type AsanaError =
  | { kind: 'unauthorized' }
  | { kind: 'payment_required' }
  | { kind: 'forbidden' }
  | { kind: 'not_found' }
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | { kind: 'truncated' }
  | { kind: 'upstream'; status: number; phrase?: string; message?: string }
  | { kind: 'network'; cause: string }
  | { kind: 'invalid_response'; issues: string };

export const DEFAULT_RETRY_AFTER_SECONDS = 10;

function firstError(body: unknown): { message?: string; phrase?: string } {
  if (typeof body !== 'object' || body === null) return {};
  const errors = (body as { errors?: unknown }).errors;
  if (!Array.isArray(errors) || typeof errors[0] !== 'object' || errors[0] === null) return {};
  const { message, phrase } = errors[0] as { message?: unknown; phrase?: unknown };
  return {
    message: typeof message === 'string' ? message : undefined,
    phrase: typeof phrase === 'string' ? phrase : undefined,
  };
}

export function parseRetryAfter(header: string | null): number {
  if (header === null || header.trim() === '') return DEFAULT_RETRY_AFTER_SECONDS;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : DEFAULT_RETRY_AFTER_SECONDS;
}

export function mapErrorResponse(status: number, body: unknown, retryAfterHeader: string | null): AsanaError {
  switch (status) {
    case 401:
      return { kind: 'unauthorized' };
    case 402:
      return { kind: 'payment_required' };
    case 403:
      return { kind: 'forbidden' };
    case 404:
      return { kind: 'not_found' };
    case 429:
      return { kind: 'rate_limited', retryAfterSeconds: parseRetryAfter(retryAfterHeader) };
  }
  const { message, phrase } = firstError(body);
  if (status === 400 && message !== undefined && /truncat/i.test(message)) return { kind: 'truncated' };
  const error: AsanaError = { kind: 'upstream', status };
  if (phrase !== undefined) error.phrase = phrase;
  if (message !== undefined) error.message = message;
  return error;
}
