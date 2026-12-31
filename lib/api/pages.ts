import { prisma } from '../prisma';
import { managedEvents, type Actor } from '../organizations/policy';
import { upcomingEvents } from '../upcomingEvents';

type Position = { time: Date; id: string };
export function cursorParams(req: Request) {
  const p = new URL(req.url).searchParams;
  const limit = Number(p.get('limit') ?? 24);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || p.has('page')) return null;
  let after: Position | undefined;
  if (p.has('cursor')) {
    const raw = p.get('cursor')!;
    if (!/^[\w-]{1,512}$/.test(raw)) return null;
    try {
      const [ms, id] = JSON.parse(Buffer.from(raw, 'base64url').toString());
      if (
        !Number.isSafeInteger(ms) ||
        !Number.isFinite(+new Date(ms)) ||
        typeof id !== 'string' ||
        !id ||
        id.length > 120
      )
        return null;
      after = { time: new Date(ms), id };
    } catch {
      return null;
    }
  }
  return { limit, after };
}

export function slicePage<T extends { id: string }>(rows: T[], limit: number, time: (item: T) => number) {
  const items = rows.slice(0, limit),
    last = items.at(-1);
  const nextCursor =
    last && rows.length > limit
      ? Buffer.from(JSON.stringify([time(last), last.id])).toString('base64url')
      : null;
  return { items, meta: { limit, nextCursor, hasMore: !!nextCursor } };
}

export async function discover(savedIds: string[], limit = 48, after?: Position) {
  const rows = await upcomingEvents(savedIds, { limit, after });
  return slicePage(rows, limit, (e) => e.start);
}
export async function reports(user: Actor, page: number, limit: number) {
  const where = managedEvents(user);
  const [total, events] = await prisma.$transaction(
    [
      prisma.event.count({ where }),
      prisma.event.findMany({
        where,
        select: {
          id: true,
          name: true,
          status: true,
          venueName: true,
          startTime: true,
          timeZone: true,
          endTime: true,
          totalCapacity: true,
          currentAttendance: true,
          organization: { select: { name: true } },
          _count: { select: { checkIns: true } },
        },
        orderBy: [{ date: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ],
    { isolationLevel: 'RepeatableRead' },
  );
  return { events, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
}
