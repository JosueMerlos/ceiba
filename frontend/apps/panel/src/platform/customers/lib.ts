import { formatMonthHeading } from "@ceiba/i18n";
import type { CustomerAppointment } from "./api";

export { formatPhone } from "../phone";

const DAY_MS = 86_400_000;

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
