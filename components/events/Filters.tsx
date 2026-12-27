import { useState } from 'react';
import { Check, LocateFixed } from 'lucide-react';
import { features } from '@/lib/features';
import { categories } from '@/lib/categories';
import { Landmark } from './Palace';
import { Calendar } from './Views';
import { categoriesOfTime, dates, flip, initial, matches, point, type Item, type Filters } from './model';
import type { Library } from '@/lib/upcomingEvents';
export function Choices({
  options,
  selected,
  onChange,
}: {
  options: readonly string[];
  selected: string[];
  onChange: (a: string[]) => void;
}) {
  return (
    <div className="row wrap">
      {options.map((x) => (
        <button
          key={x}
          className="chip"
          aria-pressed={selected.includes(x)}
          onClick={() => onChange(flip(selected, x))}
        >
          {selected.includes(x) && <Check />}
          {x}
        </button>
      ))}
    </div>
  );
}
export function FilterPanel({
  panel,
  items,
  value,
  apply,
  saved,
  account,
  locate,
}: {
  panel: string;
  items: Item[];
  value: Filters;
  apply: (f: Filters) => void;
  saved: string[];
  account: Library['saved'] | null;
  locate: () => void;
}) {
  const [draft, set] = useState(value);
  const [q, search] = useState('');
  const cities = panel === 'Choose cities',
    date = panel === 'Choose dates';
  const locations = [
    ...new Set(items.filter((e) => e.archived === value.archive).map((e) => e.location)),
  ].sort();
  const patch = (x: Partial<Filters>) => set({ ...draft, ...x });
  const reset = cities
    ? { city: [] }
    : date
      ? { when: '', from: '', to: '', time: [] }
      : { ...initial, saved: value.saved, archive: value.archive, view: value.view };
  const count = items.filter((e) => matches(e, draft, saved, account)).length;
  const minimum = draft.archive ? undefined : items.find((e) => !e.archived)?.today;
  return (
    <>
      {cities ? (
        <>
          <input
            type="search"
            placeholder="Search cities"
            aria-label="Search cities"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {items.some(point) && (
            <button className="text" onClick={locate}>
              <LocateFixed />
              Use my location to sort by distance
            </button>
          )}
          <div className="cities">
            {locations
              .filter((x) => x.toLowerCase().includes(q.toLowerCase()))
              .map((x) => (
                <button
                  key={x}
                  aria-pressed={draft.city.includes(x)}
                  onClick={() => patch({ city: flip(draft.city, x) })}
                >
                  <Landmark city={x} />
                  <span>{x}</span>
                  <small>
                    {eventCount(
                      items.filter((e) => matches(e, { ...draft, city: [x] }, saved, account)).length,
                    )}
                  </small>
                </button>
              ))}
          </div>
          {!locations.some((x) => x.toLowerCase().includes(q.toLowerCase())) && (
            <p>No events in that city yet.</p>
          )}
        </>
      ) : (
        <>
          {!date && (
            <>
              <h3>Categories</h3>
              <div className="row wrap">
                {categories.map((c) => (
                  <button
                    key={c.id}
                    className="chip"
                    aria-pressed={draft.category.includes(c.id)}
                    onClick={() => patch({ category: flip(draft.category, c.id) })}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
              <h3>Location</h3>
              <Choices options={locations} selected={draft.city} onChange={(city) => patch({ city })} />
              {!draft.archive && (
                <label>
                  <input type="checkbox" checked={draft.open} onChange={() => patch({ open: !draft.open })} />{' '}
                  Available seats only
                </label>
              )}
              <h3>Date</h3>
            </>
          )}
          {!draft.archive && (
            <div className="row wrap">
              {['Any date', ...dates].map((x, i) => (
                <button
                  key={x}
                  className="chip"
                  aria-pressed={!draft.from && !draft.to && draft.when === (i ? x : '')}
                  onClick={() => patch({ when: i ? x : '', from: '', to: '' })}
                >
                  {x}
                </button>
              ))}
            </div>
          )}
          {date && (
            <Calendar
              items={items.filter((e) =>
                matches(e, { ...draft, when: '', from: '', to: '' }, saved, account),
              )}
              minimum={minimum}
              chosen={draft.from}
              select={(day) =>
                patch({
                  when: '',
                  from: draft.from && draft.from === draft.to && day > draft.from ? draft.from : day,
                  to: day,
                })
              }
            />
          )}
          <div className="range">
            {(['from', 'to'] as const).map((key) => (
              <label key={key}>
                {key === 'from' ? 'From' : 'Through'}
                <input
                  type="date"
                  min={key === 'to' && draft.from ? draft.from : minimum}
                  value={draft[key]}
                  onChange={(e) =>
                    patch({
                      [key]: e.target.value,
                      when: '',
                      ...(key === 'from' && draft.to < e.target.value ? { to: '' } : {}),
                    })
                  }
                />
              </label>
            ))}
          </div>
          <h3>Time of day</h3>
          <Choices options={categoriesOfTime} selected={draft.time} onChange={(time) => patch({ time })} />
          <p>
            Starts at the venue’s local time. Morning from 6 am, afternoon from noon, evening from 5 pm and
            night from 9 pm.
          </p>
          {!date && (
            <>
              <h3>Accessibility</h3>
              <p>Only events with every selected feature confirmed by the organizer.</p>
              <Choices options={features} selected={draft.access} onChange={(access) => patch({ access })} />
            </>
          )}
        </>
      )}
      <div className="apply">
        <button className="text" onClick={() => patch(reset)}>
          {cities ? 'All cities' : 'Clear'}
        </button>
        <button className="solid" disabled={!!draft.to && draft.from > draft.to} onClick={() => apply(draft)}>
          Show {count} event{count === 1 ? '' : 's'}
        </button>
      </div>
    </>
  );
}
function eventCount(n: number) {
  return n + ' event' + (n === 1 ? '' : 's');
}
