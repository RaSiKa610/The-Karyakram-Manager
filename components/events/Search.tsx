import { useEffect, useState, useRef } from 'react';
import {
  Search as Lens,
  CalendarDays,
  MapPin,
  ChevronDown,
  X,
  History,
  SlidersHorizontal,
} from 'lucide-react';
import { search } from './useDiscovery';
import { recent as history, logRecent } from './activity';
import { remember, type Item, type Filters } from './model';
import CoverArt from '@/components/covers/CoverArt';
export function Search({
  f,
  change,
  off,
  panel,
  scope,
}: {
  f: Filters;
  change: (p: Partial<Filters>) => void;
  off: boolean;
  panel: (s: string) => void;
  scope: string;
}) {
  const [query, set] = useState(f.q);
  const [expanded, open] = useState(false);
  const [index, choose] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const key = scope + '.search';
  const [recent, update] = useState<string[]>([]);
  const [suggestions, suggest] = useState<{ query: string; results: Item[] }>({ query: '', results: [] });
  const results = suggestions.query === query ? suggestions.results : [];
  useEffect(() => {
    if (!expanded || !query.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () =>
        search({ filters: { q: query }, limit: 5, off: true }, controller.signal)
          .then((data) => suggest({ query, results: data.events }))
          .catch(() => {}),
      220,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [expanded, query]);
  const entries = query.trim() ? results.map((e) => e.name) : recent;
  function save(list: string[]) {
    update(list);
    remember(
      key,
      history(key).filter((x) => list.includes(x.value)),
    );
  }
  function submit(s: string) {
    const q = s.trim();
    if (q && !off) update(logRecent(key, q, 5).map((x) => x.value));
    set(q);
    open(false);
    choose(-1);
    input.current?.blur();
    change({ q, sort: q ? 'Relevance' : '' });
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
            update(off ? [] : history(key).map((x) => x.value));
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
