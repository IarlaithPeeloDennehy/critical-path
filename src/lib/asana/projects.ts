import type { Result } from '@/lib/result';
import type { AsanaClient } from './client';
import type { AsanaError } from './errors';
import { AsanaProjectSchema, envelope, type AsanaProject } from './schemas';

const projectResponse = envelope(AsanaProjectSchema);

export async function getProject(client: AsanaClient, gid: string): Promise<Result<AsanaProject, AsanaError>> {
  const result = await client.get(`/projects/${encodeURIComponent(gid)}`, { opt_fields: 'name,permalink_url' }, projectResponse);
  return result.ok ? { ok: true, value: result.value.data } : result;
}
