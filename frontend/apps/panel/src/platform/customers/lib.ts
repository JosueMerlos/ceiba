import { formatMonthHeading } from "@ceiba/i18n";
import type { CustomerAppointment } from "./api";

const NICARAGUA = /^\+505(\d{4})(\d{4})$/;
const DAY_MS = 86_400_000;

/** A stored E.164 number as people read it: "+50588123456" -> "+505 8812 3456". Other countries stay as stored. */
export function formatPhone(e164: string): string {
  const match = NICARAGUA.exec(e164);
  return match ? `+505 ${match[1]} ${match[2]}` : e164;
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

/** The services of a visit as one line: "Corte, Barba". */
export const serviceNames = (visit: CustomerAppointment) =>
  visit.services.map((service) => service.name).join(", ");

export interface MonthGroup {
  key: string;
  label: string;
  visits: CustomerAppointment[];
}

/** A list cut into months; the server already sorts it, so the groups inherit its order. */
export function groupByMonth(
  visits: readonly CustomerAppointment[],
  timeZone: string,
): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const visit of visits) {
    const key = localDate(visit.starts_at, timeZone).slice(0, 7);
    const last = groups.at(-1);
    if (last?.key === key) last.visits.push(visit);
    else
      groups.push({ key, label: formatMonthHeading(visit.starts_at, timeZone), visits: [visit] });
  }
  return groups;
}
