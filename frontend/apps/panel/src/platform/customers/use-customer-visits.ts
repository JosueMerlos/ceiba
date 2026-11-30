import { useState } from "react";
import { flattenPages, useCustomerHistory, type CustomerAppointment } from "./api";
import { formatMonth, localDate } from "./lib";

type Status = CustomerAppointment["status"];

/** Only these are still ahead; everything else is history, whatever its date. */
const UPCOMING: readonly Status[] = ["scheduled", "confirmed"];

const byStart = (a: CustomerAppointment, b: CustomerAppointment) =>
  Date.parse(a.starts_at) - Date.parse(b.starts_at);

/** Splits the history into what is still ahead (soonest first) and everything else (newest first). */
export function splitVisits(visits: readonly CustomerAppointment[], now: number) {
  const upcoming: CustomerAppointment[] = [];
  const past: CustomerAppointment[] = [];
  for (const visit of visits) {
    if (UPCOMING.includes(visit.status) && Date.parse(visit.starts_at) > now) upcoming.push(visit);
    else past.push(visit);
  }
  return { upcoming: upcoming.sort(byStart), past: past.sort((a, b) => byStart(b, a)) };
}

export interface MonthGroup {
  key: string;
  label: string;
  visits: CustomerAppointment[];
}

/** The newest first list cut into months; the caller passes it already sorted, so the groups inherit the order. */
export function groupByMonth(
  visits: readonly CustomerAppointment[],
  timeZone: string,
): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const visit of visits) {
    const key = localDate(visit.starts_at, timeZone).slice(0, 7);
    const last = groups.at(-1);
    if (last?.key === key) last.visits.push(visit);
    else groups.push({ key, label: formatMonth(visit.starts_at, timeZone), visits: [visit] });
  }
  return groups;
}

/** The customer's visits at the branch, split into what is ahead and what is history, and the next one. */
export function useCustomerVisits(branchId: string, customerId: string, enabled: boolean) {
  const history = useCustomerHistory(branchId, customerId, enabled);
  // "Now" is when the profile opened: a visit does not jump tabs while it is on screen.
  const [openedAt] = useState(() => Date.now());
  const { upcoming, past } = splitVisits(flattenPages(history.data), openedAt);
  return { history, upcoming, past, next: upcoming[0] };
}
