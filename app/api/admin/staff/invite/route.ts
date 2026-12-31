import { api, sessionFor } from '@/lib/api/http';
import { once } from '@/lib/api/once';
import { canManage } from '@/lib/access';
export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

async function handlePOST(req: Request) {
  try {
    const session = await sessionFor(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { staffId, eventId } = await req.json();

    if (!staffId || !eventId) {
      return NextResponse.json({ error: 'Missing required data' }, { status: 400 });
    }

    if (typeof eventId !== 'string' || !(await canManage(session.user, eventId)))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (typeof staffId !== 'string')
      return NextResponse.json({ error: 'Invalid staff member' }, { status: 400 });
    // Verify user is a staff member
    const targetUser = await prisma.user.findUnique({
      where: { id: staffId },
      select: { role: true, emailVerifiedAt: true },
    });

    if (
      staffId === session.user.id ||
      !targetUser ||
      targetUser.role === 'ADMIN' ||
      (targetUser.role !== 'STAFF' && !targetUser.emailVerifiedAt)
    ) {
      return NextResponse.json(
        { error: 'Choose another eligible account with a verified email.' },
        { status: 400 },
      );
    }

    // Create assignment - notification is handled privately by the listener
    return await once(req, session.user.id, 'staffAssignment', { eventId, staffId }, async (tx) => {
      const assignment = await tx.staffAssignment.create({
        data: {
          staffId,
          eventId,
          status: 'PENDING',
        },
      });

      return NextResponse.json({ message: 'Request dispatched', assignment });
    });
  } catch (error: any) {
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'Staff member already invited to this event' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Dispatch failed' }, { status: 500 });
  }
}

async function handleGET(req: Request) {
  try {
    const session = await sessionFor(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const eventId = searchParams.get('eventId');

    if (!eventId) return NextResponse.json({ error: 'Event ID required' }, { status: 400 });

    if (typeof eventId !== 'string' || !(await canManage(session.user, eventId)))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const assignments = await prisma.staffAssignment.findMany({
      where: { eventId },
      include: {
        duties: { include: { zone: { select: { name: true } } }, orderBy: { startTime: 'asc' } },
        staff: {
          select: { firstName: true, lastName: true, email: true, id: true },
        },
      },
    });

    return NextResponse.json({ assignments });
  } catch (error) {
    return NextResponse.json({ error: 'Fetch failed' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  return api(req, 'write', () => handlePOST(req));
}
export async function GET(req: Request) {
  return api(req, 'browse', () => handleGET(req));
}
