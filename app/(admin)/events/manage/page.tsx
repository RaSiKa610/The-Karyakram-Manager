import { reports } from '@/lib/api/pages';
import { requireOrganizer } from '@/lib/access';
import { eventDate } from '@/lib/time';
import Link from 'next/link';

export default async function ManageEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { user } = await requireOrganizer();
  const number = Number((await searchParams).page);
  const { events, meta } = await reports(
    user,
    Number.isInteger(number) && number > 0 && number <= 100000 ? number : 1,
    20,
  );

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto' }}>
      <header
        style={{
          marginBottom: '2.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <h1 style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>Manage Events</h1>
          <p style={{ color: 'var(--text-secondary)' }}>View and manage events across your workspaces.</p>
        </div>
        <Link href="/events/new" className="btn btn-primary">
          + New Event
        </Link>
      </header>

      <div className="glass-card" style={{ padding: '0', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr
              style={{ borderBottom: '1px solid var(--glass-border)', background: 'rgba(255,255,255,0.05)' }}
            >
              <th
                style={{
                  padding: '1.25rem 1.5rem',
                  textAlign: 'left',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                Event Name
              </th>
              <th
                style={{
                  padding: '1.25rem 1.5rem',
                  textAlign: 'left',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                Date
              </th>
              <th
                style={{
                  padding: '1.25rem 1.5rem',
                  textAlign: 'left',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                Venue
              </th>
              <th
                style={{
                  padding: '1.25rem 1.5rem',
                  textAlign: 'left',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                Status
              </th>
              <th
                style={{
                  padding: '1.25rem 1.5rem',
                  textAlign: 'right',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No events found.
                </td>
              </tr>
            ) : (
              events.map((event) => (
                <tr key={event.id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                  <td style={{ padding: '1.25rem 1.5rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                    {event.name}
                    <br />
                    <small>{event.organization.name}</small>
                  </td>
                  <td style={{ padding: '1.25rem 1.5rem', color: 'var(--text-secondary)' }}>
                    {eventDate(event.startTime, event.timeZone)}
                  </td>
                  <td style={{ padding: '1.25rem 1.5rem', color: 'var(--text-secondary)' }}>
                    {event.venueName}
                  </td>
                  <td style={{ padding: '1.25rem 1.5rem' }}>
                    <span
                      style={{
                        fontSize: '0.8rem',
                        padding: '0.3rem 0.75rem',
                        borderRadius: '20px',
                        background: 'rgba(255,255,255,0.1)',
                        color: 'var(--text-primary)',
                        fontWeight: 500,
                      }}
                    >
                      {event.endTime < new Date() && event.status === 'UPCOMING' ? 'ENDED' : event.status}
                    </span>
                  </td>
                  <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                    <Link
                      href={`/events/manage/${event.id}`}
                      className="btn btn-outline"
                      style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}
                    >
                      Manage
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <nav aria-label="Report pages" style={{ display: 'flex', gap: 18, padding: 16 }}>
          {meta.page > 1 && <Link href={'?page=' + (meta.page - 1)}>Previous</Link>}
          <span>{meta.total} events</span>
          {meta.page < meta.pages && <Link href={'?page=' + (meta.page + 1)}>Next</Link>}
        </nav>
      </div>
    </div>
  );
}
