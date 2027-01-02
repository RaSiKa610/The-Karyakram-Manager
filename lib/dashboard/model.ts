import type { Cover } from '../covers';

export type Stage = 'Live' | 'Upcoming' | 'Completed' | 'Draft' | 'Cancelled';
export type Summary = Cover & {
  id: string;
  name: string;
  venue: string;
  organization: string;
  organizationId: string;
  timeZone: string;
  start: number;
  end: number;
  closes: number;
  stage: Stage;
  capacity: number;
  confirmed: number;
  held: number;
  arrived: number;
  inside: number;
  pending: number;
  waiting: number;
  unassigned: number;
  invited: number;
  working: number;
  reviewed: number;
  scheduled: number;
  online: boolean;
};
export const day = 86400000;
export function stageAt(status: string, start: number, end: number, now: number): Stage {
  if (status === 'DRAFT') return 'Draft';
  if (status === 'CANCELLED') return 'Cancelled';
  if (status === 'COMPLETED' || end <= now) return 'Completed';
  return start <= now ? 'Live' : 'Upcoming';
}
export function sortEvents(a: Summary, b: Summary) {
  const order = { Live: 0, Upcoming: 1, Draft: 2, Completed: 3, Cancelled: 4 };
  return (
    order[a.stage] - order[b.stage] ||
    (order[a.stage] > 2 ? b.end - a.end : a.start - b.start) ||
    a.id.localeCompare(b.id)
  );
}
export const hub = (e: Summary) => '/events/manage/' + encodeURIComponent(e.id);
export const draftLink = (e: Summary) => '/organizer#draft-' + encodeURIComponent(e.id);
export const eventLink = (e: Summary) => (e.stage === 'Draft' ? draftLink(e) : hub(e));
export const count = (n: number) => n.toLocaleString('en-IN');
export const pct = (n: number, d: number) =>
  !d
    ? '—'
    : n > 0 && n * 100 < d
      ? '<1%'
      : n < d && n * 100 > d * 99
        ? '>99%'
        : Math.round((n * 100) / d) + '%';
