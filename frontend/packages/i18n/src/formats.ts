import { defaultLocale } from "./config";

// Intl formats, always es-NI. Dates ALWAYS use the branch's (IANA) time zone, never the browser's.
type Instant = Date | string | number;

const toDate = (value: Instant) => (value instanceof Date ? value : new Date(value));

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(defaultLocale, options).format(value);
}

// CLDR writes the dollar as "USD" in es-NI; in Nicaragua it is read and written "US$" (the córdoba does come out as "C$").
const CURRENCY_SYMBOLS: Partial<Record<"NIO" | "USD", string>> = { USD: "US$" };

export function formatCurrency(amount: number, currency: "NIO" | "USD"): string {
  const parts = new Intl.NumberFormat(defaultLocale, { style: "currency", currency }).formatToParts(
    amount,
  );
  const symbol = CURRENCY_SYMBOLS[currency];
  return parts.map((part) => (part.type === "currency" && symbol ? symbol : part.value)).join("");
}

/** "C$", "US$": the symbol alone, for the label of an amount's field. */
export function currencySymbol(currency: "NIO" | "USD"): string {
  const parts = new Intl.NumberFormat(defaultLocale, { style: "currency", currency }).formatToParts(
    0,
  );
  return CURRENCY_SYMBOLS[currency] ?? parts.find((part) => part.type === "currency")!.value;
}

/** An amount stored in minor units (cents), as the API sends prices. */
export function formatMinor(amountMinor: number, currency: "NIO" | "USD"): string {
  return formatCurrency(amountMinor / 100, currency);
}

// ICU separates "9:00 a. m." with U+0020, U+00A0 or U+202F depending on the engine: one non-breaking space everywhere
// keeps the text identical in Node and every browser, and never wraps a time or a date.
const NBSP = "\u00a0";
const normalizeSpaces = (text: string) => text.replace(/[\s\u202f]+/g, NBSP);

