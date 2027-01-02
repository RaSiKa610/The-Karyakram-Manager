import { api, sessionFor, fail } from '@/lib/api/http';
import { prisma } from '@/lib/prisma';
import { rulesSchema, selection } from '@/lib/registrations/rules';
import { currentEvents } from '@/lib/registrations/visibility';
import { issue } from '@/lib/registrations/qr';

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  return api(req, 'browse', async () => {
    const session = await sessionFor(req);
    if (!session) return fail('Unauthorized', 401);
    const userId = session.user.id;
    const now = new Date();
    const event = currentEvents(now);
    const rows = await prisma.registration.findMany({
      where: {
        userId,
        event,
        status: { notIn: ['CANCELLED', 'REJECTED'] },
        OR: [{ expires: null }, { expires: { gt: now } }],
      },
      include: {
        event: true,
        queues: { where: { status: { in: ['WAITING', 'OFFERED'] } } },
        visits: { where: { exited: null }, select: { activity: true } },
      },
      orderBy: { registrationDate: 'desc' },
    });
    const print = new URL(req.url).searchParams.get('print');
    const registrations = await Promise.all(
      rows.map(async (r) => {
        const items = selection(rulesSchema.parse(r.event.bookingRules), r.selections);
        const active =
          r.passState === 'ACTIVE' &&
          r.status === 'APPROVED' &&
          ['UPCOMING', 'ONGOING'].includes(r.event.status) &&
          +r.event.endTime > Date.now();
        const qr = active && r.passId ? issue(r.passId, items, '', print === r.id) : null;
        const codes = items
          .filter((x) => x.dedicated && x.kind === 'activity' && qr)
          .map((x) => ({ label: x.label, ...issue(r.passId!, items, x.id, print === r.id) }));
        const teamSize = r.team
          ? await prisma.registration.count({
              where: { team: r.team, status: { notIn: ['CANCELLED', 'REJECTED'] } },
            })
          : 1;
        return {
          id: r.id,
          eventId: r.eventId,
          event: r.event,
          status: r.status,
          expires: r.expires,
          team: r.status === 'DRAFT' ? r.team : null,
          teamSize,
          leader: !r.leader || r.leader === userId,
          payment: r.payment,
          totalPrice: r.totalPrice,
          selections: r.selections,
          queues: r.queues,
          visits: r.visits,
          qrCodeUrl: qr?.code,
          until: qr?.until,
          codes,
        };
      }),
    );
    const notices = await prisma.bookingNotice.findMany({
      where: { registration: { userId, event } },
      orderBy: { created: 'desc' },
      take: 10,
      select: {
        message: true,
        created: true,
        registration: { select: { event: { select: { name: true } } } },
      },
    });
    const nextExpiry = rows.reduce(
      (next, r) => Math.min(next, +r.event.endTime, r.expires ? +r.expires : Infinity),
      Infinity,
    );
    const expiresIn = Number.isFinite(nextExpiry) ? Math.max(0, nextExpiry - Date.now()) : null;
    return Response.json(
      { registrations, notices, expiresIn },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  });
}
