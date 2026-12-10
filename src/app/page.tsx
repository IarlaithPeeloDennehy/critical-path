import { Suspense } from 'react';
import { connection } from 'next/server';
import { EnabledProjects, HomeForm } from '@/components/home-form';
import { readConfig } from '@/server/config';
import { allowedProjectNames, fallbackProjectName } from '@/server/project-names';

export default function Home({ searchParams }: PageProps<'/'>) {
  return (
    <div className="space-y-6">
      <div className="max-w-xl space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Critical Path</h1>
        <p className="text-zinc-700 dark:text-zinc-300">
          Paste an Asana project to see its dependency cycles, what is blocked, and the longest
          chain of work that is left.
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Dependencies are a paid Asana feature, so the project needs a workspace on a paid plan or
          trial.
        </p>
      </div>
      <Suspense fallback={<HomeForm />}>
        <HomeRequestTime searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** Reads the query string and environment, so it renders at request time. */
async function HomeRequestTime({ searchParams }: { searchParams: PageProps<'/'>['searchParams'] }) {
  await connection();
  const { error } = await searchParams;
  const { allowlist } = readConfig(process.env);
  const allowed =
    allowlist === null
      ? []
      : [...allowlist].sort((a, b) => a.length - b.length || a.localeCompare(b));
  const unnamed = allowed.map((gid) => ({ gid, name: fallbackProjectName(gid) }));
  return (
    <HomeForm
      invalid={error === 'invalid'}
      projects={
        allowed.length > 0 && (
          // The form doesn't wait for Asana: the gids show first, then their names stream in.
          <Suspense fallback={<EnabledProjects projects={unnamed} />}>
            <NamedProjects gids={allowed} />
          </Suspense>
        )
      }
    />
  );
}

async function NamedProjects({ gids }: { gids: string[] }) {
  // allowedProjectNames doesn't reject, but the home page must never show an error.
  const projects = await allowedProjectNames(gids).catch(() =>
    gids.map((gid) => ({ gid, name: fallbackProjectName(gid) })),
  );
  return <EnabledProjects projects={projects} />;
}
