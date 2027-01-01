'use client';

import { useLiveEvent } from '@/components/useLiveEvent';
import { apiFetch } from '@/lib/api/client';
import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { LiveEvent } from '@/types/live';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { MapPinned, ScanLine, Users, Megaphone } from 'lucide-react';
import { transact } from '@/components/events/Booking';
import RegistrationSettings from '@/components/events/RegistrationSettings';
import { EditCover } from '@/components/covers/CoverPicker';

type Attendee = { id: string; user: { firstName: string; lastName: string }; _count: { checkIns: number } };
function Roster({ id }: { id: string }) {
  const [rows, setRows] = useState<Attendee[]>([]);
  const [next, setNext] = useState<string | null>('');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, notify] = useState('');
  async function revoke(r: Attendee) {
    if (
      !confirm(
        'Revoke this registration for ' +
          r.user.firstName +
          ' ' +
          r.user.lastName +
          '? This cancels the entire team if they registered together.',
      )
    )
      return;
    setPending(true);
    try {
      await transact(id, { action: 'revoke', registrationId: r.id });
      setRows([]);
      setNext('');
      notify('Registration revoked. Reload attendees to see the updated list.');
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function load() {
    if (pending || next === null) return;
    setPending(true);
    try {
      const res = await apiFetch(
        '/api/v1/admin/events/' +
          id +
          '/attendees?limit=20' +
          (next ? '&cursor=' + encodeURIComponent(next) : ''),
      );
      if (!res.ok) throw Error();
      const data = await res.json();
      setRows((list) => list.concat(data.attendees));
      setNext(res.meta.nextCursor);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="glass-card" style={{ padding: 24, marginTop: 24 }}>
      <h2>Attendees</h2>
      <p role="status">{notice}</p>
      {rows.map((r) => (
        <p key={r.id}>
          {r.user.firstName} {r.user.lastName} · {r._count.checkIns ? 'Admitted' : 'Registered'}{' '}
          <button className="btn btn-outline" disabled={pending} onClick={() => revoke(r)}>
            Revoke registration
          </button>
        </p>
      ))}
      {next === null && !rows.length && <p>No registrations yet.</p>}
      {failed && <p role="alert">Could not load attendees.</p>}
      {next !== null && (
        <button className="btn btn-outline" onClick={load} disabled={pending}>
          {pending ? 'Loading…' : rows.length ? 'Load more' : 'View attendees'}
        </button>
      )}
    </section>
  );
}
export default function EventManagementHub() {
  const { id } = useParams();
  const { data: session } = useSession();
  const [event, setEvent] = useState<LiveEvent['event'] | null>(null);
  const [loading, setLoading] = useState(true);

  const revision = useLiveEvent(String(id), 'operations', true);
  useEffect(() => {
    const fetchEvent = async () => {
      const res = await apiFetch(`/api/v1/admin/events/${id}/live`);
      if (res.ok) {
        const data: LiveEvent = await res.json();
        setEvent(data.event);
      } else if (res.status === 403 || res.status === 401) setEvent(null);
      setLoading(false);
    };
    fetchEvent();
  }, [id, revision]);

  if (loading)
    return (
      <div style={{ textAlign: 'center', padding: '5rem' }}>
        <div className="royal-loader">Opening Hub...</div>
      </div>
    );
  if (!event) return <div style={{ textAlign: 'center', padding: '5rem' }}>Event not found</div>;

  return (
    <div className="event-ops" style={{ maxWidth: '1000px', margin: '0 auto' }}>
      <header style={{ marginBottom: '3rem' }}>
        <Link
          href="/dashboard"
          style={{
            color: 'var(--text-secondary)',
            textDecoration: 'none',
            fontSize: '0.9rem',
            marginBottom: '0.5rem',
            display: 'block',
          }}
        >
          ← Back to Dashboard
        </Link>
        <h1 style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>Management Centre: {event.name}</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Manage registrations, staff and event access.</p>
      </header>

      <EditCover event={event} />
      <RegistrationSettings id={String(id)} />
      {/* Royal Metrics Bar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1.5rem',
          marginBottom: '3rem',
        }}
      >
        <div
          className="glass-card"
          style={{ padding: '1.5rem', borderLeft: '4px solid var(--clover-green)' }}
        >
          <p
            style={{
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '1px',
            }}
          >
            Checked in
          </p>
          <p style={{ fontSize: '2rem', fontWeight: 800 }}>
            {event.checkedIn} / {event.totalCapacity}
          </p>
          <div
            style={{
              width: '100%',
              height: '4px',
              background: 'rgba(255,255,255,0.1)',
              marginTop: '0.5rem',
              borderRadius: '2px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${(event.checkedIn / event.totalCapacity) * 100}%`,
                height: '100%',
                background: 'var(--clover-green)',
              }}
            ></div>
          </div>
        </div>
        <div
          className="glass-card"
          style={{ padding: '1.5rem', borderLeft: '4px solid var(--clover-light)' }}
        >
          <p
            style={{
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '1px',
            }}
          >
            Reservation spots left
          </p>
          <p style={{ fontSize: '2rem', fontWeight: 800 }}>
            {Math.max(0, event.totalCapacity - event.currentAttendance)}
          </p>
        </div>
      </div>

      <div
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '2rem' }}
      >
        {/* Live Map Card */}
        <Link href={`/events/${id}/map`} style={{ textDecoration: 'none' }}>
          <div
            className="glass-card"
            style={{
              padding: '2rem',
              height: '100%',
              transition: 'all 0.3s ease',
              cursor: 'pointer',
              border: '2px solid var(--clover-green)',
              boxShadow: '0 0 20px rgba(94, 181, 87, 0.2)',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = 'translateY(-10px)';
              e.currentTarget.style.boxShadow = '0 0 30px rgba(94, 181, 87, 0.4)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 0 20px rgba(94, 181, 87, 0.2)';
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                marginBottom: '1.5rem',
              }}
            >
              <div style={{ fontSize: '3rem' }}>
                <MapPinned />
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  background: 'rgba(94, 181, 87, 0.2)',
                  padding: '0.25rem 0.75rem',
                  borderRadius: '20px',
                  fontSize: '0.75rem',
                  color: 'var(--clover-light)',
                  fontWeight: 800,
                }}
              >
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    background: 'var(--clover-green)',
                    borderRadius: '50%',
                    boxShadow: '0 0 8px var(--clover-green)',
                    animation: 'pulse 1.5s infinite',
                  }}
                ></span>
                LIVE
              </div>
            </div>
            <h2 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>Zone check-ins</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
              Compare check-ins with each zone’s capacity and send event updates.
            </p>
            <div
              style={{
                marginTop: '2rem',
                color: 'var(--clover-light)',
                fontWeight: 800,
                textTransform: 'uppercase',
                fontSize: '0.8rem',
                letterSpacing: '1px',
              }}
            >
              Open Visualizer Dashboard →
            </div>
          </div>
        </Link>
        <style>{`
          @keyframes pulse {
            0% { transform: scale(1); opacity: 1; }
            50% { transform: scale(1.5); opacity: 0.5; }
            100% { transform: scale(1); opacity: 1; }
          }
        `}</style>

        {/* Scan Portal Card */}
        <Link href={`/events/manage/${id}/check-in`} style={{ textDecoration: 'none' }}>
          <div
            className="glass-card"
            style={{ padding: '2rem', height: '100%', transition: 'transform 0.3s ease', cursor: 'pointer' }}
            onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-10px)')}
            onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
          >
            <div style={{ fontSize: '3rem', marginBottom: '1.5rem' }}>
              <ScanLine />
            </div>
            <h2 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>Admission Portal</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
              Verify signed passes, record exits and check activity access.
            </p>
            <div style={{ marginTop: '2rem', color: 'var(--btn-primary-bg)', fontWeight: 700 }}>
              Open Scanner →
            </div>
          </div>
        </Link>

        {(session?.user.hasWorkspace || session?.user.role === 'ADMIN') && (
          <Link href={`/events/manage/${id}/staff`} style={{ textDecoration: 'none' }}>
            <div
              className="glass-card"
              style={{
                padding: '2rem',
                height: '100%',
                transition: 'transform 0.3s ease',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-10px)')}
              onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
            >
              <div style={{ fontSize: '3rem', marginBottom: '1.5rem' }}>
                <Users />
              </div>
              <h2 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>Staff & shifts</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
                Invite staff and assign shifts to each zone.
              </p>
              <div style={{ marginTop: '2rem', color: 'var(--btn-primary-bg)', fontWeight: 700 }}>
                Manage Staff →
              </div>
            </div>
          </Link>
        )}

        {/* Info Card */}
        <div
          className="glass-card"
          style={{
            padding: '2rem',
            background: 'rgba(212, 175, 55, 0.05)',
            border: '1px dashed var(--clover-light)',
          }}
        >
          <div style={{ fontSize: '3rem', marginBottom: '1.5rem' }}>
            <Megaphone />
          </div>
          <h2 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>Announcements</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
            Issue emergency broadcasts and urgent notifications to registered attendees and assigned staff.
          </p>
          <p style={{ marginTop: '1.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            * Broadcast directly from the Live Map dashboard.
          </p>
        </div>
      </div>
      <Roster key={event.id} id={event.id} />
    </div>
  );
}
