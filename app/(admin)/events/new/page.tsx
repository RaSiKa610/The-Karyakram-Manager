import { EventBuilder } from '@/components/EventBuilder';
import { requireOrganizer } from '@/lib/access';
export default async function NewEventPage() {
  await requireOrganizer();
  return <EventBuilder />;
}
