import type { TaskRow } from '@/domain/graph';

export function row(id: string, over: Partial<TaskRow> = {}): TaskRow {
  return {
    id,
    name: `Task ${id}`,
    origin: 'project',
    completed: false,
    isMilestone: false,
    status: 'ready',
    depth: 0,
    blockedBy: [],
    blocks: [],
    criticalPathIndex: null,
    cycleIds: [],
    isOrphan: false,
    ...over,
  };
}
