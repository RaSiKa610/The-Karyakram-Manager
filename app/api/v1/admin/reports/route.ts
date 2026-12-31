import { api, fail, page, sessionFor } from '@/lib/api/http';
import { reports } from '@/lib/api/pages';
import { isOrganizer } from '@/lib/access';
export function GET(req: Request) {
  return api(req, 'browse', async () => {
    const s = await sessionFor(req);
    if (!s) return fail('Sign in first.', 401);
    if (!isOrganizer(s.user)) return fail('Organizer access required.', 403);
    const p = new URL(req.url).searchParams;
    const number = Number(p.get('page') ?? 1),
      limit = Number(p.get('limit') ?? 20);
    if (
      p.has('cursor') ||
      !Number.isInteger(number) ||
      number < 1 ||
      number > 100000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    )
      return fail('Invalid report page or limit.');
    const { events, meta } = await reports(s.user, number, limit);
    return page({ events }, meta);
  });
}
