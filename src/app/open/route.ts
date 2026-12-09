import { parseProjectRef } from '@/server/parse-project-ref';

/** Works without JavaScript: the home page form submits here with GET. */
export function GET(request: Request): Response {
  const url = new URL(request.url);
  const gid = parseProjectRef(url.searchParams.get('project') ?? '');
  const target = gid === null ? '/?error=invalid' : `/p/${gid}`;
  return Response.redirect(new URL(target, url), 307);
}
