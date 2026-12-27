import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { upcomingEvents, accountLibrary } from '@/lib/upcomingEvents';
import Explorer from '@/components/events/Explorer';
import './events.css';
export const metadata = { title: 'Discover Events | Karyakram' };
export const dynamic = 'force-dynamic';
export default async function EventsPage() {
  const session = await getServerSession(authOptions);
  const library = await accountLibrary(session?.user.id);
  const events = await upcomingEvents(library.saved.map((s) => s.id));
  const user = session?.user;
  return (
    <Explorer
      events={events}
      viewer={user ? { id: user.id, role: user.role, name: user.name } : null}
      library={library}
    />
  );
}
