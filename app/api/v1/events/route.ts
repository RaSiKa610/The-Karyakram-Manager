import { api, fail, page, sessionFor } from '@/lib/api/http';
import { cursorParams, discover } from '@/lib/api/pages';
import { prisma } from '@/lib/prisma';
export function GET(req: Request) {
  return api(req, 'browse', async () => {
    const query = cursorParams(req);
    if (!query) return fail('Invalid event cursor or limit.');
    const session = await sessionFor(req);
    const saved = session
      ? await prisma.savedEvent.findMany({ where: { userId: session.user.id }, select: { eventId: true } })
      : [];
    const { items, meta } = await discover(
      saved.map((s) => s.eventId),
      query.limit,
      query.after,
    );
    return page({ events: items }, meta);
  });
}
