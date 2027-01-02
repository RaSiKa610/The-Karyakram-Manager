import { requireOrganizer } from '@/lib/access';
import { notFound } from 'next/navigation';
import { dashboardData } from '@/lib/dashboard/query';
import Hub from './Hub';
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { user } = await requireOrganizer(id);
  const { events, now } = await dashboardData(user, undefined, id);
  if (!events[0]) notFound();
  return <Hub key={id} event={events[0]} now={now} tab={(await searchParams).tab} />;
}
