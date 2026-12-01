import { useCustomerHistory } from "./api";

/** The customer's two lists at the branch, each paged on its own, and the next visit (the soonest one ahead). */
export function useCustomerVisits(branchId: string, customerId: string, enabled: boolean) {
  const upcoming = useCustomerHistory(branchId, customerId, "upcoming", enabled);
  const past = useCustomerHistory(branchId, customerId, "past", enabled);
  return { upcoming, past, next: upcoming.data?.pages[0]?.data[0] };
}

export type CustomerVisits = ReturnType<typeof useCustomerVisits>;
