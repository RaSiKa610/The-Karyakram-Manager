import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';

const origin = 'http://127.0.0.1:3188';
const password = process.env.LOCAL_DEMO_PASSWORD;
if (
  process.env.NEXTAUTH_URL !== origin ||
  !password ||
  new URL(process.env.DATABASE_URL).host !== '127.0.0.1:55489'
)
  throw Error('Run with npm run test:local on the isolated test server.');
const db = new PrismaClient();

async function signIn(role, email = role + '@example.test') {
  const cookies = new Map();
  async function request(url, options = {}) {
    const result = await fetch(origin + url, {
      ...options,
      redirect: 'manual',
      headers: {
        cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
        ...options.headers,
      },
    });
    for (const str of result.headers.getSetCookie()) {
      const [k, v] = str.split(';')[0].split('=');
      cookies.set(k, v);
    }
    return result;
  }
  const { csrfToken } = await (await request('/api/auth/csrf')).json();
  await request('/api/auth/callback/credentials', {
    method: 'POST',
    body: new URLSearchParams({
      csrfToken,
      email,
      password,
      json: 'true',
      callbackUrl: origin,
    }),
  });
  const user = (await (await request('/api/auth/session')).json()).user;
  assert.equal(user?.role, role.toUpperCase());
  return {
    id: user.id,
    get: request,
    cover: (url, body, method = 'PUT') =>
      request(url, { method, body, headers: { 'X-Karyakram-Cover': '1' } }),
    post: (url, obj = {}) =>
      request(url, {
        method: 'POST',
        body: JSON.stringify(obj),
        headers: { 'Content-Type': 'application/json' },
      }),
  };
}

