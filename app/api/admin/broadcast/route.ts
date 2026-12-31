import { api, sessionFor } from '@/lib/api/http';
import { once } from '@/lib/api/once';
import { audience } from '@/lib/organizations/policy';
import { canManage } from '@/lib/access';
export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

async function handlePOST(req: Request) {
  try {
    const session = await sessionFor(req);

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { eventId, type, message } = await req.json();

    if (!eventId || !type || !message) {
      return NextResponse.json({ error: 'Missing broadcast content' }, { status: 400 });
    }

    if (typeof eventId !== 'string' || !(await canManage(session.user, eventId)))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (
      !['INFO', 'URGENT', 'EMERGENCY'].includes(type) ||
      typeof message !== 'string' ||
      !message.trim() ||
      message.length > 2000
    )
      return NextResponse.json({ error: 'Invalid broadcast' }, { status: 400 });
    // Fetch event name to prepend
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { name: true },
    });

    const personalizedMessage = `[${event?.name || 'Karyakram'}] ${message}`;

    return await once(req, session.user.id, 'broadcast', { eventId, type, message }, async (tx) => {
      const broadcast = await tx.broadcast.create({
        data: {
          eventId,
          type,
          message: personalizedMessage,
        },
      });

      return NextResponse.json({ message: 'Royal Dispatch Broadcasted', broadcast });
    });
  } catch (error) {
    console.error('Broadcast error:', error);
    return NextResponse.json({ error: 'Failed to issue dispatch' }, { status: 500 });
  }
}

async function handleGET(req: Request) {
  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get('eventId');

  if (!eventId) return NextResponse.json({ error: 'Event ID required' }, { status: 400 });

  try {
    const session = await sessionFor(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!(await canManage(session.user, eventId))) {
      const member = await prisma.event.findFirst({
        where: {
          id: eventId,
          ...audience(session.user.id),
        },
        select: { id: true },
      });
      if (!member) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const latestBroadcast = await prisma.broadcast.findFirst({
      where: { eventId },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ broadcast: latestBroadcast });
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
