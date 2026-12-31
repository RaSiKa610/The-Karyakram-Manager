'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api/client';

type View = 'operations' | 'staff' | 'attendee';
export function useLiveEvent(id: string, view: View, enabled: boolean) {
  const [revision, bump] = useState(0);
  const update = () => bump((n) => n + 1);
  useEffect(() => {
    if (!enabled || !id) return;
    const url = '/api/v1/events/' + encodeURIComponent(id) + '/updates?view=' + view;
    let source: EventSource | undefined,
      watchdog: ReturnType<typeof setTimeout> | undefined,
      timer: ReturnType<typeof setTimeout> | undefined;
    let terminated = false,
      epoch = 0,
      attempt = 0,
      retryAt = 0;
    const visible = () => !terminated && !document.hidden && navigator.onLine;
    function stop() {
      epoch++;
      clearTimeout(watchdog);
      clearTimeout(timer);
      source?.close();
      source = undefined;
    }
    function later(delay: number) {
      clearTimeout(timer);
      if (visible()) timer = setTimeout(() => void check(), delay);
    }
    function backoff() {
      attempt = Math.min(6, attempt + 1);
      retryAt = Date.now() + Math.min(120000, 3000 * 2 ** attempt) + Math.random() * 2000;
      later(5000);
    }
    function sync(announce = true) {
      update();
      if (announce) window.dispatchEvent(new CustomEvent('karyakram:refresh', { detail: id }));
    }
    async function check() {
      if (!visible()) return;
      const current = ++epoch;
      try {
        const res = await apiFetch(url);
        if (current !== epoch || !visible()) return;
        if (res.status === 401 || res.status === 403) {
          update();
          return;
        }
        if (!res.ok) {
          later(Math.max(15000, Number(res.headers.get('Retry-After') || 0) * 1000));
          return;
        }
        const state = await res.json();
        if (current !== epoch || !visible()) return;
        if (!state.active) {
          if (state.begin > Date.now()) later(Math.min(900000, Math.max(5000, state.begin - Date.now())));
          return;
        }
        if (!state.streaming || !window.EventSource || Date.now() < retryAt) {
          sync();
          later(Math.min(30000, 5000 + attempt * 4000));
          return;
        }
        const channel = new EventSource(url);
        source = channel;
        // Switch to REST if a proxy buffers the stream instead of delivering the first message.
        watchdog = setTimeout(() => {
          if (current === epoch) {
            channel.close();
            source = undefined;
            backoff();
          }
        }, 10000);
        channel.addEventListener('change', (event) => {
          clearTimeout(watchdog);
          if (current !== epoch || !visible()) return;
          attempt = 0;
          sync(JSON.parse((event as MessageEvent).data).alerts);
        });
        channel.onerror = () => {
          clearTimeout(watchdog);
          channel.close();
          if (current === epoch) {
            source = undefined;
            backoff();
          }
        };
      } catch {
        if (current === epoch) backoff();
      }
    }
    function resume() {
      stop();
      if (visible()) {
        update();
        void check();
      }
    }
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    window.addEventListener('offline', resume);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', resume);
    void check();
    return () => {
      terminated = true;
      stop();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', resume);
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('pageshow', resume);
    };
  }, [id, view, enabled]);
  return revision;
}
