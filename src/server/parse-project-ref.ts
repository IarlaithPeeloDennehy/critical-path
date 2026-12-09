const GID = /^\d+$/;
const PROJECT_PATHS = [/^\/0\/(\d+)(?:\/|$)/, /^\/\d+\/\d+\/project\/(\d+)(?:\/|$)/];

/** Accepts a raw gid or an app.asana.com project URL; returns the project gid or null. */
export function parseProjectRef(input: string): string | null {
  const text = input.trim();
  if (GID.test(text)) return text;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.hostname !== 'app.asana.com') return null;
  for (const pattern of PROJECT_PATHS) {
    const match = pattern.exec(url.pathname);
    if (match) return match[1];
  }
  return null;
}
