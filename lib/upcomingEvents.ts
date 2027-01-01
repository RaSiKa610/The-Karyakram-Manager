import { formatInTimeZone } from 'date-fns-tz';
import { prisma } from './prisma';
import { categories } from './categories';

export async function accountLibrary(userId?: string) {
  if (!userId) return { saved: [], history: [] };
  const [saved, registrations] = await Promise.all([
    prisma.savedEvent.findMany({
      where: { userId, event: { status: { not: 'DRAFT' } } },
      select: { eventId: true, collections: true, remind: true, startAtSave: true },
    }),
    prisma.registration.findMany({
      where: { userId, status: 'APPROVED' },
      select: {
        eventId: true,
        event: { select: { category: true } },
        checkIns: { select: { id: true }, take: 1 },
      },
    }),
  ]);
  return {
    saved: saved.map((s) => ({
      id: s.eventId,
      collections: s.collections,
      remind: s.remind,
      start: +s.startAtSave,
    })),
    history: registrations.map((r) => ({
      id: r.eventId,
      category: r.event.category,
      attended: !!r.checkIns.length,
    })),
  };
}
export type Library = Awaited<ReturnType<typeof accountLibrary>>;

// Only a signed-in viewer's own bookmarks may bring archived events into discovery.
export async function upcomingEvents(
  savedIds: string[] = [],
  paging?: { ids?: string[]; limit: number; after?: { time: Date; id: string } },
) {
  const after = paging?.after;
  const now = new Date();
  const events = await prisma.event.findMany({
    ...(paging ? { take: paging.limit + 1 } : {}),
    where: {
      ...(paging?.ids ? { id: { in: paging.ids } } : {}),
      ...(after
        ? {
            AND: [
              { OR: [{ startTime: { gt: after.time } }, { startTime: after.time, id: { gt: after.id } }] },
            ],
          }
        : {}),
      OR: [
        { status: 'UPCOMING', endTime: { gt: now } },
        { id: { in: savedIds }, status: { not: 'DRAFT' } },
      ],
    },
    orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      startTime: true,
      endTime: true,
      status: true,
      createdAt: true,
      category: true,
      bannerImageUrl: true,
      coverX: true,
      coverY: true,
      coverZoom: true,
      coverShade: true,
      venueAddress: true,
      venueName: true,
      timeZone: true,
      currentAttendance: true,
      _count: {
        select: {
          registrations: {
            where: { status: 'APPROVED', registrationDate: { gte: new Date(+now - 7 * 86400000) } },
          },
        },
      },
      totalCapacity: true,
      city: true,
      latitude: true,
      longitude: true,
      online: true,
      accessFeatures: true,
      unavailable: true,
      description: true,
      organization: { select: { name: true, status: true } },
      zones: {
        where: { OR: [{ isAccessible: true }, { type: 'ACCESSIBLE' }] },
        select: { id: true },
        take: 1,
      },
    },
  });
  return events.map((e) => {
    const fmt = (pattern: string) => formatInTimeZone(e.startTime, e.timeZone, pattern);
    const localDate = fmt('yyyy-MM-dd'),
      today = formatInTimeZone(now, e.timeZone, 'yyyy-MM-dd');
    const days = (Date.parse(localDate) - Date.parse(today)) / 86400000;
    const weekday = Number(formatInTimeZone(now, e.timeZone, 'i'));
    const category = categories.find((c) => c.id === e.category);
    const remaining = e.totalCapacity - e.currentAttendance;
    const parts = e.venueAddress
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const city =
      e.city ||
      ((parts.length === 2 && parts[1].toLowerCase() === 'india') || parts.length === 1
        ? parts[0]
        : undefined);
    const location = e.online ? 'Online' : city || e.venueName;
    const profile = e.organization;
    const access = new Set(e.accessFeatures);
    if (e.zones.length && !e.unavailable.includes('Accessible seating')) access.add('Accessible seating');
    if (e.online) access.add('Online participation');
    const archived = e.status !== 'UPCOMING' || e.endTime <= now;
    return {
      id: e.id,
      name: e.name,
      venue: e.venueName,
      location,
      category: e.category,
      label: category?.name ?? e.category,
      bannerImageUrl: e.bannerImageUrl,
      coverX: e.coverX,
      coverY: e.coverY,
      coverZoom: e.coverZoom,
      coverShade: e.coverShade,
      day: fmt('dd'),
      month: fmt('MMM'),
      time: fmt('h:mm a'),
      localDate,
      days,
      today,
      hour: +fmt('H'),
      weekend: weekday + days >= 6 && weekday + days <= 7,
      nextWeekend: weekday + days >= 13 && weekday + days <= 14,
      thisMonth: localDate.slice(0, 7) === today.slice(0, 7),
      dateLabel: fmt('EEE, d MMM'),
      timezone: e.timeZone,
      start: +e.startTime,
      end: +e.endTime,
      created: +e.createdAt,
      remaining,
      registrations: e.currentAttendance,
      recentRegistrations: e._count.registrations,
      archived,
      access: [...access],
      unavailable: e.unavailable,
      online: e.online,
      lat: e.latitude,
      lng: e.longitude,
      host: profile?.status === 'ACTIVE' ? profile.name : '',
      description: e.description || '',
      availability:
        e.status === 'CANCELLED'
          ? 'Cancelled'
          : archived
            ? 'Closed'
            : remaining <= 0
              ? 'Full'
              : remaining <= e.totalCapacity * 0.1
                ? 'Few seats left'
                : 'Open',
    };
  });
}
export type UpcomingEvent = Awaited<ReturnType<typeof upcomingEvents>>[number];
