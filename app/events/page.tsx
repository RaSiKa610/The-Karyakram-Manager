import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { discover, discoveryQuery } from '@/lib/discovery/query';
import { accountLibrary } from '@/lib/upcomingEvents';
import { parse, serialize } from '@/components/events/model';
import Explorer from '@/components/events/Explorer';
import './events.css';
export const metadata = { title: 'Discover Events | Karyakram' };
export const dynamic = 'force-dynamic';
export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = (await getServerSession(authOptions))?.user;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams))
    if (value) for (const item of [value].flat()) params.append(key, item);
  const filters = { ...parse(params), radius: '' };
  const query = discoveryQuery.safeParse({ filters, shelves: !serialize({ ...filters, view: 'Grid' }) });
  const [library, initialPage] = await Promise.all([
    accountLibrary(user?.id),
    discover(query.success ? query.data : discoveryQuery.parse({}), user?.id),
  ]);
  return (
    <Explorer
      initialPage={initialPage}
      viewer={user ? { id: user.id, role: user.role, name: user.name } : null}
      library={library}
    />
  );
}