test('local event lifecycle', async (t) => {
  t.after(() => db.$disconnect());
  const [admin, host, staff, guest] = await Promise.all(['admin', 'host', 'staff', 'attendee'].map((role) => signIn(role)));
  const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const input = {
    name: 'Integration ' + randomUUID(),
    category: 'SPORTS',
    venueName: 'College',
    venueAddress: 'Pune',
    date,
    startTime: '10:00',
    endTime: '17:00',
    timeZone: 'Asia/Kolkata',
    totalCapacity: 2,
    zones: [
      { name: 'Hall', type: 'STANDING', capacity: 1 },
      { name: 'Stage', type: 'SEATING', capacity: 1 },
    ],
  };
  const events = '/api/admin/events';
  const accounts = [];
  await t.test('new accounts are attendees, empty optional phone is allowed', async () => {
    const user = {
      firstName: 'A',
      lastName: 'Tester',
      email: randomUUID() + '@example.test',
      password,
      phone: '',
    };
    assert.equal((await guest.post('/api/auth/register', { ...user, role: 'ADMIN' })).status, 400);
    for (let i = 0; i < 2; i++) {
      const email = randomUUID() + '@example.test';
      accounts.push(email);
      assert.equal((await guest.post('/api/auth/register', { ...user, email })).status, 400);
      assert.equal((await guest.post('/api/auth/challenge', { email, action: 'register' })).status, 200);
      const inbox = 'http://127.0.0.1:8026/api/v1/';
      const { messages } = await (await fetch(inbox + 'messages')).json();
      const mail = messages.find((m) => m.To[0].Address === email);
      const { Text } = await (await fetch(inbox + 'message/' + mail.ID)).json();
      const code = Text.match(/\b\d{6}\b/)[0];
      assert.equal(
        (await guest.post('/api/auth/register', { ...user, email, code, role: 'ADMIN' })).status,
        400,
      );
      const r = await guest.post('/api/auth/register', { ...user, email, code });
      assert.equal(r.status, 201);
      assert.equal((await r.json()).user.role, 'ATTENDEE');
      assert.equal((await guest.post('/api/auth/register', { ...user, email, code })).status, 400);
    }
  });
  const create = async (actor, body) => {
    const r = await actor.post(events, body);
    assert.equal(r.status, 201);
    return (await r.json()).event;
  };
  const event = await create(host, input);
  const eventId = event.id;
  await t.test('discovery keeps saved collections private and validates organizer details', async () => {
    const selection = { id: eventId, collections: ['My weekend'], remind: true };
    assert.equal((await fetch(origin+'/api/saved',{method:'POST'})).status,401);
    assert.equal((await guest.post('/api/saved',selection)).status,204);
    assert.equal((await guest.post('/api/saved',selection)).status,204);
    assert.equal(await db.savedEvent.count({where:{userId:guest.id,eventId}}),1);
    const mine = await (await guest.get('/events?saved=1')).text();
    assert.ok(mine.includes('My weekend') && mine.includes(event.name));
    assert.ok(!(await (await host.get('/events?saved=1')).text()).includes('My weekend'));
    assert.equal((await guest.post('/api/saved',{id:eventId,remove:true})).status,204);
    assert.equal(await db.savedEvent.count({where:{userId:guest.id,eventId}}),0);
    assert.equal((await host.post(events,{...input,latitude:18})).status,400);
    assert.equal((await host.post(events,{...input,accessFeatures:['Live captions'],unavailable:['Live captions']})).status,400);
  });
  await t.test('organizer intent only permits private drafts until profile submission', async () => {
    const owner = await signIn('attendee', accounts[0]);
    const data = {
      action: 'profile',
      intent: 'BOTH',
      name: randomUUID(),
      kind: 'College',
      city: 'Pune',
      website: '',
      description: 'Test organizer',
    };
    assert.equal((await owner.post('/api/organizer', { ...data, submit: false })).status, 200);
    assert.equal((await owner.post(events, input)).status, 403);
    const draftResult = await owner.post(events + '?draft=1', input);
    assert.equal(draftResult.status, 201);
    const { event: draft } = await draftResult.json();
    assert.equal((await guest.post('/api/saved',{id:draft.id})).status,404);
    assert.equal(draft.status, 'DRAFT');
    assert.equal((await guest.get('/api/events/' + draft.id)).status, 404);
    const publish = { action: 'publish', eventId: draft.id };
    assert.equal((await owner.post('/api/organizer', publish)).status, 403);
    assert.equal((await owner.post('/api/organizer', { ...data, submit: true })).status, 200);
    assert.equal((await owner.post('/api/organizer', publish)).status, 200);
    await db.eventZone.deleteMany({ where: { eventId: draft.id } });
    await db.event.delete({ where: { id: draft.id } });
  });
  await t.test('recovery codes are single use and invalidate existing sessions', async () => {
    const email = accounts[1],
      account = await signIn('attendee', email);
    const send = (payload) => guest.post('/api/auth/challenge', { email, ...payload });
    assert.equal((await send({ action: 'code' })).status, 200);
    assert.equal((await send({ action: 'code' })).status, 429);
    const inbox = 'http://127.0.0.1:8026/api/v1/';
    const { messages } = await (await fetch(inbox + 'messages')).json();
    const mail = messages.find((m) => m.To[0].Address === email);
    const { Text } = await (await fetch(inbox + 'message/' + mail.ID)).json();
    const code = Text.match(/[0-9]{6}/)[0];
    const verified = await send({ action: 'verify', token: code });
    assert.equal(verified.status, 200);
    assert.equal((await send({ action: 'verify', token: code })).status, 400);
    const payload = {
      action: 'reset',
      method: 'code',
      password: randomUUID(),
      token: (await verified.json()).token,
    };
    assert.equal((await send(payload)).status, 200);
    assert.equal((await send(payload)).status, 400);
    assert.equal((await account.get('/api/user/tickets')).status, 401);
  });
  await t.test('homepage lists upcoming events and respects organizer roles', async () => {
    const publicPage = await fetch(origin + '/');
    assert.equal(publicPage.status, 200);
    const html = await publicPage.text();
    assert.ok(html.includes(eventId));
    assert.match(html, /From the first spark/);
    assert.match(html, /href="\/login\?callbackUrl=\/events\/new"/);
    const organizerPage = await (await host.get('/')).text();
    assert.match(organizerPage, /href="\/events\/new"/);
    const attendeePage = await (await guest.get('/')).text();
    assert.doesNotMatch(attendeePage, /href="\/events\/new"/);
    assert.match(attendeePage, /href="\/tickets"/);
  });
  const live = events + '/' + eventId + '/live';
  const invite = '/api/admin/staff/invite';
  const duties = '/api/admin/staff/duty';
  const scan = '/api/admin/check-in';
  const book = '/api/events/' + eventId + '/book';
  const broadcast = '/api/admin/broadcast';
  const snapshot = async (actor) => await (await actor.get(live)).json();
  const { zones } = await snapshot(host);
  const zoneId = zones[0].id;
  const other = await create(admin, { ...input, totalCapacity: 1, zones: [input.zones[0]] });
  await t.test(
    'event themes, creator-only changes, upload validation, thumbnails and replacement',
    async () => {
      const route = events + '/' + eventId + '/cover';
      function form(choice, file, event, coverZoom = 100) {
        const data = new FormData();
        data.set(
          'payload',
          JSON.stringify({ event, cover: { choice, coverX: 25, coverY: 60, coverZoom, coverShade: 10 } }),
        );
        if (file) data.set('file', file, 'my-cover.png');
        return data;
      }
      for (const actor of [staff, guest]) assert.equal((await actor.cover(route, form('kamal'))).status, 403);
      assert.equal((await host.cover(events + '/' + other.id + '/cover', form('kamal'))).status, 403);
      assert.equal((await fetch(origin + route, { method: 'PUT' })).status, 401);
      const setTheme = await host.cover(route, form('kamal'));
      assert.equal((await setTheme.json()).event.bannerImageUrl, '/covers/kamal.svg');
      assert.equal((await host.cover(route, form('utsav', null, null, 999))).status, 400);
      const bad = new Blob(['invalid image'], { type: 'image/png' });
      assert.equal((await host.cover(route, form('upload', bad))).status, 400);
      assert.equal(
        (
          await host.cover(
            route,
            form('upload', new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: 'image/png' })),
          )
        ).status,
        400,
      );
      assert.equal((await snapshot(host)).event.bannerImageUrl, '/covers/kamal.svg');
      const bytes = await sharp({ create: { width: 840, height: 560, channels: 3, background: '#581c2c' } })
        .png()
        .toBuffer();
      const file = new Blob([bytes], { type: 'image/png' });
      const created = await host.cover(events, form('upload', file, input), 'POST');
      assert.equal(created.status, 201);
      const added = (await created.json()).event;
      assert.match(added.bannerImageUrl, /^\/api\/covers\//);
      await db.eventZone.deleteMany({ where: { eventId: added.id } });
      await db.event.delete({ where: { id: added.id } });
      assert.equal((await fetch(origin + added.bannerImageUrl)).status, 404);
      const upload = await host.cover(route, form('upload', file));
      assert.equal(upload.status, 200);
      const url = (await upload.json()).event.bannerImageUrl;
      for (const [suffix, width] of [
        ['', 840],
        ['?size=thumb', 480],
      ]) {
        const img = await fetch(origin + url + suffix);
        assert.equal(img.headers.get('Content-Type'), 'image/webp');
        assert.equal((await sharp(Buffer.from(await img.arrayBuffer())).metadata()).width, width);
      }
      const adjusted = (await (await host.cover(route, form('existing', null, null, 145))).json()).event;
      assert.equal(adjusted.bannerImageUrl, url);
      assert.equal(adjusted.coverZoom, 145);
      const second = (await (await host.cover(route, form('upload', file))).json()).event.bannerImageUrl;
      assert.notEqual(url, second);
      assert.equal((await fetch(origin + url)).status, 404);
      assert.equal((await admin.cover(route, form('utsav'))).status, 200);
      assert.equal((await fetch(origin + second)).status, 404);
      assert.equal((await snapshot(host)).event.bannerImageUrl, '/covers/utsav.svg');
      assert.equal((await host.cover(route, form('auto'))).status, 200);
      assert.equal((await snapshot(host)).event.bannerImageUrl, null);
    },
  );
  await t.test('venue time and ownership checks', async () => {
    assert.equal(event.startTime, date + 'T04:30:00.000Z');
    assert.equal((await host.post(events, { ...input, endTime: '09:00' })).status, 400);
    assert.equal((await guest.post(events, input)).status, 403);
    assert.equal((await staff.get(live)).status, 403);
    assert.equal((await host.get(events + '/' + other.id + '/live')).status, 403);
    assert.equal(
      (await host.post(broadcast, { eventId: other.id, type: 'INFO', message: 'Hello' })).status,
      403,
    );
    assert.equal((await guest.get(invite + '?eventId=' + eventId)).status, 403);
    assert.equal((await guest.get(duties + '?eventId=' + eventId)).status, 403);
    assert.equal((await fetch(origin + live)).status, 401);
  });
  await t.test('accepted staff receive only their assigned zones', async () => {
    const response = await host.post(invite, { eventId, staffId: staff.id });
    const { assignment } = await response.json();
    const assignmentId = assignment.id;
    const duty = {
      assignmentId,
      zoneId,
      taskName: 'Admissions',
      startTime: date + 'T10:00',
      endTime: date + 'T12:00',
    };
    assert.equal((await host.post(duties, duty)).status, 400);
    assert.equal((await staff.post('/api/staff/respond', { assignmentId, status: 'ACCEPTED' })).status, 200);
    assert.equal((await staff.post('/api/staff/respond', { assignmentId, status: 'DECLINED' })).status, 409);
    assert.equal((await host.post(duties, { ...duty, startTime: date + 'T09:00' })).status, 400);
    assert.equal((await host.post(duties, duty)).status, 200);
    assert.deepEqual(
      (await snapshot(staff)).zones.map((z) => z.id),
      [zoneId],
    );
    assert.equal((await staff.get(invite + '?eventId=' + eventId)).status, 403);
  });
  await t.test(
    'two simultaneous requests for one booking and two people competing for a final seat',
    async () => {
      const results = await Promise.all([guest.post(book), guest.post(book)]);
      assert.deepEqual(results.map((x) => x.status).sort(), [201, 409]);
      const last = '/api/events/' + other.id + '/book';
      const race = await Promise.all([guest.post(last), staff.post(last)]);
      assert.deepEqual(race.map((x) => x.status).sort(), [201, 409]);
      assert.equal((await snapshot(host)).event.currentAttendance, 1);
      assert.equal((await snapshot(host)).event.checkedIn, 0);
    },
  );
  await t.test('announcements reach attendees and accepted staff', async () => {
    assert.equal((await host.post(broadcast, { eventId, type: 'INFO', message: 'Room change' })).status, 200);
    for (const actor of [guest, staff]) {
      const inbox = await (await actor.get('/api/user/alerts')).json();
      assert.ok(inbox.dispatches.some((b) => b.eventId === eventId));
    }
  });
  await t.test('zone permissions, repeated scans, full zones and totals', async () => {
    const wallet = await (await guest.get('/api/user/tickets')).json();
    const ticketCode = wallet.registrations.find((r) => r.eventId === eventId).qrCodeUrl;
    const pass = { eventId, zoneId, ticketCode };
    assert.equal((await guest.post(scan, pass)).status, 403);
    assert.equal((await staff.post(scan, { ...pass, zoneId: zones[1].id })).status, 403);
    const responses = await Promise.all([staff.post(scan, pass), host.post(scan, pass)]);
    assert.deepEqual(responses.map((x) => x.status).sort(), [200, 409]);
    const { registration } = await (await admin.post(book)).json();
    assert.equal((await host.post(scan, { ...pass, ticketCode: registration.qrCodeUrl })).status, 409);
    const state = await snapshot(host);
    assert.equal(state.event.checkedIn, 1);
    assert.equal(state.event.currentAttendance, 2);
    assert.equal(state.zones[0].currentOccupancy, 1);
  });
  await t.test('closed events do not accept reservations', async () => {
    await db.event.update({ where: { id: eventId }, data: { status: 'CANCELLED' } });
    assert.ok(!(await (await fetch(origin + '/')).text()).includes(eventId));
    assert.equal((await staff.post(book)).status, 409);
  });
});
