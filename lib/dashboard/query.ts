import { prisma } from '../prisma';
import { managedEvents, workspaceScope, type Actor } from '../organizations/policy';
import { day, sortEvents, stageAt, type Summary } from './model';

export async function dashboardData(user: Actor, org?: string, id?: string) {
  const now = new Date();
  const since = new Date(+now - day);
  // Draft access is separate, including for platform administrators.
  const scope = id
    ? { id, ...managedEvents(user) }
    : { OR: [managedEvents(user), { status: 'DRAFT', organization: workspaceScope(user.id, 'manage') }] };
  const where = { ...scope, ...(org ? { organizationId: org } : {}) };
  const events = await prisma.event.findMany({
    where,
    select: {
      id: true,
      name: true,
      venueName: true,
      online: true,
      organization: { select: { name: true } },
      organizationId: true,
      timeZone: true,
      status: true,
      startTime: true,
      endTime: true,
      bookingRules: true,
      totalCapacity: true,
      coverX: true,
      coverY: true,
      coverZoom: true,
      coverShade: true,
      bannerImageUrl: true,
      category: true,
      _count: {
        select: {
          registrations: { where: { status: 'APPROVED' } },
          staffAssignments: { where: { status: 'ACCEPTED', duties: { none: {} } } },
        },
      },
    },
  });
  if (!events.length) return { now: +now, events: [] as Summary[] };
  const eventId = { in: events.map((e) => e.id) };
  const current = { OR: [{ expires: null }, { expires: { gt: now } }] };
  const queries = [
    prisma.registration.groupBy({
      by: ['eventId'],
      where: { eventId, checkIns: { some: {} } },
      _count: true,
    }),
    prisma.registration.groupBy({
      by: ['eventId', 'status'],
      where: {
        eventId,
        ...current,
        AND: [
          {
            OR: [
              { status: { in: ['HELD', 'WAITLISTED'] } },
              {
                status: 'PENDING',
                OR: [{ leader: null }, { leader: { equals: prisma.registration.fields.userId } }],
              },
            ],
          },
        ],
      },
      _count: true,
    }),
    prisma.staffAssignment.groupBy({ by: ['eventId'], where: { eventId, status: 'PENDING' }, _count: true }),
    prisma.staffAssignment.findMany({
      where: {
        eventId,
        status: 'ACCEPTED',
        duties: { some: { OR: [{ endTime: { gt: now } }, { createdAt: { gte: since } }] } },
      },
      select: { eventId: true, duties: { select: { startTime: true, endTime: true, createdAt: true } } },
    }),
    prisma.registration.groupBy({
      by: ['eventId'],
      where: { eventId, visits: { some: { exited: null, activity: '' } } },
      _count: true,
    }),
    prisma.bookingHistory.groupBy({
      by: ['eventId'],
      where: {
        eventId,
        at: { gte: since },
        domain: 'registration',
        before: 'PENDING',
        after: { in: ['APPROVED', 'REJECTED', 'HELD', 'WAITLISTED'] },
      },
      _count: true,
    }),
  ] as const;
  const [arrivals, counts, invites, shifts, inside, recent] = await prisma.$transaction([...queries]);
  const tally = new Map(counts.map((c) => [c.eventId + ':' + c.status, c._count]));
  const index = (groups: { eventId: string; _count: number }[]) =>
    new Map(groups.map((g) => [g.eventId, g._count]));
  const arrived = index(arrivals),
    invited = index(invites),
    present = index(inside),
    reviewed = index(recent);
  const teams = new Map<string, typeof shifts>();
  for (const s of shifts) {
    if (!teams.has(s.eventId)) teams.set(s.eventId, []);
    teams.get(s.eventId)!.push(s);
  }
  return {
    now: +now,
    events: events
      .map(
        ({
          _count,
          organization,
          venueName,
          startTime,
          endTime,
          status,
          totalCapacity,
          bookingRules,
          ...e
        }): Summary => {
          const stage = stageAt(status, +startTime, +endTime, +now);
          const staff = teams.get(e.id) ?? [];
          const close = (bookingRules as { closes?: string } | null)?.closes;
          return {
            ...e,
            venue: e.online ? 'Online' : venueName,
            organization: organization.name,
            start: +startTime,
            end: +endTime,
            stage,
            closes: close ? Date.parse(close) : +endTime,
            capacity: totalCapacity,
            confirmed: _count.registrations,
            held: tally.get(e.id + ':HELD') ?? 0,
            pending: tally.get(e.id + ':PENDING') ?? 0,
            waiting: tally.get(e.id + ':WAITLISTED') ?? 0,
            arrived: arrived.get(e.id) ?? 0,
            inside: present.get(e.id) ?? 0,
            unassigned: _count.staffAssignments,
            invited: invited.get(e.id) ?? 0,
            working: staff.filter((s) =>
              s.duties.some((d) => d.endTime > now && (stage !== 'Live' || d.startTime <= now)),
            ).length,
            reviewed: reviewed.get(e.id) ?? 0,
            scheduled: staff.filter((s) => s.duties.some((d) => d.createdAt >= since)).length,
          };
        },
      )
      .sort(sortEvents),
  };
}
