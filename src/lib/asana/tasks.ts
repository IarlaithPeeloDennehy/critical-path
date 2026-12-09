import { err, ok, type Result } from '@/lib/result';
import type { AsanaClient } from './client';
import type { AsanaError } from './errors';
import { paginate } from './paginate';
import { AsanaTaskSchema, envelope, type AsanaTask } from './schemas';

export const PROJECT_TASK_FIELDS =
  'name,completed,dependencies,dependents,due_on,start_on,resource_subtype,permalink_url,assignee.name';

const EXTERNAL_TASK_FIELDS = 'name,completed,permalink_url,due_on';
const DEFAULT_CONCURRENCY = 5;
const DEFAULT_MAX = 200;

export function getProjectTasks(client: AsanaClient, projectGid: string): Promise<Result<AsanaTask[], AsanaError>> {
  return paginate(client, `/projects/${encodeURIComponent(projectGid)}/tasks`, { opt_fields: PROJECT_TASK_FIELDS }, AsanaTaskSchema);
}

export type ExternalLookup =
  | { gid: string; status: 'resolved'; task: AsanaTask }
  | { gid: string; status: 'inaccessible' | 'not_fetched' };

const taskResponse = envelope(AsanaTaskSchema);

export async function getTasksByGid(
  client: AsanaClient,
  gids: readonly string[],
  opts: { concurrency?: number; max?: number } = {},
): Promise<Result<ExternalLookup[], AsanaError>> {
  const concurrency = Math.max(1, opts.concurrency ?? DEFAULT_CONCURRENCY);
  const max = opts.max ?? DEFAULT_MAX;
  const results: ExternalLookup[] = gids.map((gid) => ({ gid, status: 'not_fetched' }));
  const fetchCount = Math.min(gids.length, max);
  let next = 0;
  let failure: AsanaError | undefined;

  async function worker(): Promise<void> {
    while (failure === undefined && next < fetchCount) {
      const index = next++;
      const gid = gids[index];
      const r = await client.get(`/tasks/${encodeURIComponent(gid)}`, { opt_fields: EXTERNAL_TASK_FIELDS }, taskResponse);
      if (r.ok) {
        results[index] = { gid, status: 'resolved', task: r.value.data };
      } else if (r.error.kind === 'forbidden' || r.error.kind === 'not_found') {
        results[index] = { gid, status: 'inaccessible' };
      } else {
        failure ??= r.error;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, fetchCount) }, worker));
  return failure === undefined ? ok(results) : err(failure);
}
