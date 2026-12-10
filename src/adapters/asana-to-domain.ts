import type { ExternalTaskInput, TaskInput } from '@/domain/graph';
import type { AsanaTask } from '@/lib/asana/schemas';
import type { ExternalLookup } from '@/lib/asana/tasks';

/** Asana returns null for unset dates and assignee; the domain omits those fields instead. */
export function toTaskInput(task: AsanaTask): TaskInput {
  const input: TaskInput = {
    id: task.gid,
    name: task.name,
    completed: task.completed,
    dependsOn: task.dependencies.map((d) => d.gid),
    dependedOnBy: task.dependents.map((d) => d.gid),
    isMilestone: task.resource_subtype === 'milestone',
  };
  if (task.due_on) input.dueOn = task.due_on;
  if (task.start_on) input.startOn = task.start_on;
  if (task.permalink_url) input.url = task.permalink_url;
  if (task.assignee) input.assignee = task.assignee.name;
  return input;
}

export function toExternalInput(lookup: ExternalLookup): ExternalTaskInput {
  if (lookup.status !== 'resolved') return { id: lookup.gid, status: lookup.status };
  const { task } = lookup;
  const input: ExternalTaskInput = { id: lookup.gid, status: 'resolved', name: task.name, completed: task.completed };
  if (task.due_on) input.dueOn = task.due_on;
  if (task.permalink_url) input.url = task.permalink_url;
  return input;
}
