import type { AsanaError } from '@/lib/asana/errors';

export type LoadError =
  | AsanaError
  | { kind: 'missing_token' }
  | { kind: 'project_not_allowed' }
  | { kind: 'invalid_project_ref' };
