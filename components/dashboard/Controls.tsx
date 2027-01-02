'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { formatInTimeZone } from 'date-fns-tz';
import {
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  Clock3,
  Users,
  ChartNoAxesCombined,
  ScanLine,
  Radio,
  FilePenLine,
  UserCheck,
  Ticket,
  CheckCircle2,
  AlertTriangle,
  Info,
  AlertCircle,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  actionList,
  attention,
  count,
  metrics,
  pct,
  hub,
  eventLink,
  approaching,
  type Summary,
  type Task,
} from '@/lib/dashboard/model';
import { useLiveEvent } from '@/components/useLiveEvent';

export const dateAt = (time: number, e: Summary, pattern: string) =>
  formatInTimeZone(time, e.timeZone, pattern);
const icons = {
  calendar: CalendarDays,
  registration: Ticket,
  clock: Clock3,
  staff: UserCheck,
  people: Users,
  analytics: ChartNoAxesCombined,
  live: Radio,
  scan: ScanLine,
  draft: FilePenLine,
};
export function Refresh({
  id = '',
  live = false,
  now,
  events,
}: {
  id?: string;
  live?: boolean;
  now: number;
  events: Summary[];
}) {
  const router = useRouter();
  const revision = useLiveEvent(id, 'operations', !!id && live);
  useEffect(() => {
    if (!revision) return;
    const timer = setTimeout(() => router.refresh(), 350);
    return () => clearTimeout(timer);
  }, [revision, router]);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden && navigator.onLine) router.refresh();
    };
    const next = events.reduce(
      (ms, e) =>
        Math.min(
          ms,
          ...[e.start, e.end, e.closes, e.start - 172800000]
            .filter((time) => time > now)
            .map((time) => time - now + 500),
        ),
      live ? 30000 : 180000,
    );
    const timer = setInterval(refresh, Math.max(1500, next));
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router, events, live, now]);
  return null;
}
export function Metrics({
  events,
  now,
  individual = false,
}: {
  events: Summary[];
  now: number;
  individual?: boolean;
}) {
  const e = events[0];
  let list = metrics(events, now);
  if (individual) {
    const metric = (label: string, value: number | string, icon: string, hint: string) => ({
      label,
      value: typeof value === 'string' ? value : count(value),
      icon,
      hint,
    });
    list =
      e.stage === 'Live'
        ? [
            metric('Currently inside', e.inside, 'live', 'After recorded exits'),
            ...list.slice(1, 2),
            metric('Confirmed', e.confirmed, 'registration', 'Registrations'),
            list[3],
          ]
        : e.stage === 'Completed' || e.stage === 'Cancelled'
          ? [
              metric('Capacity', e.capacity, 'calendar', 'Total places'),
              metric('Confirmed', e.confirmed, 'registration', 'Active registrations'),
              metric('Attendance', e.arrived, 'scan', 'Unique arrivals'),
              metric('Attendance rate', pct(e.arrived, e.confirmed), 'analytics', 'Of confirmed places'),
            ]
          : [
              metric('Confirmed', e.confirmed, 'registration', 'Of ' + count(e.capacity) + ' places'),
              metric(
                'Capacity filled',
                pct(e.confirmed + e.held, e.capacity),
                'analytics',
                count(e.held) + ' temporary holds',
              ),
              metric('Pending review', e.pending, 'clock', 'Applications'),
              approaching(e, now)
                ? metric('Staff scheduled', e.working, 'staff', 'With assigned shifts')
                : metric('On waitlist', e.waiting, 'people', 'People waiting'),
            ];
  }
  return (
    <section aria-label={individual ? 'Event metrics' : 'Workspace metrics'} className="od-stats">
      {list.map(({ icon, label, value, hint }) => {
        const Icon = icons[icon as keyof typeof icons];
        return (
          <div key={label}>
            <span className="od-metricIcon">
              <Icon />
            </span>
            <div>
              <span>{label}</span>
              <b>{value}</b>
              <small>{hint}</small>
            </div>
          </div>
        );
      })}
    </section>
  );
}
function TaskRow({ task: t }: { task: Task }) {
  const Icon = { Critical: AlertCircle, High: AlertTriangle, Normal: Info, Resolved: CheckCircle2 }[
    t.priority
  ];
  return (
    <li data-level={t.priority}>
      <div>
        <small>
          <Icon />
          {t.priority}
        </small>
        <strong>{t.title}</strong>
        <span>
          {t.event.name}
          {t.deadline ? ' · ' + dateAt(t.deadline, t.event, 'd MMM, h:mm a') : ''}
        </span>
      </div>
      <Link href={t.href} aria-label={t.action + ' for ' + t.event.name}>
        {t.action}
        <ArrowUpRight />
      </Link>
    </li>
  );
}
export function Attention({ events, now }: { events: Summary[]; now: number }) {
  const [all, show] = useState(false);
  const tasks = attention(events, now);
  const pending = tasks.filter((t) => t.priority !== 'Resolved');
  const resolved = tasks.filter((t) => t.priority === 'Resolved');
  if (!pending.length) return null;
  return (
    <section className="od-box od-tasks">
      <div className="od-line">
        <h2>Needs attention</h2>
        <span className="od-count">{pending.length}</span>
      </div>
      <ul>
        {pending.slice(0, all ? undefined : 3).map((t) => (
          <TaskRow key={t.event.id + t.title} task={t} />
        ))}
      </ul>
      {pending.length > 3 && (
        <button className="od-text" aria-expanded={all} onClick={() => show(!all)}>
          {all ? 'Show fewer' : 'Show all ' + pending.length + ' tasks'} <ChevronDown />
        </button>
      )}
      {!!resolved.length && (
        <details>
          <summary>Resolved in the last 24 hours ({resolved.length})</summary>
          <ul>
            {resolved.map((t) => (
              <TaskRow key={t.event.id + t.title} task={t} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
export function Quick({
  event: e,
  now,
  individual = false,
}: {
  event: Summary;
  now: number;
  individual?: boolean;
}) {
  return (
    <section className="od-box od-quick">
      <h2>Quick actions</h2>
      {!individual && (
        <Link className="od-context" href={eventLink(e)}>
          <span>
            {e.stage === 'Live'
              ? 'Live now'
              : e.stage === 'Upcoming'
                ? 'Up next'
                : e.stage === 'Draft'
                  ? 'Planning'
                  : 'Recently ended'}
          </span>{' '}
          <b>{e.name}</b>
          <small>
            {dateAt(e.start, e, 'd MMM yyyy · h:mm a')} · {e.venue}
          </small>
        </Link>
      )}
      {actionList(e, now).map(({ label, href, icon }) => {
        const Icon = icons[icon as keyof typeof icons];
        return (
          <Link className="od-action" key={href} href={href}>
            <Icon />
            {label}
            <ChevronRight />
          </Link>
        );
      })}
    </section>
  );
}
export function Report({ event: e }: { event: Summary }) {
  const items = [
    ['Confirmed', e.confirmed],
    ['Temporary holds', e.held],
    ['On waitlist', e.waiting],
    ['Unique arrivals', e.arrived],
  ] as const;
  const max = Math.max(1, e.capacity, e.waiting, e.arrived);
  return (
    <section className="od-box od-report">
      <div className="od-line">
        <h2>{e.name}</h2>
        <Link className="od-text" href={hub(e) + '?tab=attendees'}>
          Attendees <ArrowRight />
        </Link>
      </div>
      <p>
        {dateAt(e.start, e, 'd MMM yyyy')} · {count(e.capacity)} places · {e.stage}
      </p>
      {items.map(([label, n]) => (
        <div key={label}>
          <span>{label}</span>
          <progress aria-label={label} max={max} value={n} />
          <b>{count(n)}</b>
        </div>
      ))}
      <small>
        {e.confirmed
          ? 'Attendance rate · ' + pct(e.arrived, e.confirmed) + ' of confirmed registrations'
          : 'Attendance rate unavailable until someone registers'}
      </small>
    </section>
  );
}
