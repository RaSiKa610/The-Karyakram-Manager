import { currentEvents } from '@/lib/registrations/visibility';
import { cursorParams, slicePage } from '@/lib/api/pages';
import { api, sessionFor, versioned, fail, page } from '@/lib/api/http';
import { audience } from '@/lib/organizations/policy';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

async function handleGET(req: Request) {
  try {
    const session = await sessionFor(req);

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const query = cursorParams(req);
    if (!query) return fail('Invalid notification cursor or limit.');
    const { after, limit } = query;
    const userId = session.user.id;
    const confirmations = await prisma.registration.findMany({
      where: {
        userId,
        event: currentEvents(new Date()),
        status: 'APPROVED',
        confirmationReadyAt: { not: null },
      },
      select: { id: true, event: { select: { name: true } } },
      orderBy: { confirmationReadyAt: 'desc' },
      take: 10,
    });
    const dispatches = await prisma.broadcast.findMany({
      where: {
        event: audience(userId),
        ...(after
          ? { OR: [{ createdAt: { lt: after.time } }, { createdAt: after.time, id: { lt: after.id } }] }
          : {}),
      },
      ...(versioned(req) ? { take: limit + 1 } : {}),
      include: {
        event: {
          select: { name: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    if (versioned(req)) {
      const { items, meta } = slicePage(dispatches, limit, (b) => +b.createdAt);
      return page({ dispatches: items, confirmations }, meta);
    }
    return NextResponse.json({ dispatches, confirmations });
  } catch (error) {
    console.error('Error fetching royal inbox:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return api(req, 'browse', () => handleGET(req));
}
