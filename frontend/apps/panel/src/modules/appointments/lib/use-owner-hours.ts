import type { UseQueryResult } from "@tanstack/react-query";
import { useBranchWeek } from "../api/catalog";
import type { WeeklyScheduleSlot } from "../api/shared";
import { weekdayOf, type PlainDate } from "./agenda-time";
import { effectiveRanges, type Interval, type OwnerKind } from "./effective-schedule";

/**
 * The hours an owner can be booked, as far as the user can tell: still loading, unknown (no permission, or the reads
 * failed: every hour is offered, never "closed"), or ready.
 */
export type OwnerHours =
  | { status: "loading" }
  | { status: "unknown" }
  | { status: "ready"; rangesOn(day: PlainDate): Interval[] };

export function useOwnerHours({
  schedule,
  branchId,
  ownerKind,
  enabled,
}: {
  schedule: UseQueryResult<{ data: WeeklyScheduleSlot[] }>;
  branchId: string;
  ownerKind: OwnerKind;
  enabled: boolean;
}): OwnerHours {
  const branch = useBranchWeek(branchId, { enabled });
  // A failed refetch keeps what was already read.
  if (!enabled || (schedule.isError && !schedule.data)) return { status: "unknown" };
  if (!schedule.data || branch.status === "loading") return { status: "loading" };
  // A resource follows the branch's week: without it there is nothing to say about its hours.
  if (ownerKind === "resource" && branch.status !== "ready") return { status: "unknown" };
  const branchSlots = branch.status === "ready" ? branch.slots : null;
  const own = schedule.data.data;
  return {
    status: "ready",
    rangesOn: (day) => effectiveRanges(branchSlots, own, ownerKind, weekdayOf(day)),
  };
}
