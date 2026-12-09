import type { z } from 'zod';
import { err, ok, type Result } from '@/lib/result';
import type { AsanaClient } from './client';
import type { AsanaError } from './errors';
import { envelope } from './schemas';

const PAGE_LIMIT = '100';

function isExpiredOffset(error: AsanaError): boolean {
  return error.kind === 'upstream' && error.status === 400 && /offset/i.test(error.message ?? '');
}

/**
 * Fetches every page of a list endpoint. Offsets are opaque and expire, so on an expired-offset 400 the
 * whole listing restarts from the first page once; a second expiry is returned as the error.
 */
export async function paginate<T>(
  client: AsanaClient,
  path: string,
  query: Record<string, string>,
  item: z.ZodType<T>,
): Promise<Result<T[], AsanaError>> {
  const page = envelope(item.array());
  let restarted = false;

  for (;;) {
    const items: T[] = [];
    let offset: string | undefined;
    let expired = false;

    do {
      const pageQuery = offset === undefined ? { ...query, limit: PAGE_LIMIT } : { ...query, limit: PAGE_LIMIT, offset };
      const result = await client.get(path, pageQuery, page);
      if (!result.ok) {
        if (!restarted && isExpiredOffset(result.error)) {
          restarted = true;
          expired = true;
          break;
        }
        return err(result.error);
      }
      const { data, next_page } = result.value;
      const nextOffset = next_page?.offset;
      if (nextOffset !== undefined && (data.length === 0 || nextOffset === offset)) {
        return err({ kind: 'upstream', status: 200, message: 'pagination did not advance' });
      }
      items.push(...data);
      offset = nextOffset;
    } while (offset !== undefined);

    if (!expired) return ok(items);
  }
}
