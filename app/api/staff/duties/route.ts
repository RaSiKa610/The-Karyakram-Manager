import { api, sessionFor } from '@/lib/api/http';
export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

async function handleGET(req: Request) {
  try {
    const session = await sessionFor(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!session.user.hasDuties && session.user.role !== 'STAFF')
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const userId = session.user.id;

    // Fetch duties for accepted events
    const duties = await prisma.staffDuty.findMany({
      where: {
        assignment: {
          staffId: userId,
          status: 'ACCEPTED',
        },
      },
      include: {
        assignment: {
          include: {
            event: {
              select: { name: true, date: true, timeZone: true },
            },
          },
        },
        zone: true,
      },
      orderBy: { startTime: 'asc' },
    });

    return NextResponse.json({ duties });
  } catch (error) {
    return NextResponse.json({ error: 'Fetch failed' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return api(req, 'browse', () => handleGET(req));
}
