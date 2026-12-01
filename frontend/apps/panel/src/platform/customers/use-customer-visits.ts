import { useCustomerHistory, type CustomerAppointment } from "./api";
import { formatMonthHeading, localDate } from "./lib";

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

/** The customer's two lists at the branch, each paged on its own, and the next visit (the soonest one ahead). */
export function useCustomerVisits(branchId: string, customerId: string, enabled: boolean) {
  const upcoming = useCustomerHistory(branchId, customerId, "upcoming", enabled);
  const past = useCustomerHistory(branchId, customerId, "past", enabled);
  return { upcoming, past, next: upcoming.data?.pages[0]?.data[0] };
}

export type CustomerVisits = ReturnType<typeof useCustomerVisits>;
