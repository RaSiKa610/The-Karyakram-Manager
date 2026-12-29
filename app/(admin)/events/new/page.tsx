import { EventBuilder } from '@/components/EventBuilder';
import { requireOrganizer } from '@/lib/access';
import { availableWorkspaces } from '@/lib/organizations/policy';
export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const { user } = await requireOrganizer();
  const spaces = await availableWorkspaces(user.id);
  return <EventBuilder spaces={spaces} selected={(await searchParams).org} />;
}
