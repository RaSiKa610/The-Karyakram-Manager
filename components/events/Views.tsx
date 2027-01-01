'use client';
import { ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { point, type Item } from './model';
const iso = (date: Date) => date.toISOString().slice(0, 10);
export function Calendar({
  items,
  render,
  select,
  chosen,
  minimum,
  counts,
}: {
  items: Item[];
  render?: (e: Item) => ReactNode;
  select?: (s: string) => void;
  chosen?: string;
  minimum?: string;
  counts?: Record<string, number>;
}) {
  const [day, setDay] = useState(chosen || items[0]?.localDate || minimum || iso(new Date()));
  const [week, setWeek] = useState(false);
  const month = new Date(day.slice(0, 7) + '-01');
  const first = new Date(week ? day : month);
  first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
  function move(by: number) {
    const next = new Date(week ? day : month);
    if (week) next.setUTCDate(next.getUTCDate() + 7 * by);
    else next.setUTCMonth(next.getUTCMonth() + by);
    setDay(iso(next));
  }
  const all = Array.from({ length: week ? 7 : 42 }, (_, i) => iso(new Date(+first + i * 86400000)));
  const active = select ? chosen : day;
  const visible = items.filter((e) =>
    week ? all.includes(e.localDate) : e.localDate.startsWith(day.slice(0, 7)),
  );
  const inDay = visible.filter((e) => e.localDate === day);
  return (
    <div className="calendar">
      <div className="row">
        <button aria-label="Previous" onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
        <strong aria-live="polite">
          {month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}
        </strong>
        <button aria-label="Next" onClick={() => move(1)}>
          <ChevronRight />
        </button>
        {render && (
          <button className="chip" aria-pressed={week} onClick={() => setWeek(!week)}>
            {week ? 'Month' : 'Week'}
          </button>
        )}
      </div>
      <div
        className="days"
        onKeyDown={(ev) => {
          const jump: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 };
          if (!jump[ev.key]) return;
          const buttons = [...ev.currentTarget.querySelectorAll('button')];
          const target = buttons[buttons.indexOf(ev.target as HTMLButtonElement) + jump[ev.key]];
          if (target) {
            ev.preventDefault();
            target.focus();
          }
        }}
      >
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
          <span key={d}>{d}</span>
        ))}
        {all.map((d) => {
          const n = counts?.[d] ?? items.filter((e) => e.localDate === d).length;
          return (
            <button
              key={d}
              className={d.slice(0, 7) !== day.slice(0, 7) && !week ? 'other' : ''}
              disabled={!!minimum && d < minimum}
              aria-pressed={active === d}
              aria-label={d + ', ' + n + ' events'}
              onClick={() => {
                setDay(d);
                select?.(d);
              }}
            >
              {+d.slice(-2)}
              {n > 0 && <i />}
            </button>
          );
        })}
      </div>
      {render && (
        <>
          <h3>
            {inDay.length
              ? new Date(day).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
              : counts?.[day]
                ? 'Load more events to see this date'
                : 'No events on this date'}
          </h3>
          <div className="listing">{inDay.map(render)}</div>
          {!!visible.length && (
            <details open={!inDay.length}>
              <summary>
                All events this {week ? 'week' : 'month'} ({visible.length})
              </summary>
              <div className="listing">{visible.map(render)}</div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
export function Locations({ items, render }: { items: Item[]; render: (e: Item) => ReactNode }) {
  const [id, setId] = useState('');
  const mapped = items.filter(point);
  const current = mapped.find((e) => e.id === id) ?? mapped[0];
  if (!current) return <div className="empty">No map locations for these results. Try the list view.</div>;
  const [lat, lng] = point(current)!;
  const size = current.lat == null ? 0.095 : 0.008;
  const box = [lng - size * 1.5, lat - size, lng + size * 1.5, lat + size].join(',');
  return (
    <div className="mapview">
      <div>
        <iframe
          title={'Map of ' + current.location}
          loading="lazy"
          src={
            'https://www.openstreetmap.org/export/embed.html?bbox=' +
            encodeURIComponent(box) +
            '&layer=mapnik' +
            (current.lat == null ? '' : '&marker=' + lat + ',' + lng)
          }
        />
        <p>
          {current.lat == null
            ? 'Approximate city centre · ' + current.location
            : 'Venue pin · ' + current.venue}{' '}
          ·{' '}
          <a
            href={
              'https://www.openstreetmap.org/#map=' + (current.lat == null ? 12 : 16) + '/' + lat + '/' + lng
            }
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap ↗
          </a>
        </p>
        {render(current)}
      </div>
      <div className="places">
        <h3>Explore by location</h3>
        {mapped.map((e) => (
          <button className="place" key={e.id} onClick={() => setId(e.id)} aria-pressed={e.id === current.id}>
            <MapPin />
            <span>
              {e.name}
              <small>
                {e.venue} · {e.location}
              </small>
            </span>
          </button>
        ))}
        {mapped.length !== items.length && (
          <p>{items.length - mapped.length} without coordinates · available in list view</p>
        )}
      </div>
    </div>
  );
}
