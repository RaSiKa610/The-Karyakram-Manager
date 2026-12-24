import type { Event, EventZone } from '@prisma/client';

export type LiveEvent = {
  event: Pick<Event, 'id' | 'name' | 'totalCapacity' | 'currentAttendance' | 'timeZone'> & {
    checkedIn: number;
  };
  zones: EventZone[];
};
