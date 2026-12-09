import type { Metadata } from 'next';
import { AnalysisView } from '@/components/analysis-view';
import { loadDemo } from '@/demo/demo-project';

export const metadata: Metadata = { title: 'Demo · Critical Path' };

export default function DemoPage() {
  const { project, analysis } = loadDemo();
  return (
    <div className="space-y-6">
      <p
        role="note"
        className="rounded-md border border-amber-600 bg-amber-50 px-4 py-2 text-sm text-amber-950 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-100"
      >
        This is example data, not a real Asana project. It is built to show every case the analysis
        handles.
      </p>
      <AnalysisView project={project} analysis={analysis} />
    </div>
  );
}
