'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, ChevronRight, Megaphone } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { hub, type Summary } from '@/lib/dashboard/model';
import { Status } from '@/components/dashboard/Dashboard';
import { Metrics, Attention, Report, Refresh, Quick, dateAt } from '@/components/dashboard/Controls';
import CoverArt from '@/components/covers/CoverArt';
import { transact } from '@/components/events/Booking';
import RegistrationSettings from '@/components/events/RegistrationSettings';
import { EditCover } from '@/components/covers/CoverPicker';

type Attendee = { id: string; user: { firstName: string; lastName: string }; _count: { checkIns: number } };
function Roster({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const [rows, setRows] = useState<Attendee[]>([]);
  const [next, setNext] = useState<string | null>('');
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [notice, notify] = useState('');
  async function revoke(r: Attendee) {
    if (
      !confirm(
        'Revoke this registration for ' +
          r.user.firstName +
          ' ' +
          r.user.lastName +
          '? This cancels the entire team if they registered together.',
      )
    )
      return;
    setPending(true);
    try {
      await transact(id, { action: 'revoke', registrationId: r.id });
      setRows([]);
      setNext('');
      router.refresh();
      notify('Registration revoked. Reload attendees to see the updated list.');
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    fetchPage(id, '', controller.signal);
    return () => controller.abort();
  }, [id]);
  async function fetchPage(eventId: string, cursor: string, signal?: AbortSignal) {
    setPending(true);
    try {
      const res = await apiFetch(
        '/api/v1/admin/events/' +
          eventId +
          '/attendees?limit=20' +
          (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
        { signal },
      );
      if (!res.ok) throw Error();
      const data = await res.json();
      if (signal?.aborted) return;
      setRows((list) => list.concat(data.attendees));
      setNext(res.meta.nextCursor);
      setFailed(false);
    } catch {
      if (!signal?.aborted) setFailed(true);
    } finally {
      if (!signal?.aborted) setPending(false);
    }
  }
  return (
    <section className="od-box od-roster">
      <h2>Attendees</h2>
      <p role="status">{notice}</p>
      {rows.map((r) => (
        <p key={r.id}>
          {r.user.firstName} {r.user.lastName} · {r._count.checkIns ? 'Admitted' : 'Registered'}{' '}
          {active && (
            <button className="btn btn-outline" disabled={pending} onClick={() => revoke(r)}>
              Revoke registration
            </button>
          )}
        </p>
      ))}
      {next === null && !rows.length && <p>No registrations yet.</p>}
      {failed && <p role="alert">Could not load attendees.</p>}
      {next !== null && (
        <button className="btn btn-outline" onClick={() => fetchPage(id, next)} disabled={pending}>
          {pending ? 'Loading…' : rows.length ? 'Load more' : 'View attendees'}
        </button>
      )}
    </section>
  );
}
export default function Hub({ event: e, now, tab }: { event: Summary; now: number; tab?: string }) {
  const base = hub(e),
    active = e.stage === 'Live' || e.stage === 'Upcoming';
  const tabs = [
    ['overview', 'Overview'],
    ['registration', 'Registration'],
    ['attendees', 'Attendees'],
    ['analytics', 'Analytics'],
  ];
  const current = tabs.some(([key]) => key === tab) ? tab : 'overview';
  return (
    <div className="od-page">
      <Refresh now={now} id={e.id} events={[e]} live={e.stage === 'Live'} />
      <div className="od-line">
        <Link className="od-text" href="/events/manage">
          <ArrowLeft />
          My events
        </Link>
        <Link className="od-text" href={'/events/' + e.id}>
          Public page
          <ArrowUpRight />
        </Link>
      </div>
      <header className="od-identity">
        <div className="od-cover">
          <CoverArt event={e} fill />
        </div>
        <div>
          <Status event={e} />
          <h1>{e.name}</h1>
          <p>
            {e.organization} · {dateAt(e.start, e, 'd MMM yyyy, h:mm a')}{' '}
            {e.timeZone === 'Asia/Kolkata' ? 'IST' : 'UTC' + dateAt(e.start, e, 'xxx')} · {e.venue}
          </p>
        </div>
      </header>
      <nav className="od-tabs" aria-label="Event navigation">
        {tabs.map(([key, label]) => (
          <Link
            key={key}
            aria-current={key === current ? 'page' : undefined}
            href={key === 'overview' ? base : base + '?tab=' + key}
          >
            {label}
          </Link>
        ))}
        {active && (
          <>
            <Link href={base + '/staff'}>Staff &amp; shifts</Link>
            <Link href={base + '/check-in'}>Check-in</Link>
            <Link href={'/events/' + e.id + '/map'}>Live attendance</Link>
          </>
        )}
      </nav>
      {current === 'registration' ? (
        <RegistrationSettings id={e.id} expanded />
      ) : current === 'attendees' ? (
        <Roster id={e.id} active={active} />
      ) : (
        <>
          <Metrics individual events={[e]} now={now} />
          {current === 'analytics' ? (
            <Report event={e} />
          ) : (
            <div className="od-columns">
              <div className="od-single">
                <Attention events={[e]} now={now} />
                <Report event={e} />
                {active && <EditCover event={e} />}
              </div>
              <aside className="od-rail">
                <Quick event={e} now={now} individual />
                {active && (
                  <Link className="od-box od-action" href={'/events/' + e.id + '/map#announcement'}>
                    <Megaphone />
                    Announcements
                    <ChevronRight />
                  </Link>
                )}
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}
