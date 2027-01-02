import assert from 'node:assert/strict';
import test from 'node:test';
import {
  actionList,
  attention,
  day,
  metrics,
  pct,
  stageAt,
  sortEvents,
  type Summary,
} from '../lib/dashboard/model';
const now = Date.UTC(2027, 0, 1);
function event(patch: Partial<Summary> = {}): Summary {
  return {
    id: 'music',
    name: 'Music',
    venue: 'Hall',
    organization: 'Club',
    organizationId: 'club',
    timeZone: 'Asia/Kolkata',
    start: now + day * 4,
    end: now + day * 5,
    closes: now + day * 4,
    stage: 'Upcoming',
    capacity: 100,
    confirmed: 23,
    held: 2,
    arrived: 0,
    inside: 0,
    pending: 0,
    waiting: 0,
    unassigned: 0,
    invited: 0,
    working: 0,
    reviewed: 0,
    scheduled: 0,
    online: false,
    category: 'MUSIC',
    bannerImageUrl: null,
    coverX: 50,
    coverY: 50,
    coverZoom: 100,
    coverShade: 0,
    ...patch,
  };
}
test('schedule boundaries and lifecycle overrides', () => {
  assert.equal(stageAt('UPCOMING', now, now + 1, now), 'Live');
  assert.equal(stageAt('ONGOING', now - 10, now, now), 'Completed');
  assert.equal(stageAt('DRAFT', 0, 1, now), 'Draft');
  assert.equal(stageAt('CANCELLED', now, now + 1, now), 'Cancelled');
});
test('urgency, proximity, recent work and links stay tied to the right event', () => {
  const next = event({ id: 'soon', start: now + day * 2, scheduled: 1 });
  const live = event({ stage: 'Live', id: 'live', start: now });
  const future = event({ pending: 4 });
  const list = [future, next, live];
  const tasks = attention(list, now);
  assert.deepEqual(
    tasks.map((t) => t.priority),
    ['Critical', 'High', 'Normal', 'Resolved'],
  );
  assert.equal(tasks[0].href, '/events/manage/live/staff');
  assert.equal(tasks[2].href, '/events/manage/music?tab=registration');
  assert.equal(
    attention(
      [
        event({ online: true, stage: 'Live' }),
        event({ stage: 'Completed', pending: 3 }),
        event({ pending: 2, closes: now }),
      ],
      now,
    ).length,
    0,
  );
  assert.equal(attention([event({ pending: 1, closes: now + day })], now)[0].priority, 'High');
  assert.equal(list.sort(sortEvents)[0], live);
  assert.equal(actionList(live, now)[0].href, '/events/manage/live/check-in');
  assert.equal(actionList(next, now)[0].href, '/events/manage/soon/staff');
  assert.equal(actionList(event({ stage: 'Draft' }), now)[0].href, '/organizer#draft-music');
});
test('metrics respect stage, unique arrivals, holds and denominators', () => {
  const past = event({ stage: 'Completed', arrived: 14, confirmed: 20 });
  assert.deepEqual(
    metrics([past, event()], now).map((m) => m.value),
    ['1', '23', '25%', '0'],
  );
  assert.deepEqual(
    metrics([past, event({ stage: 'Live', inside: 7, arrived: 9, working: 3 })], now).map((m) => m.value),
    ['1', '9', '7', '3'],
  );
  assert.equal(metrics([past], now)[3].value, '70%');
  assert.equal(pct(1, 1400), '<1%');
  assert.equal(pct(1399, 1400), '>99%');
  assert.equal(pct(0, 0), '—');
});
