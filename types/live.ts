import type { Event, EventZone } from '@prisma/client';
import type { Cover } from '@/lib/covers';

export type LiveEvent = {
  event: Pick<Event, 'id' | 'name' | 'totalCapacity' | 'currentAttendance' | 'timeZone'> &
    Cover & {
      checkedIn: number;
    };
  canManage: boolean;
  zones: EventZone[];
};
