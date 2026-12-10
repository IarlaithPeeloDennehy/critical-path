export type TaskId = string; // Asana gid

export interface TaskInput {
  id: TaskId;
  name: string;
  completed: boolean;
  dependsOn: TaskId[];
  dependedOnBy: TaskId[];
  dueOn?: string;
  startOn?: string;
  isMilestone: boolean;
  url?: string;
  assignee?: string;
}

export interface ExternalTaskInput {
  id: TaskId;
  status: 'resolved' | 'inaccessible' | 'not_fetched';
  name?: string;
  completed?: boolean;
  /** Used only to break critical-path ties, as for project tasks. */
  dueOn?: string;
  url?: string;
}

export type Completion = boolean | 'unknown';

export interface TaskNode {
  id: TaskId;
  name: string;
  completed: Completion;
  origin: 'project' | 'external' | 'inaccessible';
  isMilestone: boolean;
  dueOn?: string;
  startOn?: string;
  url?: string;
  assignee?: string;
}

export interface DependencyGraph {
  nodes: ReadonlyMap<TaskId, TaskNode>;
  /** blocker -> blocked */
  successors: ReadonlyMap<TaskId, ReadonlySet<TaskId>>;
  /** blocked -> blocker */
  predecessors: ReadonlyMap<TaskId, ReadonlySet<TaskId>>;
  diagnostics: Diagnostic[];
}

export type Diagnostic =
  | { kind: 'self_reference'; task: TaskId }
  | { kind: 'external_reference'; from: TaskId; to: TaskId }
  | { kind: 'inaccessible_reference'; from: TaskId; to: TaskId }
  | { kind: 'not_fetched_reference'; from: TaskId; to: TaskId }
  | { kind: 'asymmetric_edge'; blocker: TaskId; blocked: TaskId };
