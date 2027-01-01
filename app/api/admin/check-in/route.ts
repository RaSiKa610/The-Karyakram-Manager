import { api, sessionFor } from '@/lib/api/http';
import { once } from '@/lib/api/once';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { gateScope } from '@/lib/access';
import { prisma } from '@/lib/prisma';

const code = z.string().trim().min(1).max(512);
const admission = z.object({ ticketCode: code, zoneId: code, eventId: code });

async function handlePOST(req: Request) {
  const session = await sessionFor(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const parsed = admission.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: 'Select a zone and enter a ticket code.' }, { status: 400 });
  const { ticketCode, zoneId, eventId } = parsed.data;
  const scope = await gateScope(session.user, eventId, new Date());
  if (!scope || (scope.id && !scope.id.in.includes(zoneId)))
    return NextResponse.json(
      { error: 'Check-in requires organizer access or an active shift in this zone.' },
      { status: 403 },
    );
  return once(req, session.user.id, 'scan', parsed.data, async (tx) => {
    // Lock the pass even when two different gates scan it simultaneously.
    await tx.$queryRaw`SELECT registration_id FROM "Registration" WHERE event_id = ${eventId} AND qr_code_url = ${ticketCode} FOR UPDATE`;
    const registration = await tx.registration.findFirst({
      where: {
        eventId,
        qrCodeUrl: ticketCode,
        status: 'APPROVED',
        event: { status: { in: ['UPCOMING', 'ONGOING'] }, endTime: { gt: new Date() } },
      },
      select: {
        id: true,
        userId: true,
        user: { select: { firstName: true } },
        checkIns: { take: 1, select: { id: true } },
      },
    });
    if (!registration) return NextResponse.json({ error: 'Invalid or expired pass' }, { status: 404 });
    if (registration.checkIns.length)
      return NextResponse.json({ error: 'Already checked in' }, { status: 409 });
    const zone = await tx.eventZone.updateMany({
      where: { id: zoneId, eventId, currentOccupancy: { lt: tx.eventZone.fields.capacity } },
      data: { currentOccupancy: { increment: 1 } },
    });
    if (!zone.count) return NextResponse.json({ error: 'Zone is full or unavailable' }, { status: 409 });
    await tx.discoveryProfile.updateMany({
      where: { userId: registration.userId },
      data: { refreshed: null, peers: [] },
    });
    const log = await tx.checkIn.create({
      data: {
        registrationId: registration.id,
        userId: registration.userId,
        eventId,
        zoneId,
        method: 'MANUAL',
      },
    });
    const { currentOccupancy } = await tx.eventZone.findUniqueOrThrow({
      where: { id: zoneId },
      select: { currentOccupancy: true },
    });
    return NextResponse.json({
      attendee: registration.user.firstName,
      timestamp: log.timestamp,
      currentOccupancy,
    });
  });
}

export async function POST(req: Request) {
  return api(req, 'scan', () => handlePOST(req));
}
