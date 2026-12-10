import { Graph, layout } from '@dagrejs/dagre';
import type { ProjectAnalysis, TaskId, TaskRow } from '@/domain/graph';

export const NODE_WIDTH = 220;
export const NODE_HEIGHT = 64;
/** Above this many nodes, layout uses faster, lower-quality dagre settings. */
export const FAST_LAYOUT_THRESHOLD = 300;

export interface LayoutNode {
  id: TaskId;
  /** Top-left corner. */
  x: number;
  y: number;
  row: TaskRow;
}

export interface LayoutEdge {
  id: string;
  /** The blocker. */
  source: TaskId;
  /** The blocked task. */
  target: TaskId;
  onCriticalPath: boolean;
  inCycle: boolean;
  /** In a cycle that still deadlocks open work. False for inactive cycles and non-cycle edges. */
  inActiveCycle: boolean;
}

/**
 * Lays the analysis out left to right: blockers on the left, blocked tasks on the right.
 * Pure, and safe on cyclic graphs (dagre breaks cycles internally to rank nodes).
 */
export function layoutGraph(analysis: ProjectAnalysis): {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
} {
  const rowsById = new Map(analysis.tasks.map((row) => [row.id, row]));

  // An edge u -> v is critical when u and v are consecutive on the critical path.
  const criticalPairs = new Set<string>();
  const path = analysis.criticalPath.path;
  for (let i = 0; i + 1 < path.length; i++) criticalPairs.add(`${path[i]}\u0000${path[i + 1]}`);

  const activeCycles = new Set(analysis.cycles.filter((c) => c.active).map((c) => c.id));

  const edges: LayoutEdge[] = [];
  for (const row of analysis.tasks) {
    for (const blockedId of row.blocks) {
      const blocked = rowsById.get(blockedId);
      if (blocked === undefined) continue;
      // Deliberately coarse: any edge whose ends share a cycle component is a cycle edge,
      // rather than only edges on the cycle's witness loop. A chord inside a strongly
      // connected component is part of the knot too, so it is marked the same way.
      const shared = row.cycleIds.filter((id) => blocked.cycleIds.includes(id));
      edges.push({
        id: `${row.id}->${blockedId}`,
        source: row.id,
        target: blockedId,
        onCriticalPath: criticalPairs.has(`${row.id}\u0000${blockedId}`),
        inCycle: shared.length > 0,
        inActiveCycle: shared.some((id) => activeCycles.has(id)),
      });
    }
  }

  const graph = new Graph();
  const fast = analysis.tasks.length > FAST_LAYOUT_THRESHOLD;
  graph.setGraph({
    rankdir: 'LR',
    nodesep: 24,
    ranksep: 80,
    ...(fast && { ranker: 'longest-path' }),
  });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const row of analysis.tasks)
    graph.setNode(row.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const edge of edges) graph.setEdge(edge.source, edge.target);
  // Small graphs get dagre's default (best-quality) settings. Past the threshold,
  // longest-path ranking and skipping the optimal-order heuristic trade some edge-crossing
  // quality for speed: 1,000 random nodes drop from ~7 s to under 1 s.
  if (fast) {
    layout(graph, { disableOptimalOrderHeuristic: true });
  } else {
    layout(graph);
  }

  const nodes = analysis.tasks.map((row): LayoutNode => {
    const placed = graph.node(row.id);
    return { id: row.id, x: placed.x - NODE_WIDTH / 2, y: placed.y - NODE_HEIGHT / 2, row };
  });
  return { nodes, edges };
}
