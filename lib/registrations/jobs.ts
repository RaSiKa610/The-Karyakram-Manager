import type { PrismaClient } from '@prisma/client';
import { sendAccountMail } from '../accountMail';
import { sweepBookings } from './book';
export async function expireBookings(db: PrismaClient) {
  const due = await db.$queryRaw<
    { id: string }[]
  >`SELECT event_id AS id FROM "Registration" WHERE expires<=now()
 UNION SELECT "eventId" FROM "BookingQueue" WHERE expires<=now() LIMIT 30`;
  for (const row of due) await db.$transaction((tx) => sweepBookings(tx, row.id), { timeout: 30000 });
}
export async function sendNotices(db: PrismaClient) {
  const now = new Date();
  const notices = await db.bookingNotice.findMany({
    where: { deliverAt: { lte: now } },
    take: 10,
    orderBy: { deliverAt: 'asc' },
    include: {
      registration: { select: { user: { select: { email: true } }, event: { select: { name: true } } } },
    },
  });
  for (const n of notices) {
    const lease = new Date(Date.now() + 120000);
    if (
      !(
        await db.bookingNotice.updateMany({
          where: { id: n.id, deliverAt: n.deliverAt },
          data: { deliverAt: lease, attempts: { increment: 1 } },
        })
      ).count
    )
      continue;
    try {
      await sendAccountMail(
        n.registration.user.email,
        'Karyakram registration update',
        n.registration.event.name + '\n' + n.message + '\nOpen My tickets for the current status.',
      );
      await db.bookingNotice.updateMany({ where: { id: n.id, deliverAt: lease }, data: { deliverAt: null } });
    } catch {
      await db.bookingNotice.updateMany({
        where: { id: n.id, deliverAt: lease },
        data: { deliverAt: new Date(Date.now() + Math.min(3600000, 30000 * 2 ** n.attempts)) },
      });
    }
  }
}
