import { verifyPass } from './qr';
import { check, rulesSchema, selection } from './rules';
import { history, type Tx } from './history';
import { invalidate } from '../discovery/signals';
import { eventDate } from '../time';
import { z } from 'zod';

const code = z.string().trim().min(1).max(512);
export const admission = z.strictObject({
  ticketCode: code,
  zoneId: code,
  eventId: code,
  exit: z.boolean().default(false),
  identity: z.boolean().default(false),
  activity: z.string().max(80).default(''),
});
export async function scan(tx: Tx, actor: string, input: z.infer<typeof admission>) {
  const { ticketCode, zoneId, eventId, activity, exit } = input;
  const pass = verifyPass(ticketCode);
  check(pass, 'Invalid or expired pass', 404);
  await tx.$queryRaw`SELECT event_id FROM "Event" WHERE event_id=${eventId} FOR SHARE`;
  await tx.$queryRaw`SELECT registration_id FROM "Registration" WHERE event_id=${eventId} AND "passId"=${pass.id} FOR UPDATE`;
  const r = await tx.registration.findFirst({
    where: { eventId, passId: pass.id, passState: 'ACTIVE', status: 'APPROVED' },
    include: { event: true, user: { select: { firstName: true, lastName: true } } },
  });
  const now = new Date();
  check(
    r &&
      verifyPass(ticketCode, +now) &&
      ['UPCOMING', 'ONGOING'].includes(r.event.status) &&
      +r.event.endTime > +now,
    'Invalid or expired pass',
    404,
  );
  const rules = rulesSchema.parse(r.event.bookingRules);
  const items = selection(rules, r.selections);
  const item = items.find((x) => x.id === activity && x.kind === 'activity');
  check(!activity || item, 'Activity not on this pass', 403);
  check(!pass.activity || pass.activity === activity, 'Wrong activity pass', 403);
  check(!item?.dedicated || pass.activity === activity, 'Use the dedicated activity QR', 403);
  check(!item?.zone || zoneId === item.zone, 'Wrong activity zone', 403);
  check(activity || !r.seatZone || r.seatZone === zoneId, 'Wrong entry zone', 403);
  check(pass.printed || pass.dynamic || !items.some((x) => x.price || x.restricted), 'Refresh the pass', 403);
  const identity =
    pass.printed ||
    items.some((x) => (x.kind === 'pass' || x.id === activity) && (x.restricted || x.competition));
  check(
    !identity || input.identity,
    'Verify photo ID for ' + r.user.firstName + ' ' + r.user.lastName + ' before scanning again.',
    403,
  );
  const zone = await tx.eventZone.findFirst({ where: { eventId, id: zoneId } });
  check(zone, 'Unknown zone', 404);
  const registrationId = r.id;
  const last = await tx.gateVisit.findFirst({
    where: { registrationId, activity },
    orderBy: { entered: 'desc' },
  });
  const visits = await tx.gateVisit.findMany({ where: { registrationId, exited: null } });
  const log = history(tx, eventId, actor);
  const subject = r.id + ':' + (activity || 'entry');
  const reason = zone.name + (identity ? ' · ID verified' : '') + (pass.printed ? ' · printed pass' : '');
  if (exit) {
    check(last && !last.exited && last.zoneId === zoneId, 'No open visit in this zone');
    check(activity || !visits.some((v) => v.activity), 'Check out of activities first');
    await tx.gateVisit.update({ where: { id: last.id }, data: { exited: now } });
    if (!visits.some((v) => v.zoneId === zoneId && v.id !== last.id)) {
      const released = await tx.eventZone.updateMany({
        where: { id: zoneId, currentOccupancy: { gt: 0 } },
        data: { currentOccupancy: { decrement: 1 } },
      });
      check(released.count, 'Check zone occupancy');
    }
    const previous = await tx.gateVisit.count({ where: { registrationId, activity } });
    await log(
      'attendance',
      subject,
      previous > 1 ? 'REENTERED' : 'ENTERED',
      'EXITED',
      reason + ' · ' + (+now - +last.entered) + ' ms',
    );
  } else {
    check(!last || last.exited, 'Already checked in');
    const policy =
      rules.entry ??
      (/conference/i.test(r.event.category)
        ? 'daily'
        : /college|campus/i.test(r.event.category)
          ? 'multiple'
          : 'single');
    if (last) {
      check(!item?.competition && policy !== 'single', 'Single entry only');
      if (policy === 'daily')
        check(
          eventDate(last.entered, r.event.timeZone) !== eventDate(now, r.event.timeZone),
          'Already used today',
        );
    }
    if (activity) {
      check(
        visits.some((v) => !v.activity),
        'Scan the main entrance first',
      );
      check(!visits.some((v) => v.activity), 'Check out of the previous activity first');
      check(!item?.end || Date.parse(item.end) > +now, 'Activity ended');
    }
    if (!visits.some((v) => v.zoneId === zoneId)) {
      const changed = await tx.eventZone.updateMany({
        where: { eventId, id: zoneId, currentOccupancy: { lt: tx.eventZone.fields.capacity } },
        data: { currentOccupancy: { increment: 1 } },
      });
      check(changed.count, 'Zone is full or unavailable');
    }
    await tx.gateVisit.create({ data: { registrationId, zoneId, activity, entered: now } });
    if (!activity && !last) {
      await invalidate(tx, r.userId);
      await tx.checkIn.create({
        data: { registrationId, userId: r.userId, eventId, zoneId, method: 'QR_SCAN' },
      });
    }
    await log('attendance', subject, last ? 'EXITED' : 'OUTSIDE', last ? 'REENTERED' : 'ENTERED', reason);
  }
  const { currentOccupancy } = await tx.eventZone.findUniqueOrThrow({ where: { id: zoneId } });
  return { attendee: r.user.firstName, timestamp: now, currentOccupancy, exit };
}
