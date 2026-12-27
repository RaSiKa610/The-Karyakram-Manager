import Link from 'next/link';
import { Bookmark, CalendarDays, MapPin, Share2, Accessibility, Info, FolderPlus } from 'lucide-react';
import CoverArt from '@/components/covers/CoverArt';
import type { Item } from './model';
export function EventCard({
  e,
  saved,
  registered,
  spot,
  reason,
  toggle,
  panel,
  visit,
  signedIn,
}: {
  e: Item;
  saved: boolean;
  registered: boolean;
  spot: boolean;
  reason: string | undefined;
  toggle: () => void;
  panel: (name: string) => void;
  visit: () => void;
  signedIn: boolean;
}) {
  return (
    <article className={'event' + (spot ? ' poster' : '')}>
      <Link className="eventLink" href={'/events/' + e.id} prefetch={false} onClick={visit}>
        <span className="cover">
          <CoverArt event={e} thumbnail={!spot} fill />
        </span>
        <time dateTime={e.localDate}>
          <strong>{e.day}</strong>
          {e.month}
        </time>
        <div className="copy">
          <span className="eyebrow">{e.label}</span>
          <h3>{e.name}</h3>
          <span className="meta">
            <CalendarDays />
            {e.dateLabel} · {e.time}
          </span>
          <span className="meta">
            <MapPin />
            {e.venue}
            {e.location !== e.venue ? ', ' + e.location : ''}
          </span>
          {e.host && <small>By {e.host}</small>}
        </div>
      </Link>
      <button className="save" aria-pressed={saved} aria-label={'Save ' + e.name} onClick={toggle}>
        <Bookmark />
      </button>
      <div className="actions">
        <span className={e.remaining <= 0 || e.archived ? 'full' : ''}>
          {e.archived
            ? e.availability
            : registered
              ? 'Registered'
              : e.remaining <= 0
                ? 'Full'
                : e.availability === 'Open'
                  ? 'Free'
                  : 'Few seats left'}
        </span>
        {reason && (
          <button
            className="why"
            aria-label={'Why this event? ' + e.name}
            onClick={() => panel('Why this event?')}
          >
            <Info />
            Why?
          </button>
        )}
        {saved && signedIn && (
          <button aria-label={'Organize ' + e.name} onClick={() => panel('Manage bookmark')}>
            <FolderPlus />
          </button>
        )}
        <button aria-label={'Accessibility for ' + e.name} onClick={() => panel('Accessibility')}>
          <Accessibility />
        </button>
        <button aria-label={'Share ' + e.name} onClick={() => panel('Share event')}>
          <Share2 />
        </button>
      </div>
    </article>
  );
}
