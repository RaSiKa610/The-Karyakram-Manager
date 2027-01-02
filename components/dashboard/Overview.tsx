import { availableWorkspaces } from '@/lib/organizations/policy';
import { requireOrganizer } from '@/lib/access';
import { dashboardData } from '@/lib/dashboard/query';
import Dashboard from './Dashboard';
import { notFound } from 'next/navigation';
export async function Overview({
  view,
  org,
  page,
}: {
  view: 'dashboard' | 'events' | 'analytics';
  org?: string;
  page?: number;
}) {
  const { user } = await requireOrganizer();
  const spaces = await availableWorkspaces(user.id);
  if (org && !spaces.some((s) => s.id === org)) notFound();
  const { events, now } = await dashboardData(user, org);
  return (
    <Dashboard
      key={view + ':' + org}
      view={view}
      user={user.id}
      firstName={user.name?.split(' ')[0] || ''}
      spaces={spaces.map(({ id, name }) => ({ id, name }))}
      org={org}
      events={events}
      now={now}
      initialPage={page}
    />
  );
}
