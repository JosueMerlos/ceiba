import { addDays } from "./agenda-time";
import { localToUtcIso, utcToLocalInput } from "./zoned-time";

// A whole-day absence is the interval from the first instant of its first day to the first instant of the day after its
// last one, in the branch's zone. Days are never counted as 24 hours: a clock change would move them.

const DAY_MS = 86_400_000;
const STEP_MS = 15 * 60_000;
/** The longest absence the server accepts, as elapsed time. */
const MAX_DURATION_MS = 366 * DAY_MS;

interface Interval {
  starts_at: string;
  ends_at: string;
}

const localDay = (iso: string, timeZone: string) => utcToLocalInput(iso, timeZone).slice(0, 10);

/** The first instant of a calendar day in a zone; null when the day or the zone is not valid. */
export function startOfDay(day: string, timeZone: string): string | null {
  let iso = localToUtcIso(`${day}T00:00`, timeZone);
  // Where the clock jumps over midnight, the conversion lands the evening before: walk up to the day.
  while (iso && localDay(iso, timeZone) < day) {
    iso = new Date(Date.parse(iso) + STEP_MS).toISOString();
  }
  return iso;
}

/** The interval that covers `firstDay` through `lastDay`, both included. */
export function wholeDays(firstDay: string, lastDay: string, timeZone: string): Interval | null {
  if (!firstDay || !lastDay || lastDay < firstDay) return null;
  const starts_at = startOfDay(firstDay, timeZone);
  const ends_at = startOfDay(addDays(lastDay, 1), timeZone);
  return starts_at && ends_at ? { starts_at, ends_at } : null;
}

/** The days an absence covers, or null when it does not go from a day's start to a day's start. */
export function asWholeDays({ starts_at, ends_at }: Interval, timeZone: string) {
  const startsDay = (iso: string, day: string) =>
    Date.parse(startOfDay(day, timeZone) ?? "") === Date.parse(iso);
  const firstDay = localDay(starts_at, timeZone);
  const dayAfter = localDay(ends_at, timeZone);
  if (dayAfter <= firstDay || !startsDay(starts_at, firstDay) || !startsDay(ends_at, dayAfter)) {
    return null;
  }
  const count = (Date.parse(dayAfter) - Date.parse(firstDay)) / DAY_MS;
  return { firstDay, lastDay: addDays(dayAfter, -1), count };
}

export const exceedsMaxDuration = (starts_at: string, ends_at: string) =>
  Date.parse(ends_at) - Date.parse(starts_at) > MAX_DURATION_MS;
