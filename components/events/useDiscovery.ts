import { useState, useEffect, useRef } from 'react';
import type { Discovery } from '@/lib/discovery/query';
import { apiFetch } from '@/lib/api/client';
import type { Filters, Point } from './model';

export type Context = {
  guest: string[];
  interests: string[];
  views: string[];
  hidden: string[];
  off: boolean;
  point?: Point;
};
export async function search(body: object, signal?: AbortSignal): Promise<Discovery> {
  const result = await apiFetch('/api/v1/events', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await result.json();
  if (!result.ok) throw Error(data.error);
  return { ...data, meta: result.meta };
}
export function useDiscovery(
  first: Discovery,
  filters: Filters,
  context: Context,
  shelves: boolean,
  revision: string,
  offline: boolean,
) {
  const [page, setPage] = useState(first);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const cache = useRef(new Map<string, Discovery>());
  useEffect(() => {
    cache.current.clear();
  }, [revision, context.off, context.views.length]);
  const request = useRef<AbortController | null>(null);
  const key = JSON.stringify({ filters: { ...filters, view: 'Grid' }, ...context, shelves });
  const loaded = useRef('');
  const run = async (more: boolean) => {
    if (offline) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const signal = controller.signal;
    const cached = cache.current.get(key);
    if (!more && cached && loaded.current !== key) setPage(cached);
    setFetching(true);
    setError('');
    try {
      const data = await search({ ...JSON.parse(key), cursor: more ? page.meta.nextCursor : null }, signal);
      if (signal.aborted) return;
      if (more) {
        data.events = Array.from(new Map([...page.events, ...data.events].map((e) => [e.id, e])).values());
        data.reasons = { ...page.reasons, ...data.reasons };
        data.shelves = page.shelves;
      } else if (!context.point && !filters.q) {
        if (cache.current.size >= 8) cache.current.delete(cache.current.keys().next().value!);
        cache.current.set(key, data);
      }
      loaded.current = key;
      setPage(data);
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      if (!signal.aborted) setFetching(false);
    }
  };
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden && navigator.onLine) setRetry((n) => n + 1);
    };
    window.addEventListener('focus', refresh);
    const timer = setInterval(refresh, 15 * 60000);
    return () => {
      window.removeEventListener('focus', refresh);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void latest.current(false), 50);
    return () => {
      clearTimeout(timer);
      request.current?.abort();
    };
  }, [key, revision, retry, offline]);
  return {
    page,
    fetching,
    error,
    fetchNext: () => void run(loaded.current === key && !!page.meta.nextCursor),
  };
}
