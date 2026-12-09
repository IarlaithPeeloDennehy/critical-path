import { Suspense } from 'react';
import { connection } from 'next/server';
import { AnalysisView } from '@/components/analysis-view';
import { LoadErrorView } from '@/components/load-error-view';
import { loadProjectFromEnv } from '@/server/load-project';

export default function ProjectPage({ params }: PageProps<'/p/[gid]'>) {
  return (
    <Suspense fallback={<p role="status">Loading project from Asana…</p>}>
      <ProjectAnalysis params={params} />
    </Suspense>
  );
}

/** Talks to Asana with the server token on every request, so it is never prerendered. */
async function ProjectAnalysis({ params }: { params: PageProps<'/p/[gid]'>['params'] }) {
  await connection();
  const { gid } = await params;
  const result = await loadProjectFromEnv(gid);
  if (!result.ok) return <LoadErrorView error={result.error} />;
  return <AnalysisView project={result.value.project} analysis={result.value.analysis} />;
}
