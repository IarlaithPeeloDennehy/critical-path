import { createContext, useContext } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { TaskId, TaskRow } from '@/domain/graph';
import { StatusLabel } from '@/components/status-label';
import { focusRing } from '@/components/task-link';
import { displayName } from '@/components/task-table/sort-filter';
import { nodeLabel } from './node-label';

export type TaskFlowNode = Node<{ row: TaskRow }, 'task'>;

interface GraphSelection {
  selectedId: TaskId | null;
  onSelect: (id: TaskId) => void;
  /** Called when a node's button receives keyboard focus, so the viewport can follow it. */
  onFocusNode: (id: TaskId) => void;
}

export const GraphSelectionContext = createContext<GraphSelection>({
  selectedId: null,
  onSelect: () => {},
  onFocusNode: () => {},
});

/** One native button per node: tab order and Enter/Space come for free. */
export function TaskNode({ data }: NodeProps<TaskFlowNode>) {
  const { row } = data;
  const { selectedId, onSelect, onFocusNode } = useContext(GraphSelectionContext);
  const selected = selectedId === row.id;
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} aria-hidden />
      <button
        type="button"
        aria-label={nodeLabel(row)}
        aria-pressed={selected}
        onClick={() => onSelect(row.id)}
        onFocus={(e) => {
          // Mouse focus must not move the node out from under the pointer.
          if (e.currentTarget.matches(':focus-visible')) onFocusNode(row.id);
        }}
        className={`nodrag nopan flex h-16 w-[220px] flex-col justify-center gap-0.5 rounded-md border bg-white px-3 text-left text-sm dark:bg-zinc-900 ${focusRing} ${
          selected
            ? 'border-2 border-blue-700 dark:border-blue-300'
            : 'border-zinc-400 dark:border-zinc-600'
        } ${row.completed === true ? 'opacity-80' : ''}`}
      >
        <span className="truncate font-medium text-zinc-950 dark:text-zinc-50">
          {displayName(row)}
        </span>
        <span className="text-xs">
          <StatusLabel status={row.status} depth={row.depth} completed={row.completed} />
        </span>
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} aria-hidden />
    </>
  );
}
