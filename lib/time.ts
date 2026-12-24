import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

export function eventDate(instant: string | Date, timeZone: string) {
  return formatInTimeZone(instant, timeZone, 'EEE, d MMM yyyy');
}
export function eventTime(instant: string | Date, timeZone: string) {
  return formatInTimeZone(instant, timeZone, 'h:mm a');
}

// Convert a venue's wall clock input to an instant, rejecting skipped DST times.
export function venueInstant(local: string, zone: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    const date = fromZonedTime(local, zone);
    return formatInTimeZone(date, zone, "yyyy-MM-dd'T'HH:mm") === local ? date : null;
  } catch {
    return null;
  }
}
