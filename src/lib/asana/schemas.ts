import { z } from 'zod';

export function envelope<T>(data: z.ZodType<T>) {
  return z.object({
    data,
    next_page: z.object({ offset: z.string() }).nullish(),
  });
}

export const AsanaProjectSchema = z.object({
  gid: z.string(),
  name: z.string(),
  permalink_url: z.string().optional(),
});

const refs = z.array(z.object({ gid: z.string() })).default([]);

export const AsanaTaskSchema = z.object({
  gid: z.string(),
  name: z.string(),
  completed: z.boolean(),
  dependencies: refs,
  dependents: refs,
  due_on: z.string().nullish(),
  start_on: z.string().nullish(),
  resource_subtype: z.string().optional(),
  permalink_url: z.string().optional(),
  assignee: z.object({ name: z.string() }).nullish(),
});

export type AsanaProject = z.infer<typeof AsanaProjectSchema>;
export type AsanaTask = z.infer<typeof AsanaTaskSchema>;
