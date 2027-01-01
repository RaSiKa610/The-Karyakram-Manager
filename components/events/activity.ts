import { remember, stored, preferences } from './model';
const day = 86400000;
type Entry = { value: string; expires: number };
export function recent(key: string) {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    const live: Entry[] = Array.isArray(entries)
      ? entries.filter(
          (x) => typeof x?.value === 'string' && Number.isFinite(x.expires) && x.expires > Date.now(),
        )
      : [];
    remember(key, live);
    return live;
  } catch {
    return [];
  }
}
export function logRecent(key: string, value: string, limit: number) {
  const next = [
    { value, expires: Date.now() + 30 * day },
    ...recent(key).filter((x) => x.value !== value),
  ].slice(0, limit);
  remember(key, next);
  return next;
}
export function activity(id: string, kind: 'view' | 'share', scope?: string) {
  if (kind === 'view' && scope && !stored(scope, preferences).off) logRecent(scope + '.views', id, 30);
  const prior = stored('ke.visitor', { day: '', id: '' });
  const today = new Date().toISOString().slice(0, 10);
  if (!globalThis.crypto?.randomUUID) return;
  const visitor = prior.day === today && prior.id ? prior.id : crypto.randomUUID();
  remember('ke.visitor', { day: today, id: visitor });
  void fetch('/api/v1/discovery/activity', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, kind, visitor }),
    keepalive: true,
  }).catch(() => {});
}
