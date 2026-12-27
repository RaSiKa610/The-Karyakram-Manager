import type { Library, UpcomingEvent as Item } from '@/lib/upcomingEvents';
export type { Item };
export const categoriesOfTime = ['Morning', 'Afternoon', 'Evening', 'Night'];
export const dates = [
  'Today',
  'Tomorrow',
  'This Weekend',
  'Next Weekend',
  'Next 7 Days',
  'This Month',
  'Next Month',
];
export const views = ['Grid', 'List', 'Calendar', 'Map'] as const;
export const initial = {
  q: '',
  category: [] as string[],
  city: [] as string[],
  when: '',
  from: '',
  to: '',
  time: [] as string[],
  access: [] as string[],
  open: false,
  saved: false,
  archive: false,
  collection: '',
  group: '',
  sort: '',
  view: 'Grid',
  ids: [] as string[],
};
export type Filters = typeof initial;
export const preferences = {
  interests: [] as string[],
  hidden: [] as string[],
  recent: [] as string[],
  off: false,
  contrast: false,
  large: false,
  underline: false,
};
export type Preferences = typeof preferences;
export const flip = (a: string[], v: string) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);
export function parse(p: URLSearchParams) {
  const next = { ...initial };
  for (const key of Object.keys(initial) as (keyof Filters)[]) {
    const v = p.get(key);
    if (!v) continue;
    if (Array.isArray(initial[key])) Object.assign(next, { [key]: p.getAll(key) });
    else Object.assign(next, { [key]: typeof initial[key] === 'boolean' ? v === '1' : v });
  }
  if (!views.some((v) => v === next.view)) next.view = 'Grid';
  if (!dates.includes(next.when)) next.when = '';
  for (const k of ['from', 'to'] as const) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next[k]) || !Number.isFinite(Date.parse(next[k]))) next[k] = '';
  }
  if (!next.saved) next.archive = false;
  return next;
}
export function serialize(f: Filters) {
  const p = new URLSearchParams();
  for (const [key, val] of Object.entries(f)) {
    if (Array.isArray(val)) val.forEach((x) => p.append(key, x));
    else if (val && val !== initial[key as keyof Filters]) p.set(key, val === true ? '1' : val);
  }
  return p.toString();
}
export function dateMatch(e: Item, when: string) {
  switch (when) {
    case 'Today':
      return e.days === 0;
    case 'Tomorrow':
      return e.days === 1;
    case 'This Weekend':
      return e.weekend;
    case 'Next Weekend':
      return e.nextWeekend;
    case 'Next 7 Days':
      return e.days >= 0 && e.days < 7;
    case 'This Month':
      return e.thisMonth;
    case 'Next Month': {
      const d = new Date(e.today);
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + 1);
      return e.localDate.startsWith(d.toISOString().slice(0, 7));
    }
    default:
      return true;
  }
}
export function matches(e: Item, f: Filters, saved: string[], account: Library['saved'] | null) {
  const time = categoriesOfTime[e.hour < 6 ? 3 : e.hour < 12 ? 0 : e.hour < 17 ? 1 : e.hour < 21 ? 2 : 3];
  const words = [e.name, e.location, e.venue, e.description, e.label, e.host].join(' ').toLowerCase();
  return (
    e.archived === f.archive &&
    (!f.saved || saved.includes(e.id)) &&
    (!f.collection || account?.some((s) => s.id === e.id && s.collections.includes(f.collection))) &&
    (!f.ids.length || f.ids.includes(e.id)) &&
    (!f.category.length || f.category.includes(e.category)) &&
    (!f.city.length || f.city.includes(e.location)) &&
    (!f.time.length || f.time.includes(time)) &&
    (!f.open || e.remaining > 0) &&
    (!f.from || e.localDate >= f.from) &&
    (!f.to || e.localDate <= f.to) &&
    dateMatch(e, f.when) &&
    f.access.every((x) => e.access.includes(x)) &&
    f.q
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .every((x) => words.includes(x))
  );
}
// City reference points are approximate, never presented as venue pins.
export type Point = [number, number];
const centers: Record<string, Point> = {
  Mumbai: [19.076, 72.878],
  Pune: [18.52, 73.857],
  Jaipur: [26.912, 75.787],
  Delhi: [28.61, 77.21],
  Bengaluru: [12.972, 77.595],
  Hyderabad: [17.385, 78.487],
  Chennai: [13.083, 80.271],
  Kolkata: [22.573, 88.364],
};
export function point(e: Item): Point | undefined {
  if (e.online) return;
  if (e.lat != null && e.lng != null) return [e.lat, e.lng];
  return Object.hasOwn(centers, e.location) ? centers[e.location] : undefined;
}
export function distance(e: Item, p?: Point) {
  const c = point(e);
  if (!c || !p) return Infinity;
  const k = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(((p[0] - c[0]) * k) / 2) ** 2 +
            Math.cos(p[0] * k) * Math.cos(c[0] * k) * Math.sin(((p[1] - c[1]) * k) / 2) ** 2,
        ),
      ),
    )
  );
}
export function recommend(
  events: Item[],
  prefs: Preferences,
  history: Library['history'],
  saved: string[],
  pos?: Point,
) {
  const liked = events.filter((e) => saved.includes(e.id));
  const viewed = events.filter((e) => prefs.recent.includes(e.id));
  const joined = events.filter((e) => history.some((h) => h.id === e.id));
  return events
    .map((e) => {
      let score = 0;
      const reasons: string[] = [];
      const past = history.filter((h) => h.category === e.category);
      if (prefs.interests.includes(e.category)) {
        score += 30;
        reasons.push('You chose ' + e.label + ' as an interest.');
      }
      if (past.length) {
        score += past.some((h) => h.attended) ? 27 : 25;
        reasons.push('You registered for another event in this category.');
      }
      if (liked.some((x) => x.category === e.category && x.id !== e.id)) {
        score += 15;
        reasons.push('Similar to an event you saved.');
      }
      if (viewed.some((x) => x.category === e.category && x.id !== e.id)) {
        score += 4;
        reasons.push('Related to an event you recently viewed.');
      }
      if (distance(e, pos) < 50) {
        score += 15;
        reasons.push('In or near your area.');
      }
      if (e.weekend) score += 10;
      if (!past.length && !liked.some((x) => x.category === e.category)) score += 5;
      const eligible =
        !prefs.off &&
        !prefs.hidden.includes(e.id) &&
        !e.archived &&
        e.remaining > 0 &&
        !joined.some((x) => x.start < e.end && x.end > e.start);
      return { e, reasons, score: eligible ? score : -1 };
    })
    .sort((a, b) => b.score - a.score);
}
export function order(items: Item[], sort: string, rank: ReturnType<typeof recommend>, pos?: Point) {
  const scores = new Map(rank.map((r) => [r.e.id, r.score]));
  return [...items].sort((a, b) => {
    switch (sort) {
      case 'Recommended':
        return (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
      case 'Latest first':
        return b.start - a.start;
      case 'Newly added':
        return b.created - a.created;
      case 'Most popular':
        return b.registrations - a.registrations;
      case 'Most seats left':
        return b.remaining - a.remaining;
      case 'Nearest':
        return distance(a, pos) - distance(b, pos);
      default:
        return a.start - b.start;
    }
  });
}
export function stored<T extends object>(key: string, fallback: T): T {
  try {
    const data = JSON.parse(localStorage.getItem(key) || 'null');
    if (!data || typeof data !== 'object') return fallback;
    if (Array.isArray(fallback))
      return Array.isArray(data) && data.every((x) => typeof x === 'string') ? (data as T) : fallback;
    const result = { ...fallback };
    for (const [k, v] of Object.entries(fallback as object)) {
      if (
        Array.isArray(v)
          ? Array.isArray(data[k]) && data[k].every((x: unknown) => typeof x === 'string')
          : typeof data[k] === typeof v
      )
        Object.assign(result, { [k]: data[k] });
    }
    return result;
  } catch {
    return fallback;
  }
}
export function remember(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
