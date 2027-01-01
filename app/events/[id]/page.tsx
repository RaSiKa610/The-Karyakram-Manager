'use client';
import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Share2,
  MapPin,
  CalendarDays,
  Clock3,
  Landmark,
} from 'lucide-react';
import CoverArt from '@/components/covers/CoverArt';
import { activity } from '@/components/events/activity';
import { Booking, EventFrame } from '@/components/events/Booking';
import { useLibrary } from '@/components/events/useLibrary';
import { useLiveEvent } from '@/components/useLiveEvent';
import { apiFetch } from '@/lib/api/client';
import { categories } from '@/lib/categories';
import { eventDate, eventTime } from '@/lib/time';
import { rulesSchema } from '@/lib/registrations/rules';

function Actions({ event, user }: { event: any; user?: string }) {
  const { saved, change } = useLibrary(
    user ? (event.saved ? [{ id: event.id, collections: [], remind: false, start: 0 }] : []) : null,
  );
  const marked = saved.includes(event.id);
  const [note, notify] = useState('');
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: event.name, url: location.href });
      else {
        await navigator.clipboard.writeText(location.href);
        notify('Link copied');
      }
      activity(event.id, 'share');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify('Copy the address from your browser.');
    }
  }
  return (
    <div className="tools">
      <span role="status">{note}</span>
      <button
        aria-label={marked ? 'Remove saved event' : 'Save event'}
        aria-pressed={marked}
        onClick={async () =>
          notify((await change(event.id, marked)) ? (marked ? 'Removed' : 'Saved') : 'Could not save')
        }
      >
        <Bookmark fill={marked ? 'currentColor' : 'none'} />
      </button>
      <button aria-label="Share event" onClick={share}>
        <Share2 />
      </button>
    </div>
  );
}
export default function EventDetails() {
  const { id } = useParams<{ id: string }>();
  const { data: session, status } = useSession();
  const [event, setEvent] = useState<any>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const revision = useLiveEvent(id, 'attendee', !!event?.registered && status === 'authenticated');
  useEffect(() => {
    const controller = new AbortController();
    apiFetch('/api/v1/events/' + id, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok)
          throw Error(res.status === 404 ? 'This event isn’t available.' : 'Couldn’t load the event.');
        const data = await res.json();
        if (!controller.signal.aborted) {
          setEvent({ ...data.event, expired: Date.parse(data.event.endTime) <= Date.now() });
          setError('');
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [id, status, revision, attempt]);
  const user = session?.user.id;
  useEffect(() => {
    if (
      event?.id === id &&
      event.status === 'UPCOMING' &&
      Date.parse(event.endTime) > Date.now() &&
      status !== 'loading'
    )
      activity(id, 'view', event.personalize ? 'ke.' + (user || 'guest') : undefined);
  }, [event?.id, id, status, user, event?.personalize, event?.status, event?.endTime]);
  if (!event || event.id !== id)
    return (
      <EventFrame>
        <div className="wrap empty" role="status">
          {error || 'Loading event…'}
          {error && (
            <>
              <button className="outline" onClick={() => retry(attempt + 1)}>
                Try again
              </button>
              <Link href="/events">Explore events</Link>
            </>
          )}
        </div>
      </EventFrame>
    );
  const rules = rulesSchema.parse(event.bookingRules);
  const date = (v: string) => eventDate(v, event.timeZone);
  const time = (v: string) => eventTime(v, event.timeZone);
  const host = event.organization.name || event.creator.firstName + ' ' + event.creator.lastName;
  const agenda = [
    ...event.schedules,
    ...rules.options
      .filter((x) => x.kind === 'activity' && x.start)
      .map((x) => ({ id: x.id, activityName: x.label, startTime: x.start, endTime: x.end })),
  ].sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  const place = event.online ? 'Online' : event.venueName;
  const links = ['Overview', ...(agenda.length ? ['Schedule'] : []), 'Venue', 'Registration'];
  return (
    <EventFrame>
      <div className="wrap row trail">
        <Link href="/events">
          <ArrowLeft /> All events
        </Link>
        <Actions event={event} user={user} key={id + user} />
      </div>
      <section className="hero">
        <div className="wrap duo">
          <div className="poster">
            <CoverArt event={event} fill />
          </div>
          <div className="intro">
            <div className="eyebrow">
              {categories.find((c) => c.id === event.category)?.name || event.category} <span>✦</span>{' '}
              {event.expired ? 'Ended' : event.status}
            </div>
            <h1>{event.name}</h1>
            <p>
              <CalendarDays />
              {date(event.startTime)}
              {date(event.startTime) !== date(event.endTime) && ' – ' + date(event.endTime)}
            </p>
            <p>
              <Clock3 />
              {time(event.startTime)} – {time(event.endTime)} · {event.timeZone}
            </p>
            <p>
              <MapPin />
              {place}
              {!event.online && event.city && ' · ' + event.city}
            </p>
            <a className="gold" href="#registration">
              {event.bookingStatus ? 'View registration' : 'Registration'} <ArrowUpRight />
            </a>
          </div>
        </div>
      </section>
      <div className="tabs">
        <nav className="wrap">
          {links.map((s) => (
            <a key={s} href={'#' + s.toLowerCase()}>
              {s}
            </a>
          ))}
        </nav>
      </div>
      <div className="wrap columns">
        <div>
          <section id="overview">
            <div className="eyebrow">Overview</div>
            <h2>About the event</h2>
            <p className="copy">
              {event.description ||
                event.name +
                  ' takes place ' +
                  (event.online ? 'online' : 'at ' + event.venueName) +
                  ' on ' +
                  date(event.startTime) +
                  '.'}
            </p>
            <div className="host">
              <Landmark />
              <div>
                <small>Organized by</small>
                <strong>{host}</strong>
              </div>
            </div>
            {event.canManage && (
              <Link className="outline" href={'/events/manage/' + id}>
                Manage event <ArrowUpRight />
              </Link>
            )}
          </section>
          {!!agenda.length && (
            <section id="schedule">
              <h2>Schedule</h2>
              {agenda.map((a) => (
                <div className="slot" key={a.id}>
                  <small>
                    {date(a.startTime)} · {time(a.startTime)} – {time(a.endTime)}
                  </small>
                  <strong>{a.activityName}</strong>
                  {a.description}
                </div>
              ))}
            </section>
          )}
          <section id="venue">
            <div className="eyebrow">Venue</div>
            <h2>{place}</h2>
            {!event.online && (
              <>
                <p>{event.venueAddress}</p>
                <a
                  className="outline"
                  href={
                    'https://www.openstreetmap.org/search?query=' +
                    encodeURIComponent(event.venueName + ' ' + event.venueAddress)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  View map <ArrowUpRight />
                </a>
              </>
            )}
            {!!event.accessFeatures?.length && <p>Accessibility · {event.accessFeatures.join(', ')}</p>}
            {!!event.unavailable?.length && <p>Unavailable · {event.unavailable.join(', ')}</p>}
          </section>
        </div>
        <aside id="registration">
          <div className="eyebrow">✦ &nbsp; Event access</div>
          <h2>Registration</h2>
          <Booking event={event} />
          <small>
            {event.expired ? 'Registration closed' : 'Registration closes'}{' '}
            {date(rules.closes || event.endTime)} at {time(rules.closes || event.endTime)}.
          </small>
          {rules.refundUntil && (
            <small>
              Simulated refunds until {date(rules.refundUntil)}, {time(rules.refundUntil)}.
            </small>
          )}
          {error && (
            <p role="alert">
              {error} <button onClick={() => retry(attempt + 1)}>Retry</button>
            </p>
          )}
        </aside>
      </div>
      {!!event.related.length && (
        <section className="wrap related">
          <h2>More to explore</h2>
          <div>
            {event.related.map((x: any) => (
              <Link key={x.id} href={'/events/' + x.id}>
                <CoverArt event={x} thumbnail />
                <small>{dateForRelated(x)}</small>
                <h3>{x.name}</h3>
                {x.venueName}
              </Link>
            ))}
          </div>
        </section>
      )}
    </EventFrame>
  );
}
function dateForRelated(x: { startTime: string; timeZone: string }) {
  return eventDate(x.startTime, x.timeZone);
}
