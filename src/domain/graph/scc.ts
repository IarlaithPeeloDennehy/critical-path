import type { TaskId } from './types';

interface Frame {
  node: TaskId;
  successors: TaskId[];
  next: number;
}

/**
 * Iterative Tarjan. Nodes are visited in ascending id order; each returned component is
 * sorted by id. Successors outside `nodeIds` are ignored, so this runs on subgraphs.
 */
export function stronglyConnectedComponents(
  nodeIds: readonly TaskId[],
  successorsOf: (id: TaskId) => Iterable<TaskId>,
): TaskId[][] {
  const members = new Set(nodeIds);
  const order = [...members].sort();
  const index = new Map<TaskId, number>();
  const lowLink = new Map<TaskId, number>();
  const onStack = new Set<TaskId>();
  const stack: TaskId[] = [];
  const components: TaskId[][] = [];
  let counter = 0;

  const open = (node: TaskId, frames: Frame[]) => {
    index.set(node, counter);
    lowLink.set(node, counter);
    counter++;
    stack.push(node);
    onStack.add(node);
    frames.push({ node, successors: [...successorsOf(node)].filter((s) => members.has(s)), next: 0 });
  };

  for (const root of order) {
    if (index.has(root)) continue;
    const frames: Frame[] = [];
    open(root, frames);
    while (frames.length > 0) {
      const frame = frames[frames.length - 1];
      if (frame.next < frame.successors.length) {
        const succ = frame.successors[frame.next++];
        if (!index.has(succ)) {
          open(succ, frames);
        } else if (onStack.has(succ)) {
          lowLink.set(frame.node, Math.min(lowLink.get(frame.node)!, index.get(succ)!));
        }
        continue;
      }
      frames.pop();
      const low = lowLink.get(frame.node)!;
      if (low === index.get(frame.node)) {
        const component: TaskId[] = [];
        let member: TaskId;
        do {
          member = stack.pop()!;
          onStack.delete(member);
          component.push(member);
        } while (member !== frame.node);
        components.push(component.sort());
      }
      const parent = frames[frames.length - 1];
      if (parent) lowLink.set(parent.node, Math.min(lowLink.get(parent.node)!, low));
    }
  }
  return components;
}
