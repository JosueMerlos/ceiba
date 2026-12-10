import type { components } from "@ceiba/api-client";
import { clockAt, isClock, minutesOfClock, WEEK_ORDER } from "./agenda-time";

type WeeklyScheduleSlot = components["schemas"]["WeeklyScheduleSlot"];
/** Who an hour belongs to: a person or a place. */
export type OwnerKind = "professional" | "resource";

/** Minutes since local midnight: [start, end). */
export type Interval = readonly [number, number];

/** A range of the week in the editor's "HH:MM" form, ready for `summarizeWeek`. */
export interface WeekRange {
  weekday: number;
  start: string;
  end: string;
}

/** The first opening and the last closing of a branch's day. */
export interface BranchBounds {
  opens: number;
  closes: number;
}

/** A stretch of an owner's range that the branch does not cover, and why. */
export type OutsideRange =
  | { kind: "beforeOpen" | "afterClose" | "gap"; start: number; end: number }
  | { kind: "branchClosed"; start: number; end: number };

/** A closed stretch split by what closes it: the branch itself (its lunch, its night) or the owner. */
export interface ClosedPart {
  start: number;
  end: number;
  reason: "branch" | "owner";
}

/** The API's slots as editable week ranges. */
export const toRanges = (slots: readonly WeeklyScheduleSlot[]): WeekRange[] =>
  slots.map(({ weekday, starts_at_local: start, ends_at_local: end }) => ({ weekday, start, end }));

/** The usable ranges of one day as minutes since midnight, sorted: [start, end). */
export const rangesOn = (ranges: readonly WeekRange[], weekday: number): Interval[] =>
  ranges
    .filter((range) => range.weekday === weekday && isClock(range.start) && isClock(range.end))
    .map(({ start, end }) => [minutesOfClock(start), minutesOfClock(end)] as const)
    .sort((a, b) => a[0] - b[0]);

/** The hours of one day of a weekly schedule, sorted: [start, end). */
export const slotsOn = (slots: readonly WeeklyScheduleSlot[], weekday: number): Interval[] =>
  rangesOn(toRanges(slots), weekday);

/** Stretches of one day back to editable ranges of that weekday. */
export const toWeekRanges = (weekday: number, intervals: readonly Interval[]): WeekRange[] =>
  intervals.map(([start, end]) => ({ weekday, start: clockAt(start), end: clockAt(end) }));

export function intersect(first: readonly Interval[], second: readonly Interval[]): Interval[] {
  return first.flatMap(([startA, endA]) =>
    second.flatMap(([startB, endB]): Interval[] => {
      const start = Math.max(startA, startB);
      const end = Math.min(endA, endB);
      return start < end ? [[start, end]] : [];
    }),
  );
}

/** The same minutes with touching or overlapping stretches joined: 9–1 and 1–6 are 9–6. */
export function merged(intervals: readonly Interval[]): Interval[] {
  const joined: [number, number][] = [];
  for (const [start, end] of [...intervals].sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else joined.push([start, end]);
  }
  return joined;
}

/** Whether two weeks cover the same minutes of each day, however their ranges are split. */
export const sameCoverage = (a: readonly WeekRange[], b: readonly WeekRange[]) =>
  WEEK_ORDER.every((weekday) => {
    const left = merged(rangesOn(a, weekday));
    const right = merged(rangesOn(b, weekday));
    return (
      left.length === right.length &&
      left.every(([start, end], index) => start === right[index]![0] && end === right[index]![1])
    );
  });

/** The parts of `[start, end)` that `covered` leaves open: the complement of `intersect`. */
export function subtract([start, end]: Interval, covered: readonly Interval[]): Interval[] {
  const parts: Interval[] = [];
  let cursor = start;
  for (const [opens, closes] of [...covered].sort((a, b) => a[0] - b[0])) {
    if (closes <= cursor) continue;
    if (opens >= end) break;
    if (opens > cursor) parts.push([cursor, Math.min(opens, end)]);
    cursor = Math.max(cursor, closes);
    if (cursor >= end) break;
  }
  if (cursor < end) parts.push([cursor, end]);
  return parts;
}

/** A professional works inside the branch's hours; without hours of their own they are closed. */
function openForProfessional(branch: Interval[] | null, own: Interval[]): Interval[] {
  return branch ? intersect(branch, own) : own;
}

