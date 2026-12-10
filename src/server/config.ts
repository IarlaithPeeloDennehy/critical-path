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
    // Any Vercel deployment (production or preview) counts, as does `next start`. Only `next dev` is open.
    isProduction: Boolean(env.VERCEL_ENV?.trim()) || env.NODE_ENV === 'production',
  };
}

/** Fails closed: in production an unset allowlist refuses every project. */
export function isProjectAllowed(config: Config, gid: string): boolean {
  if (config.allowlist !== null) return config.allowlist.has(gid);
  return !config.isProduction;
}
