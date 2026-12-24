import { venueInstant } from '@/lib/time';
import { canManage } from '@/lib/access';
export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const userRole = (session?.user as any)?.role;
    if (userRole !== 'ADMIN' && userRole !== 'HOST') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { assignmentId, zoneId, taskName, startTime, endTime, notes } = await req.json();

    if (!assignmentId || !zoneId || !taskName || !startTime || !endTime) {
      return NextResponse.json({ error: 'Missing duty details' }, { status: 400 });
    }

    if (
      [assignmentId, zoneId, taskName, startTime, endTime].some((v) => typeof v !== 'string' || !v.trim()) ||
      (notes != null && typeof notes !== 'string')
    )
      return NextResponse.json({ error: 'Invalid fields' }, { status: 400 });
    // Verify assignment is ACCEPTED
    const assignment = await prisma.staffAssignment.findUnique({
      where: { id: assignmentId, ...(userRole === 'HOST' ? {event:{creatorId:session.user.id}} : {}) },
      include: { event: { select: { startTime: true, endTime: true, timeZone: true } } },
    });

    if (!assignment) {
      return NextResponse.json({ error: 'Staff assignment not found' }, { status: 404 });
    }

    if (assignment.status !== 'ACCEPTED') {
      return NextResponse.json(
        { error: 'Cannot assign duty to staff who has not accepted the event yet.' },
        { status: 400 },
      );
    }

    const eventId = assignment.eventId;
    if (typeof eventId !== 'string' || !(await canManage(session.user, eventId)))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const zone = await prisma.eventZone.findFirst({ where: { id: zoneId, eventId } });
    const start = venueInstant(startTime, assignment.event.timeZone);
    const end = venueInstant(endTime, assignment.event.timeZone);
    if (
      !zone ||
      !start ||
      !end ||
      start >= end ||
      start < assignment.event.startTime ||
      end > assignment.event.endTime
    )
      return NextResponse.json(
        { error: 'Choose an event zone and a shift within the event schedule.' },
        { status: 400 },
      );

    const duty = await prisma.staffDuty.create({
      data: {
        assignmentId,
        zoneId,
        taskName,
        startTime: start,
        endTime: end,
        notes,
      },
    });

    return NextResponse.json({ message: 'Duty Assigned', duty });
  } catch (error) {
    console.error('Duty assignment error:', error);
    return NextResponse.json({ error: 'Failed to assign duty' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const eventId = searchParams.get('eventId');

    if (!eventId) return NextResponse.json({ error: 'Event ID required' }, { status: 400 });

    if (typeof eventId !== 'string' || !(await canManage(session.user, eventId)))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const duties = await prisma.staffDuty.findMany({
      where: {
        assignment: {
          eventId,
        },
      },
      include: {
        assignment: {
          include: {
            staff: {
              select: { firstName: true, lastName: true },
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
