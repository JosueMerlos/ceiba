import { defaultLocale } from "@ceiba/i18n";

const NICARAGUA = /^\+505(\d{4})(\d{4})$/;
const DAY_MS = 86_400_000;

/** A stored E.164 number as people read it: "+50588123456" -> "+505 8812 3456". Other countries stay as stored. */
export function formatPhone(e164: string): string {
  const match = NICARAGUA.exec(e164);
  return match ? `+505 ${match[1]} ${match[2]}` : e164;
}

/** One formatter per zone for these options: building them is the expensive part. */
function byZone(options: Intl.DateTimeFormatOptions) {
  const cache = new Map<string, Intl.DateTimeFormat>();
  return (timeZone: string) => {
    let format = cache.get(timeZone);
    if (!format) {
      format = new Intl.DateTimeFormat(defaultLocale, { ...options, timeZone });
      cache.set(timeZone, format);
    }
    return format;
  };
}

const longDate = byZone({ day: "numeric", month: "long", year: "numeric" });
const shortMonthOf = byZone({ month: "short" });

/** Day, month (long and short) and year of an instant in the branch's zone. */
function partsOf(instant: string, timeZone: string) {
  const date = new Date(instant);
  const parts = Object.fromEntries(
    longDate(timeZone)
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    day: parts.day ?? "",
    long: parts.month ?? "",
    // Engines differ on the period after the short month ("nov" or "nov."): drop it, and each format adds its own.
    short: shortMonthOf(timeZone).format(date).replace(/\.$/, ""),
    year: parts.year ?? "",
  };
}

/** "nov. 2026": since when someone is a customer. */
export function formatSinceMonth(instant: string, timeZone: string): string {
  const { short, year } = partsOf(instant, timeZone);
  return `${short}. ${year}`;
}

/** "11 nov.": a day of the current stretch of time, where the year goes without saying. */
export function formatDayMonth(instant: string, timeZone: string): string {
  const { day, short } = partsOf(instant, timeZone);
  return `${day} ${short}.`;
}

/** "Noviembre 2026": the heading of a month of appointments. */
export function formatMonthHeading(instant: string, timeZone: string): string {
  const { long, year } = partsOf(instant, timeZone);
  return `${long.charAt(0).toLocaleUpperCase(defaultLocale)}${long.slice(1)} ${year}`;
}

/** The date block of an appointment: "nov" over "24". */
export function dateBlock(instant: string, timeZone: string) {
  const { day, short } = partsOf(instant, timeZone);
  return { month: short, day };
}

/** The branch-local calendar date of an instant, as the agenda's `date` parameter expects it (YYYY-MM-DD). */
export function localDate(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(instant));
}

/** How many calendar days at the branch separate `now` from the instant: 0 today, 1 tomorrow, -1 yesterday. */
export function daysFromToday(instant: string, now: Date, timeZone: string): number {
  const day = Date.parse(localDate(instant, timeZone));
  const today = Date.parse(localDate(now.toISOString(), timeZone));
  return Math.round((day - today) / DAY_MS);
}
