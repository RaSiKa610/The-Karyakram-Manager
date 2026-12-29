import { EventBuilder } from '@/components/EventBuilder';
import { authOptions } from '@/lib/auth';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { availableWorkspaces } from '@/lib/organizations/policy';
export default async function DraftPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/organizer');
  const spaces = await availableWorkspaces(session.user.id, true);
  if (!spaces.length && !['ORGANIZE', 'BOTH'].includes(session.user.intent)) redirect('/organizer');
  return <EventBuilder draft spaces={spaces} selected={(await searchParams).org} />;
}
