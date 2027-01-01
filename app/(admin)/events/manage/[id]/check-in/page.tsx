'use client';

import '@/components/events/detail.css';
import { useLiveEvent } from '@/components/useLiveEvent';
import { apiFetch } from '@/lib/api/client';
import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';

import { rulesSchema, type Option } from '@/lib/registrations/rules';
import Link from 'next/link';

export default function StaffCheckInPortal() {
  const [activities, setActivities] = useState<Option[]>([]);
  const [activity, setActivity] = useState('');
  const [exit, setExit] = useState(false);
  const [identity, setIdentity] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const { id } = useParams();
  const [zones, setZones] = useState<any[]>([]);
  const [selectedZone, setSelectedZone] = useState('');
  const [ticketCode, setTicketCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const revision = useLiveEvent(String(id), canManage ? 'operations' : 'staff', zones.length > 0);
  useEffect(() => {
    const fetchZones = async () => {
      const res = await apiFetch(`/api/v1/admin/events/${id}/live`);
      if (res.ok) {
        const data = await res.json();
        setCanManage(data.canManage);
        setActivities(
          rulesSchema.parse(data.event.bookingRules).options.filter((x) => x.kind === 'activity'),
        );
        setZones(data.zones);
        setSelectedZone((prev) =>
          data.zones.some((z: { id: string }) => z.id === prev) ? prev : (data.zones[0]?.id ?? ''),
        );
      } else if (res.status === 403 || res.status === 401) {
        setZones([]);
        setSelectedZone('');
      }
    };
    fetchZones();
  }, [id, revision]);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketCode || !selectedZone) return;

    setLoading(true);
    setStatus(null);

    try {
      const res = await apiFetch('/api/v1/admin/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketCode: ticketCode.trim(),
          activity,
          identity,
          exit,
          zoneId: selectedZone,
          eventId: id,
        }),
      });

      const data = await res.json();

      if (!res.ok) throw new Error(data.error || 'Check-in failed');

      setStatus({ type: 'success', text: (exit ? 'Checked out · ' : 'Checked in · ') + data.attendee });
      setTicketCode('');
      setIdentity(false);
      setZones((prev) =>
        prev.map((z) => (z.id === selectedZone ? { ...z, currentOccupancy: data.currentOccupancy } : z)),
      );
    } catch (err: any) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="event-ops" style={{ maxWidth: '600px', margin: '0 auto' }}>
      <header style={{ marginBottom: '2.5rem', textAlign: 'center' }}>
        <Link
          href={!canManage ? `/staff/events/${id}` : `/events/${id}/map`}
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
        <h1 style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>Event check-in</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Choose the gate and scan an attendee’s pass.</p>
      </header>

      <div className="glass-card" style={{ padding: '2.5rem' }}>
        <form onSubmit={handleCheckIn} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {zones.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <label style={{ fontWeight: 600, fontSize: '0.9rem' }}>Gate zone</label>
              <select
                aria-label="Gate zone"
                value={selectedZone}
                onChange={(e) => setSelectedZone(e.target.value)}
                className="royal-input"
                style={{
                  padding: '0.8rem',
                  borderRadius: '12px',
                  background: 'var(--bg-top)',
                  border: '1px solid var(--glass-border)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">Select a zone...</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} (Cap: {z.capacity - z.currentOccupancy} left)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label>
              Access point{' '}
              <select value={activity} onChange={(e) => setActivity(e.target.value)}>
                <option value="">Main entrance</option>
                {activities.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" checked={exit} onChange={(e) => setExit(e.target.checked)} /> Check out
            </label>
            <label>
              <input type="checkbox" checked={identity} onChange={(e) => setIdentity(e.target.checked)} /> I
              verified the attendee’s photo ID
            </label>
            <label htmlFor="ticketCode">Scan or paste pass code</label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                value={ticketCode}
                onChange={(e) => {
                  setIdentity(false);
                  setTicketCode(e.target.value);
                }}
                id="ticketCode"
                placeholder="K1…"
                autoFocus
                style={{
                  width: '100%',
                  padding: '1.2rem',
                  borderRadius: '12px',
                  background: 'var(--bg-top)',
                  border: '2px solid var(--clover-green)',
                  color: 'var(--text-primary)',
                  fontSize: '1.2rem',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !ticketCode.trim() || !selectedZone}
            className="btn btn-primary"
            style={{ padding: '1.2rem', fontSize: '1.1rem' }}
          >
            {loading ? 'Checking pass…' : exit ? 'Confirm exit' : 'Confirm entry'}
          </button>
        </form>

        {status && (
          <div
            style={{
              marginTop: '2rem',
              padding: '1.5rem',
              borderRadius: '12px',
              textAlign: 'center',
              background: status.type === 'success' ? 'rgba(94, 181, 87, 0.15)' : 'rgba(192, 85, 106, 0.15)',
              border: `1px solid ${status.type === 'success' ? 'rgba(94, 181, 87, 0.4)' : 'rgba(192, 85, 106, 0.4)'}`,
            }}
          >
            <span role="status">{status.type === 'success' ? 'Verified' : 'Check pass'}</span>
            <p
              style={{
                fontWeight: 600,
                color: status.type === 'success' ? '#153d32' : '#841026',
                margin: 0,
              }}
            >
              {status.text}
            </p>
          </div>
        )}
      </div>

      <div style={{ marginTop: '2rem', textAlign: 'center' }}>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Use a QR reader or paste the code from My tickets.
        </p>
      </div>
    </div>
  );
}
