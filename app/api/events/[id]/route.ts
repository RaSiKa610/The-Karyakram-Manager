import { api, sessionFor } from '@/lib/api/http';
import { similar } from '@/lib/discovery/refresh';
import { canManage } from '@/lib/access';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

async function handleGET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const event = await prisma.event.findUnique({
      where: { id: (await params).id },
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        venueName: true,
        venueAddress: true,
        city: true,
        accessFeatures: true,
        unavailable: true,
        online: true,
        latitude: true,
        longitude: true,
        date: true,
        timeZone: true,
        startTime: true,
        endTime: true,
        totalCapacity: true,
        currentAttendance: true,
        status: true,
        bannerImageUrl: true,
        coverX: true,
        coverY: true,
        coverZoom: true,
        coverShade: true,
        organization: { select: { name: true } },
        creator: { select: { firstName: true, lastName: true } },
      },
    });

    if (!event || event.status === 'DRAFT') {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    const session = await sessionFor(req);
    const registered =
      !!session &&
      !!(await prisma.registration.findFirst({
        where: { eventId: event.id, userId: session.user.id, status: 'APPROVED' },
        select: { id: true },
      }));
    return NextResponse.json(
      {
        event: {
          ...event,
          related: await similar(prisma, event.id),
          personalize:
            !session ||
            (
              await prisma.discoveryProfile.findUnique({
                where: { userId: session.user.id },
                select: { enabled: true },
              })
            )?.enabled !== false,
          registered,
          canManage: !!session && (await canManage(session.user, event.id)),
        },
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error('Error fetching event:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(req, 'browse', () => handleGET(req, ctx));
}
