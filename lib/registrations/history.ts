import type { Prisma } from '@prisma/client';
import { check } from './rules';
export type Tx = Prisma.TransactionClient;
const transitions: Record<string, Record<string, string[]>> = {
  registration: {
    NONE: ['DRAFT'],
    DRAFT: ['HELD', 'WAITLISTED', 'APPROVED', 'PENDING', 'CANCELLED'],
    PENDING: ['HELD', 'APPROVED', 'WAITLISTED', 'REJECTED', 'CANCELLED'],
    WAITLISTED: ['HELD', 'APPROVED', 'CANCELLED'],
    HELD: ['APPROVED', 'CANCELLED'],
    APPROVED: ['CANCELLED'],
  },
  payment: {
    NONE: ['PENDING'],
    PENDING: ['SIMULATED', 'VOID'],
    SIMULATED: ['REFUNDED', 'PARTIAL'],
    PARTIAL: ['REFUNDED', 'PARTIAL'],
  },
  ticket: { NONE: ['ACTIVE'], ACTIVE: ['REVOKED'], REVOKED: ['ACTIVE'] },
  queue: {
    NONE: ['WAITING'],
    WAITING: ['BYPASSED', 'OFFERED', 'ACCEPTED', 'CANCELLED', 'EXPIRED'],
    OFFERED: ['ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED'],
  },
  attendance: { OUTSIDE: ['ENTERED'], ENTERED: ['EXITED'], EXITED: ['REENTERED'], REENTERED: ['EXITED'] },
  activity: { NONE: ['RESERVED'], RESERVED: ['CANCELLED'] },
  event: { UPCOMING: ['CANCELLED'], ONGOING: ['CANCELLED'] },
};
export function history(tx: Tx, eventId: string, actor: string) {
  return async (domain: string, subject: string, before: string, after: string, reason: string) => {
    check(transitions[domain]?.[before]?.includes(after), 'Invalid ' + domain + ' transition');
    await tx.bookingHistory.create({ data: { eventId, actor, subject, domain, before, after, reason } });
  };
}
