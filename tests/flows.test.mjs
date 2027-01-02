import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import QRCode from 'qrcode';
import jsQR from 'jsqr';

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
  // Only the isolated test cluster is addressed by this file.
  await db.apiBucket.deleteMany();
  const [admin, host, staff, guest] = await Promise.all(
    ['admin', 'host', 'staff', 'attendee'].map((role) => signIn(role)),
  );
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
  const v1 = '/api/v1';
  const send = (actor, path, body, key) =>
    actor.get(v1 + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
      body: JSON.stringify(body),
    });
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
  await t.test('organizer dashboard scopes navigation and analytics to managed events', async () => {
    for (const path of ['/dashboard', '/events/manage', '/dashboard/analytics']) {
      const res = await host.get(path);
      assert.equal(res.status, 200);
      assert.ok((await res.text()).includes(event.name));
      assert.ok(!(await (await guest.get(path)).text()).includes(event.name));
    }
    const overview = await host.get('/events/manage/' + eventId);
    assert.equal(overview.status, 200);
    assert.match(await overview.text(), /Event navigation/);
  });
  await t.test('discovery keeps saved collections private and validates organizer details', async () => {
    const selection = { id: eventId, collections: ['My weekend'], remind: true };
    assert.equal((await fetch(origin + '/api/saved', { method: 'POST' })).status, 401);
    assert.equal((await guest.post('/api/saved', selection)).status, 204);
    assert.equal((await guest.post('/api/saved', selection)).status, 204);
    assert.equal(await db.savedEvent.count({ where: { userId: guest.id, eventId } }), 1);
    const mine = await (await guest.get('/events?saved=1')).text();
    assert.ok(mine.includes('My weekend') && mine.includes(event.name));
    assert.ok(!(await (await host.get('/events?saved=1')).text()).includes('My weekend'));
    assert.equal((await guest.post('/api/saved', { id: eventId, remove: true })).status, 204);
    assert.equal(await db.savedEvent.count({ where: { userId: guest.id, eventId } }), 0);
    assert.equal((await host.post(events, { ...input, latitude: 18 })).status, 400);
    assert.equal(
      (
        await host.post(events, {
          ...input,
          accessFeatures: ['Live captions'],
          unavailable: ['Live captions'],
        })
      ).status,
      400,
    );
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
    assert.equal((await guest.post('/api/saved', { id: draft.id })).status, 404);
    assert.equal(draft.status, 'DRAFT');
    assert.equal((await guest.post('/api/events/' + draft.id + '/book')).status, 404);
    assert.equal((await guest.get('/api/events/' + draft.id)).status, 404);
    const publish = { action: 'publish', eventId: draft.id };
    assert.equal((await owner.post('/api/organizer', publish)).status, 403);
    assert.equal((await owner.post('/api/organizer', { ...data, submit: true })).status, 200);
    assert.equal((await owner.post('/api/organizer', publish)).status, 200);
    await db.eventZone.deleteMany({ where: { eventId: draft.id } });
    await db.event.delete({ where: { id: draft.id } });
  });
  await t.test(
    'workspace invitations, draft-only editors, manager revocation and tenant isolation',
    async () => {
      const owner = await signIn('attendee', accounts[0]);
      const member = await signIn('attendee', accounts[1]);
      const org = await db.organization.findUniqueOrThrow({ where: { userId: owner.id } });
      const workspace = '/api/workspaces';
      const inviteMember = (role) => owner.post(workspace, { action: 'invite', role, email: accounts[1] });
      const respond = () =>
        member.post(workspace, { action: 'respond', organizationId: org.id, accept: true });
      const revoke = () => owner.post(workspace, { action: 'revoke', userId: member.id });
      const body = { ...input, name: 'Shared ' + randomUUID(), organizationId: org.id };
      const prepare = () => member.post(events + '?draft=1', body);
      assert.equal((await inviteMember('EDITOR')).status, 201);
      assert.equal((await prepare()).status, 403);
      assert.equal((await respond()).status, 200);
      assert.equal((await respond()).status, 409);
      assert.equal((await member.post(events, body)).status, 403);
      const draft = await (await prepare()).json();
      const scope = '/dashboard?org=' + org.id;
      assert.ok((await (await owner.get(scope)).text()).includes('#draft-' + draft.event.id));
      assert.ok(!(await (await admin.get('/dashboard')).text()).includes(draft.event.id));
      assert.ok(!(await (await host.get(scope)).text()).includes(draft.event.id));
      const publish = { action: 'publish', eventId: draft.event.id };
      assert.equal((await member.post('/api/organizer', publish)).status, 403);
      assert.equal((await owner.post('/api/organizer', publish)).status, 200);
      assert.equal((await revoke()).status, 200);
      assert.equal((await prepare()).status, 403);
      assert.equal((await inviteMember('MANAGER')).status, 201);
      assert.equal((await respond()).status, 200);
      const createKey = randomUUID();
      const submit = () => send(member, '/admin/events', body, createKey);
      const shared = (await (await submit()).json()).data.event;
      const path = events + '/' + shared.id + '/live';
      const dashboard = await (await member.get(scope)).text();
      assert.ok(dashboard.includes(shared.id));
      assert.ok(!dashboard.includes(eventId));
      assert.equal((await member.get(path)).status, 200);
      assert.equal((await member.get(events + '/' + eventId + '/live')).status, 403);
      assert.equal(
        (await member.post('/api/admin/broadcast', { eventId: shared.id, type: 'INFO', message: 'Welcome' }))
          .status,
        200,
      );
      assert.equal((await revoke()).status, 200);
      assert.equal((await member.get(path)).status, 403);
      assert.ok(!(await (await member.get(scope)).text()).includes(shared.id));
      assert.equal((await owner.get(path)).status, 200);
      const publicEvent = (await (await member.get('/api/events/' + shared.id)).json()).event;
      assert.equal(publicEvent.canManage, false);
      assert.equal(publicEvent.organizationId, undefined);
      assert.equal(publicEvent.creatorId, undefined);
      const res = await member.post('/api/organizer', {
        action: 'profile',
        intent: 'BOTH',
        name: org.name.toUpperCase(),
        kind: 'Individual',
        city: 'Pune',
        website: '',
        description: 'Same display name',
        submit: true,
      });
      assert.equal((await res.json()).status, 'REVIEW');
      assert.equal((await member.post(events, input)).status, 403);
      const review = { action: 'review', userId: member.id, approve: true };
      assert.equal((await owner.post('/api/organizer', review)).status, 403);
      assert.equal((await admin.post('/api/organizer', review)).status, 200);
      assert.equal((await member.get(path)).status, 403);
      assert.equal((await member.post(events, body)).status, 403);
      assert.equal((await submit()).status, 403);
      const staffInvite = await host.post('/api/admin/staff/invite', { eventId, staffId: owner.id });
      const assignmentId = (await staffInvite.json()).assignment.id;
      assert.equal(
        (await owner.post('/api/staff/respond', { assignmentId, status: 'ACCEPTED' })).status,
        200,
      );
      const { user } = await (await owner.get('/api/auth/session')).json();
      assert.equal(user.role, 'ATTENDEE');
      assert.ok(user.hasDuties && user.hasWorkspace);
      assert.equal((await owner.get(events + '/' + eventId + '/live')).status, 403);
      assert.equal((await owner.get(path)).status, 200);
      assert.equal((await owner.get('/organizer')).status, 200);
    },
  );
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
    assert.match(html, /Featured Events/);
    const firstEvent = await db.event.findFirstOrThrow({
      where: { status: 'UPCOMING', endTime: { gt: new Date() } },
      orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
    });
    assert.ok(html.includes(firstEvent.id));
    const located = await (await host.get('/api/v1/events?ids=' + eventId)).json();
    assert.equal(located.data.events[0].id, eventId);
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
    'event themes, workspace permissions, upload validation, thumbnails and replacement',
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
      const archived = await db.mediaAsset.findUniqueOrThrow({
        where: { id: added.bannerImageUrl.split('/').pop() },
      });
      assert.ok(archived.deleteAt.getTime() > Date.now() + 29 * 86400000);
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
      const retired = await db.mediaAsset.findUniqueOrThrow({ where: { id: url.split('/').pop() } });
      assert.ok(
        retired.deleteAt.getTime() > Date.now() + 6 * 86400000 &&
          retired.deleteAt.getTime() <= Date.now() + 7 * 86400000 + 1000,
      );
      const quota = await (await host.get(route)).json();
      assert.ok(quota.remaining < 15 * 1024 * 1024);
      assert.equal((await guest.get(route)).status, 403);
      assert.notEqual(url, second);
      assert.equal((await fetch(origin + url)).status, 404);
      assert.equal(quota.previous, retired.id);
      const restore = { method: 'PATCH', headers: { 'X-Restore-Cover': retired.id } };
      assert.equal((await guest.get(route, restore)).status, 403);
      assert.equal((await admin.get(events + '/' + other.id + '/cover', restore)).status, 409);
      assert.equal((await host.get(route, restore)).status, 200);
      assert.equal((await fetch(origin + url)).status, 200);
      assert.equal((await admin.cover(route, form('utsav'))).status, 200);
      assert.equal((await fetch(origin + second)).status, 404);
      assert.equal((await snapshot(host)).event.bannerImageUrl, '/covers/utsav.svg');
      assert.equal((await host.cover(route, form('auto'))).status, 200);
      assert.equal((await snapshot(host)).event.bannerImageUrl, null);
    },
  );
  await t.test('discovery API, guest deduplication and account privacy', async () => {
    const route = '/api/v1/discovery/activity';
    const query = await send(guest, '/events', { filters: { ids: [eventId], q: 'pune' }, limit: 1 });
    assert.equal(query.status, 200);
    const json = await query.json();
    assert.equal(json.meta.total, 1);
    assert.equal(json.data.events[0].id, eventId);
    assert.equal((await send(guest, '/events', { point: [94, 50] })).status, 400);
    assert.equal((await send(guest, '/events', { filters: { radius: '5' } })).status, 400);
    assert.equal((await send(guest, '/events', { filters: { q: 'a'.repeat(161) } })).status, 400);
    const visitor = randomUUID();
    const signal = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: eventId, kind: 'view', visitor }),
    };
    const counts = () =>
      db.discoverySignal.aggregate({ where: { eventId, kind: 'view' }, _sum: { count: true } });
    const before = (await counts())._sum.count || 0;
    const attempts = await Promise.all([fetch(origin + route, signal), fetch(origin + route, signal)]);
    assert.ok(attempts.every((r) => r.ok));
    assert.equal((await counts())._sum.count, before + 1);
    const prefs = (enabled) => ({
      method: 'PUT',
      headers: signal.headers,
      body: JSON.stringify({ enabled }),
    });
    assert.equal((await fetch(origin + route, prefs(false))).status, 401);
    assert.ok((await guest.get(route, prefs(false))).ok);
    const hidden = await (
      await send(guest, '/events', { filters: { ids: [eventId] }, interests: ['SPORTS'] })
    ).json();
    assert.equal(hidden.meta.off, true);
    assert.deepEqual(hidden.data.reasons, {});
    assert.ok((await guest.get(route, prefs(true))).ok);
  });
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
  await t.test('registration uniqueness and durable confirmation delivery', async () => {
    const pass = await db.registration.findFirstOrThrow({ where: { userId: guest.id, eventId } });
    const key = { dedupeKey: 'registration.confirmed:' + pass.id };
    assert.equal(await db.outboxJob.count({ where: key }), 1);
    await assert.rejects(
      db.registration.create({
        data: {
          eventId,
          userId: guest.id,
          status: 'APPROVED',
          qrCodeUrl: randomUUID(),
          ticketType: 'GENERAL',
          totalPrice: 0,
        },
      }),
      { code: 'P2002' },
    );
    for (let i = 0; i < 50; i++) {
      if ((await db.outboxJob.findUniqueOrThrow({ where: key })).completedAt) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const job = await db.outboxJob.findUniqueOrThrow({ where: key });
    assert.ok(job.completedAt);
    assert.equal(job.attempts, 1);
    const inbox = await (await guest.get('/api/user/alerts')).json();
    assert.ok(inbox.confirmations.some((c) => c.id === pass.id));
    assert.ok(!JSON.stringify(inbox.confirmations).includes(pass.qrCodeUrl));
    assert.ok(
      !(await (await host.get('/api/user/alerts')).json()).confirmations.some((c) => c.id === pass.id),
    );
  });
  await t.test(
    'invalid jobs are isolated and repeated delivery preserves the original confirmation',
    async () => {
      const reg = await db.registration.findFirstOrThrow({ where: { userId: guest.id, eventId } });
      const job = await db.outboxJob.create({
        data: {
          dedupeKey: randomUUID(),
          kind: 'registration.confirmed',
          payload: { registrationId: reg.id, extra: true },
        },
      });
      const key = { dedupeKey: 'registration.confirmed:' + reg.id };
      await db.outboxJob.update({ where: key, data: { completedAt: null } });
      for (let i = 0; i < 50; i++) {
        if (
          (await db.outboxJob.findUniqueOrThrow({ where: key })).completedAt &&
          (await db.outboxJob.findUniqueOrThrow({ where: { id: job.id } })).failedAt
        )
          break;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      assert.ok((await db.outboxJob.findUniqueOrThrow({ where: { id: job.id } })).failedAt);
      assert.equal((await db.outboxJob.findUniqueOrThrow({ where: key })).attempts, 2);
      assert.deepEqual(
        (await db.registration.findUniqueOrThrow({ where: { id: reg.id } })).confirmationReadyAt,
        reg.confirmationReadyAt,
      );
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
    // Match My tickets' output and exercise the scanner decoder before submitting at the gate.
    const png = await QRCode.toBuffer(ticketCode, { width: 340, margin: 3 });
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const decoded = jsQR(new Uint8ClampedArray(data), info.width, info.height, {
      inversionAttempts: 'dontInvert',
    });
    assert.equal(decoded?.data, ticketCode);
    const pass = { eventId, zoneId, ticketCode: decoded.data };
    assert.equal((await host.post(scan, { ...pass, ticketCode: 'unrelated QR' })).status, 404);
    assert.equal(await db.checkIn.count({ where: { eventId } }), 0);
    assert.equal((await guest.post(scan, pass)).status, 403);
    assert.equal((await staff.post(scan, pass)).status, 403);
    // Advance this fixture to an active shift for the concurrent scan.
    const starts = new Date(Date.now() - 60000);
    await db.event.update({ where: { id: eventId }, data: { startTime: starts } });
    await db.staffDuty.updateMany({
      where: { eventId, assignment: { staffId: staff.id } },
      data: { startTime: starts, endTime: new Date(Date.now() + 600000) },
    });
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

  await t.test('v1 envelopes, cursor and offset pagination, invalid input and tenant isolation', async () => {
    const list = async (path) => {
      const r = await host.get(v1 + path);
      assert.equal(r.status, 200);
      const value = await r.json();
      assert.ok(value.success);
      return value;
    };
    const one = await list('/events?limit=1');
    assert.equal(one.data.events.length, 1);
    assert.ok(one.meta.nextCursor);
    const two = await list('/events?limit=1&cursor=' + one.meta.nextCursor);
    assert.notEqual(one.data.events[0].id, two.data.events[0].id);
    const invalid = await host.get(v1 + '/events?cursor=!bad');
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error.code, 'INVALID_REQUEST');
    const attendeePath = '/admin/events/' + eventId + '/attendees?limit=1';
    const first = await list(attendeePath);
    const second = await list(attendeePath + '&cursor=' + first.meta.nextCursor);
    assert.notEqual(first.data.attendees[0].id, second.data.attendees[0].id);
    assert.ok(!JSON.stringify(first).includes('qrCodeUrl'));
    assert.equal((await guest.get(v1 + attendeePath)).status, 403);
    assert.equal((await host.get(v1 + '/admin/events/' + other.id + '/attendees')).status, 403);
    const report = await list('/admin/reports?page=1&limit=1');
    assert.equal(report.meta.page, 1);
    assert.equal(report.data.events.length, 1);
    assert.equal((await guest.get(v1 + '/admin/reports')).status, 403);
    assert.equal((await fetch(origin + v1 + '/user/alerts')).status, 401);
  });
  await t.test(
    'transactional replay covers registration, creation, and admission across concurrent calls',
    async (replayTest) => {
      const key = randomUUID(),
        createPath = '/admin/events';
      const payload = { ...input, zones: undefined, name: 'Replay ' + key };
      const made = await Promise.all([
        send(host, createPath, payload, key),
        send(host, createPath, payload, key),
      ]);
      assert.deepEqual(
        made.map((r) => r.status),
        [201, 201],
      );
      const [a, b] = await Promise.all(made.map((r) => r.json()));
      assert.equal(a.data.event.id, b.data.event.id);
      const id = a.data.event.id,
        path = '/events/' + id + '/book';
      const conflict = await send(host, createPath, { ...payload, name: 'Other request' }, key);
      assert.equal(conflict.status, 409);
      assert.equal((await conflict.json()).error.code, 'KEY_REUSED');
      assert.equal((await send(guest, path, {})).status, 400);
      const buyer = await signIn('attendee', accounts[0]);
      const passes = await Promise.all([send(buyer, path, {}, key), send(buyer, path, {}, key)]);
      assert.deepEqual(
        passes.map((r) => r.status),
        [201, 201],
      );
      assert.equal(passes.filter((r) => r.headers.has('Idempotency-Replayed')).length, 1);
      const [original, replay] = await Promise.all(passes.map((r) => r.json()));
      assert.deepEqual(original, replay);
      const zone = await db.eventZone.findFirstOrThrow({ where: { eventId: id } });
      assert.equal(zone.capacity, payload.totalCapacity);
      assert.equal(zone.name, 'General admission');
      assert.equal(await db.eventZone.count({ where: { eventId: id } }), 1);
      const entry = { eventId: id, zoneId: zone.id, ticketCode: original.data.registration.qrCodeUrl };
      const scans = await Promise.all([
        send(host, '/admin/check-in', entry, key),
        send(host, '/admin/check-in', entry, key),
      ]);
      assert.deepEqual(
        scans.map((r) => r.status),
        [200, 200],
      );
      assert.deepEqual(await scans[0].json(), await scans[1].json());
      assert.equal(await db.checkIn.count({ where: { eventId: id } }), 1);
      const attendance = async () => (await (await host.get(events + '/' + id + '/live')).json()).event;
      assert.equal((await attendance()).inside, 1);
      assert.equal((await send(host, '/admin/check-in', { ...entry, exit: true }, randomUUID())).status, 200);
      assert.equal((await attendance()).inside, 0);
      assert.equal((await attendance()).checkedIn, 1);
      assert.equal((await db.event.findUniqueOrThrow({ where: { id } })).currentAttendance, 1);
      assert.equal((await send(staff, path, {}, key)).status, 201);
      await replayTest.test(
        'expired passes leave the wallet and retain personal attendance after checkout',
        async () => {
          const tickets = '/api/v1/user/tickets';
          const history = async (actor) => await (await actor.get('/tickets/history')).text();
          assert.ok(!(await history(buyer)).includes(payload.name));
          await db.event.update({
            where: { id },
            data: { startTime: new Date(Date.now() - 7200000), endTime: new Date(Date.now() - 1) },
          });
          const archived = await (
            await buyer.get(tickets + '?print=' + original.data.registration.id)
          ).json();
          assert.ok(!JSON.stringify(archived.data).includes(payload.name));
          const attended = await history(buyer);
          assert.ok(attended.includes(payload.name) && attended.includes('Attended'));
          assert.ok(!attended.includes(entry.ticketCode));
          const missed = await history(staff);
          assert.ok(missed.includes(payload.name) && missed.includes('No check-in recorded'));
          assert.ok(!(await history(guest)).includes(payload.name));
          await db.event.update({
            where: { id },
            data: { status: 'COMPLETED', endTime: new Date(Date.now() + 3600000) },
          });
          assert.ok((await history(buyer)).includes(payload.name));
          assert.ok(!(await (await buyer.get(tickets)).text()).includes(payload.name));
          await db.event.update({ where: { id }, data: { status: 'CANCELLED' } });
          assert.ok(!(await history(buyer)).includes(payload.name));
        },
      );
    },
  );
  await t.test(
    'live window, event roles, stream invalidation, missed announcements and REST fallback',
    async () => {
      const url = v1 + '/events/' + eventId + '/updates?view=';
      const stream = { headers: { Accept: 'text/event-stream' }, signal: AbortSignal.timeout(12000) };
      const future = await create(host, { ...input, name: 'Future ' + randomUUID() });
      assert.equal(
        (await host.get(v1 + '/events/' + future.id + '/updates?view=operations', stream)).status,
        409,
      );
      assert.equal((await guest.get(url + 'operations', stream)).status, 403);
      assert.equal((await staff.get(url + 'staff')).status, 200);
      assert.equal((await host.get(url + 'operations')).status, 200);
      const response = await guest.get(url + 'attendee', stream);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /event-stream/);
      const reader = response.body.getReader();
      const read = async () => {
        const { value, done } = await reader.read();
        assert.equal(done, false);
        return new TextDecoder().decode(value);
      };
      try {
        assert.match(await read(), /event: change/);
        const key = randomUUID(),
          message = 'Room ' + key;
        const body = { eventId, message, type: 'INFO' };
        assert.equal((await send(host, '/admin/broadcast', body, key)).status, 200);
        assert.equal(
          (await send(host, '/admin/broadcast', body, key)).headers.get('Idempotency-Replayed'),
          'true',
        );
        const change = await read();
        assert.ok(change.includes('"alerts":true') && !change.includes(message));
      } finally {
        await reader.cancel();
      }
      const missed = 'Missed ' + randomUUID();
      await send(host, '/admin/broadcast', { eventId, type: 'INFO', message: missed }, randomUUID());
      const state = await (await guest.get(url + 'attendee')).json();
      assert.ok(state.data.active && state.data.latest.message.includes(missed));
      const page = await (await guest.get(v1 + '/user/alerts?limit=1')).json();
      assert.ok(page.meta.nextCursor);
      const older = await (
        await guest.get(v1 + '/user/alerts?limit=1&cursor=' + page.meta.nextCursor)
      ).json();
      assert.notEqual(older.data.dispatches[0].id, page.data.dispatches[0].id);
      const reconnected = await guest.get(url + 'attendee', stream);
      const live = reconnected.body.getReader();
      assert.equal((await live.read()).done, false);
      await db.event.update({ where: { id: eventId }, data: { status: 'CANCELLED' } });
      assert.equal((await live.read()).done, true);
      assert.equal((await guest.get(url + 'attendee', stream)).status, 403);
    },
  );
  await t.test('PostgreSQL token buckets cap concurrent writes across versions and refill', async () => {
    const path = '/events/' + eventId + '/book';
    const batch = await Promise.all(
      Array.from({ length: 9 }, (_, i) =>
        i % 2 ? admin.post('/api' + path) : send(admin, path, {}, randomUUID()),
      ),
    );
    const limited = batch.filter((r) => r.status === 429);
    assert.ok(limited.length >= 3);
    assert.ok(Number(limited[0].headers.get('Retry-After')) >= 1);
    assert.ok((await admin.get(v1 + '/user/alerts')).ok);
    await db.apiBucket.updateMany({ data: { touched: new Date(Date.now() - 3600000) } });
    assert.equal((await send(admin, path, {}, randomUUID())).status, 409);
  });
  await t.test('closed events do not accept reservations', async () => {
    await db.event.update({ where: { id: eventId }, data: { status: 'CANCELLED' } });
    assert.ok(!(await (await fetch(origin + '/')).text()).includes(eventId));
    assert.equal((await staff.post(book)).status, 409);
  });
});