/** A resource without hours of its own follows the branch; unknown branch hours leave it closed. */
function openForResource(branch: Interval[] | null, own: Interval[], hasOwnWeek: boolean) {
  if (!branch) return [];
  return hasOwnWeek ? intersect(branch, own) : branch;
}

/**
 * The hours that can actually be booked for an owner on one day of the week: the only entry to the rule of the
 * availability engine (branch ∩ owner). `branch` is null when the panel cannot read the branch's week.
 */
export function effectiveRanges(
  branch: readonly WeeklyScheduleSlot[] | null,
  own: readonly WeeklyScheduleSlot[],
  ownerKind: OwnerKind,
  weekday: number,
): Interval[] {
  const branchDay = branch ? slotsOn(branch, weekday) : null;
  const ownDay = slotsOn(own, weekday);
  return ownerKind === "resource"
    ? openForResource(branchDay, ownDay, own.length > 0)
    : openForProfessional(branchDay, ownDay);
}

/** The effective week as editable ranges, Monday first: what the detail and the summary read. */
export function effectiveWeek(
  branch: readonly WeeklyScheduleSlot[] | null,
  own: readonly WeeklyScheduleSlot[],
  ownerKind: OwnerKind,
): WeekRange[] {
  return WEEK_ORDER.flatMap((weekday) =>
    toWeekRanges(weekday, effectiveRanges(branch, own, ownerKind, weekday)),
  );
}

/**
 * What a professional may treat as the branch's open time on one day when they cannot read the branch's week: everything
 * but the stretches the server says the branch keeps closed of their own hours.
 */
export const branchOpenAround = (
  branchClosed: readonly { weekday: number; starts_at_local: string; ends_at_local: string }[],
  weekday: number,
): Interval[] =>
  subtract(
    [0, 24 * 60],
    rangesOn(
      branchClosed.map(({ weekday: day, starts_at_local: start, ends_at_local: end }) => ({
        weekday: day,
        start,
        end,
      })),
      weekday,
    ),
  );

/** The first opening and the last closing of a set of stretches, or null when there are none. */
export function boundsOf(intervals: readonly Interval[]): BranchBounds | null {
  if (intervals.length === 0) return null;
  return {
    opens: Math.min(...intervals.map(([start]) => start)),
    closes: Math.max(...intervals.map(([, end]) => end)),
  };
}

/**
 * Which stretches of an owner's range fall outside the branch's open hours, and how: before the first opening, after
 * the last closing, or in a closure between two open stretches (the lunch break).
 */
export function outsideRanges(
  branchDay: readonly Interval[],
  [start, end]: Interval,
): OutsideRange[] {
  const bounds = boundsOf(branchDay);
  if (!bounds) return [{ kind: "branchClosed", start, end }];
  const { opens, closes } = bounds;
  return subtract([start, end], branchDay).map(([from, to]) => ({
    kind: to <= opens ? "beforeOpen" : from >= closes ? "afterClose" : "gap",
    start: from,
    end: to,
  }));
}

/** A stretch outside the branch blocks the save unless it only falls in an intermediate closure. */
export const isBlocking = (parts: readonly OutsideRange[]) =>
  parts.some((part) => part.kind !== "gap");

/**
 * The owner's complete ranges of one day clipped to the branch: a range that crosses the lunch break comes out in two.
 * A half-typed range has no hours yet, so it leaves nothing; neither does a closed branch day.
 */
export function clipDay(
  drafts: readonly WeekRange[],
  branchDay: readonly Interval[],
  weekday: number,
): WeekRange[] {
  return toWeekRanges(weekday, intersect(branchDay, rangesOn(drafts, weekday)));
}

/**
 * Split a closed stretch by what closes it: the branch's own closed time or the owner's missing hours. Without known
 * branch hours (`null`) everything is the owner's, which is all a professional can tell; a known branch with no hours
 * that day is the branch's own closure.
 */
export function closedReasons(
  [start, end]: Interval,
  branchOpen: readonly Interval[] | null,
): ClosedPart[] {
  if (branchOpen === null) return [{ start, end, reason: "owner" }];
  const owner = intersect([[start, end]], branchOpen).map(([from, to]) => ({
    start: from,
    end: to,
    reason: "owner" as const,
  }));
  const branch = subtract([start, end], branchOpen).map(([from, to]) => ({
    start: from,
    end: to,
    reason: "branch" as const,
  }));
  return [...owner, ...branch].sort((a, b) => a.start - b.start);
}
