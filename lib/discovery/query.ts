import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../prisma';
import { upcomingEvents } from '../upcomingEvents';
import {
  initial,
  point,
  distance,
  categoriesOfTime,
  dateMatch,
  type Point,
} from '../../components/events/model';
import { peersFor } from './refresh';
import { searchSql, terms } from './terms';

const id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[\w-]+$/);
const ids = z.array(id).max(500);
const list = z.array(z.string().max(300)).max(60);
const date = z.union([z.literal(''), z.iso.date()]);
export const discoveryQuery = z.strictObject({
  filters: z
    .strictObject({
      q: z
        .string()
        .max(160)
        .refine((q) => terms(q).length <= 20),
      category: list,
      city: list,
      time: list,
      access: list,
      open: z.boolean(),
      saved: z.boolean(),
      archive: z.boolean(),
      collection: z.string().max(48),
      ids,
      from: date,
      to: date,
      when: z.string().max(32),
      group: z.string().max(32),
      sort: z.string().max(32),
      view: z.string().max(12),
      radius: z.enum(['', '5', '10', '25', '50', '100']),
    })
    .partial()
    .default({}),
  cursor: z.string().max(512).nullish(),
  limit: z.number().int().min(1).max(100).default(24),
  point: z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]).optional(),
  interests: list.default([]),
  hidden: ids.default([]),
  guest: ids.default([]),
  views: ids.default([]),
  off: z.boolean().default(false),
  facetsOnly: z.boolean().default(false),
  shelves: z.boolean().default(false),
});
export class QueryError extends Error {}
type Query = z.infer<typeof discoveryQuery>;
type Row = {
  id: string;
  category: string;
  start: Date;
  end: Date;
  created: Date;
  localDate: string;
  today: string;
  hour: number;
  location: string;
  lat: number | null;
  lng: number | null;
  online: boolean;
  remaining: number;
  registered: number;
  trend: number;
  quality: number;
  intent: boolean;
};
const day = 86400000;
const weighted = (signals: [number, number | undefined][]) => {
  let sum = 0,
    denominator = 0;
  for (const [weight, value] of signals)
    if (value !== undefined) {
      sum += weight * value;
      denominator += weight;
    }
  return denominator ? sum / denominator : 0;
};
function bounds([lat, lng]: Point, km: number) {
  const angle = km / 6371;
  const dy = (angle * 180) / Math.PI;
  const dx =
    Math.abs(lat) + dy >= 90
      ? 180
      : (Math.asin(Math.sin(angle) / Math.cos((lat * Math.PI) / 180)) * 180) / Math.PI;
  return Prisma.sql`NOT e.online AND e.latitude BETWEEN ${lat - dy} AND ${lat + dy}
 AND (e.longitude BETWEEN ${lng - dx} AND ${lng + dx} OR abs(e.longitude-${lng}::float8)>=${360 - dx})`;
}
const cursorSchema = z.tuple([z.string(), z.number(), z.number(), id, z.number().int()]);
type Key = { value: number; start: number; id: string };
function compare(a: Key, b: Key) {
  return a.value - b.value || a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export async function discover(input: Query, userId?: string) {
  const f = { ...initial, ...input.filters };
  const pos = input.point;
  if (f.radius && !pos) throw new QueryError('Choose a location before using a radius.');
  const signature = createHash('sha256')
    .update(
      JSON.stringify([
        userId,
        {
          point: pos,
          interests: input.interests,
          views: input.views,
          guest: input.guest,
          hidden: input.hidden,
          off: input.off,
          filters: { ...f, view: '' },
        },
      ]),
    )
    .digest('hex')
    .slice(0, 20);
  let after: Key | undefined;
  let anchor = Date.now();
  if (input.cursor != null) {
    try {
      const [sig, value, start, id, stamp] = cursorSchema.parse(
        JSON.parse(Buffer.from(input.cursor, 'base64url').toString()),
      );
      if (sig !== signature || !Number.isFinite(+new Date(stamp))) throw Error();
      after = { value, start, id };
      anchor = stamp;
    } catch {
      throw new QueryError('Invalid event cursor.');
    }
  }
  const [saved, profile] = await Promise.all([
    userId
      ? prisma.savedEvent.findMany({
          where: { userId, event: { status: { not: 'DRAFT' } } },
          select: { eventId: true, collections: true, event: { select: { category: true } } },
        })
      : [],
    userId ? prisma.discoveryProfile.findUnique({ where: { userId }, select: { enabled: true } }) : null,
  ]);
  const off = input.off || profile?.enabled === false;
  const savedIds = userId
    ? saved.filter((x) => !f.collection || x.collections.includes(f.collection)).map((x) => x.eventId)
    : input.guest;
  const now = new Date();
  const archive = !!(userId && f.saved && f.archive);
  const active = Prisma.sql`e.status='UPCOMING' AND e.event_end_time>(${now}::timestamptz AT TIME ZONE 'UTC')`;
  const where: Prisma.Sql[] = [archive ? Prisma.sql`e.status<>'DRAFT' AND NOT (${active})` : active];
  if (f.saved || f.collection) where.push(Prisma.sql`e.event_id=ANY(${savedIds}::text[])`);
  if (f.ids.length) where.push(Prisma.sql`e.event_id=ANY(${f.ids}::text[])`);
  if (f.category.length) where.push(Prisma.sql`e.event_category=ANY(${f.category}::text[])`);
  if (f.open) where.push(Prisma.sql`e.current_attendance<e.total_capacity`);
  if (pos && f.radius) where.push(bounds(pos, Number(f.radius)));
  for (const x of f.access) {
    const other =
      x === 'Online participation'
        ? Prisma.sql`e.online`
        : x === 'Accessible seating'
          ? Prisma.sql`EXISTS(SELECT 1 FROM "EventZone" z WHERE z.event_id=e.event_id AND (z.is_accessible OR z.zone_type='ACCESSIBLE'))`
          : Prisma.sql`FALSE`;
    where.push(Prisma.sql`(${x}=ANY(e."accessFeatures") OR ${other}) AND NOT (${x}=ANY(e.unavailable))`);
  }
  const search = searchSql(f.q);
  where.push(search.predicate);
  const [rows, joined, peers, seen] = await Promise.all([
    prisma.$queryRaw<
      Row[]
    >`SELECT e.event_id AS id,e.event_category AS category,e.event_start_time AS start,e.event_end_time AS "end",e.created_at AS created,
  to_char((e.event_start_time AT TIME ZONE 'UTC') AT TIME ZONE e.time_zone,'YYYY-MM-DD') AS "localDate",
  to_char(${now}::timestamptz AT TIME ZONE e.time_zone,'YYYY-MM-DD') AS today,
  extract(hour FROM (e.event_start_time AT TIME ZONE 'UTC') AT TIME ZONE e.time_zone)::int AS hour,
  CASE WHEN e.online THEN 'Online' ELSE coalesce(nullif(e.city,''),CASE WHEN e.venue_address ~* '^[^,]+(, *india)?$' THEN btrim(split_part(e.venue_address,',',1)) END,e.venue_name) END AS location,
  e.latitude AS lat,e.longitude AS lng,e.online,e.total_capacity-e.current_attendance AS remaining,e.current_attendance AS registered,
  coalesce(r.trend,0) AS trend,${search.quality} AS quality,${search.intent} AS intent
  FROM "Event" e JOIN "OrganizerProfile" o ON o.id=e.organization_id LEFT JOIN "DiscoveryRank" r ON e.event_id=r."eventId"
  WHERE ${Prisma.join(where, ' AND ')}`,
    !off && userId
      ? prisma.registration.findMany({
          where: { userId, status: 'APPROVED', event: { status: { notIn: ['CANCELLED', 'DRAFT'] } } },
          select: {
            event: { select: { category: true, startTime: true, endTime: true } },
            checkIns: { take: 1, select: { id: true } },
          },
        })
      : [],
    !off && userId ? peersFor(prisma, userId) : ([] as string[]),
    !off && (input.views.length || (!userId && input.guest.length))
      ? prisma.event.findMany({
          where: { id: { in: [...input.views, ...(userId ? [] : input.guest)] }, status: 'UPCOMING' },
          select: { id: true, category: true },
        })
      : [],
  ]);
  const attended = new Set(joined.filter((r) => r.checkIns.length).map((r) => r.event.category));
  const likes = userId
    ? saved.map((s) => ({ id: s.eventId, category: s.event.category }))
    : seen.filter((e) => input.guest.includes(e.id));
  const maxTrend = rows.reduce((max, e) => Math.max(max, e.trend), 1);
  const maxPopular = rows.reduce((max, e) => Math.max(max, e.registered), 1);
  const cityIntent = rows.some((r) => r.intent);
  const ranked = rows
    .map((row) => {
      const days = (Date.parse(row.localDate) - Date.parse(row.today)) / day;
      const weekday = (new Date(row.today).getUTCDay() || 7) + days;
      const date = {
        ...row,
        days,
        weekend: weekday >= 6 && weekday <= 7,
        nextWeekend: weekday >= 13 && weekday <= 14,
        thisMonth: row.today.slice(0, 7) === row.localDate.slice(0, 7),
      };
      const km = distance(row, pos);
      const nearby = !pos ? undefined : Number.isFinite(km) ? 1 / (1 + km / 25) : 0;
      const liked = likes.some((e) => e.category === row.category && e.id !== row.id);
      const viewed = seen.some(
        (e) => input.views.includes(e.id) && e.category === row.category && e.id !== row.id,
      );
      const interest = input.interests.includes(row.category);
      const past = attended.has(row.category);
      const peer = peers.includes(row.id);
      const trend = row.trend / maxTrend;
      const reasons: string[] = [];
      if (interest) reasons.push('Matches an interest you chose.');
      if (past) reasons.push('You attended an event in this category.');
      if (liked) reasons.push('Similar to an event you saved.');
      if (viewed) reasons.push('Related to your recent views.');
      if (km <= 50) reasons.push('Near your selected location.');
      if (peer) reasons.push('Popular with people who share your interests.');
      if (trend > 0) reasons.push('Trending this week.');
      const eligible =
        !off &&
        !archive &&
        row.remaining > 0 &&
        !input.hidden.includes(row.id) &&
        !joined.some((r) => +r.event.startTime < +row.end && +r.event.endTime > +row.start);
      const score = eligible
        ? weighted([
            [
              30,
              input.interests.length || input.views.length ? (interest ? 1 : viewed ? 0.35 : 0) : undefined,
            ],
            [25, attended.size ? Number(past) : undefined],
            [15, likes.length ? Number(liked) : undefined],
            [15, nearby],
            [10, peers.length ? Number(peer) : undefined],
            [5, trend],
          ])
        : -1;
      const relevance = weighted([
        [50, row.quality],
        [15, cityIntent ? Number(!!row.intent) : nearby],
        [15, 1 / (1 + Math.max(0, +row.start - anchor) / (14 * day))],
        [10, !off && input.interests.length ? Number(interest) : undefined],
        [10, row.registered / maxPopular],
      ]);
      return {
        id: row.id,
        row,
        date,
        start: +row.start,
        km,
        score,
        reasons: eligible ? reasons : [],
        relevance,
        novel: !interest && !past && !liked,
      };
    })
    .filter(({ date, row, km }) => {
      const time =
        categoriesOfTime[row.hour < 6 ? 3 : row.hour < 12 ? 0 : row.hour < 17 ? 1 : row.hour < 21 ? 2 : 3];
      return (
        (!f.radius || km <= Number(f.radius)) &&
        (!f.time.length || f.time.includes(time)) &&
        (!f.from || row.localDate >= f.from) &&
        (!f.to || row.localDate <= f.to) &&
        dateMatch(date, f.when)
      );
    });
  type Match = (typeof ranked)[number];
  const groups: Record<string, (e: Match) => boolean> = {
    'Picked for you': (e) => e.score >= 0 && e.reasons.length > 0,
    'Trending now': (e) => e.row.trend > 0,
    'This weekend': (e) => e.date.weekend,
    'Near you': (e) => e.km <= 50,
    'Newly added': (e) => +e.row.created >= anchor - 30 * day,
  };
  const group = Object.hasOwn(groups, f.group) ? groups[f.group] : undefined;
  const candidates = group ? ranked.filter(group) : ranked;
  const cities = new Map<string, number>();
  for (const x of candidates) cities.set(x.row.location, (cities.get(x.row.location) || 0) + 1);
  const matches = f.city.length ? candidates.filter((x) => f.city.includes(x.row.location)) : candidates;
  const sorts = ['Earliest first', 'Latest first', 'Newly added', 'Most popular', 'Most seats left'];
  if (!off && !archive) sorts.push('Recommended');
  if (pos) sorts.push('Nearest');
  if (f.q) sorts.unshift('Relevance');
  if (matches.some((r) => r.row.trend > 0)) sorts.push('Trending');
  const defaultSort =
    f.group === 'Picked for you'
      ? 'Recommended'
      : f.group === 'Near you'
        ? 'Nearest'
        : f.group === 'Trending now'
          ? 'Trending'
          : f.group === 'Newly added'
            ? 'Newly added'
            : '';
  const sort = sorts.includes(f.sort) ? f.sort : sorts.includes(defaultSort) ? defaultSort : sorts[0];
  function value(m: Match, by: string) {
    switch (by) {
      case 'Recommended':
        return -m.score;
      case 'Trending':
        return -m.row.trend;
      case 'Relevance':
        return -m.relevance;
      case 'Latest first':
        return -m.start;
      case 'Newly added':
        return -Number(m.row.created);
      case 'Most popular':
        return -m.row.registered;
      case 'Most seats left':
        return -m.row.remaining;
      case 'Nearest':
        return Number.isFinite(m.km) ? m.km : 1e9;
      default:
        return m.start;
    }
  }
  const ordered = (list: Match[], by: string) =>
    list.map((m) => ({ ...m, value: value(m, by) })).sort(compare);
  const sorted = ordered(matches, sort);
  const slice = input.facetsOnly
    ? []
    : sorted.filter((m) => !after || compare(m, after) > 0).slice(0, input.limit + 1);
  const page = slice.slice(0, input.limit);
  const last = page.at(-1);
  const nextCursor =
    last && slice.length > input.limit
      ? Buffer.from(JSON.stringify([signature, last.value, last.start, last.id, anchor])).toString(
          'base64url',
        )
      : null;
  const shelves: { title: string; ids: string[] }[] = [];
  if (input.shelves && !after && !input.facetsOnly) {
    const used = new Set<string>();
    for (const [title, test] of Object.entries(groups)) {
      const by =
        (
          { 'Picked for you': 'Recommended', 'Trending now': 'Trending', 'Near you': 'Nearest' } as Record<
            string,
            string
          >
        )[title] || title;
      const options = ordered(
        matches.filter((x) => test(x) && !used.has(x.id)),
        by,
      );
      const batch = options.slice(0, 3);
      if (batch.length < 2) continue;
      if (by === 'Recommended' && batch.length === 3 && !batch.some((m) => m.novel)) {
        const extra = ordered(
          matches.filter((x) => x.score >= 0 && x.novel && !used.has(x.id)),
          'Trending',
        )[0];
        if (extra) {
          if (!extra.reasons.length) extra.reasons.push('Explore a different category.');
          batch[2] = extra;
        }
      }
      batch.forEach((x) => used.add(x.id));
      shelves.push({ title, ids: batch.map((x) => x.id) });
      if (shelves.length >= (matches.length < 12 ? 1 : matches.length < 24 ? 2 : 3)) break;
    }
  }
  const selected = [...new Set([...page.map((m) => m.id), ...shelves.flatMap((s) => s.ids)])];
  const details = selected.length
    ? await upcomingEvents(archive ? savedIds : [], { limit: selected.length, ids: selected })
    : [];
  const cards = new Map(details.filter((e) => archive === e.archived).map((e) => [e.id, e]));
  const cardsFor = (keys: string[]) => keys.flatMap((id) => cards.get(id) ?? []);
  const reasons = Object.fromEntries(
    matches.filter((x) => cards.has(x.id) && x.reasons.length).map((x) => [x.id, x.reasons]),
  );
  const dates: Record<string, number> = {};
  for (const m of matches) dates[m.row.localDate] = (dates[m.row.localDate] || 0) + 1;
  return {
    events: cardsFor(page.map((x) => x.id)),
    reasons,
    shelves: shelves.map((s) => ({ title: s.title, batch: cardsFor(s.ids) })),
    meta: {
      off,
      sort,
      sorts,
      total: matches.length,
      limit: input.limit,
      nextCursor,
      hasMore: !!nextCursor,
      cities: Object.fromEntries(cities),
      dates,
      hasMap: matches.some((m) => !!point(m.row)),
      hasFull: matches.some((m) => m.row.remaining <= 0),
      quick: ['Today', 'Tomorrow', 'This Weekend'].filter((d) => matches.some((m) => dateMatch(m.date, d))),
      selection: f.saved ? matches.slice(0, 500).map((x) => x.id) : [],
    },
  };
}
export type Discovery = Awaited<ReturnType<typeof discover>>;
