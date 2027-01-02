'use client';

import { useLiveEvent } from '@/components/useLiveEvent';
import { apiFetch } from '@/lib/api/client';
import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import type { LiveEvent } from '@/types/live';
import Link from 'next/link';

export default function EventMapDashboard() {
  const { id } = useParams();
  const [eventData, setEventData] = useState<LiveEvent['event'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastType, setBroadcastType] = useState('INFO');
  const [broadcasting, setBroadcasting] = useState(false);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastMsg) return;
    setBroadcasting(true);
    try {
      const res = await apiFetch('/api/v1/admin/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: id, type: broadcastType, message: broadcastMsg }),
      });
      if (res.ok) {
        setBroadcastMsg('');
        alert('Dispatched successfully!');
      } else {
        alert('Unable to send broadcast.');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setBroadcasting(false);
    }
  };

  const revision = useLiveEvent(String(id), 'operations', true);
  useEffect(() => {
    let cancelled = false;
    const fetchLiveStats = async () => {
      if (cancelled) return;
      try {
        const res = await apiFetch(`/api/v1/admin/events/${id}/live`);
        if (cancelled) return;
        if (res.status === 403 || res.status === 401) {
          setEventData(null);
        }
        if (res.ok) {
          const data = await res.json();
          if (cancelled) return;
          setEventData(data.event);
          setLastUpdated(new Date());
        }
      } catch (err) {
        console.error('Error polling live stats:', err);
      }
    };
    fetchLiveStats().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id, revision]);

  if (loading)
    return (
      <div style={{ textAlign: 'center', padding: '5rem' }}>
        <div className="royal-loader">Loading attendance…</div>
      </div>
    );

  if (!eventData)
    return (
      <p role="alert">
        Attendance is unavailable. <Link href="/dashboard">Back to dashboard</Link>
      </p>
    );
  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
      <header
        style={{
          marginBottom: '2.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <Link
            href={`/events/manage/${id}`}
            style={{
              color: 'var(--text-secondary)',
              textDecoration: 'none',
              fontSize: '0.9rem',
              marginBottom: '0.5rem',
              display: 'block',
            }}
          >
            ← Back to event
          </Link>
          <h1 style={{ fontSize: '2.2rem', marginBottom: '0.25rem' }}>Live attendance · {eventData.name}</h1>
          <p style={{ color: 'var(--text-secondary)' }}>
            Each attendee counts once, even if they attend multiple activities.
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
            Last Sync: {lastUpdated.toLocaleTimeString()}
          </div>
          <Link
            href={`/events/manage/${id}/check-in`}
            className="btn btn-primary"
            style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem' }}
          >
            Open Scan Portal
          </Link>
        </div>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))',
          gap: '1.5rem',
        }}
      >
        <section className="glass-card" style={{ padding: '1.5rem' }}>
          <h2>Attendance overview</h2>
          <dl>
            {[
              ['Total capacity', eventData.totalCapacity],
              ['Reserved places', eventData.currentAttendance],
              ['Unique arrivals', eventData.checkedIn],
              ['Currently inside', eventData.inside ?? 'Unavailable'],
            ].map(([title, value]) => (
              <div
                key={title}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '1rem 0',
                  borderBottom: '1px solid var(--glass-border)',
                }}
              >
                <dt>{title}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div>
          <div
            className="glass-card"
            style={{ padding: '1.5rem', marginTop: '1rem', border: '1px solid var(--btn-primary-bg)' }}
          >
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', color: 'var(--btn-primary-bg)' }}>
              Send an announcement
            </h3>
            <form
              id="announcement"
              onSubmit={handleBroadcast}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
            >
              <select
                value={broadcastType}
                onChange={(e) => setBroadcastType(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.5rem',
                  borderRadius: '8px',
                  background: 'var(--bg-top)',
                  border: '1px solid var(--glass-border)',
                  color: 'var(--text-primary)',
                  fontSize: '0.8rem',
                }}
              >
                <option value="INFO">Information</option>
                <option value="URGENT">Urgent Alert</option>
                <option value="EMERGENCY">Emergency Dispatch</option>
              </select>
              <textarea
                value={broadcastMsg}
                onChange={(e) => setBroadcastMsg(e.target.value)}
                placeholder="Write an update for attendees and staff…"
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  borderRadius: '8px',
                  background: 'var(--bg-top)',
                  border: '1px solid var(--glass-border)',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                  minHeight: '80px',
                  resize: 'none',
                }}
              />
              <button
                type="submit"
                disabled={broadcasting || !broadcastMsg}
                className="btn btn-primary"
                style={{ width: '100%', padding: '0.6rem', fontSize: '0.85rem' }}
              >
                {broadcasting ? 'Issuing...' : 'Issue Dispatch'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
