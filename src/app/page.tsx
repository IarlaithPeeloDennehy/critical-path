import { Suspense } from 'react';
import { connection } from 'next/server';
import { HomeForm } from '@/components/home-form';
import { readConfig } from '@/server/config';

export default function Home({ searchParams }: PageProps<'/'>) {
  return (
    <div className="space-y-6">
      <div className="max-w-xl space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Critical Path</h1>
        <p className="text-zinc-700 dark:text-zinc-300">
          Paste an Asana project to see its dependency cycles, what is blocked, and the longest
          chain of work that is left.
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
  return <HomeForm invalid={error === 'invalid'} allowedGids={allowed} />;
}
