import { formatInTimeZone } from 'date-fns-tz';
import { prisma } from './prisma';
import { categories } from './categories';

// Compare calendar days in the venue's zone, even when the visitor and server are elsewhere.
export async function upcomingEvents() {
  const now = new Date();
  const events = await prisma.event.findMany({
    where: { status: 'UPCOMING', endTime: { gt: now } },
    orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      startTime: true,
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
      totalCapacity: true,
    },
  });
  return events.map((e) => {
    const fmt = (pattern: string) => formatInTimeZone(e.startTime, e.timeZone, pattern);
    const localDate = fmt('yyyy-MM-dd');
    const today = formatInTimeZone(now, e.timeZone, 'yyyy-MM-dd');
    const days = (Date.parse(localDate) - Date.parse(today)) / 86400000;
    const weekday = Number(formatInTimeZone(now, e.timeZone, 'i'));
    const category = categories.find((c) => c.id === e.category);
    const remaining = e.totalCapacity - e.currentAttendance;
    // The existing event form collects a free-form venue address, not a separate city.
    const parts = e.venueAddress
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const location = parts.length === 2 && parts[1].toLowerCase() === 'india' ? parts[0] : e.venueName;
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
      weekend: weekday + days >= 6 && weekday + days <= 7,
      thisMonth: localDate.slice(0, 7) === today.slice(0, 7),
      availability: remaining <= 0 ? 'Full' : remaining <= e.totalCapacity * 0.1 ? 'Few seats left' : 'Open',
    };
  });
}
export type UpcomingEvent = Awaited<ReturnType<typeof upcomingEvents>>[number];
