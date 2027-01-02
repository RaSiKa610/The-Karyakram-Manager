import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { CircleCheck, CircleDashed, ArrowUpRight } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { pastEvents } from '@/lib/registrations/visibility';
import { eventDate, eventTime } from '@/lib/time';
import { EventFrame } from '@/components/events/Booking';
import CoverArt from '@/components/covers/CoverArt';
import styles from './history.module.css';

export const metadata = { title: 'Event history | Karyakram' };
export const dynamic = 'force-dynamic';
const size = 20;
export default async function EventHistory({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login?callbackUrl=/tickets/history');
  const page = Number((await searchParams).page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) redirect('/tickets/history');
  // Keep pass codes, team codes and form responses out of the history payload.
  const rows = await prisma.registration.findMany({
    where: { userId: session.user.id, status: 'APPROVED', event: pastEvents(new Date()) },
    select: {
      event: {
        select: {
          id: true,
          name: true,
          online: true,
          venueName: true,
          startTime: true,
          timeZone: true,
          category: true,
          bannerImageUrl: true,
          coverX: true,
          coverY: true,
          coverZoom: true,
          coverShade: true,
        },
      },
      checkIns: { orderBy: { timestamp: 'asc' }, take: 1, select: { timestamp: true } },
    },
    orderBy: [{ event: { endTime: 'desc' } }, { id: 'desc' }],
    skip: (page - 1) * size,
    take: size + 1,
  });
  return (
    <EventFrame>
      <div className="wrap wallet">
        <div className="eyebrow">Karyakram</div>
        <h1>Event history</h1>
        <p>Attendance is based on your first recorded entry. If a scan is missing, contact the organizer.</p>
        {!rows.length && (
          <div className={styles.empty}>
            <h2>{page === 1 ? 'No past events yet' : 'No more events'}</h2>
            {page === 1 && (
              <>
                <p>Your confirmed events will appear here when they end.</p>
                <Link className="outline" href="/events">
                  Explore events
                </Link>
              </>
            )}
          </div>
        )}
        <ul className={styles.list}>
          {rows.slice(0, size).map(({ event, checkIns }) => {
            const first = checkIns[0]?.timestamp;
            return (
              <li key={event.id} className={styles.entry}>
                <div className={styles.art}>
                  <CoverArt event={event} fill thumbnail />
                </div>
                <div>
                  <small>
                    {eventDate(event.startTime, event.timeZone)} · {event.online ? 'Online' : event.venueName}
                  </small>
                  <h3>
                    <Link href={'/events/' + event.id}>
                      {event.name} <ArrowUpRight />
                    </Link>
                  </h3>
                </div>
                <div className={styles.status}>
                  {first ? (
                    <>
                      <strong className={styles.attended}>
                        <CircleCheck />
                        Attended
                      </strong>
                      <small>
                        Checked in{' '}
                        {eventDate(first, event.timeZone) === eventDate(event.startTime, event.timeZone)
                          ? ''
                          : eventDate(first, event.timeZone) + ' · '}
                        {eventTime(first, event.timeZone)} · {event.timeZone}
                      </small>
                    </>
                  ) : (
                    <strong>
                      <CircleDashed />
                      No check-in recorded
                    </strong>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="row">
          {page > 1 && (
            <Link className="outline" href={'/tickets/history?page=' + (page - 1)}>
              Newer events
            </Link>
          )}
          {rows.length > size && (
            <Link className="outline" href={'/tickets/history?page=' + (page + 1)}>
              Older events
            </Link>
          )}
        </div>
      </div>
    </EventFrame>
  );
}
