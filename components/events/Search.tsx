import { useState, useRef } from 'react';
import {
  Search as Lens,
  CalendarDays,
  MapPin,
  ChevronDown,
  X,
  History,
  SlidersHorizontal,
} from 'lucide-react';
import { initial, matches, remember, stored, type Item, type Filters } from './model';
import CoverArt from '@/components/covers/CoverArt';
export function Search({
  f,
  change,
  items,
  panel,
  scope,
}: {
  f: Filters;
  change: (p: Partial<Filters>) => void;
  items: Item[];
  panel: (s: string) => void;
  scope: string;
}) {
  const [query, set] = useState(f.q);
  const [expanded, open] = useState(false);
  const [index, choose] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const key = scope + '.search';
  const [recent, update] = useState<string[]>([]);
  const results = items.filter((e) => matches(e, { ...initial, q: query }, [], null)).slice(0, 5);
  const entries = query.trim() ? results.map((e) => e.name) : recent;
  function save(list: string[]) {
    update(list);
    remember(key, list);
  }
  function submit(s: string) {
    const q = s.trim();
    if (q) save([q, ...recent.filter((x) => x !== q)].slice(0, 5));
    set(q);
    open(false);
    choose(-1);
    input.current?.blur();
    change({ q });
  }
  return (
    <form
      className="searchBox"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        submit(entries[index] ?? query);
      }}
    >
      <div
        className="field"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) open(false);
        }}
      >
        <Lens />
        <input
          placeholder="Search events, artists or venues"
          aria-label="Search events, artists or venues"
          type="text"
          enterKeyHint="search"
          maxLength={160}
          autoComplete="off"
          value={query}
          ref={input}
          onFocus={() => {
            update(stored<string[]>(key, []));
            open(true);
            choose(-1);
          }}
          onChange={(e) => {
            set(e.target.value);
            choose(-1);
            open(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              open(false);
              choose(-1);
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              open(true);
              choose(Math.max(-1, Math.min(entries.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1))));
            }
          }}
        />
        {(query || expanded) && (
          <button type="button" aria-label="Clear search" onClick={() => submit('')}>
            <X />
          </button>
        )}
        {expanded && (query.trim() || entries.length > 0) && (
          <div className="suggest">
            <strong>{query.trim() ? 'Suggestions' : 'Recent searches'}</strong>
            {entries.map((s, i) => (
              <div className="row" key={i}>
                <button type="button" className={index === i ? 'hot' : ''} onClick={() => submit(s)}>
                  {query.trim() ? (
                    <span className="thumb">
                      <CoverArt event={results[i]} fill thumbnail />
                    </span>
                  ) : (
                    <History />
                  )}
                  <span>
                    {s}
                    {query.trim() && (
                      <small>
                        {results[i].label} · {results[i].location}
                      </small>
                    )}
                  </span>
                </button>
                {!query.trim() && (
                  <button
                    type="button"
                    aria-label={'Forget ' + s}
                    onClick={() => save(recent.filter((x) => x !== s))}
                  >
                    <X />
                  </button>
                )}
              </div>
            ))}
            {!entries.length && <p>Try another title, category or city.</p>}
            <button type="submit" className="text">
              See all results
            </button>
          </div>
        )}
      </div>
      <button type="button" className="segment" onClick={() => panel('Choose cities')}>
        <MapPin />
        <span>{f.city.length > 1 ? f.city.length + ' cities' : f.city[0] || 'All cities'}</span>
        <ChevronDown />
      </button>
      <button type="button" className="segment" onClick={() => panel('Choose dates')}>
        <CalendarDays />
        <span>{f.when || f.from || f.to || 'Any date'}</span>
        <ChevronDown />
      </button>
      <button
        type="button"
        className="mobileFilter"
        onClick={() => panel('Filters')}
        aria-label="Filter events"
      >
        <SlidersHorizontal />
      </button>
      <button className="solid" type="submit">
        <Lens />
        Search
      </button>
    </form>
  );
}
