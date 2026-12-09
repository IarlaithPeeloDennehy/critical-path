import type { ProjectAnalysis, TaskId } from '@/domain/graph';

export interface DependencyGraphProps {
  analysis: ProjectAnalysis;
  selectedId: TaskId | null;
  onSelect: (id: TaskId) => void;
}

/** Placeholder until the React Flow view lands. */
export function DependencyGraph(props: DependencyGraphProps) {
  void props;
  return <p className="text-sm text-zinc-600 dark:text-zinc-400">Graph view coming soon</p>;
}
