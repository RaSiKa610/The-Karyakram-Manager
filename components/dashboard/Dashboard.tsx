'use client';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import {
  Plus,
  ChevronDown,
  Building2,
  Search,
  LayoutGrid,
  Rows3,
  ArrowRight,
  ChevronRight,
  MapPin,
  CalendarDays,
  ArrowUpRight,
  Flower2,
} from 'lucide-react';
import CoverArt from '@/components/covers/CoverArt';
import { count, eventLink, type Summary } from '@/lib/dashboard/model';
import { Attention, Quick, Metrics, dateAt, Refresh, Report } from './Controls';
import { usePreference } from './Shell';
type Props = {
  view: 'dashboard' | 'events' | 'analytics';
  org?: string;
  initialPage?: number;
  spaces: { id: string; name: string }[];
  events: Summary[];
  user: string;
  now: number;
  firstName: string;
};
export function Status({ event: e }: { event: Summary }) {
  return (
    <span className="od-badge" data-stage={e.stage}>
      {e.stage}
    </span>
  );
}
function Progress({ event: e }: { event: Summary }) {
  return e.stage === 'Draft' || e.stage === 'Cancelled' ? (
    <small>{count(e.capacity)} places</small>
  ) : (
    <div className="od-progress">
      <div>
        <b>{count(e.confirmed)}</b> / {count(e.capacity)}
      </div>
      <progress aria-label={e.name + ' confirmed registrations'} value={e.confirmed} max={e.capacity} />
    </div>
  );
}
function EventList({ events, mode }: { events: Summary[]; mode: string }) {
  return (
    <div className={'od-list ' + mode}>
      <div className="od-labels" aria-hidden="true">
        <span>Event</span>
        <span>Date</span>
        <span>Registrations</span>
        <span>Status</span>
        <span />
      </div>
      {events.map((e) => (
        <Link prefetch={false} href={eventLink(e)} key={e.id} className="od-event">
          <div className="od-cover">
            <CoverArt event={e} thumbnail={mode === 'table'} fill />
          </div>
          <div className="od-eventTitle">
            <strong>{e.name}</strong>
            <small>
              <MapPin />
              {e.venue}
            </small>
          </div>
          <div className="od-date">
            <CalendarDays />
            {dateAt(e.start, e, 'd MMM yyyy')}
            <small>{dateAt(e.start, e, 'h:mm a')}</small>
          </div>
          <div className="od-total">
            <small>Registrations</small>
            <Progress event={e} />
          </div>
          <Status event={e} />
          <ChevronRight className="od-go" />
        </Link>
      ))}
    </div>
  );
}
export default function Dashboard({ view, org, spaces, user, events, now, firstName, initialPage }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [filter, choose] = useState('All');
  const [query, search] = useState('');
  const [page, jump] = useState(initialPage ?? 1);
  const [preference, persist] = usePreference('km.events.view.' + user);
  const dashboard = view === 'dashboard',
    analytics = view === 'analytics';
  const visible = analytics ? events.filter((e) => e.stage !== 'Draft') : events;
  const mode =
    preference === 'cards' || preference === 'table' ? preference : visible.length > 6 ? 'table' : 'cards';
  const size = dashboard ? 6 : analytics ? 8 : 12;
  const matches =
    visible.length < 2
      ? visible
      : visible.filter(
          (e) =>
            (filter === 'All' || e.stage === filter) &&
            [e.name, e.venue, e.organization].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
        );
  const pages = Math.max(1, Math.ceil(matches.length / size));
  const current = Math.min(Math.max(1, Math.trunc(page)), pages);
  const rows = matches.slice((current - 1) * size, current * size);
  const target = visible.find((e) => e.stage !== 'Cancelled');
  const live = target?.stage === 'Live';
  const scope = org ? '?org=' + encodeURIComponent(org) : '';
  const create = '/events/new' + scope;
  const selected = spaces.find((s) => s.id === org);
  const workspace =
    selected?.name ||
    (spaces.length === 1 && events.every((e) => e.organizationId === spaces[0].id)
      ? spaces[0].name
      : 'All workspaces');
  const showChooser =
    spaces.length > 1 || !!org || spaces.some((s) => events.some((e) => e.organizationId !== s.id));
  const scopeName = spaces.length === 0 && !events.length ? 'Workspace' : workspace;
  const shortDate = formatInTimeZone(new Date(now), target?.timeZone || 'Asia/Kolkata', 'EEEE, d MMMM yyyy');
  return (
    <div className="od-page">
      <Refresh now={now} events={events} live={live} />
      <div className="od-line od-heading">
        <div className="od-workspace">
          <Building2 />
          {showChooser ? (
            <label>
              <select
                aria-label="Choose workspace"
                value={org ?? ''}
                onChange={(e) =>
                  router.push(path + (e.target.value ? '?org=' + encodeURIComponent(e.target.value) : ''))
                }
              >
                <option value="">All workspaces</option>
                {spaces.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
          ) : (
            <b>{scopeName}</b>
          )}
        </div>
        <span className="od-today">
          <CalendarDays />
          {shortDate}
        </span>
      </div>
      <section className={dashboard ? 'od-hero' : 'od-line od-title'}>
        <div>
          {dashboard && (
            <div className="od-kicker">
              <span />
              Organizer dashboard
            </div>
          )}
          <h1>
            {dashboard
              ? 'Welcome back' + (firstName ? ', ' + firstName : '')
              : analytics
                ? 'Analytics'
                : 'My events'}
          </h1>
          {dashboard && (
            <p>
              {live
                ? 'Your live events are first. Follow arrivals and manage your team.'
                : !events.length
                  ? 'Create your first event to start welcoming guests.'
                  : target?.stage === 'Draft'
                    ? 'Review your drafts and get ready to publish.'
                    : target?.stage === 'Completed'
                      ? 'Review attendance and plan your next event.'
                      : 'Track upcoming registrations and manage your events.'}
            </p>
          )}
        </div>
        <Link className="od-create" href={create}>
          <Plus />
          Create event
        </Link>
      </section>
      {view !== 'events' && !!visible.length && (
        <Metrics
          events={visible}
          now={now}
          individual={visible.length === 1 && visible[0].stage !== 'Draft'}
        />
      )}
      <div className={dashboard && target ? 'od-columns' : 'od-single'}>
        <div className="od-catalog">
          <div className="od-line od-listHead">
            <h2>
              {analytics ? 'Event performance' : dashboard ? 'Your events' : 'Event collection'}{' '}
              <span className="od-count">{visible.length}</span>
            </h2>
            {dashboard && visible.length > 1 && (
              <Link className="od-text" href={'/events/manage' + scope}>
                View all <ArrowRight />
              </Link>
            )}
          </div>
          {visible.length > 1 && (
            <div className="od-tools">
              <label className="od-search">
                <Search />
                <input
                  type="search"
                  aria-label="Search events"
                  placeholder="Search events"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    jump(1);
                  }}
                />
              </label>
              <label className="od-select">
                <select
                  aria-label="Filter by status"
                  value={filter}
                  onChange={(e) => {
                    choose(e.target.value);
                    jump(1);
                  }}
                >
                  {['All', 'Live', 'Upcoming', 'Completed', 'Draft', 'Cancelled']
                    .filter((x) => !analytics || x !== 'Draft')
                    .map((x) => (
                      <option key={x} value={x}>
                        {x === 'All' ? 'All statuses' : x}
                      </option>
                    ))}
                </select>
                <ChevronDown />
              </label>
              {!analytics && visible.length > 1 && (
                <div className="od-switch" role="group" aria-label="Event display">
                  <button
                    aria-label="Card view"
                    title="Card view"
                    aria-pressed={mode === 'cards'}
                    onClick={() => persist('cards')}
                  >
                    <LayoutGrid />
                  </button>
                  <button
                    aria-label="Table view"
                    title="Table view"
                    aria-pressed={mode === 'table'}
                    onClick={() => persist('table')}
                  >
                    <Rows3 />
                  </button>
                </div>
              )}
            </div>
          )}
          {!rows.length ? (
            <div className="od-empty">
              <Flower2 />
              <h3>
                {visible.length
                  ? 'No matching events'
                  : analytics
                    ? 'No published events yet'
                    : 'Your space is ready'}
              </h3>
              {visible.length ? (
                <button
                  className="od-text"
                  onClick={() => {
                    search('');
                    choose('All');
                    jump(1);
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <Link className="od-text" href={create}>
                  Create your first event <ArrowUpRight />
                </Link>
              )}
            </div>
          ) : analytics ? (
            rows.map((e) => <Report key={e.id} event={e} />)
          ) : (
            <EventList events={rows} mode={visible.length === 1 ? 'cards' : mode} />
          )}
          {pages > 1 && (
            <nav className="od-pages" aria-label="Event pages">
              <button disabled={current === 1} onClick={() => jump(current - 1)}>
                Previous
              </button>
              <span>
                {current} / {pages}
              </span>
              <button disabled={current === pages} onClick={() => jump(current + 1)}>
                Next
              </button>
            </nav>
          )}
        </div>
        {dashboard && target && (
          <aside className="od-rail">
            <Attention events={events} now={now} />
            <Quick event={target} now={now} />
          </aside>
        )}
      </div>
    </div>
  );
}
