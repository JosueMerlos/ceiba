import { useState } from "react";
import { useCustomerHistory, type HistoryWhen } from "./api";

interface Figures {
  total: number;
  upcoming: number;
}

/**
 * The customer's two lists at the branch, each paged on its own, the tab showing one of them and the next visit (the
 * soonest one ahead). Próximas is read unless the figures say nothing is ahead; Pasadas only once its tab shows.
 */
export function useCustomerVisits(
  branchId: string,
  customerId: string,
  enabled: boolean,
  figures: Figures | undefined,
) {
  const [picked, setPicked] = useState<HistoryWhen | null>(null);
  // The figures already know whether anything is ahead, so the tab does not flicker while the lists load. Without
  // them (a failed load, shown in the strip) the lists still work, just uncounted.
  const tab: HistoryWhen = picked ?? (figures?.upcoming === 0 ? "past" : "upcoming");
  // Nothing ahead per the figures: no list to ask for. While they load, or if they failed, it is asked.
  const upcoming = useCustomerHistory(
    branchId,
    customerId,
    "upcoming",
    enabled && figures?.upcoming !== 0,
  );
  const past = useCustomerHistory(
    branchId,
    customerId,
    "past",
    enabled && tab === "past" && figures?.total !== 0,
  );
  return { upcoming, past, next: upcoming.data?.pages[0]?.data[0], tab, pick: setPicked };
}

export type CustomerVisits = ReturnType<typeof useCustomerVisits>;
