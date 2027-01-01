import assert from 'node:assert/strict';
import { prisma as db } from '../lib/prisma';
import { discover, discoveryQuery } from '../lib/discovery/query';
import { record, invalidate } from '../lib/discovery/signals';
import { refreshDiscovery, peersFor, similar } from '../lib/discovery/refresh';

const url = new URL(process.env.DATABASE_URL!);
assert.equal(url.host, '127.0.0.1:55490');
assert.match(url.pathname, /^\/verify_[a-f0-9]{32}$/);
assert.equal(process.env.APP_ENV, 'testing');
const runQuery = (filters: object = {}, extra: object = {}, userId?: string) =>
  discover(discoveryQuery.parse({ filters, ...extra }), userId);
async function run() {
  for (const id of ['owner', 'me', 'a', 'b', 'c'])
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
  await db.event.createMany({
    data: [
      {
        ...event,
        id: 'music',
        name: 'Classical Music Festival',
        latitude: 18.52,
        longitude: 73.857,
        accessFeatures: ['Live captions'],
      },
      {
        ...event,
        id: 'marathi',
        name: 'गणेश उत्सव संगीत',
        city: 'पुणे',
        venueAddress: 'पुणे',
        latitude: 18.65,
        longitude: 73.857,
      },
      {
        ...event,
        id: 'play',
        name: 'नाटक महोत्सव',
        category: 'PERFORMING_ARTS',
        city: 'Mumbai',
        venueAddress: 'Mumbai',
      },
      {
        ...event,
        id: 'sold',
        name: 'Music Evening',
        currentAttendance: 100,
        city: 'Mumbai',
        venueAddress: 'Mumbai',
      },
      { ...event, id: 'private', name: 'Private Music', status: 'DRAFT' },
      { ...event, id: 'cancelled', name: 'Cancelled Music', status: 'CANCELLED' },
    ],
  });
  const results = async (q: string) => (await runQuery({ q })).events.map((e) => e.id);
  assert.equal((await results('clasical musc'))[0], 'music');
  assert.ok((await results('संगीत')).includes('music'));
  assert.ok((await results('ganesh utsav')).includes('marathi'));
  assert.ok((await results('natak')).includes('play'));
  assert.ok((await results('theatre')).includes('play'));
  assert.ok((await results('kaladarpan')).length === 4);
  assert.equal((await results('Music events in Pune'))[0], 'music');
  assert.equal((await runQuery({ open: true })).meta.total, 3);
  assert.equal((await runQuery({ access: ['Live captions'] })).meta.total, 1);
  assert.equal((await runQuery({ city: ['Mumbai'], category: ['CONCERTS'] })).meta.total, 1);
  assert.equal((await runQuery({ radius: '10' }, { point: [18.52, 73.857] })).meta.total, 1);
  assert.equal((await runQuery({ radius: '25' }, { point: [18.52, 73.857] })).meta.total, 2);
  await assert.rejects(runQuery({ radius: '10' }), /location/);
  assert.equal((await runQuery({ when: 'Tomorrow' })).meta.total, 4);
  const ending=await db.event.create({data:{...event,id:'soon',name:'Nearly over',startTime:new Date(Date.now()-3600000),endTime:new Date(Date.now()+60000)}});
  assert.equal((await runQuery({ids:[ending.id]})).meta.total,1);
  await db.event.delete({where:{id:ending.id}});
  console.log('PASS typos, English, Hindi, Marathi, intent, filters, coordinates and visibility');
  for (const kind of ['view', 'share', 'save', 'registration'] as const) {
    for (let n = 0; n < 2; n++) await db.$transaction((tx) => record(tx, 'music', kind, 'actor'));
  }
  assert.equal((await db.discoverySignal.aggregate({ _sum: { count: true } }))._sum.count, 4);
  await db.discoverySignal.create({
    data: { eventId: 'play', hour: new Date(0), kind: 'share', count: 800 },
  });
  await refreshDiscovery(db);
  assert.equal(await db.discoverySignal.count(), 4);
  const all = await runQuery({ q: 'music' }, { point: [18.52, 73.857] });
  assert.equal(all.meta.sorts.length, 9);
  for (const sort of all.meta.sorts) {
    const query = { sort, q: 'music' };
    const extra = { limit: 1, point: [18.52, 73.857] };
    const first = await runQuery(query, extra);
    assert.ok(first.meta.nextCursor);
    const second = await runQuery(query, { ...extra, cursor: first.meta.nextCursor });
    assert.notEqual(first.events[0].id, second.events[0].id);
    await assert.rejects(runQuery({ q: 'changed' }, { ...extra, cursor: first.meta.nextCursor }), /cursor/);
  }
  assert.equal((await runQuery({ group: 'Trending now' })).meta.total, 1);
  const recommendations = await runQuery({ sort: 'Recommended' }, { interests: ['PERFORMING_ARTS'] });
  assert.equal(recommendations.events[0].id, 'play');
  assert.ok(recommendations.reasons.play);
  for (const userId of ['me', 'a', 'b', 'c']) {
    for (const eventId of userId === 'me' ? ['music'] : ['music', 'marathi'])
      await db.savedEvent.create({ data: { eventId, userId, startAtSave: start } });
  }
  assert.deepEqual(await peersFor(db, 'me'), ['marathi']);
  await db.$transaction((tx) => invalidate(tx, 'me'));
  assert.equal((await db.discoveryProfile.findUniqueOrThrow({ where: { userId: 'me' } })).refreshed, null);
  await db.discoveryProfile.update({ where: { userId: 'me' }, data: { enabled: false } });
  assert.deepEqual(await peersFor(db, 'me'), []);
  assert.equal(
    (await runQuery({ group: 'Picked for you' }, { interests: ['CONCERTS'] }, 'me')).meta.total,
    0,
  );
  assert.equal((await runQuery({ saved: true }, {}, 'me')).meta.total, 1);
  assert.equal((await runQuery({ saved: true }, {}, 'owner')).meta.total, 0);
  assert.ok((await similar(db, 'marathi')).some((e) => e.id === 'music'));
  await db.event.update({ where: { id: 'music' }, data: { status: 'CANCELLED' } });
  assert.equal((await runQuery({ group: 'Trending now' })).meta.total, 0);
  assert.ok(!(await similar(db, 'marathi')).some((e) => e.id === 'music'));
  assert.equal((await runQuery({ saved: true, archive: true }, {}, 'me')).meta.total, 1);
  console.log(
    'PASS engagement deduplication, expiry, nine sorts, cursors, recommendations, opt-out and cancellation',
  );
  if (process.env.DISCOVERY_BENCH === '1') {
    await db.event.update({ where: { id: 'music' }, data: { status: 'UPCOMING' } });
    await db.$executeRaw`INSERT INTO "Event"(event_id,event_name,event_category,venue_name,venue_address,event_date,event_start_time,event_end_time,total_capacity,created_by,updated_at,organization_id)
    SELECT 'batch-'||n,'Festival '||n,'COLLEGE','Campus','Mumbai',now(),now()+interval '1 day',now()+interval '2 days',100,'owner',now(),${org.id} FROM generate_series(1,4994) n`;
    for (const q of ['', 'festival', 'clasical musc', 'संगीत']) {
      const t = performance.now();
      const page = await runQuery({ q });
      console.log(
        '5000 events',
        q,
        Math.round(performance.now() - t),
        'ms',
        page.meta.total,
        'matches',
        page.events.length,
        'sent',
      );
      assert.ok(page.events.length <= 24);
    }
  }
}
run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
