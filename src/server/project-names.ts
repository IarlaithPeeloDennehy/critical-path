import 'server-only';
import { cacheLife } from 'next/cache';
import { createAsanaClient, type AsanaClient } from '@/lib/asana/client';
import { getProject } from '@/lib/asana/projects';
import { readConfig } from './config';

export interface NamedProject {
  gid: string;
  name: string;
}

export const fallbackProjectName = (gid: string): string => `Project ${gid}`;

/**
 * Looks up each project's name, in parallel. Never rejects: any failure (no token, an Asana error, a blank
 * name, a thrown error) gives that gid the fallback name, so the home page never shows an error.
 */
export async function resolveProjectNames(
  client: Pick<AsanaClient, 'get'> | null,
  gids: readonly string[],
): Promise<NamedProject[]> {
  return Promise.all(
    gids.map(async (gid): Promise<NamedProject> => {
      if (client === null) return { gid, name: fallbackProjectName(gid) };
      try {
        const result = await getProject(client, gid);
        const name = result.ok ? result.value.name.trim() : '';
        return { gid, name: name === '' ? fallbackProjectName(gid) : name };
      } catch {
        return { gid, name: fallbackProjectName(gid) };
      }
    }),
  );
}

/**
 * Names for the home page's allowlisted projects, cached for minutes so the home page doesn't call Asana on
 * every view. The token is read here, on the server, and only the names leave this function.
 */
export async function allowedProjectNames(gids: readonly string[]): Promise<NamedProject[]> {
  'use cache';
  cacheLife('minutes');
  const { token } = readConfig(process.env);
  const client = token === null ? null : createAsanaClient({ token });
  return resolveProjectNames(client, gids);
}