/** One Intl formatter per zone for these options: building them is the expensive part. */
function formatterByZone(options: Intl.DateTimeFormatOptions) {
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

const timeFormat = formatterByZone({ hour: "numeric", minute: "2-digit", hour12: true });
const dateFormat = formatterByZone({
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "9:00 a. m.": the time of an instant in the branch's zone. */
export function formatTime(value: Instant, timeZone: string): string {
  return normalizeSpaces(timeFormat(timeZone).format(toDate(value)));
}

/** "9:30 p. m." for a branch wall-clock time "21:30" (no zone involved). */
export function formatClock(clock: string): string {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  return normalizeSpaces(timeFormat("UTC").format(Date.UTC(1970, 0, 1, hours, minutes)));
}

/**
 * "9:00" for a wall-clock time "09:00". Only for grids with an hour axis, which already tells morning from afternoon;
 * everything else (and every accessible name) uses `formatClock`.
 */
export function formatShortClock(clock: string): string {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")}`;
}

/** The short span "9:00 – 10:00", under the same rule as `formatShortClock`. */
export function formatClockRange(start: string, end: string): string {
  return `${formatShortClock(start)}${NBSP}–${NBSP}${formatShortClock(end)}`;
}

const hourFormat = formatterByZone({ hour: "numeric", hour12: true });

/** "6 a. m.", "12 p. m.": an hour mark of a grid's axis, with no minutes. */
export function formatHourLabel(hour: number): string {
  return normalizeSpaces(hourFormat("UTC").format(Date.UTC(1970, 0, 1, hour)));
}

/**
 * "8:00 – 12:00 p. m.": a block's span inside a grid with an hour axis. Only the end carries the period, even when the
 * start falls in the other one: the axis already places the start.
 */
export function formatCompactClockRange(start: string, end: string): string {
  return `${formatShortClock(start)}${NBSP}–${NBSP}${formatClock(end)}`;
}

const offsetFormat = formatterByZone({ timeZoneName: "shortOffset" });

/**
 * "Managua": the city of an IANA id ("America/El_Salvador" -> "El Salvador"), with no hand-kept list. The sentence
 * around it ("Hora de …") belongs to the caller's translations.
 */
export function formatZoneName(timeZone: string): string {
  const city = timeZone.split("/").at(-1) ?? timeZone;
  return city.replaceAll("_", " ");
}

/** "Managua (UTC−6)": the zone and its offset at that instant (daylight saving moves it). */
export function formatZoneLabel(timeZone: string, at: Instant): string {
  const offset =
    offsetFormat(timeZone)
      .formatToParts(toDate(at))
      .find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  // ICU writes "GMT-6", and the zero offset as "GMT" or "GMT+0" depending on the engine; the panel reads UTC, with a
  // typographic minus and nothing after a zero offset.
  const utc = offset
    .replace(/^GMT(?:[+-]0)?$/, "GMT")
    .replace(/^GMT/, "UTC")
    .replace("-", "\u2212");
  return `${formatZoneName(timeZone)} (${utc})`;
}

/** "31 de diciembre", with the year only when it is not the current one in that zone. */
export function formatLongDay(value: Instant, timeZone: string, now: Instant = new Date()): string {
  const { day, long, year } = partsOf(value, timeZone);
  const sameYear = year === partsOf(now, timeZone).year;
  return sameYear ? `${day} de ${long}` : `${day} de ${long} de ${year}`;
}

const calendarDay = formatterByZone({ year: "numeric", month: "2-digit", day: "2-digit" });

/** "hoy, 9:42 a. m.", "ayer, 6:10 p. m.", or the long day: when something was last used. */
export function formatRecentUse(
  value: Instant,
  timeZone: string,
  now: Instant = new Date(),
): string {
  const dayOf = (instant: Instant) => calendarDay(timeZone).format(toDate(instant));
  const day = dayOf(value);
  if (day === dayOf(now)) return `hoy, ${formatTime(value, timeZone)}`;
  const yesterday = new Date(toDate(now).getTime() - 24 * 3_600_000);
  if (day === dayOf(yesterday)) return `ayer, ${formatTime(value, timeZone)}`;
  return formatLongDay(value, timeZone, now);
}

/** "lun 14 dic 2026": the date of an instant in the branch's zone. */
export function formatDate(value: Instant, timeZone: string): string {
  // Built from parts: ICU puts a comma after the weekday ("lun, 14 dic 2026").
  const parts = Object.fromEntries(
    dateFormat(timeZone)
      .formatToParts(toDate(value))
      .map((part) => [part.type, part.value]),
  );
  return [parts.weekday, parts.day, parts.month, parts.year].join(NBSP);
}

/** "lun 14 dic 2026" for a calendar day "2026-12-14" (no zone may move it). */
export function formatPlainDate(day: string): string {
  return formatDate(`${day}T12:00:00Z`, "UTC");
}

/** "45 min", "1 h", "1 h 30 min": how long a service or a gap lasts. */
/** A date or a month that opens a line or a field starts in capitals. */
export const capitalizeFirst = (text: string) =>
  text.charAt(0).toLocaleUpperCase("es-NI") + text.slice(1);

/** For a narrow control: "1 h 30" instead of "1 h 30 min". */
export function formatShortDuration(minutes: number): string {
  return minutes >= 60 && minutes % 60 !== 0
    ? formatDuration(minutes).replace(/ min$/, "")
    : formatDuration(minutes);
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

const longDateFormat = formatterByZone({ day: "numeric", month: "long", year: "numeric" });
const shortMonthFormat = formatterByZone({ month: "short" });

/** Day, month (long and short) and year of an instant in the branch's zone. */
function partsOf(value: Instant, timeZone: string) {
  const date = toDate(value);
  const parts = Object.fromEntries(
    longDateFormat(timeZone)
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    day: parts.day ?? "",
    long: parts.month ?? "",
    // Engines differ on the period after the short month ("nov" or "nov."): drop it, and each format adds its own.
    short: shortMonthFormat(timeZone).format(date).replace(/\.$/, ""),
    year: parts.year ?? "",
  };
}

/** "nov. 2026": a month and its year, as in since when someone is a customer. */
export function formatSinceMonth(value: Instant, timeZone: string): string {
  const { short, year } = partsOf(value, timeZone);
  return `${short}. ${year}`;
}

/** "11 nov." within the current year at the branch, "11 nov. 2024" otherwise: the year only when it is not obvious. */
export function formatDayMonth(
  value: Instant,
  timeZone: string,
  now: Instant = new Date(),
): string {
  const { day, short, year } = partsOf(value, timeZone);
  return year === partsOf(now, timeZone).year ? `${day} ${short}.` : `${day} ${short}. ${year}`;
}

/** "3 mar. 2026": a date always with its year, as on a record that may be read years later. */
export function formatDayMonthYear(value: Instant, timeZone: string): string {
  const { day, short, year } = partsOf(value, timeZone);
  return `${day} ${short}. ${year}`;
}

/** "Noviembre 2026": the heading of a month in a list. */
export function formatMonthHeading(value: Instant, timeZone: string): string {
  const { long, year } = partsOf(value, timeZone);
  return `${long.charAt(0).toLocaleUpperCase(defaultLocale)}${long.slice(1)} ${year}`;
}

/** A calendar-sheet date: "nov" over "24". */
export function dateBlock(value: Instant, timeZone: string): { month: string; day: string } {
  const { day, short } = partsOf(value, timeZone);
  return { month: short, day };
}

const weekdayFormat = formatterByZone({ weekday: "long" });
const shortWeekdayFormat = formatterByZone({ weekday: "short" });
// Noon in UTC, formatted in UTC: no zone may move a calendar day.
const noonOf = (day: string) => new Date(`${day}T12:00:00Z`);

/** "Martes 1 de dic" for a calendar day "2026-12-01". */
export function formatDayHeading(day: string): string {
  const noon = noonOf(day);
  const weekday = weekdayFormat("UTC").format(noon);
  const { day: number, short } = partsOf(noon, "UTC");
  return `${weekday.charAt(0).toLocaleUpperCase(defaultLocale)}${weekday.slice(1)} ${number} de ${short}`;
}

/** The tile of a calendar day: "mié" over "2". */
export function dayTile(day: string): { weekday: string; day: string } {
  const noon = noonOf(day);
  return {
    weekday: shortWeekdayFormat("UTC").format(noon).replace(/\.$/, ""),
    day: partsOf(noon, "UTC").day,
  };
}

/** The pieces of a calendar day, for sentences that order them their own way: "lun", "11", "ene", "2027". */
export function plainDateParts(day: string) {
  const noon = noonOf(day);
  const { day: number, short, year } = partsOf(noon, "UTC");
  return {
    weekday: shortWeekdayFormat("UTC").format(noon).replace(/\.$/, ""),
    day: number,
    month: short,
    year,
  };
}

const listFormat = new Intl.ListFormat(defaultLocale, { type: "conjunction" });

/** "a, b y c": items already formatted, joined as a sentence reads them. */
export function formatList(items: readonly string[]): string {
  return listFormat.format(items);
}

/** "lun 14 dic 2026, 9:00 a. m." */
export function formatDateTime(value: Instant, timeZone: string): string {
  return `${formatDate(value, timeZone)}, ${formatTime(value, timeZone)}`;
}
