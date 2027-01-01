import { api, sessionFor } from '@/lib/api/http';
import type { LiveEvent } from '@/types/live';
import { NextResponse } from 'next/server';
import { gateScope } from '@/lib/access';
import { prisma } from '@/lib/prisma';

async function handleGET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionFor(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const scope = await gateScope(session.user, id);
  if (!scope) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const result = await prisma.event.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      category: true,
      bannerImageUrl: true,
      coverX: true,
      coverY: true,
      coverZoom: true,
      coverShade: true,
      bookingRules: true,
      totalCapacity: true,
      currentAttendance: true,
      timeZone: true,
      zones: { where: scope, orderBy: { name: 'asc' } },
      _count: { select: { checkIns: true } },
    },
  });
  if (!result) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  const { zones, _count, ...event } = result;
  return NextResponse.json({
    canManage: !scope.id,
    event: {
      ...event,
      checkedIn: _count.checkIns,
      ...(scope.id
        ? {}
        : {
            inside: await prisma.gateVisit.count({
              where: { activity: '', exited: null, registration: { eventId: id } },
            }),
          }),
    },
    zones,
  } satisfies LiveEvent);
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(req, 'browse', () => handleGET(req, ctx));
}
