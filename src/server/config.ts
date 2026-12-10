import 'server-only';

export interface Config {
  token: string | null;
  /** null when ALLOWED_PROJECT_GIDS is unset or has no entries. */
  allowlist: ReadonlySet<string> | null;
  isProduction: boolean;
}

export function readConfig(env: Record<string, string | undefined>): Config {
  const token = env.ASANA_PAT?.trim() || null;
  const gids = (env.ALLOWED_PROJECT_GIDS ?? '')
    .split(',')
    .map((gid) => gid.trim())
    .filter((gid) => gid !== '');
  return {
    token,
    allowlist: gids.length > 0 ? new Set(gids) : null,
    isProduction: env.NODE_ENV === 'production' || isVercelDeployment(env.VERCEL_ENV),
  };
}

/**
 * Deny-list: any non-empty VERCEL_ENV other than `development` counts as a deployment, so `production`,
 * `preview` and any value Vercel adds later all fail closed. `vercel env pull` and `vercel dev` set
 * `development`, which stays open for local work.
 */
function isVercelDeployment(vercelEnv: string | undefined): boolean {
  const value = vercelEnv?.trim() ?? '';
  return value !== '' && value !== 'development';
}

/** Fails closed: in production an unset allowlist refuses every project. */
export function isProjectAllowed(config: Config, gid: string): boolean {
  if (config.allowlist !== null) return config.allowlist.has(gid);
  return !config.isProduction;
}
