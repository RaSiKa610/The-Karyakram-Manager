import type { PrismaClient } from '@prisma/client';

// Compare activity per hour in the last day with the previous six days.
// Half-life 24h. Require three interactions before capacity contributes.
export async function refreshTrends(db: PrismaClient) {
  await db.$executeRaw`
 WITH activity AS (
   SELECT "eventId",kind,sum(count) AS interactions,
    sum(count*exp(-0.69314718*extract(epoch FROM now()-hour)/86400)) AS decayed,
    sum(CASE WHEN hour>=now()-interval '24 hours' THEN count ELSE -count/6.0 END) AS velocity
   FROM "DiscoverySignal" WHERE hour>=now()-interval '7 days' GROUP BY "eventId",kind
 ), scored AS (
   SELECT "eventId",sum(interactions) AS n,
   sum((CASE kind WHEN 'registration' THEN 40 WHEN 'save' THEN 20 WHEN 'view' THEN 15 ELSE 10 END)
     *ln(1+decayed+greatest(velocity,0))) AS points
   FROM activity GROUP BY "eventId"
 )
 INSERT INTO "DiscoveryRank" ("eventId",trend)
 SELECT e.event_id,CASE WHEN s.n>=3 THEN s.points+15*least(1.0,e.current_attendance::float/greatest(1,e.total_capacity)) ELSE 0 END
 FROM "Event" e LEFT JOIN scored s ON e.event_id=s."eventId"
 WHERE e.status='UPCOMING' AND e.event_end_time>now() AT TIME ZONE 'UTC'
 ON CONFLICT ("eventId") DO UPDATE SET trend=excluded.trend`;
}

const hour = 3600000;
// Only return suggestions supported by a group, never individual neighbors.
export async function peersFor(db: PrismaClient, userId: string) {
  const cached = await db.discoveryProfile.findUnique({ where: { userId } });
  if (cached && !cached.enabled) return [];
  if (cached?.refreshed && +cached.refreshed > Date.now() - 6 * hour) return cached.peers;
  const started = new Date();
  const hasHistory =
    (await db.savedEvent.findFirst({ where: { userId }, select: { eventId: true } })) ||
    (await db.registration.findFirst({ where: { userId, status: 'APPROVED' }, select: { eventId: true } }));
  if (!hasHistory) {
    if (cached)
      await db.discoveryProfile.updateMany({
        where: { userId, enabled: true },
        data: { peers: [], refreshed: started },
      });
    return [];
  }
  const rows = await db.$queryRaw<{ id: string }[]>`
 WITH likes AS (
  SELECT s."userId" u,s."eventId" e FROM "SavedEvent" s
  UNION SELECT user_id,event_id FROM "Registration" WHERE status='APPROVED'
 ), eligible AS (
  SELECT l.u,l.e FROM likes l JOIN "Event" e ON e.event_id=l.e AND e.status NOT IN ('DRAFT','CANCELLED')
  LEFT JOIN "DiscoveryProfile" p ON p."userId"=l.u WHERE coalesce(p.enabled,true)
 ), neighbors AS (
  SELECT other.u,count(*) shared FROM eligible mine JOIN eligible other ON mine.e=other.e
  WHERE mine.u=${userId} AND other.u<>${userId} GROUP BY other.u
  ORDER BY shared DESC,other.u LIMIT 100
 )
 SELECT x.e id FROM neighbors n JOIN eligible x ON x.u=n.u JOIN "Event" e ON e.event_id=x.e
 WHERE e.status='UPCOMING' AND e.event_end_time>now() AT TIME ZONE 'UTC'
 AND NOT EXISTS(SELECT FROM eligible mine WHERE mine.u=${userId} AND mine.e=x.e)
 GROUP BY x.e HAVING count(*)>=3 ORDER BY sum(n.shared) DESC,x.e LIMIT 50`;
  const peers = rows.map((r) => r.id);
  await db.discoveryProfile.upsert({ where: { userId }, create: { userId }, update: {} });
  const saved = await db.discoveryProfile.updateMany({
    where: { userId, enabled: true },
    data: { peers, refreshed: started },
  });
  return saved.count ? peers : [];
}

export async function similar(db: PrismaClient, id: string) {
  const source = await db.event.findFirst({
    where: { id, status: { notIn: ['CANCELLED', 'DRAFT'] } },
    select: { updatedAt: true, discovery: true },
  });
  if (!source) return [];
  const rank = source.discovery;
  let ids = rank?.related ?? [];
  if (!rank?.relatedAt || +rank.relatedAt < Math.max(Date.now() - 12 * hour, +source.updatedAt)) {
    const related = await db.$queryRaw<{ id: string }[]>`
    SELECT b.event_id AS id FROM "Event" a JOIN "Event" b ON a.event_id<>b.event_id
    WHERE a.event_id=${id} AND b.status='UPCOMING' AND b.event_end_time>now() AT TIME ZONE 'UTC'
    AND (b.event_category=a.event_category OR b.organization_id=a.organization_id OR b.city=a.city)
    ORDER BY (4*(b.event_category=a.event_category)::int+2*(b.organization_id=a.organization_id)::int+
      coalesce((b.city=a.city)::int,0)+similarity(b.event_name,a.event_name)) DESC,b.event_start_time,b.event_id LIMIT 8`;
    ids = related.map((r) => r.id);
    const data = { related: ids, relatedAt: new Date() };
    await db.discoveryRank.upsert({ where: { eventId: id }, create: { eventId: id, ...data }, update: data });
  }
  const events = await db.event.findMany({
    where: { id: { in: ids }, status: 'UPCOMING', endTime: { gt: new Date() } },
    select: {
      id: true,
      name: true,
      venueName: true,
      startTime: true,
      timeZone: true,
      bannerImageUrl: true,
      category: true,
      coverX: true,
      coverY: true,
      coverZoom: true,
      coverShade: true,
    },
  });
  return events.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).slice(0, 3);
}

export async function refreshDiscovery(db: PrismaClient) {
  await refreshTrends(db);
  await db.discoveryDedup.deleteMany({ where: { expires: { lte: new Date() } } });
  await db.$executeRaw`DELETE FROM "DiscoverySignal" WHERE hour<now()-interval '12 months'`;
  const profiles = await db.discoveryProfile.findMany({
    where: {
      enabled: true,
      OR: [{ refreshed: null }, { refreshed: { lte: new Date(Date.now() - 6 * hour) } }],
    },
    orderBy: { refreshed: 'asc' },
    take: 100,
    select: { userId: true },
  });
  for (const p of profiles) await peersFor(db, p.userId);
  const stale = await db.discoveryRank.findMany({
    where: {
      relatedAt: { lte: new Date(Date.now() - 12 * hour) },
      event: { status: 'UPCOMING', endTime: { gt: new Date() } },
    },
    orderBy: { relatedAt: 'asc' },
    take: 100,
    select: { eventId: true },
  });
  for (const r of stale) await similar(db, r.eventId);
}
