import { defaultLocale } from "@ceiba/i18n";

// The operator works from Managua: dates read there, whatever the machine says.
const TIME_ZONE = "America/Managua";

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat(defaultLocale, { ...options, timeZone: TIME_ZONE });
  return (iso: string) => formatter.format(new Date(iso));
};

export const shortDate = format({ day: "numeric", month: "short", year: "numeric" });
export const longDate = format({ day: "numeric", month: "long", year: "numeric" });
export const dayAndTime = format({
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "30 min", "1 h", "1 h 30 min". */
export function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });

/** Calendar days left until `iso`, counted in the operator's time zone; 0 is today. */
export function daysUntil(iso: string, now = new Date()) {
  const day = (date: Date) => Date.parse(dayKey.format(date));
  return Math.max(0, Math.round((day(new Date(iso)) - day(now)) / 86_400_000));
}
