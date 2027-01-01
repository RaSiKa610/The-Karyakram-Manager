import { api, fail, sessionFor } from '@/lib/api/http';
import { managedEvents } from '@/lib/organizations/policy';
import { prisma } from '@/lib/prisma';
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(req, 'browse', async () => {
    const session = await sessionFor(req);
    if (!session) return fail('Sign in first', 401);
    const { id } = await params;
    const event = await prisma.event.findFirst({
      where: { id, ...managedEvents(session.user) },
      select: {
        bookingRules: true,
        status: true,
        totalCapacity: true,
        timeZone: true,
        startTime: true,
        endTime: true,
        zones: { select: { id: true, name: true } },
        _count: { select: { registrations: { where: { status: { notIn: ['CANCELLED', 'REJECTED'] } } } } },
        registrations: {
          where: {
            status: 'PENDING',
            OR: [{ leader: null }, { leader: { equals: prisma.registration.fields.userId } }],
          },
          orderBy: { registrationDate: 'asc' },
          take: 50,
          select: {
            id: true,
            answer: true,
            selections: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    if (!event) return fail('Organizer access required', 403);
    return Response.json(event, { headers: { 'Cache-Control': 'private, no-store' } });
  });
}
