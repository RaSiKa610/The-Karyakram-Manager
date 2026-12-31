import { api, sessionFor } from '@/lib/api/http';
import { once } from '@/lib/api/once';
import { venueInstant } from '@/lib/time';
import { canManage } from '@/lib/access';
import { managedEvents } from '@/lib/organizations/policy';
export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

async function handlePOST(req: Request) {
  try {
    const session = await sessionFor(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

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
      where: { id: assignmentId, event: managedEvents(session.user) },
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

    return await once(
      req,
      session.user.id,
      'staffDuty',
      { assignmentId, zoneId, taskName, startTime, endTime, notes },
      async (tx) => {
        const duty = await tx.staffDuty.create({
          data: {
            eventId,
            assignmentId,
            zoneId,
            taskName,
            startTime: start,
            endTime: end,
            notes,
          },
        });

        return NextResponse.json({ message: 'Duty Assigned', duty });
      },
    );
  } catch (error) {
    console.error('Duty assignment error:', error);
    return NextResponse.json({ error: 'Failed to assign duty' }, { status: 500 });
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

export async function POST(req: Request) {
  return api(req, 'write', () => handlePOST(req));
}
export async function GET(req: Request) {
  return api(req, 'browse', () => handleGET(req));
}
