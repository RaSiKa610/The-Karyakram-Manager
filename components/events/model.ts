import type { UpcomingEvent as Item } from '../../lib/upcomingEvents';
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
  radius: '',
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
export function dateMatch(
  e: Pick<Item, 'days' | 'today' | 'localDate' | 'weekend' | 'nextWeekend' | 'thisMonth'>,
  when: string,
) {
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
// City reference points are approximate, never presented as venue pins.
export type Point = [number, number];
export const centers: Record<string, Point> = {
  Mumbai: [19.076, 72.878],
  Pune: [18.52, 73.857],
  Jaipur: [26.912, 75.787],
  Delhi: [28.61, 77.21],
  Bengaluru: [12.972, 77.595],
  Hyderabad: [17.385, 78.487],
  Chennai: [13.083, 80.271],
  Kolkata: [22.573, 88.364],
};
type Located = Pick<Item, 'online' | 'lat' | 'lng' | 'location'>;
export function point(e: Located): Point | undefined {
  if (e.online) return;
  if (e.lat != null && e.lng != null) return [e.lat, e.lng];
  return Object.hasOwn(centers, e.location) ? centers[e.location] : undefined;
}
export function distance(e: Located, p?: Point) {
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
