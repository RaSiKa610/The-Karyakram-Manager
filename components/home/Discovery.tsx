'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Bookmark, CalendarDays, MapPin, X } from 'lucide-react';
import { search } from '@/components/events/useDiscovery';
import { useEffect, useState, type ReactNode } from 'react';
import CoverArt from '@/components/covers/CoverArt';
import { categories } from '@/lib/categories';
import { useLibrary } from '@/components/events/useLibrary';
import type { Library, UpcomingEvent } from '@/lib/upcomingEvents';
import Experience from './Experience';

const windows = [
  { name: 'All Upcoming', matches: () => true },
  { name: 'Today', matches: (e: UpcomingEvent) => e.days === 0 },
  { name: 'Tomorrow', matches: (e: UpcomingEvent) => e.days === 1 },
  { name: 'This Weekend', matches: (e: UpcomingEvent) => e.weekend },
  { name: 'This Month', matches: (e: UpcomingEvent) => e.thisMonth },
];

function Save({ event, saved, onToggle }: { event: UpcomingEvent; saved: boolean; onToggle: () => void }) {
  return (
    <button className="save" aria-pressed={saved} aria-label={'Save ' + event.name} onClick={onToggle}>
      <Bookmark className="pic" aria-hidden />
    </button>
  );
}

export default function Discovery({
  events,
  locations,
  initial,
  children,
}: {
  events: UpcomingEvent[];
  locations: string[];
  initial: Library['saved'] | null;
  children: ReactNode;
}) {
  const [category, setCategory] = useState('');
  const [when, setWhen] = useState(0);
  const [location, setLocation] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);
  const [message, setMessage] = useState('');
  const [organizer, setOrganizer] = useState(false);
  const signedIn = initial !== null;
  const { saved, change } = useLibrary(initial);
  const [results, setResults] = useState(events);
  const filters = {
    category: category ? [category] : [],
    when: when ? windows[when].name : '',
    city: location ? [location] : [],
    saved: onlySaved,
  };
  const key = JSON.stringify({
    filters,
    guest: onlySaved && !signedIn ? saved.slice(-500) : [],
    off: true,
    limit: 6,
  });
  const filtered = !!(category || location || when || onlySaved);
  useEffect(() => {
    if (!filtered) return;
    const controller = new AbortController();
    search(JSON.parse(key), controller.signal)
      .then((data) => setResults(data.events))
      .catch(() => {
        if (!controller.signal.aborted) setMessage('Could not refresh events. Please retry.');
      });
    return () => controller.abort();
  }, [key, filtered]);
  const matches = filtered ? results : events;
  const spotlight = events.slice(0, 3);
  async function save(e: UpcomingEvent) {
    const remove = saved.includes(e.id);
    setMessage(
      (await change(e.id, remove))
        ? e.name + (remove ? ' removed.' : signedIn ? ' saved.' : ' saved on this device.')
        : 'Could not update saved events. Please retry.',
    );
  }
  function reset(id = '', showSaved = false) {
    setCategory(id);
    setWhen(0);
    setLocation('');
    setOnlySaved(showSaved);
    setExpanded(true);
  }
  const saveButton = (e: UpcomingEvent) => (
    <Save event={e} saved={saved.includes(e.id)} onToggle={() => save(e)} />
  );
  return (
    <>
      <section className="part wrap" id="km-spot" aria-labelledby="spot-title">
        <div className="heading">
          <div>
            <div className="cap">Featured Events</div>
            <h2 id="spot-title">In the Spotlight</h2>
            <p className="sub">Exceptional gatherings, thoughtfully curated for you.</p>
          </div>
          <Link className="link" href="/events">
            View All Events <ArrowUpRight className="pic" aria-hidden />
          </Link>
        </div>
        {spotlight.length ? (
          <div className={'features count-' + spotlight.length}>
            {spotlight.map((e) => (
              <article className="feature" key={e.id}>
                <CoverArt event={e} fill />
                <Link prefetch={false} className="openEvt" href={'/events/' + e.id}>
                  <span className="availability">{e.availability}</span>
                  <span className="etype">{e.label}</span>
                  <span className="ename">{e.name}</span>
                  <span className="meta">
                    <CalendarDays className="pic" aria-hidden />
                    {e.day} {e.month} · {e.time} <MapPin className="pic" aria-hidden />
                    {e.location}
                  </span>
                </Link>
                {saveButton(e)}
              </article>
            ))}
          </div>
        ) : (
          <div className="noevents">
            No upcoming events yet.{' '}
            <a className="link" href="#km-organize">
              Organize an event
            </a>
          </div>
        )}
      </section>
      <section className="part categories center" id="km-categories" aria-labelledby="category-title">
        <div className="wrap">
          <div className="cap">Explore by Category</div>
          <h2 id="category-title">Find Your Kind of Gathering</h2>
          <div className="cats">
            {categories.map((c) => (
              <button
                key={c.id}
                aria-pressed={category === c.id}
                onClick={() => {
                  reset(c.id);
                  const calendar = document.getElementById('km-events');
                  calendar?.focus({ preventScroll: true });
                  calendar?.scrollIntoView({ block: 'start' });
                }}
              >
                <Image
                  loading="eager"
                  className="draw"
                  width={58}
                  height={58}
                  src={'/home/icons/' + c.icon + '.svg'}
                  alt=""
                />
                {c.name}
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="part wrap" id="km-events" tabIndex={-1} aria-labelledby="calendar-title">
        <div className="heading">
          <div>
            <div className="cap">Upcoming Events</div>
            <h2 id="calendar-title">On the Calendar</h2>
          </div>
        </div>
        <div className="filters">
          {windows.map(({ name }, i) => (
            <button
              key={name}
              aria-pressed={when === i}
              onClick={() => {
                setWhen(i);
                setExpanded(false);
              }}
            >
              {name}
            </button>
          ))}
          <select
            aria-label="Location"
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              setExpanded(false);
            }}
          >
            <option value="">All locations</option>
            {locations.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
        {(category || onlySaved) && (
          <button className="link" onClick={() => reset()}>
            {onlySaved ? 'Saved on this device' : categories.find((c) => c.id === category)?.name}{' '}
            <X className="pic" aria-label="Clear filter" />
          </button>
        )}
        <div className="rows" aria-live="polite">
          {matches.slice(0, expanded ? matches.length : 5).map((e) => (
            <article className="listing" key={e.id}>
              <Link className="eventRow" href={'/events/' + e.id} prefetch={false}>
                <time className="when" dateTime={e.localDate}>
                  <strong>{e.day}</strong>
                  <span className="tiny">{e.month}</span>
                </time>
                <span>
                  <span className="tiny">
                    {e.label}
                    {e.availability === 'Full' ? ' · Full' : ''}
                  </span>
                  <span className="ename">{e.name}</span>
                  <span className="meta">
                    {e.time} · {e.venue}
                    {e.location === e.venue ? '' : ', ' + e.location}
                  </span>
                </span>
                <span className="thumb">
                  <CoverArt event={e} thumbnail fill />
                </span>
                <ArrowUpRight className="pic" aria-hidden />
              </Link>
              {saveButton(e)}
            </article>
          ))}
          {!matches.length && (
            <div className="noevents">
              <p>
                {onlySaved && !saved.length
                  ? 'No events saved on this device.'
                  : events.length
                    ? 'No events match these filters.'
                    : 'No upcoming events yet.'}
              </p>
              {!!events.length && (
                <button className="link" onClick={() => reset()}>
                  Show all events
                </button>
              )}
            </div>
          )}
        </div>
        {matches.length > 5 && (
          <div className="all center">
            <a
              className="link"
              href={
                '/events?' +
                new URLSearchParams({
                  category,
                  city: location,
                  when: when ? windows[when].name : '',
                  saved: onlySaved ? '1' : '',
                })
              }
            >
              View All Events <ArrowUpRight className="pic" aria-hidden />
            </a>
          </div>
        )}
      </section>
      <div role="status" className="status" key={message}>
        {message}
      </div>
      <Experience organizer={organizer} setOrganizer={setOrganizer} />
      {children}
      <footer className="part wrap">
        <div className="footcols">
          <div>
            <b>Discover</b>
            <Link href="/events">Explore Events</Link>
            <a href="#km-categories">Categories</a>
            <a href="#km-spot">Featured Events</a>
          </div>
          <div>
            <b>Organize</b>
            <a href="#km-organize">Organize an Event</a>
            <a href="#km-how" onClick={() => setOrganizer(true)}>
              Organizer Guide
            </a>
            <Link href={signedIn ? '/alerts' : '/login?callbackUrl=/'}>
              {signedIn ? 'Alerts' : 'Sign In'}
            </Link>
          </div>
          <div>
            <b>Karyakram</b>
            <a href="#km-about">About Us</a>
            <a href="#km-how">How It Works</a>
            <a href="#km-top">Home</a>
          </div>
          <div>
            <b>Support</b>
            <a href="#km-how" onClick={() => setOrganizer(false)}>
              Attendee Guide
            </a>
            <Link href={signedIn ? '/tickets' : '/login?callbackUrl=/tickets'}>My Tickets</Link>
            <Link href="/events?saved=1">Saved Events</Link>
          </div>
        </div>
        <a href="#km-top" className="endword">
          <Image loading="eager" src="/home/logo.svg" width={746} height={192} alt="Karyakram home" />
        </a>
        <div className="copyright flex">
          <span>© {new Date().getUTCFullYear()} Karyakram</span>
          <a href="#km-top" className="link">
            Back to top ↑
          </a>
        </div>
      </footer>
    </>
  );
}
