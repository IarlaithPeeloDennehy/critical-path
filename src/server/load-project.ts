import 'server-only';
import { toExternalInput, toTaskInput } from '@/adapters/asana-to-domain';
import { analyze, buildGraph, type ProjectAnalysis } from '@/domain/graph';
import { createAsanaClient, type AsanaClient } from '@/lib/asana/client';
import { getProject } from '@/lib/asana/projects';
import { getProjectTasks, getTasksByGid } from '@/lib/asana/tasks';
import { err, ok, type Result } from '@/lib/result';
import { isProjectAllowed, readConfig, type Config } from './config';
import type { LoadError } from './load-error';

export interface LoadedProject {
  project: { gid: string; name: string; url?: string };
  analysis: ProjectAnalysis;
}

/** Numeric ascending for digit-only gids: shorter first, then lexicographic. */
const byGid = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

export async function loadProject(
  gid: string,
  deps: { config: Config; client: AsanaClient | null },
): Promise<Result<LoadedProject, LoadError>> {
  const { config, client } = deps;
  if (!/^\d+$/.test(gid)) return err({ kind: 'invalid_project_ref' });
  if (client === null) return err({ kind: 'missing_token' });
  if (!isProjectAllowed(config, gid)) return err({ kind: 'project_not_allowed' });

  const project = await getProject(client, gid);
  if (!project.ok) return err(project.error);
  const tasks = await getProjectTasks(client, gid);
  if (!tasks.ok) return err(tasks.error);

  const inProject = new Set(tasks.value.map((t) => t.gid));
  const external = new Set<string>();
  for (const task of tasks.value) {
    for (const ref of [...task.dependencies, ...task.dependents]) {
      if (!inProject.has(ref.gid)) external.add(ref.gid);
    }
  }
  const lookups = await getTasksByGid(client, [...external].sort(byGid));
  if (!lookups.ok) return err(lookups.error);

  const graph = buildGraph(tasks.value.map(toTaskInput), lookups.value.map(toExternalInput));
  const loaded: LoadedProject = {
    project: { gid: project.value.gid, name: project.value.name },
    analysis: analyze(graph),
  };
  if (project.value.permalink_url) loaded.project.url = project.value.permalink_url;
  return ok(loaded);
}

/** Production wiring: config from process.env, real Asana client. */
export function loadProjectFromEnv(gid: string): Promise<Result<LoadedProject, LoadError>> {
  const config = readConfig(process.env);
  const client = config.token === null ? null : createAsanaClient({ token: config.token });
  return loadProject(gid, { config, client });
}
