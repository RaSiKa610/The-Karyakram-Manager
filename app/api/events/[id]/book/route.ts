import { randomBytes } from 'node:crypto';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Log in to book tickets' }, { status: 401 });
  const userId = session.user.id;
  const { id: eventId } = await params;
  return prisma.$transaction(async (tx) => {
    // Serialize reservations for this event only. Re-read after acquiring the lock.
    await tx.$queryRaw`SELECT event_id FROM "Event" WHERE event_id = ${eventId} FOR UPDATE`;
    const event = await tx.event.findUnique({ where: { id: eventId } });
    if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    if (event.status !== 'UPCOMING' || event.endTime.getTime() <= Date.now())
      return NextResponse.json({ error: 'Registration is closed' }, { status: 409 });
    const existing = await tx.registration.findFirst({
      where: { userId, eventId, status: { notIn: ['CANCELLED', 'REJECTED'] } },
    });
    if (existing)
      return NextResponse.json({ error: 'You are already registered for this event' }, { status: 409 });
    if (event.currentAttendance >= event.totalCapacity)
      return NextResponse.json({ error: 'This event is full' }, { status: 409 });
    const registration = await tx.registration.create({
      data: {
        userId,
        eventId,
        ticketType: 'GENERAL',
        totalPrice: 0,
        status: 'APPROVED',
        qrCodeUrl: 'TKT-' + randomBytes(16).toString('hex').toUpperCase(),
      },
    });
    await tx.event.update({ where: { id: eventId }, data: { currentAttendance: { increment: 1 } } });
    return NextResponse.json({ registration }, { status: 201 });
  });
}
