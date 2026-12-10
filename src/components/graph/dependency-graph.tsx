import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
} from '@xyflow/react';
import type { ProjectAnalysis, TaskId } from '@/domain/graph';
import { focusRing } from '@/components/task-link';
import { TaskDetails } from './task-details';
import { GraphSelectionContext, TaskNode, type TaskFlowNode } from './task-node';
import { layoutGraph, NODE_HEIGHT, NODE_WIDTH, type LayoutEdge } from './layout';

export interface DependencyGraphProps {
  analysis: ProjectAnalysis;
  selectedId: TaskId | null;
  onSelect: (id: TaskId) => void;
  /** Switches to the list view, the text equivalent of this graph. */
  onShowList: () => void;
}

const nodeTypes = { task: TaskNode };

// Colour is never the only signal: critical edges are thick and labelled "critical", active cycle
// edges are dashed and labelled "cycle", and inactive cycle edges are thin, finely dashed and
// labelled "cycle (inactive)".
const EDGE_STYLE = { stroke: 'light-dark(#52525b, #a1a1aa)', strokeWidth: 1.5 };
const CRITICAL_STYLE = { stroke: 'light-dark(#1d4ed8, #93c5fd)', strokeWidth: 5 };
const CYCLE_STYLE = {
  stroke: 'light-dark(#b91c1c, #fca5a5)',
  strokeWidth: 2.5,
  strokeDasharray: '8 5',
};
const INACTIVE_CYCLE_STYLE = {
  stroke: 'light-dark(#71717a, #a1a1aa)',
  strokeWidth: 1.5,
  strokeDasharray: '3 4',
};

function edgeStyle(edge: LayoutEdge) {
  if (edge.inActiveCycle) return CYCLE_STYLE;
  if (edge.onCriticalPath) return CRITICAL_STYLE;
  if (edge.inCycle) return INACTIVE_CYCLE_STYLE;
  return EDGE_STYLE;
}

function toFlowEdge(edge: LayoutEdge): Edge {
  const labels = [
    edge.onCriticalPath && 'critical',
    edge.inCycle && (edge.inActiveCycle ? 'cycle' : 'cycle (inactive)'),
  ].filter(Boolean);
  const style = edgeStyle(edge);
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    style,
    markerEnd: { type: MarkerType.ArrowClosed, color: style.stroke },
    focusable: false,
    domAttributes: { 'aria-roledescription': undefined },
    ...(labels.length > 0 && {
      label: labels.join(', '),
      labelStyle: { fill: 'light-dark(#18181b, #fafafa)', fontWeight: 600, fontSize: 12 },
      labelBgStyle: { fill: 'light-dark(#ffffff, #18181b)' },
      labelBgPadding: [4, 2] as [number, number],
    }),
  };
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function Canvas({ analysis, selectedId, onSelect }: Omit<DependencyGraphProps, 'onShowList'>) {
  const { setCenter, getZoom, getViewport } = useReactFlow();
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // A selection made in the graph itself must not recentre the view under the user's pointer.
  const selectedHere = useRef<TaskId | null>(null);

  const layout = useMemo(() => layoutGraph(analysis), [analysis]);
  const positions = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const nodes = useMemo<TaskFlowNode[]>(
    () =>
      layout.nodes.map((n) => ({
        id: n.id,
        type: 'task',
        position: { x: n.x, y: n.y },
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        data: { row: n.row },
        domAttributes: { 'aria-roledescription': undefined },
      })),
    [layout],
  );
  const edges = useMemo(() => layout.edges.map(toFlowEdge), [layout]);

  const centreOn = useCallback(
    (id: TaskId, zoom: number) => {
      const node = positions.get(id);
      if (node === undefined) return;
      void setCenter(node.x + NODE_WIDTH / 2, node.y + NODE_HEIGHT / 2, {
        zoom,
        duration: prefersReducedMotion() ? 0 : 200,
      });
    },
    [positions, setCenter],
  );

  // Selection made elsewhere (the table, summary links): bring that node into the middle.
  useEffect(() => {
    if (!ready || selectedId === null) return;
    if (selectedHere.current === selectedId) {
      selectedHere.current = null;
      return;
    }
    centreOn(selectedId, Math.max(getZoom(), 0.8));
  }, [ready, selectedId, centreOn, getZoom]);

  const selectHere = useCallback(
    (id: TaskId) => {
      selectedHere.current = id;
      onSelect(id);
    },
    [onSelect],
  );

  // Keep a keyboard-focused node on screen (the browser would otherwise scroll the canvas).
  // Only for keyboard focus, and only when the node is not already fully in view.
  const followFocus = useCallback(
    (id: TaskId) => {
      const node = positions.get(id);
      const container = containerRef.current;
      if (node === undefined || container === null) return;
      const { x, y, zoom } = getViewport();
      const left = node.x * zoom + x;
      const top = node.y * zoom + y;
      const inView =
        left >= 0 &&
        top >= 0 &&
        left + NODE_WIDTH * zoom <= container.clientWidth &&
        top + NODE_HEIGHT * zoom <= container.clientHeight;
      if (!inView) centreOn(id, zoom);
    },
    [positions, getViewport, centreOn],
  );

  const selection = useMemo(
    () => ({ selectedId, onSelect: selectHere, onFocusNode: followFocus }),
    [selectedId, selectHere, followFocus],
  );

  return (
    <GraphSelectionContext.Provider value={selection}>
      <ReactFlow
        ref={containerRef}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        nodesFocusable={false}
        edgesFocusable={false}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        onlyRenderVisibleElements
        fitView
        minZoom={0.05}
        // Read-only view: switch off React Flow's global key handlers (they preventDefault on
        // Space and Backspace outside buttons) and its select/delete/move keyboard instructions.
        disableKeyboardA11y
        panActivationKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        deleteKeyCode={null}
        zoomActivationKeyCode={null}
        onInit={() => setReady(true)}
      >
        <Controls showInteractive={false} />
        <MiniMap aria-hidden pannable zoomable ariaLabel={null} />
      </ReactFlow>
    </GraphSelectionContext.Provider>
  );
}

export function DependencyGraph({ onShowList, ...canvas }: DependencyGraphProps) {
  const rowsById = useMemo(
    () => new Map(canvas.analysis.tasks.map((t) => [t.id, t])),
    [canvas.analysis.tasks],
  );
  return (
    <div className="space-y-2">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        The task list shows the same dependencies as text.{' '}
        <button
          type="button"
          onClick={onShowList}
          className={`rounded-sm text-blue-800 underline underline-offset-2 dark:text-blue-300 ${focusRing}`}
        >
          Show the List tab
        </button>
      </p>
      <div
        role="region"
        aria-label="Dependency graph"
        className="h-[70vh] min-h-96 rounded-lg border border-zinc-200 dark:border-zinc-800"
      >
        <ReactFlowProvider>
          <Canvas {...canvas} />
        </ReactFlowProvider>
      </div>
      <TaskDetails rowsById={rowsById} selectedId={canvas.selectedId} onSelect={canvas.onSelect} />
    </div>
  );
}
