import { record, invalidate } from '../discovery/signals';
import { enqueueConfirmation } from '../jobs/outbox';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
export async function bookEvent(tx: Prisma.TransactionClient, userId: string, eventId: string) {
  // Serialize reservations for this event only. Re-read after acquiring the lock.
  await tx.$queryRaw`SELECT event_id FROM "Event" WHERE event_id = ${eventId} FOR UPDATE`;
  const event = await tx.event.findUnique({ where: { id: eventId } });
  if (!event || event.status === 'DRAFT') return { body: { error: 'Event not found' }, status: 404 };
  if (event.status !== 'UPCOMING' || event.endTime.getTime() <= Date.now())
    return { body: { error: 'Registration is closed' }, status: 409 };
  const existing = await tx.registration.findFirst({
    where: { userId, eventId, status: { notIn: ['CANCELLED', 'REJECTED'] } },
  });
  if (existing) return { body: { error: 'You are already registered for this event' }, status: 409 };
  if (event.currentAttendance >= event.totalCapacity)
    return { body: { error: 'This event is full' }, status: 409 };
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
  await record(tx, eventId, 'registration', 'user:' + userId);
  await invalidate(tx, userId);
  await enqueueConfirmation(tx, registration.id);
  await tx.event.update({ where: { id: eventId }, data: { currentAttendance: { increment: 1 } } });
  return { body: { registration }, status: 201 };
}
