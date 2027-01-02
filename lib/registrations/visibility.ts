import type { Prisma } from '@prisma/client';

// A registration closes independently of its ticket's rotating QR code.
export function currentEvents(now: Date): Prisma.EventWhereInput {
  return { status: { in: ['UPCOMING', 'ONGOING'] }, endTime: { gt: now } };
}
export function pastEvents(now: Date): Prisma.EventWhereInput {
  return {
    OR: [{ status: 'COMPLETED' }, { status: { in: ['UPCOMING', 'ONGOING'] }, endTime: { lte: now } }],
  };
}
