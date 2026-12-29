import type { LiveEvent } from '@/types/live';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { gateScope } from '@/lib/access';
import { prisma } from '@/lib/prisma';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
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
    event: { ...event, checkedIn: _count.checkIns },
    zones,
  } satisfies LiveEvent);
}