export const approaching = (e: Summary, now: number) => e.stage === 'Upcoming' && e.start - now <= 2 * day;
export const actionList = (e: Summary, now: number) => {
  const base = hub(e);
  const staff = { label: 'Manage staff', href: base + '/staff', icon: 'staff' };
  const check = { label: 'Open check-in', href: base + '/check-in', icon: 'scan' };
  const review = {
    label: e.pending ? 'Review applications' : 'Registration settings',
    href: base + '?tab=registration',
    icon: 'registration',
  };
  const roster = { label: 'View attendees', href: base + '?tab=attendees', icon: 'people' };
  const report = { label: 'View analytics', href: base + '?tab=analytics', icon: 'analytics' };
  const attendance = { label: 'Live attendance', href: '/events/' + e.id + '/map', icon: 'live' };
  if (e.stage === 'Draft') return [{ label: 'Review draft', href: draftLink(e), icon: 'draft' }];
  if (e.stage === 'Cancelled') return [report];
  if (e.stage === 'Completed') return [report, roster];
  if (e.stage === 'Live') return [check, attendance, e.pending ? review : staff];
  if (approaching(e, now)) return [staff, e.pending ? review : roster, check];
  return [review, staff, roster];
};
type Priority = 'Critical' | 'High' | 'Normal' | 'Resolved';
export type Task = {
  event: Summary;
  title: string;
  action: string;
  href: string;
  priority: Priority;
  deadline: number;
};
const rank = { Critical: 0, High: 1, Normal: 2, Resolved: 3 };
export function attention(events: Summary[], now: number) {
  const tasks: Task[] = [];
  for (const e of events) {
    const base = hub(e);
    const add = (title: string, action: string, href: string, priority: Priority, deadline: number) => {
      tasks.push({ event: e, title, action, href, priority, deadline });
    };
    const live = e.stage === 'Live',
      soon = approaching(e, now);
    if (e.stage === 'Draft') {
      add(
        e.start <= now ? 'Review draft dates' : 'Draft awaiting publication',
        'Review draft',
        draftLink(e),
        e.start - now <= 2 * day ? 'High' : 'Normal',
        e.start,
      );
      continue;
    }
    if (!live && e.stage !== 'Upcoming') continue;
    if (e.pending && e.closes > now)
      add(
        count(e.pending) + (e.pending === 1 ? ' application' : ' applications') + ' pending',
        'Review',
        base + '?tab=registration',
        live ? 'Critical' : e.closes - now <= day || soon ? 'High' : 'Normal',
        e.closes,
      );
    if (live && !e.online && !e.working)
      add('No active staff shifts', 'Check shifts', base + '/staff', 'Critical', e.end);
    else if (e.unassigned)
      add(
        count(e.unassigned) +
          (e.unassigned === 1 ? ' staff member needs a shift' : ' staff members need shifts'),
        'Assign shifts',
        base + '/staff',
        soon || live ? 'High' : 'Normal',
        live ? e.end : e.start,
      );
    else if (soon && !e.online && !e.working)
      add('No shifts scheduled', 'Plan shifts', base + '/staff', 'High', e.start);
    else if (e.invited)
      add(
        count(e.invited) + (e.invited === 1 ? ' invitation pending' : ' invitations pending'),
        'View staff',
        base + '/staff',
        live || soon ? 'High' : 'Normal',
        live ? e.end : e.start,
      );
    if (e.reviewed) add('Applications reviewed', 'View attendees', base + '?tab=attendees', 'Resolved', 0);
    if (e.scheduled) add('Shifts assigned', 'View staff', base + '/staff', 'Resolved', 0);
  }
  return tasks.sort(
    (a, b) =>
      rank[a.priority] - rank[b.priority] ||
      a.deadline - b.deadline ||
      a.event.start - b.event.start ||
      a.event.id.localeCompare(b.event.id),
  );
}
export function metrics(events: Summary[], now: number) {
  const live = events.filter((e) => e.stage === 'Live');
  const upcoming = events.filter((e) => e.stage === 'Upcoming');
  const future = events.filter((e) => e.stage === 'Live' || e.stage === 'Upcoming');
  const completed = events.filter((e) => e.stage === 'Completed');
  const drafts = events.filter((e) => e.stage === 'Draft');
  const sum = (rows: Summary[], fn: (e: Summary) => number) => rows.reduce((total, e) => total + fn(e), 0);
  const confirmed = (rows: Summary[]) => sum(rows, (e) => e.confirmed);
  const arrived = (rows: Summary[]) => sum(rows, (e) => e.arrived);
  const item = (label: string, value: number | string, icon: string, hint: string) => ({
    label,
    value: typeof value === 'string' ? value : count(value),
    icon,
    hint,
  });
  if (live.length)
    return [
      item('Live events', live.length, 'live', 'In progress now'),
      item('Checked in', arrived(live), 'scan', 'Unique live arrivals'),
      item(
        'Inside now',
        sum(live, (e) => e.inside),
        'people',
        'Across live events',
      ),
      item(
        'Staff on duty',
        sum(live, (e) => e.working),
        'staff',
        'Active shifts',
      ),
    ];
  if (!future.length && drafts.length)
    return [
      item('Private drafts', drafts.length, 'draft', 'Awaiting publication'),
      item(
        'Planned capacity',
        sum(drafts, (e) => e.capacity),
        'people',
        'Across drafts',
      ),
      item(
        'Starting soon',
        drafts.filter((e) => e.start > now && e.start - now <= 2 * day).length,
        'clock',
        'Within 48 hours',
      ),
    ];
  if (!future.length && completed.length)
    return [
      item('Completed', completed.length, 'calendar', 'Past events'),
      item('Registrations', confirmed(completed), 'registration', 'Confirmed places'),
      item('Checked in', arrived(completed), 'scan', 'Unique arrivals'),
      item(
        'Attendance rate',
        pct(arrived(completed), confirmed(completed)),
        'analytics',
        'Of confirmed places',
      ),
    ];
  const soon = upcoming.filter((e) => approaching(e, now));
  return [
    item(
      'Upcoming events',
      upcoming.length,
      'calendar',
      soon.length ? soon.length + ' within 48 hours' : 'Scheduled events',
    ),
    item('Registrations', confirmed(upcoming), 'registration', 'Upcoming events'),
    item(
      'Capacity filled',
      pct(
        sum(upcoming, (e) => e.confirmed + e.held),
        sum(upcoming, (e) => e.capacity),
      ),
      'analytics',
      'Upcoming incl. holds',
    ),
    soon.length
      ? item(
          'Staff scheduled',
          sum(soon, (e) => e.working),
          'staff',
          'Events within 48 hours',
        )
      : item(
          'Pending approvals',
          sum(upcoming, (e) => e.pending),
          'clock',
          'Open applications',
        ),
  ];
}
