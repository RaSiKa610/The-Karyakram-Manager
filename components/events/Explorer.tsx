'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api/client';
import { signOut } from 'next-auth/react';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Bookmark,
  CalendarDays,
  ChevronDown,
  Compass,
  House,
  LayoutGrid,
  List,
  Map as MapIcon,
  Menu,
  SlidersHorizontal,
  Ticket,
  UserRound,
  X,
  Flower2,
  ArrowUpDown,
  Settings2,
  Check,
  Share2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { Library } from '@/lib/upcomingEvents';
import { categories } from '@/lib/categories';
import { features } from '@/lib/features';
import { useLibrary } from './useLibrary';
import { Palace } from './Palace';
import { Sheet } from './Sheet';
import { Calendar, Locations } from './Views';
import { EventCard } from './EventCard';
import { Search } from './Search';
import { Share } from './Share';
import { FilterPanel, Choices } from './Filters';
import {
  dates,
  distance,
  flip,
  initial,
  matches,
  order,
  parse,
  point,
  preferences,
  recommend,
  remember,
  serialize,
  stored,
  views,
  type Filters,
  type Item,
  type Point,
  type Preferences,
} from './model';

type Props = {
  events: Item[];
  nextCursor: string | null;
  viewer: { id: string; name?: string | null; role: string } | null;
  library: Library;
};
const icons = [LayoutGrid, List, CalendarDays, MapIcon];
export default function Explorer({ events: initialEvents, nextCursor, viewer, library }: Props) {
  const [events, setEvents] = useState(initialEvents);
  const [cursor, setCursor] = useState(nextCursor);
  const [fetching, setFetching] = useState(false);
  const [failed, setFailed] = useState(false);
  const paging = useRef(false);
  const fetchNext = async () => {
    if (!cursor || paging.current) return;
    paging.current = true;
    setFetching(true);
    setFailed(false);
    try {
      const res = await apiFetch('/api/v1/events?limit=48&cursor=' + encodeURIComponent(cursor));
      if (!res.ok) throw Error();
      const data = await res.json();
      setEvents((current) => [
        ...new Map<string, Item>([...current, ...data.events].map((e) => [e.id, e])).values(),
      ]);
      setCursor(res.meta.nextCursor);
    } catch {
      setFailed(true);
    } finally {
      paging.current = false;
      setFetching(false);
    }
  };

  const params = useSearchParams();
  const f = parse(new URLSearchParams(params.toString()));
  const scope = 'ke.' + (viewer?.id || 'guest');
  const { guest, account, saved, change, importGuest } = useLibrary(viewer ? library.saved : null);
  const [prefs, setPrefs] = useState(preferences);
  const [pos, position] = useState<Point>();
  const [dialog, show] = useState('');
  const [selected, pick] = useState<Item>();
  const [notice, notify] = useState<{ message: string; undo?: () => void }>();
  const [limit, more] = useState(12);
  const [top, back] = useState(false);
  const [offline, disconnected] = useState(false);
  const [draft, setDraft] = useState<Library['saved'][number]>();
  const [folder, nameFolder] = useState('');
  const [busy, setBusy] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLElement>(null);
  const onDisplay = events.filter((e) => !e.archived);
  const rank = recommend(events, prefs, library.history, saved, pos);
  const picks = rank.filter((r) => r.score >= 0 && r.reasons.length).map((r) => r.e);
  const hasPicks = picks.length > 0 && !prefs.off;
  const popular = onDisplay
    .filter((e) => e.registrations > 0)
    .sort((a, b) => b.registrations - a.registrations);
  const sorts = [
    ...(hasPicks ? ['Recommended'] : []),
    'Earliest first',
    'Latest first',
    'Newly added',
    ...(popular.length ? ['Most popular'] : []),
    'Most seats left',
    ...(pos ? ['Nearest'] : []),
  ];
  const sort = sorts.includes(f.sort) ? f.sort : sorts[0];
  const groups: Record<string, Item[]> = {
    'Picked for you': picks,
    'Trending now': popular
      .filter((e) => e.recentRegistrations >= 3)
      .sort((a, b) => b.recentRegistrations - a.recentRegistrations),
    'This weekend': onDisplay.filter((e) => e.weekend),
    'Near you': onDisplay.filter((e) => distance(e, pos) < 50),
    'Newly added': order(
      onDisplay.filter((e) => e.created >= Date.parse(e.today) - 30 * 86400000),
      'Newly added',
      rank,
    ),
  };
  const used = new Set<string>();
  const shelves = Object.entries(groups)
    .flatMap(([title, list]) => {
      const batch = list.filter((e) => !used.has(e.id)).slice(0, 3);
      if (batch.length < 2) return [];
      batch.forEach((e) => used.add(e.id));
      return [{ title, batch }];
    })
    .slice(0, onDisplay.length < 12 ? 1 : onDisplay.length < 24 ? 2 : 3);
  const group = Object.hasOwn(groups, f.group) ? groups[f.group] : null;
  const filtered = events.filter((e) => matches(e, f, saved, account) && (!group || group.includes(e)));
  const items = order(filtered, sort, rank, pos);
  const filteredMode = !!serialize({ ...f, view: 'Grid', sort: '' }) || f.view !== 'Grid' || !!f.sort;
  // Searches, maps and alternate sort orders need all matching pages.
  const nextRef = useRef(fetchNext);
  useEffect(() => {
    nextRef.current = fetchNext;
  });
  useEffect(() => {
    if (!cursor || failed || fetching || offline) return;
    if (filteredMode || limit >= items.length) void nextRef.current();
  }, [cursor, failed, fetching, offline, filteredMode, limit, items.length]);
  const maps = items.some(point);
  const view = f.view === 'Map' && !maps ? 'List' : f.view;
  const folders = [...new Set(account?.flatMap((s) => s.collections))];
  const notices =
    account
      ?.filter((s) => s.remind)
      .flatMap((s) => {
        const e = events.find((e) => e.id === s.id);
        if (!e) return [];
        const info =
          e.archived || e.availability !== 'Open'
            ? e.availability
            : s.start && s.start !== e.start
              ? 'Time changed'
              : e.days === 0
                ? 'Today'
                : e.days === 1
                  ? 'Tomorrow'
                  : '';
        return info ? [e.name + ' · ' + info] : [];
      }) || [];
  const workspace = '/organizer';
  const tickets = viewer ? '/tickets' : '/login?callbackUrl=/tickets';
  useEffect(() => {
    const sync = () => {
      back(window.scrollY > 480);
      disconnected(!navigator.onLine);
    };
    const raf = requestAnimationFrame(() => {
      setPrefs(stored(scope, preferences));
      const last = stored(scope + '.return', { url: '', y: 0, limit: 12 });
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      if (
        location.href === last.url &&
        (nav?.type === 'back_forward' || document.referrer.includes('/events/') || history.state?.keReturn)
      ) {
        more(last.limit);
        requestAnimationFrame(() => window.scrollTo(0, last.y));
      }
      sync();
    });
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', sync);
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, [scope]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(undefined), 5200);
    return () => clearTimeout(timer);
  }, [notice]);
  const auto = items.length > 12 && limit === 12 && (view === 'Grid' || view === 'List');
  useEffect(() => {
    if (!auto || !sentinel.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) more(24);
      },
      { rootMargin: '100px' },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [auto]);
  function update(patch: Partial<Filters>, jump = false) {
    const next = { ...f, ...patch };
    const q = serialize(next);
    window.history.replaceState(null, '', location.pathname + (q ? '?' + q : ''));
    more(12);
    show('');
    if (jump) requestAnimationFrame(() => results.current?.scrollIntoView({ block: 'start' }));
  }
  function configure(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    remember(scope, next);
  }
  function visit(e: Item) {
    if (!prefs.off) configure({ recent: [e.id, ...prefs.recent.filter((id) => id !== e.id)].slice(0, 30) });
    remember(scope + '.return', { url: location.href, y: window.scrollY, limit });
  }
  function panel(title: string, e?: Item) {
    pick(e);
    show(title);
    nameFolder('');
    if (e) setDraft(account?.find((s) => s.id === e.id));
  }
  function locate() {
    show('');
    if (!navigator.geolocation) {
      notify({ message: 'Location unavailable. Choose a city instead.' });
      return;
    }
    notify({ message: 'Finding your location…' });
    navigator.geolocation.getCurrentPosition(
      (p) => {
        position([p.coords.latitude, p.coords.longitude]);
        update({ sort: 'Nearest', city: [] });
        notify({ message: 'Sorted by approximate distance.' });
      },
      () => notify({ message: 'Location unavailable. Choose a city instead.' }),
      { timeout: 8000 },
    );
  }
  async function toggle(e: Item) {
    const remove = saved.includes(e.id),
      old = account?.find((s) => s.id === e.id);
    if (!(await change(e.id, remove))) {
      notify({ message: 'Couldn’t update saved events. Please try again.' });
      return;
    }
    notify({
      message: remove
        ? 'Removed from saved events'
        : viewer
          ? 'Event saved to your account'
          : 'Event saved on this device',
      undo: remove
        ? async () => {
            notify({
              message: (await change(e.id, false, old)) ? 'Event restored' : 'Couldn’t restore event',
            });
          }
        : undefined,
    });
  }
  function card(e: Item, spot = false, why = false) {
    return (
      <EventCard
        signedIn={!!viewer}
        e={e}
        key={e.id}
        spot={spot}
        registered={library.history.some((h) => h.id === e.id)}
        saved={saved.includes(e.id)}
        toggle={() => toggle(e)}
        panel={(title) => panel(title, e)}
        visit={() => visit(e)}
        reason={why ? rank.find((r) => r.e === e)?.reasons[0] : undefined}
      />
    );
  }
  function category(id: string) {
    update({ category: id ? flip(f.category, id) : [] });
  }
  const chips: { label: string; remove: Partial<Filters> }[] = [
    ...f.category.map((x) => ({
      label: categories.find((c) => c.id === x)?.name || x,
      remove: { category: flip(f.category, x) },
    })),
    ...(['city', 'time', 'access'] as const).flatMap((key) =>
      f[key].map((x) => ({ label: x, remove: { [key]: flip(f[key], x) } })),
    ),
    { label: f.q, remove: { q: '' } },
    { label: f.when, remove: { when: '' } },
    { label: [...new Set([f.from, f.to].filter(Boolean))].join(' – '), remove: { from: '', to: '' } },
    { label: f.open ? 'Available seats' : '', remove: { open: false } },
    { label: f.group, remove: { group: '' } },
    { label: f.ids.length ? 'Shared collection' : '', remove: { ids: [] } },
  ].filter((c) => c.label);
  const reset = () => update({ ...initial, saved: f.saved, archive: f.archive });
  const goSaved = () => {
    update({ ...initial, saved: true });
    window.scrollTo(0, 0);
  };
  const title = f.saved ? 'Saved Events' : f.ids.length ? 'Shared Events' : 'Discover Events';
  return (
    <div
      id="ke"
      className={[
        prefs.contrast ? 'contrast' : '',
        prefs.large ? 'large' : '',
        prefs.underline ? 'underline' : '',
      ].join(' ')}
    >
      <a className="skip" href="#ke-results">
        Skip to results
      </a>
      <header>
        <div className="inner row">
          <Link className="brand" href="/">
            <Image width={746} height={192} src="/home/logo.svg" alt="Karyakram home" priority />
          </Link>
          <nav className="row" aria-label="Main">
            <Link href="/">Home</Link>
            <Link href="/events" aria-current={!f.saved ? 'page' : undefined}>
              Explore Events
            </Link>
            <Link href="/#km-how">How It Works</Link>
            <Link href="/#km-about">About Us</Link>
          </nav>
          <div className="row account">
            <button className="book" onClick={goSaved} aria-label="Saved events" aria-pressed={f.saved}>
              <Bookmark />
              <span>Saved</span>
            </button>
            {viewer ? (
              <button onClick={() => panel('My account')}>
                <UserRound />
                {viewer.name?.split(' ')[0] || 'Account'}
                <ChevronDown />
              </button>
            ) : (
              <>
                <Link className="login" href="/login?callbackUrl=/events">
                  Sign In
                </Link>
                <Link href="/register" className="solid">
                  Get Started
                </Link>
              </>
            )}
          </div>
          <button className="hamb" aria-label="Menu" onClick={() => panel(viewer ? 'My account' : 'Menu')}>
            <Menu />
          </button>
        </div>
      </header>
      {fetching && (
        <div className="alert" role="status">
          Loading more events…
        </div>
      )}
      {failed && (
        <div className="alert" role="alert">
          Some events could not be loaded. <button onClick={fetchNext}>Try again</button>
        </div>
      )}
      {offline && (
        <div className="alert" role="alert">
          You’re offline. Showing previously loaded events.
        </div>
      )}
      <section className="mast">
        <div className="inner">
          <Palace />
          <h1>{title}</h1>
          <p>
            {f.saved
              ? 'Keep your favourite gatherings in one place.'
              : f.ids.length
                ? 'A selection shared with you.'
                : 'Find something worth experiencing.'}
          </p>
        </div>
      </section>
      <div className={'sticky' + (top ? ' pinned' : '')}>
        <div className="inner">
          <Search key={f.q} items={onDisplay} f={f} change={update} panel={panel} scope={scope} />
        </div>
      </div>
      <div className="category">
        <div className="inner catRow">
          <button aria-pressed={!f.category.length} onClick={() => category('')}>
            <LayoutGrid />
            All Events
          </button>
          {categories.map((c) => (
            <button key={c.id} aria-pressed={f.category.includes(c.id)} onClick={() => category(c.id)}>
              <Image src={'/home/icons/' + c.icon + '.svg'} alt="" width={44} height={44} />
              {c.name}
            </button>
          ))}
          <button className="allCats" onClick={() => panel('Filters')}>
            View all
            <ArrowRight />
          </button>
        </div>
      </div>
      <div className="inner content">
        {viewer && guest.length > 0 && (
          <div className="import row wrap">
            You have events saved on this device.{' '}
            <button
              disabled={busy}
              className="text"
              onClick={async () => {
                setBusy(true);
                const ok = await importGuest();
                setBusy(false);
                notify({ message: ok ? 'Saved events imported' : 'Some events could not be imported' });
              }}
            >
              {busy ? 'Importing…' : 'Import to account'}
            </button>
          </div>
        )}
        {notices.map((text, i) => (
          <p className="alert" key={i}>
            {text}
          </p>
        ))}
        {!filteredMode &&
          shelves.map(({ title, batch }, i) => (
            <section className="shelf" key={title}>
              <div className="heading">
                <h2>{title}</h2>
                <div className="row">
                  <button
                    className="text"
                    onClick={() =>
                      update(
                        {
                          group: title,
                          sort:
                            title === 'Newly added'
                              ? 'Newly added'
                              : title === 'Trending now'
                                ? 'Most popular'
                                : '',
                        },
                        true,
                      )
                    }
                  >
                    View all <ArrowRight />
                  </button>
                  <button
                    className="arrow"
                    aria-label={'Previous ' + title}
                    onClick={(ev) =>
                      ev.currentTarget.closest('section')?.querySelector('.rail')?.scrollBy({ left: -275 })
                    }
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    className="arrow"
                    aria-label={'Next ' + title}
                    onClick={(ev) =>
                      ev.currentTarget.closest('section')?.querySelector('.rail')?.scrollBy({ left: 275 })
                    }
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>
              <div className={'rail ' + (i ? 'listing' : '') + ' n' + batch.length}>
                {batch.map((e) => card(e, !i, title === 'Picked for you'))}
              </div>
            </section>
          ))}
        <section id="ke-results" ref={results} tabIndex={-1}>
          <div className="heading tools">
            <h2>
              {f.archive
                ? 'Archive'
                : f.saved
                  ? 'My saved events'
                  : group
                    ? f.group
                    : chips.length
                      ? 'Search results'
                      : 'All events'}{' '}
              <small aria-live="polite">{items.length}</small>
            </h2>
            <div className="row controls">
              <button className="chip" onClick={() => panel('Filters')}>
                <SlidersHorizontal />
                Filters{chips.length ? ' · ' + chips.length : ''}
              </button>
              <label className="chip sort">
                <ArrowUpDown />
                <select
                  value={sort}
                  aria-label="Sort events"
                  onChange={(e) => update({ sort: e.target.value }, true)}
                >
                  {sorts.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <div className="row views">
                {views.map((x, i) => {
                  const Icon = icons[i];
                  return x === 'Map' && !maps ? null : (
                    <button
                      key={x}
                      aria-label={x + ' view'}
                      title={x + ' view'}
                      aria-pressed={view === x}
                      onClick={() => update({ view: x }, true)}
                    >
                      <Icon />
                    </button>
                  );
                })}
              </div>
              <button
                aria-label="Personalization and accessibility"
                className="settings"
                onClick={() => panel('Preferences')}
              >
                <Settings2 />
              </button>
            </div>
          </div>
          {f.saved && (
            <div className="row wrap">
              <button
                className="chip"
                aria-pressed={!f.archive}
                onClick={() => update({ ...initial, saved: true })}
              >
                Upcoming
              </button>
              {viewer && (
                <button
                  className="chip"
                  aria-pressed={f.archive}
                  onClick={() => update({ ...initial, saved: true, archive: true })}
                >
                  Archive
                </button>
              )}
              {folders.map((x) => (
                <button
                  key={x}
                  className="chip"
                  aria-pressed={x === f.collection}
                  onClick={() => update({ collection: f.collection === x ? '' : x })}
                >
                  {x}
                </button>
              ))}
              {!!items.length && !f.archive && (
                <button className="text" onClick={() => panel('Share collection')}>
                  <Share2 /> Share collection
                </button>
              )}
              <Link href="/events" className="text">
                Explore events
              </Link>
            </div>
          )}
          <div className="row wrap quick">
            {!chips.length &&
              !f.archive &&
              dates
                .slice(0, 3)
                .filter((d) => items.some((e) => matches(e, { ...f, when: d }, saved, account)))
                .map((d) => (
                  <button className="chip" key={d} onClick={() => update({ when: d }, true)}>
                    {d}
                  </button>
                ))}
            {!chips.length && !f.archive && items.some((e) => e.remaining <= 0) && (
              <button className="chip" onClick={() => update({ open: true }, true)}>
                Available only
              </button>
            )}
            {chips.map(({ label, remove }, i) => (
              <button className="chip active" key={i} onClick={() => update(remove)}>
                {label}
                <X />
              </button>
            ))}
            {!!chips.length && (
              <button className="text" onClick={reset}>
                Clear all
              </button>
            )}
          </div>
          {!items.length ? (
            <div className="empty">
              <Flower2 />
              <h3>
                {!onDisplay.length
                  ? 'No upcoming events yet'
                  : f.saved && !chips.length
                    ? 'Nothing saved here yet'
                    : 'No matching events'}
              </h3>
              <p>
                {f.saved
                  ? 'Use the bookmark on an event to keep it here.'
                  : onDisplay.length
                    ? 'Try a different date or explore another city.'
                    : 'Check back for new gatherings.'}
              </p>
              {!!onDisplay.length && (
                <button className="solid" onClick={() => update(initial)}>
                  Explore all events
                </button>
              )}
            </div>
          ) : view === 'Calendar' ? (
            <Calendar key={items[0]?.id} items={items} render={(e) => card(e)} />
          ) : view === 'Map' ? (
            <Locations items={items} render={(e) => card(e)} />
          ) : (
            <>
              <div className={view === 'List' ? 'listing' : 'cards'}>
                {items
                  .slice(0, limit)
                  .map((e) => card(e, false, sort === 'Recommended' && picks.includes(e)))}
              </div>
              <div className="count" ref={sentinel}>
                <span role="status">
                  Showing {Math.min(items.length, limit)} of {items.length}
                  {cursor ? '+' : ''} events
                </span>
                {limit < items.length && (
                  <button className="chip" onClick={() => more(limit + 12)}>
                    Load more <ChevronDown />
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      <footer>
        <div className="inner">
          <Link href="/" className="brand">
            <Image src="/home/logo-light.svg" width={746} height={192} alt="Karyakram home" />
          </Link>
          <div>
            <b>Discover</b>
            <Link href="/events">Explore Events</Link>
            <button onClick={goSaved}>Saved Events</button>
            <a href={tickets}>My Tickets</a>
          </div>
          <div>
            <b>Organize</b>
            <a href={viewer ? workspace : '/organizer'}>Organizer workspace</a>
            <Link href="/#km-how">How It Works</Link>
          </div>
          <div>
            <b>Karyakram</b>
            <Link href="/#km-about">About Us</Link>
            <button onClick={() => panel('Preferences')}>Preferences</button>
            <a href="#ke">Back to top ↑</a>
          </div>
        </div>
      </footer>
      <nav className="mobile" aria-label="Mobile navigation">
        <Link href="/">
          <House />
          Home
        </Link>
        <Link href="/events" aria-current={!f.saved ? 'page' : undefined}>
          <Compass />
          Explore
        </Link>
        <button onClick={goSaved} aria-pressed={f.saved}>
          <Bookmark />
          Saved
        </button>
        <a href={tickets}>
          <Ticket />
          My Events
        </a>
        <button onClick={() => panel(viewer ? 'My account' : 'Menu')}>
          <UserRound />
          Profile
        </button>
      </nav>
      {top && (
        <a className="up" href="#ke" aria-label="Back to top">
          <ArrowUp />
        </a>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice.message}
          {notice.undo && <button onClick={notice.undo}>Undo</button>}
        </div>
      )}
      {dialog && (
        <Sheet title={dialog} close={() => show('')} key={dialog}>
          {['Filters', 'Choose cities', 'Choose dates'].includes(dialog) && (
            <FilterPanel
              panel={dialog}
              items={group || events}
              value={f}
              saved={saved}
              account={account}
              apply={(x) => update(x, true)}
              locate={locate}
            />
          )}
          {dialog.startsWith('Share') && <Share event={selected} ids={items.map((e) => e.id)} />}
          {selected && dialog === 'Accessibility' && (
            <>
              <h3>{selected.name}</h3>
              <p>As reported by the organizer</p>
              {features.map((x) => (
                <div key={x} className="access">
                  {x}
                  <strong>
                    {selected.access.includes(x)
                      ? 'Available'
                      : selected.unavailable.includes(x)
                        ? 'Unavailable'
                        : 'Information not provided'}
                  </strong>
                </div>
              ))}
            </>
          )}
          {selected && dialog === 'Why this event?' && (
            <>
              <h3>{selected.name}</h3>
              {rank
                .find((r) => r.e === selected)
                ?.reasons.map((x) => (
                  <p key={x}>{x}</p>
                ))}
              <button
                className="chip"
                onClick={() => {
                  configure({ hidden: flip(prefs.hidden, selected.id) });
                  show('');
                }}
              >
                Not interested
              </button>
              <button className="text" onClick={() => panel('Preferences')}>
                Manage recommendations
              </button>
            </>
          )}
          {dialog === 'Manage bookmark' && draft && selected && (
            <>
              <h3>{selected.name}</h3>
              <p>Choose one or more collections.</p>
              <Choices
                options={[...new Set([...folders, ...draft.collections])]}
                selected={draft.collections}
                onChange={(collections) => setDraft({ ...draft, collections })}
              />
              <input
                value={folder}
                placeholder="New collection"
                aria-label="New collection"
                maxLength={48}
                onChange={(ev) => nameFolder(ev.target.value)}
              />
              <label>
                <input
                  type="checkbox"
                  checked={draft.remind}
                  onChange={() => setDraft({ ...draft, remind: !draft.remind })}
                />{' '}
                Show reminders and changes when I visit Events
              </label>
              <button
                className="solid"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const collections = [...new Set([...draft.collections, folder.trim()].filter(Boolean))];
                  const ok = await change(draft.id, false, { ...draft, collections });
                  setBusy(false);
                  show('');
                  notify({ message: ok ? 'Bookmark updated' : 'Couldn’t update your bookmark. Try again.' });
                }}
              >
                {busy ? 'Saving…' : 'Save changes'}
              </button>
            </>
          )}
          {dialog === 'Preferences' && (
            <>
              <h3>Personalization</h3>
              <p>Choose what you enjoy. Interests and viewing history stay in this browser.</p>
              <label>
                <input
                  type="checkbox"
                  checked={!prefs.off}
                  onChange={() => {
                    configure({ off: !prefs.off });
                  }}
                />{' '}
                Personalize events
              </label>
              {!prefs.off && (
                <div className="row wrap">
                  {categories.map((c) => (
                    <button
                      className="chip"
                      key={c.id}
                      aria-pressed={prefs.interests.includes(c.id)}
                      onClick={() => configure({ interests: flip(prefs.interests, c.id) })}
                    >
                      {prefs.interests.includes(c.id) && <Check />}
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
              <button
                className="text"
                onClick={() => {
                  configure({ recent: [] });
                  remember(scope + '.search', []);
                }}
              >
                Clear recent views and searches
              </button>
              <button className="text" onClick={() => configure({ recent: [], interests: [], hidden: [] })}>
                Reset interests and hidden events
              </button>
              <h3>Reading preferences</h3>
              {(['contrast', 'large', 'underline'] as const).map((key, i) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={() => configure({ [key]: !prefs[key] })}
                  />{' '}
                  {['Higher contrast', 'Larger text', 'Underline links'][i]}
                </label>
              ))}
              <button className="solid" onClick={() => show('')}>
                Done
              </button>
            </>
          )}
          {(dialog === 'Menu' || dialog === 'My account') && (
            <div className="menuList">
              {viewer ? (
                <>
                  <h3>{viewer.name}</h3>
                  <a href={tickets}>My tickets</a>
                  <Link href="/alerts">Alerts</Link>
                  <a href={workspace}>Organizer workspace</a>
                </>
              ) : (
                <>
                  <Link className="solid" href="/login?callbackUrl=/events">
                    Sign In
                  </Link>
                  <Link href="/register">Get Started</Link>
                </>
              )}
              <button onClick={goSaved}>Saved events</button>
              <button onClick={() => panel('Preferences')}>Personalization & accessibility</button>
              <Link href="/#km-how">How It Works</Link>
              <Link href="/#km-about">About Us</Link>
              {viewer && <button onClick={() => signOut({ callbackUrl: '/events' })}>Sign out</button>}
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
