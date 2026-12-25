import { EventBuilder } from '@/components/EventBuilder';
import { authOptions } from '@/lib/auth';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
export default async function DraftPage() {
  const s = await getServerSession(authOptions);
  if (!s || !['ORGANIZE', 'BOTH'].includes(s.user.intent)) redirect('/organizer');
  return <EventBuilder draft />;
}
