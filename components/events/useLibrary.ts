'use client';
import { apiFetch } from '@/lib/api/client';
import { useState, useSyncExternalStore, useRef } from 'react';
import type { Library } from '@/lib/upcomingEvents';
const key = 'karyakram.saved.v1';
function subscribe(notify: () => void) {
  window.addEventListener('storage', notify);
  window.addEventListener('saved-events', notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener('saved-events', notify);
  };
}
function read() {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}
export function useLibrary(initial: Library['saved'] | null) {
  const guest = useSyncExternalStore(subscribe, read, () => '')
    .split(',')
    .filter(Boolean);
  const [account, setAccount] = useState(initial);
  const pending = useRef(new Set<string>());
  const saved = account?.map((s) => s.id) ?? guest;
  function store(ids: string[]) {
    localStorage.setItem(key, ids.join(','));
    window.dispatchEvent(new Event('saved-events'));
  }
  async function change(id: string, remove = false, options?: Library['saved'][number]) {
    if (pending.current.has(id)) return false;
    pending.current.add(id);
    try {
      if (account === null) {
        const current = read()
          .split(',')
          .filter((x) => x && x !== id);
        store(remove ? current : [...current, id]);
      } else {
        const res = await apiFetch('/api/v1/saved', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, remove, ...options }),
        });
        if (!res.ok) return false;
        setAccount((list) => {
          const rest = (list || []).filter((x) => x.id !== id);
          return remove ? rest : [...rest, options ?? { id, collections: [], remind: false, start: 0 }];
        });
      }
      return true;
    } catch {
      return false;
    } finally {
      pending.current.delete(id);
    }
  }
  async function importGuest() {
    let ok = true;
    for (const id of guest) {
      if (!saved.includes(id) && !(await change(id))) {
        ok = false;
        continue;
      }
      try {
        store(
          read()
            .split(',')
            .filter((x) => x !== id),
        );
      } catch {
        ok = false;
      }
    }
    return ok;
  }
  return { guest, account, saved, change, importGuest };
}
