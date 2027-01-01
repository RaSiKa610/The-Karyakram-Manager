import { bookEvent, sweepBookings } from '../lib/registrations/book';
import { scan, admission } from '../lib/registrations/gate';
import { command, rulesSchema, selection } from '../lib/registrations/rules';
import { issue, verifyPass } from '../lib/registrations/qr';
import assert from 'node:assert/strict';
import { prisma as db } from '../lib/prisma';
const url = new URL(process.env.DATABASE_URL!);
assert.equal(url.host, '127.0.0.1:55490');
assert.match(url.pathname, /^\/verify_[a-f0-9]{32}$/);
assert.equal(process.env.APP_ENV, 'testing');
async function run() {
  for (const id of ['owner', 'me', 'a', 'b', 'c', 'd', 'e', 'f', 'g'])
    await db.user.create({
      data: { id, email: id + '@example.test', firstName: id, lastName: 'Test', passwordHash: 'fixture' },
    });
  const org = await db.organization.create({
    data: {
      name: 'Kaladarpan',
      city: 'Pune',
      userId: 'owner',
      description: 'Example',
      kind: 'Club',
      status: 'ACTIVE',
    },
  });
  const start = new Date(Date.now() + 86400000);
  const event = {
    creatorId: 'owner',
    organizationId: org.id,
    category: 'CONCERTS',
    date: start,
    startTime: start,
    endTime: new Date(+start + 3600000),
    timeZone: 'Asia/Kolkata',
    totalCapacity: 100,
    venueName: 'Auditorium',
    venueAddress: 'Pune',
    city: 'Pune',
  };

  const create = async (id: string, totalCapacity: number, rules: object = {}) => {
    await db.event.create({
      data: {
        ...event,
        id,
        totalCapacity,
        name: id,
        bookingRules: rules,
        zones: { create: { id, name: 'Hall', capacity: totalCapacity, type: 'SEATING' } },
      },
    });
  };
  const book = (id: string, user: string, c: object = {}, manager = false) =>
    db.$transaction((tx) => bookEvent(tx, user, id, command.parse(c), manager));
  const reg = (eventId: string, userId: string) =>
    db.registration.findFirstOrThrow({ where: { eventId, userId } });
  const gate = (id: string, ticketCode: string, c: object = {}) =>
    db.$transaction((tx) =>
      scan(tx, 'owner', admission.parse({ ticketCode, eventId: id, zoneId: id, ...c })),
    );
  await create('race', 1);
  const results = await Promise.allSettled(['a', 'b', 'c'].map((u) => book('race', u)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const winner = await db.registration.findFirstOrThrow({ where: { eventId: 'race' } });
  await book('race', 'me', { wait: true, auto: true });
  await book('race', winner.userId, { action: 'cancel' });
  assert.equal((await reg('race', 'me')).status, 'APPROVED');
  assert.equal((await db.event.findUniqueOrThrow({ where: { id: 'race' } })).currentAttendance, 1);
  await create('paid', 2, {
    entry: 'multiple',
    options: [
      { id: 'VIP', kind: 'pass', price: 10000, label: 'VIP', restricted: true, capacity: 2 },
      { id: 'art', kind: 'activity', label: 'Art', dedicated: true, capacity: 1, price: 2000 },
    ],
  });
  const picks = ['VIP', 'art'];
  await book('paid', 'a', { picks });
  await assert.rejects(book('paid', 'a', { action: 'confirm' }));
  await book('paid', 'a', { action: 'confirm', simulate: true });
  await book('paid', 'b', { picks, wait: true });
  assert.equal((await reg('paid', 'b')).totalPrice, 100);
  await book('paid', 'b', { action: 'confirm', simulate: true });
  const r = await reg('paid', 'a');
  const items = selection(
    rulesSchema.parse((await db.event.findUniqueOrThrow({ where: { id: 'paid' } })).bookingRules),
    picks,
  );
  const token = issue(r.passId!, items);
  assert(!verifyPass(token.code, token.until));
  assert(!verifyPass(token.code + 'x'));
  await assert.rejects(gate('paid', token.code), /photo ID/);
  await gate('paid', token.code, { identity: true });
  await assert.rejects(gate('paid', token.code, { identity: true }), /Already/);
  await gate('paid', token.code, { identity: true, exit: true });
  await gate('paid', token.code, { identity: true });
  await book('paid', 'a', { action: 'regenerate' });
  await assert.rejects(gate('paid', token.code, { identity: true }), /Invalid/);
  await book('paid', 'a', { action: 'drop', activity: 'art' });
  assert.equal((await reg('paid', 'a')).payment, 'PARTIAL');
  await book('paid', 'b', { action: 'accept', activity: 'art', simulate: true });
  assert.equal((await reg('paid', 'b')).totalPrice, 120);
  const b = await reg('paid', 'b');
  await gate('paid', issue(b.passId!, items).code, { identity: true });
  await assert.rejects(gate('paid', issue(b.passId!, items).code, { activity: 'art' }));
  await gate('paid', issue(b.passId!, items, 'art').code, { activity: 'art', identity: true });
  await assert.rejects(book('paid', 'b', { action: 'cancel' }));
  await assert.rejects(book('paid', 'c', { action: 'cancelEvent' }));
  await book('paid', 'owner', { action: 'cancelEvent' }, true);
  assert.equal((await reg('paid', 'a')).payment, 'REFUNDED');
  assert.equal((await reg('paid', 'b')).passState, 'REVOKED');
  await create('team', 2);
  await book('team', 'a');
  await book('team', 'b', { action: 'team' });
  await book('team', 'c', { action: 'join', team: (await reg('team', 'b')).team });
  await book('team', 'b', { action: 'submit', wait: true });
  for (const u of ['d', 'e', 'f']) {
    await book('team', u);
    await book('team', u, { action: 'cancel' });
  }
  await assert.rejects(book('team', 'g'));
  await book('team', 'a', { action: 'cancel' });
  assert.equal((await reg('team', 'c')).status, 'HELD');
  await book('team', 'b', { action: 'confirm' });
  assert.equal((await reg('team', 'c')).status, 'APPROVED');
  await book('team', 'b', { action: 'cancel' });
  assert.equal((await reg('team', 'c')).status, 'CANCELLED');
  await create('approval', 1, { approval: true });
  await book('approval', 'a');
  assert.equal((await db.event.findUniqueOrThrow({ where: { id: 'approval' } })).currentAttendance, 0);
  await book(
    'approval',
    'owner',
    { action: 'approve', registrationId: (await reg('approval', 'a')).id },
    true,
  );
  await create('expire', 1, { prompt: 'Details' });
  await book('expire', 'a');
  await book('expire', 'b', { wait: true });
  await db.registration.update({
    where: { id: (await reg('expire', 'a')).id },
    data: { expires: new Date(0) },
  });
  await db.$transaction((tx) => sweepBookings(tx, 'expire'));
  assert.equal((await reg('expire', 'b')).status, 'HELD');
  await create('intervention', 1);
  await book('intervention', 'a');
  const visitor = await reg('intervention', 'a');
  const badge = issue(visitor.passId!, []).code;
  const revoke = { action: 'revoke', registrationId: visitor.id };
  await gate('intervention', badge);
  await assert.rejects(book('intervention', 'owner', revoke, true), /Check everyone out/);
  await gate('intervention', badge, { exit: true });
  await assert.rejects(book('intervention', 'a', revoke), /Organizer access/);
  await book('intervention', 'owner', revoke, true);
  assert.equal((await reg('intervention', 'a')).passState, 'REVOKED');
  await create('schedule', 3, {
    options: [
      {
        id: 'talk',
        kind: 'activity',
        label: 'Talk',
        capacity: 2,
        attendance: true,
        start: start.toISOString(),
        end: new Date(+start + 1800000).toISOString(),
      },
      {
        id: 'lab',
        kind: 'activity',
        label: 'Lab',
        capacity: 2,
        competition: true,
        start: start.toISOString(),
        end: new Date(+start + 2400000).toISOString(),
      },
      {
        id: 'studio',
        kind: 'activity',
        label: 'Studio',
        capacity: 1,
        price: 5000,
        start: start.toISOString(),
        end: new Date(+start + 1200000).toISOString(),
      },
    ],
  });
  await assert.rejects(
    book('schedule', 'a', { picks: ['talk', 'lab'], acknowledge: true }),
    /require attendance/,
  );
  await assert.rejects(book('schedule', 'a', { picks: ['talk', 'studio'] }), /overlaps/);
  await book('schedule', 'a', { picks: ['talk', 'studio'], acknowledge: true });
  await book('schedule', 'a', { action: 'drop', activity: 'studio' });
  await book('schedule', 'a', { action: 'confirm' });
  assert.equal((await reg('schedule', 'a')).totalPrice, 0);
  await book('schedule', 'b', { picks: ['studio'] });
  await book('schedule', 'c', { picks: ['studio'], wait: true });
  await book('schedule', 'c', { action: 'confirm' });
  await book('schedule', 'b', { action: 'cancel' });
  assert.equal(await db.bookingQueue.count({ where: { eventId: 'schedule', status: 'OFFERED' } }), 1);
  await db.bookingQueue.updateMany({ where: { eventId: 'schedule' }, data: { expires: new Date(0) } });
  await db.$transaction((tx) => sweepBookings(tx, 'schedule'));
  assert.equal(await db.bookingQueue.count({ where: { eventId: 'schedule', status: 'EXPIRED' } }), 1);
  assert.equal(await db.gateVisit.count({ where: { registration: { eventId: 'paid' }, exited: null } }), 0);
  await assert.rejects(db.bookingHistory.deleteMany());
  console.log('Registration tests passed');
}
run().finally(() => db.$disconnect());
