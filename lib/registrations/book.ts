import { randomUUID } from 'node:crypto';
import type { BookingQueue, Event, Registration, EventZone } from '@prisma/client';
import { record, invalidate } from '../discovery/signals';
import { enqueueConfirmation } from '../jobs/outbox';
import { amount, check, command, rulesSchema, schedule, selection, type Rules, type Command } from './rules';
import { history, type Tx } from './history';
import { issue } from './qr';

type Venue = Event & { zones: EventZone[] };
const active = { notIn: ['CANCELLED', 'REJECTED'] };
const occupied = ['APPROVED', 'HELD'];
const minutes = 60000;
const capacityWhere = { status: { in: occupied } };
const leader = (r: Registration) => !r.leader || r.leader === r.userId;
async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT event_id FROM "Event" WHERE event_id=${id} FOR UPDATE`;
  const event = await tx.event.findUnique({ where: { id }, include: { zones: true } });
  check(event && event.status !== 'DRAFT', 'Event not found', 404);
  return event;
}
class Reservations {
  readonly rules: Rules;
  readonly close: number;
  readonly log: ReturnType<typeof history>;
  constructor(
    readonly tx: Tx,
    readonly event: Venue,
    readonly actor: string,
  ) {
    this.rules = rulesSchema.parse(event.bookingRules);
    this.close = this.rules.closes ? Date.parse(this.rules.closes) : +event.endTime;
    this.log = history(tx, event.id, actor);
  }
  get open() {
    return this.event.status === 'UPCOMING' && Date.now() < this.close;
  }
  get id() {
    return this.event.id;
  }
  deadline(duration: number) {
    return new Date(Math.min(this.close, Date.now() + minutes * duration));
  }
  offer(team: boolean) {
    return this.deadline(this.close - Date.now() < 60 * minutes ? 3 : team ? 15 : 10);
  }
  notice(r: Registration, message: string) {
    return this.tx.bookingNotice.create({ data: { registrationId: r.id, message } });
  }
  group(r: Registration) {
    return r.team
      ? this.tx.registration.findMany({
          where: { eventId: this.id, team: r.team, status: active },
          orderBy: { userId: 'asc' },
        })
      : Promise.resolve([r]);
  }
  async reserve(n: number) {
    const changed = await this.tx.event.updateMany({
      where: { id: this.id, status: 'UPCOMING', currentAttendance: { lte: this.event.totalCapacity - n } },
      data: { currentAttendance: { increment: n } },
    });
    check(changed.count, 'This event is full');
    this.event.currentAttendance += n;
  }
  async release(n: number) {
    const changed = await this.tx.event.updateMany({
      where: { id: this.id, currentAttendance: { gte: n } },
      data: { currentAttendance: { decrement: n } },
    });
    check(changed.count, 'Check event capacity');
    this.event.currentAttendance -= n;
  }
  async remaining(id: string) {
    const option = this.rules.options.find((x) => x.id === id)!;
    const reserved = await this.tx.registration.count({
      where: { eventId: this.id, ...capacityWhere, selections: { has: id } },
    });
    const offered = await this.tx.bookingQueue.count({
      where: { eventId: this.id, activity: id, status: 'OFFERED' },
    });
    const left = option.capacity - reserved - offered;
    if (option.kind !== 'activity' || !option.zone || option.recorded) return left;
    const zone = this.event.zones.find((z) => z.id === option.zone);
    const concurrent = this.rules.options
      .filter(
        (x) =>
          x.kind === 'activity' &&
          x.zone === option.zone &&
          !x.recorded &&
          (!x.start ||
            !option.start ||
            (Date.parse(x.start) < Date.parse(option.end!) && Date.parse(option.start) < Date.parse(x.end!))),
      )
      .map((x) => x.id);
    const attending = await this.tx.registration.count({
      where: { eventId: this.id, ...capacityWhere, selections: { hasSome: concurrent } },
    });
    const pending = await this.tx.bookingQueue.count({
      where: { eventId: this.id, activity: { in: concurrent }, status: 'OFFERED' },
    });
    return Math.min(left, (zone?.capacity ?? 0) - attending - pending);
  }
  async fits(zone: string | null, n: number) {
    if (this.event.currentAttendance + n > this.event.totalCapacity) return false;
    if (!zone) return true;
    const capacity = this.event.zones.find((z) => z.id === zone)?.capacity ?? 0;
    return (
      (await this.tx.registration.count({ where: { eventId: this.id, seatZone: zone, ...capacityWhere } })) +
        n <=
      capacity
    );
  }
  async move(r: Registration, status: string, reason: string, expires: Date | null = null) {
    await this.log('registration', r.id, r.status, status, reason);
    const items = selection(this.rules, r.selections);
    const price = amount(items) / 100;
    let { payment, passId, passState } = r;
    if (status === 'HELD' && price) payment = 'PENDING';
    if (status === 'APPROVED') {
      if (price) {
        check(payment === 'PENDING', 'Confirm simulated payment');
        payment = 'SIMULATED';
      }
      passId = randomUUID();
      passState = 'ACTIVE';
    }
    if (['CANCELLED', 'REJECTED'].includes(status)) {
      if (payment === 'PENDING') payment = 'VOID';
      if (payment === 'SIMULATED' || payment === 'PARTIAL') payment = 'REFUNDED';
      if (passState === 'ACTIVE') passState = 'REVOKED';
    }
    if (payment !== r.payment)
      await this.log('payment', r.id, r.payment, payment, reason + ' · ' + price + ' INR');
    if (passState !== r.passState) await this.log('ticket', r.id, r.passState, passState, reason);
    const updated = await this.tx.registration.update({
      where: { id: r.id, status: r.status },
      data: {
        status,
        payment,
        passId,
        passState,
        expires,
        totalPrice: price,
        selections: r.selections,
        seatZone: r.seatZone,
        answer: r.answer,
        ticketType: items.find((x) => x.kind === 'pass')?.label ?? 'GENERAL',
        ...(status === 'APPROVED' ? { approvalDate: new Date() } : {}),
      },
    });
    if (status === 'APPROVED') {
      await record(this.tx, this.id, 'registration', 'user:' + r.userId);
      await enqueueConfirmation(this.tx, r.id);
    }
    if (status === 'APPROVED' || r.status === 'APPROVED') await invalidate(this.tx, r.userId);
    if (status !== 'WAITLISTED')
      await this.notice(
        updated,
        reason +
          (expires ? ' Until ' + expires.toISOString() : '') +
          (payment === 'REFUNDED' ? ' Simulated refund issued.' : ''),
      );
    return updated;
  }
  async enqueue(r: Registration, auto: boolean, activity = '') {
    const q = await this.tx.bookingQueue.create({
      data: {
        registrationId: r.id,
        eventId: this.id,
        activity,
        auto,
        expires: new Date(this.close),
        queuedAt: new Date(),
      },
    });
    await this.log('queue', q.id, 'NONE', 'WAITING', activity || 'Event waitlist');
    await this.notice(
      r,
      'Joined the waitlist for ' +
        (this.rules.options.find((x) => x.id === activity)?.label ?? this.event.name),
    );
  }
  async queue(q: BookingQueue, status: string, expires: Date | null = null) {
    await this.log('queue', q.id, q.status, status, q.activity || 'Event waitlist');
    await this.tx.bookingQueue.update({ where: { id: q.id, status: q.status }, data: { status, expires } });
  }
  async cancel(r: Registration, reason: string, reject = false) {
    if (occupied.includes(r.status)) await this.release(1);
    for (const q of await this.tx.bookingQueue.findMany({
      where: { registrationId: r.id, status: { in: ['WAITING', 'OFFERED'] } },
    }))
      await this.queue(q, reason.includes('expired') ? 'EXPIRED' : 'CANCELLED');
    for (const id of r.selections)
      if (occupied.includes(r.status))
        await this.log('activity', r.id + ':' + id, 'RESERVED', 'CANCELLED', reason);
    return this.move(r, reject ? 'REJECTED' : 'CANCELLED', reason);
  }
  async addActivity(r: Registration, id: string) {
    const item = this.rules.options.find((x) => x.id === id)!;
    await this.log('activity', r.id + ':' + id, 'NONE', 'RESERVED', 'Waitlist accepted');
    if (item.price) await this.log('payment', r.id + ':' + id, 'NONE', 'PENDING', 'Activity payment');
    if (item.price)
      await this.log(
        'payment',
        r.id + ':' + id,
        'PENDING',
        'SIMULATED',
        'Simulated ' + item.price + ' paise',
      );
    const updated = await this.tx.registration.update({
      where: { id: r.id },
      data: {
        selections: { push: id },
        totalPrice: { increment: item.price / 100 },
        ...(item.price ? { payment: 'SIMULATED' } : {}),
      },
    });
    await this.notice(r, item.label + ' confirmed. Your pass has been updated.');
    return updated;
  }
  async promote() {
    if (!this.open) return;
    const list = await this.tx.bookingQueue.findMany({
      where: { eventId: this.id, status: 'WAITING' },
      orderBy: [{ queuedAt: 'asc' }, { id: 'asc' }],
    });
    const skipped: BookingQueue[] = [];
    let blocked = false;
    for (const q of list) {
      const r = await this.tx.registration.findUniqueOrThrow({ where: { id: q.registrationId } });
      if (q.activity) {
        if (r.status !== 'APPROVED' || (await this.remaining(q.activity)) < 1) continue;
        const item = this.rules.options.find((x) => x.id === q.activity)!;
        if (q.auto && !item.price && !r.team) {
          await this.queue(q, 'ACCEPTED');
          await this.addActivity(r, item.id);
        } else {
          await this.queue(q, 'OFFERED', this.offer(false));
          await this.notice(
            r,
            'A place opened for ' + item.label + '. Accept in My tickets before the offer expires.',
          );
        }
        continue;
      }
      if (blocked || r.status !== 'WAITLISTED' || this.event.currentAttendance >= this.event.totalCapacity)
        continue;
      const group = await this.group(r);
      let available = true;
      for (const id of r.selections) if ((await this.remaining(id)) < group.length) available = false;
      if (!available) continue;
      if (!(await this.fits(r.seatZone, group.length))) {
        if (r.team && this.event.totalCapacity - this.event.currentAttendance < group.length) {
          if (q.skipped >= 3) blocked = true;
          else skipped.push(q);
        }
        continue;
      }
      for (const prior of skipped) {
        await this.log('queue', prior.id, 'WAITING', 'BYPASSED', 'Whole team did not fit');
        await this.tx.bookingQueue.update({ where: { id: prior.id }, data: { skipped: { increment: 1 } } });
        if (++prior.skipped >= 3) blocked = true;
      }
      await this.reserve(group.length);
      const auto =
        q.auto &&
        (!this.rules.prompt || !!r.answer) &&
        !r.team &&
        !amount(selection(this.rules, r.selections));
      const until = auto ? null : this.offer(!!r.team);
      await this.queue(q, auto ? 'ACCEPTED' : 'OFFERED', until);
      for (const member of group) {
        for (const id of member.selections)
          await this.log('activity', member.id + ':' + id, 'NONE', 'RESERVED', 'Waitlist promotion');
        await this.move(
          member,
          auto ? 'APPROVED' : 'HELD',
          auto ? 'Your waitlisted place is confirmed.' : 'A place opened. Confirm in My tickets.',
          until,
        );
      }
    }
  }
  async sweep() {
    const expired = await this.tx.registration.findMany({
      where: { eventId: this.id, expires: { lte: new Date() }, status: active },
    });
    for (const r of expired) await this.cancel(r, 'Reservation expired.');
    for (const q of await this.tx.bookingQueue.findMany({
      where: { eventId: this.id, expires: { lte: new Date() }, status: { in: ['WAITING', 'OFFERED'] } },
    })) {
      await this.queue(q, 'EXPIRED');
      await this.notice(
        await this.tx.registration.findUniqueOrThrow({ where: { id: q.registrationId } }),
        'Waitlist offer expired.',
      );
    }
    await this.promote();
  }

  async allocate(rows: Registration[], c: Command, approved = false) {
    const r = rows.find(leader)!;
    const ids = approved ? r.selections : c.picks;
    const zone = approved ? r.seatZone : (c.zone ?? null);
    const items = selection(this.rules, ids);
    check(items.length === ids.length, 'Check your selections', 400);
    const passes = items.filter((x) => x.kind === 'pass');
    check(
      passes.length === Number(this.rules.options.some((x) => x.kind === 'pass')),
      'Choose one pass',
      400,
    );
    check(
      !this.rules.options.some((x) => x.required && !ids.includes(x.id)),
      'Include the complete bundle',
      400,
    );
    check(!zone || this.event.zones.some((z) => z.id === zone), 'Unknown zone', 400);
    if (this.rules.options.some((x) => x.kind === 'pass' && x.zone))
      check((passes[0]?.zone ?? null) === zone, 'Choose the assigned pass zone');
    if (!approved) {
      const warnings = schedule(items, this.rules.travel);
      check(!warnings.length || c.acknowledge, warnings.join('. ') + '. Confirm the schedule to continue.');
    }
    for (const m of rows) {
      m.selections = ids;
      m.seatZone = zone;
      if (c.answer) m.answer = c.answer;
    }
    if (this.rules.approval && !approved) {
      check(!this.rules.prompt || c.answer, 'Complete the application first', 400);
      for (const m of rows)
        await this.move(m, 'PENDING', 'Awaiting organizer approval.', new Date(this.close));
      return;
    }
    const n = rows.length;
    check(
      n <= this.event.totalCapacity &&
        items.every((x) => x.capacity >= n) &&
        (!zone || this.event.zones.find((z) => z.id === zone)!.capacity >= n),
      'Group exceeds capacity',
    );
    const missing: string[] = [];
    for (const x of items) if ((await this.remaining(x.id)) < n) missing.push(x.id);
    const prior = await this.tx.bookingQueue.findMany({
      where: { eventId: this.id, status: 'WAITING', activity: '' },
      include: { registration: true },
    });
    const rowsInTeam = new Map<string, number>();
    for (const q of prior)
      if (q.registration.team) rowsInTeam.set(q.registration.team, (await this.group(q.registration)).length);
    const blocked = prior.some(
      (q) =>
        q.skipped >= 3 &&
        q.registration.team &&
        this.event.totalCapacity - this.event.currentAttendance < rowsInTeam.get(q.registration.team)!,
    );
    if (
      blocked ||
      !(await this.fits(zone, n)) ||
      items.some((x) => missing.includes(x.id) && (x.required || x.kind === 'pass'))
    ) {
      check(c.wait || approved, 'Full. Join the waitlist to be notified.');
      for (const m of rows) await this.move(m, 'WAITLISTED', 'Waiting for capacity', new Date(this.close));
      await this.enqueue(r, !approved && c.auto);
      return;
    }
    for (const q of prior)
      if (
        q.registration.team &&
        this.event.totalCapacity - this.event.currentAttendance < rowsInTeam.get(q.registration.team)!
      ) {
        await this.log('queue', q.id, 'WAITING', 'BYPASSED', 'Whole team did not fit');
        await this.tx.bookingQueue.update({ where: { id: q.id }, data: { skipped: { increment: 1 } } });
      }
    await this.reserve(n);
    const kept = items.filter((x) => !missing.includes(x.id));
    const hold = !!(amount(kept) || missing.length || r.team || (this.rules.prompt && !approved));
    const expires = hold ? this.deadline(r.team ? 15 : 10) : null;
    for (const m of rows) {
      m.selections = kept.map((x) => x.id);
      for (const x of kept) await this.log('activity', m.id + ':' + x.id, 'NONE', 'RESERVED', 'Booking');
      if (c.wait) for (const id of missing) await this.enqueue(m, c.auto, id);
      await this.move(
        m,
        hold ? 'HELD' : 'APPROVED',
        missing.length
          ? 'Partial reservation. Review available activities.'
          : hold
            ? 'Complete your reservation.'
            : 'Registration confirmed.',
        expires,
      );
    }
  }
  async execute(c: Command, manager: boolean) {
    const admin = ['approve', 'reject', 'revoke', 'cancelEvent', 'configure'].includes(c.action);
    check(!admin || manager, 'Organizer access required', 403);
    if (c.action === 'configure') {
      check(this.open && c.rules, 'Registration settings required', 400);
      check(
        !(await this.tx.registration.count({ where: { eventId: this.id, status: active } })),
        'Registration has already started',
      );
      const rules = c.rules;
      const passes = rules.options.filter((x) => x.kind === 'pass');
      check(
        !passes.some((x) => x.zone) || passes.every((x) => x.zone),
        'Assign a zone to every pass or leave all zones open',
        400,
      );
      check(
        new Set(rules.options.map((x) => x.id)).size === rules.options.length,
        'Duplicate pass or activity',
        400,
      );
      const closes = rules.closes ? Date.parse(rules.closes) : +this.event.endTime;
      check(
        closes > Date.now() &&
          closes <= +this.event.endTime &&
          (!rules.refundUntil || Date.parse(rules.refundUntil) <= closes),
        'Check deadlines',
        400,
      );
      for (const x of rules.options) {
        check(
          !x.zone || this.event.zones.some((z) => z.id === x.zone && z.capacity >= x.capacity),
          'Check zone capacity',
          400,
        );
        check(
          x.capacity <= this.event.totalCapacity && (!x.required || x.kind === 'activity'),
          'Check capacity and mandatory activities',
          400,
        );
        check(
          (!x.start && !x.end) ||
            (x.start &&
              x.end &&
              Date.parse(x.start) >= +this.event.startTime &&
              Date.parse(x.end) <= +this.event.endTime &&
              Date.parse(x.end) > Date.parse(x.start)),
          'Check activity times',
          400,
        );
      }
      schedule(
        rules.options.filter((x) => x.required),
        rules.travel,
      );
      await this.tx.event.update({ where: { id: this.id }, data: { bookingRules: rules } });
      return;
    }
    if (c.action === 'cancelEvent') {
      check(['UPCOMING', 'ONGOING'].includes(this.event.status), 'Event closed');
      await this.log('event', this.id, this.event.status, 'CANCELLED', 'Organizer cancelled event');
      const openVisits = await this.tx.gateVisit.findMany({
        where: { registration: { eventId: this.id }, exited: null },
      });
      for (const visit of openVisits) {
        const count = await this.tx.gateVisit.count({
          where: { registrationId: visit.registrationId, activity: visit.activity },
        });
        await this.log(
          'attendance',
          visit.registrationId + ':' + (visit.activity || 'entry'),
          count > 1 ? 'REENTERED' : 'ENTERED',
          'EXITED',
          'Event cancelled',
        );
      }
      await this.tx.gateVisit.updateMany({
        where: { registration: { eventId: this.id }, exited: null },
        data: { exited: new Date() },
      });
      await this.tx.eventZone.updateMany({ where: { eventId: this.id }, data: { currentOccupancy: 0 } });
      await this.tx.event.update({ where: { id: this.id }, data: { status: 'CANCELLED' } });
      for (const r of await this.tx.registration.findMany({ where: { eventId: this.id, status: active } }))
        await this.cancel(r, 'Organizer cancelled the event.');
      return;
    }
    const mine = await this.tx.registration.findFirst({
      where: {
        eventId: this.id,
        status: active,
        ...(admin ? { id: c.registrationId ?? '' } : { userId: this.actor }),
      },
    });
    if (['book', 'team', 'join'].includes(c.action)) {
      check(this.open, 'Registration is closed');
      check(!mine, 'You already have a registration');
      let team: string | null = null,
        owner: string | null = null;
      if (c.action === 'team') {
        team = randomUUID();
        owner = this.actor;
      }
      if (c.action === 'join') {
        const invited = await this.tx.registration.findFirst({
          where: { eventId: this.id, team: c.team ?? '', status: 'DRAFT' },
        });
        check(invited && c.team, 'Invalid or closed team code', 404);
        team = c.team;
        owner = invited.leader;
        check((await this.group(invited)).length < Math.min(20, this.event.totalCapacity), 'Team full');
      }
      const fresh = await this.tx.registration.create({
        data: {
          eventId: this.id,
          userId: this.actor,
          status: 'DRAFT',
          ticketType: 'GENERAL',
          totalPrice: 0,
          team,
          leader: owner,
          expires: team ? new Date(this.close) : null,
        },
      });
      await this.log('registration', fresh.id, 'NONE', 'DRAFT', c.action);
      if (!team) await this.allocate([fresh], c);
      return fresh.id;
    }
    check(mine, 'No active registration', 404);
    const r = mine;
    const rows = await this.group(r);
    if (c.action === 'revoke') {
      check(
        r.status === 'APPROVED' && ['UPCOMING', 'ONGOING'].includes(this.event.status),
        'Only active registrations can be revoked',
      );
      check(
        !(await this.tx.gateVisit.count({
          where: { registrationId: { in: rows.map((m) => m.id) }, exited: null },
        })),
        'Check everyone out before revoking a registration',
      );
      for (const member of rows) await this.cancel(member, 'Organizer revoked the registration.');
      await this.promote();
      return;
    }
    if (c.action === 'regenerate') {
      check(
        r.status === 'APPROVED' && r.passState === 'ACTIVE' && +this.event.endTime > Date.now(),
        'Inactive pass',
      );
      await this.log('ticket', r.id, 'ACTIVE', 'REVOKED', 'Pass replaced');
      await this.tx.registration.update({
        where: { id: r.id },
        data: { passId: randomUUID(), qrCodeUrl: null },
      });
      await this.log('ticket', r.id, 'REVOKED', 'ACTIVE', 'New pass issued');
      return r.id;
    }
    if (c.action === 'cancel' || c.action === 'reject' || c.action === 'drop') {
      const drop = c.action === 'drop';
      check(drop || leader(r) || r.status === 'DRAFT', 'Only the leader can cancel the team');
      check(c.action !== 'reject' || r.status === 'PENDING', 'Application is not pending');
      const targets = drop || !leader(r) ? [r] : rows;
      const limit = r.totalPrice && this.rules.refundUntil ? Date.parse(this.rules.refundUntil) : this.close;
      check(r.status !== 'APPROVED' || Date.now() < limit, 'Cancellation deadline has passed');
      check(
        !(await this.tx.gateVisit.count({
          where: {
            registrationId: { in: targets.map((m) => m.id) },
            ...(drop ? { activity: c.activity ?? '' } : {}),
          },
        })),
        'Contact the organizer after check-in',
      );
      if (drop && r.status === 'HELD') {
        check(leader(r), 'Team leader required');
        const item = this.rules.options.find((x) => x.id === c.activity);
        check(
          item && item.kind === 'activity' && !item.required && r.selections.includes(item.id),
          'Cannot remove this activity',
        );
        for (const m of rows) {
          const ids = m.selections.filter((id) => id !== item.id);
          const price = amount(selection(this.rules, ids)) / 100;
          await this.log('activity', m.id + ':' + item.id, 'RESERVED', 'CANCELLED', 'Revised hold');
          if (!price && m.payment === 'PENDING')
            await this.log('payment', m.id, 'PENDING', 'VOID', 'No paid options remain');
          await this.tx.registration.update({
            where: { id: m.id },
            data: {
              selections: ids,
              totalPrice: price,
              payment: !price && m.payment === 'PENDING' ? 'VOID' : m.payment,
            },
          });
        }
        await this.promote();
        return r.id;
      }
      if (drop) {
        const item = this.rules.options.find((x) => x.id === c.activity);
        check(
          r.status === 'APPROVED' &&
            item &&
            item.kind === 'activity' &&
            !item.required &&
            r.selections.includes(item.id),
          'Cannot remove this activity',
        );
        await this.log('activity', r.id + ':' + item.id, 'RESERVED', 'CANCELLED', 'Activity dropped');
        const ids = r.selections.filter((id) => id !== item.id);
        const price = amount(selection(this.rules, ids)) / 100;
        const payment = item.price ? (price ? 'PARTIAL' : 'REFUNDED') : r.payment;
        if (item.price)
          await this.log('payment', r.id, r.payment, payment, 'Simulated refund ' + item.price + ' paise');
        await this.tx.registration.update({
          where: { id: r.id },
          data: { selections: ids, totalPrice: price, payment },
        });
        await this.notice(r, item.label + ' cancelled.' + (item.price ? ' Simulated refund issued.' : ''));
      } else
        for (const m of targets)
          await this.cancel(
            m,
            c.action === 'reject' ? 'Application declined.' : 'Registration cancelled.',
            c.action === 'reject',
          );
      await this.promote();
      return r.id;
    }
    check(this.open, 'Registration is closed');
    if (c.action === 'accept' || c.action === 'decline') {
      const q = await this.tx.bookingQueue.findFirst({
        where: { registrationId: r.id, activity: c.activity ?? '', status: { in: ['OFFERED', 'WAITING'] } },
      });
      check(q && q.activity, 'No activity offer');
      if (c.action === 'accept') {
        check(
          q.status === 'OFFERED' && r.status === 'APPROVED' && q.expires && +q.expires > Date.now(),
          'Offer unavailable',
        );
        check(
          c.simulate || !this.rules.options.find((x) => x.id === q.activity)?.price,
          'Confirm the simulated payment',
        );
        await this.queue(q, 'ACCEPTED');
        await this.addActivity(r, q.activity);
      } else {
        await this.queue(q, q.status === 'WAITING' ? 'CANCELLED' : 'DECLINED');
        await this.promote();
      }
      return r.id;
    }
    check(leader(r), 'Team leader required');
    if (c.action === 'submit' || c.action === 'approve') {
      check(
        c.action === 'submit' ? r.status === 'DRAFT' && r.team && rows.length > 1 : r.status === 'PENDING',
        'Check team or application status',
      );
      await this.allocate(rows, c, c.action === 'approve');
    } else {
      check(
        c.action === 'confirm' && r.status === 'HELD' && r.expires && +r.expires > Date.now(),
        'Reservation unavailable',
      );
      check(!this.rules.prompt || r.answer || c.answer, 'Complete the form', 400);
      check(!r.totalPrice || c.simulate, 'Confirm the simulated payment');
      const q = await this.tx.bookingQueue.findFirst({
        where: { registrationId: r.id, activity: '', status: 'OFFERED' },
      });
      if (q) await this.queue(q, 'ACCEPTED');
      for (const m of rows) {
        if (c.answer) m.answer = c.answer;
        await this.move(m, 'APPROVED', 'Registration confirmed.');
      }
      await this.promote();
    }
    return r.id;
  }
}

export async function sweepBookings(tx: Tx, id: string) {
  const service = new Reservations(tx, await lock(tx, id), 'system');
  await service.sweep();
}
export async function bookEvent(
  tx: Tx,
  userId: string,
  id: string,
  c: Command = command.parse({}),
  manager = false,
) {
  // A single conditional update claims a simple seat. Complex bookings lock the
  // event first so every capacity and queue is evaluated against the same state.
  let registrationId: string | undefined;
  if (c.action === 'book' && !c.picks.length && !c.zone && !c.wait) {
    const claimed =
      await tx.$executeRaw`UPDATE "Event" SET current_attendance=current_attendance+1,updated_at=now()
 WHERE event_id=${id} AND status='UPCOMING' AND event_end_time>${new Date()} AND "bookingRules"='{}'::jsonb
 AND current_attendance<total_capacity AND NOT EXISTS (SELECT 1 FROM "BookingQueue" WHERE "eventId"=${id} AND status='WAITING')`;
    if (claimed) {
      check(
        !(await tx.registration.count({ where: { eventId: id, userId, status: active } })),
        'Already registered',
      );
      const event = await tx.event.findUniqueOrThrow({ where: { id }, include: { zones: true } });
      const service = new Reservations(tx, event, userId);
      const r = await tx.registration.create({
        data: { userId, eventId: id, status: 'DRAFT', totalPrice: 0, ticketType: 'GENERAL' },
      });
      await service.log('registration', r.id, 'NONE', 'DRAFT', 'Free registration');
      await service.move(r, 'APPROVED', 'Registration confirmed.');
      registrationId = r.id;
    }
  }
  const event = await lock(tx, id);
  const service = new Reservations(tx, event, userId);
  if (!registrationId) {
    if (c.action !== 'cancelEvent') await service.sweep();
    registrationId = await service.execute(c, manager);
  }
  if (!registrationId || (manager && ['approve', 'reject'].includes(c.action))) return { ok: true };
  const r = await tx.registration.findUniqueOrThrow({ where: { id: registrationId } });
  const pass =
    r.passState === 'ACTIVE' && r.passId ? issue(r.passId, selection(service.rules, r.selections)) : null;
  return {
    registration: {
      id: r.id,
      eventId: id,
      status: r.status,
      team: r.team,
      totalPrice: r.totalPrice,
      expires: r.expires,
      qrCodeUrl: pass?.code ?? null,
    },
  };
}
