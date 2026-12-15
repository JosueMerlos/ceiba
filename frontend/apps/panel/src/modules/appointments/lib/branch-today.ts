import type { WeeklyScheduleSlot } from "../api/shared";
import { minutesOfClock, toWallClock, weekdayOf } from "./agenda-time";

/** Where the branch stands at this moment, in its own time zone. */
export type BranchNow =
  /** No slot in the whole week: the branch takes no bookings. */
  | { kind: "noSchedule" }
  /** It has hours, but none today. */
  | { kind: "closedToday" }
  | { kind: "open"; closesAt: string }
  /** Outside today's hours; `opensAt` is the next opening later today, if any. */
  | { kind: "closed"; opensAt: string | null };

export interface BranchToday {
  /** Today's weekday at the branch (0 is Sunday, as in the weekly schedules). */
  weekday: number;
  /** Today's ranges, "HH:MM", in order. */
  ranges: Array<[string, string]>;
  now: BranchNow;
}

/** Today's hours of a branch and whether it is open now, read on the branch's wall clock (not the browser's). */
export function branchToday(
  slots: readonly WeeklyScheduleSlot[],
  timeZone: string,
  now: Date,
): BranchToday {
  const wall = toWallClock(now.toISOString(), timeZone);
  const weekday = weekdayOf(wall.slice(0, 10));
  const minute = minutesOfClock(wall.slice(11, 16));
  const ranges = slots
    .filter((slot) => slot.weekday === weekday)
    .map((slot): [string, string] => [slot.starts_at_local, slot.ends_at_local])
    .sort(([a], [b]) => a.localeCompare(b));

  let state: BranchNow;
  if (slots.length === 0) state = { kind: "noSchedule" };
  else if (ranges.length === 0) state = { kind: "closedToday" };
  else {
    // The end is exclusive: at closing time the branch is already closed.
    const current = ranges.find(
      ([start, end]) => minutesOfClock(start) <= minute && minute < minutesOfClock(end),
    );
    state = current
      ? { kind: "open", closesAt: current[1] }
      : {
          kind: "closed",
          opensAt: ranges.find(([start]) => minutesOfClock(start) > minute)?.[0] ?? null,
        };
  }
  return { weekday, ranges, now: state };
}

/** Days with hours and the week's total minutes: «6 días · 54 h por semana». */
export function weekTotals(slots: readonly WeeklyScheduleSlot[]) {
  return {
    days: new Set(slots.map((slot) => slot.weekday)).size,
    minutes: slots.reduce(
      (total, slot) =>
        total + minutesOfClock(slot.ends_at_local) - minutesOfClock(slot.starts_at_local),
      0,
    ),
  };
}
