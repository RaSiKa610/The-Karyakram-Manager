import { api, fail, page, sessionFor } from '@/lib/api/http';
import { cursorParams, slicePage } from '@/lib/api/pages';
import { canManage } from '@/lib/access';
import { managedEvents } from '@/lib/organizations/policy';
import { prisma } from '@/lib/prisma';
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(req, 'browse', async () => {
    const s = await sessionFor(req);
    if (!s) return fail('Sign in first.', 401);
    const { id: eventId } = await params;
    if (!(await canManage(s.user, eventId))) return fail('Organizer access required.', 403);
    const query = cursorParams(req);
    if (!query) return fail('Invalid attendee cursor or limit.');
    const { limit, after } = query;
    const rows = await prisma.registration.findMany({
      where: {
        eventId,
        event: managedEvents(s.user),
        status: 'APPROVED',
        ...(after
          ? {
              OR: [
                { registrationDate: { lt: after.time } },
                { registrationDate: after.time, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ registrationDate: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        registrationDate: true,
        user: { select: { firstName: true, lastName: true } },
        _count: { select: { checkIns: true } },
      },
    });
    const { items, meta } = slicePage(rows, limit, (r) => +r.registrationDate);
    return page({ attendees: items }, meta);
  });
}
