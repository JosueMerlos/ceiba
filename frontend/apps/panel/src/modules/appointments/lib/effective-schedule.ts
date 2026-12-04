import type { components } from "@ceiba/api-client";
import type { AgendaBlock, Interval } from "./agenda-model";
import { clockOfMinutes, minutesOfClock, toWallClock, type WallClock } from "./agenda-time";

type WeeklyScheduleSlot = components["schemas"]["WeeklyScheduleSlot"];
type OwnerKind = "professional" | "resource";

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

/** Why a start cannot be booked: the branch or the owner is closed, or the hour already passed. */
export type RefusalReason = "closed" | "past";

/** A closed stretch split by what closes it: the branch itself (its lunch, its night) or the owner. */
export interface ClosedPart {
  start: number;
  end: number;
  reason: "branch" | "owner";
}

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

const hhmm = (minutes: number) => clockOfMinutes(minutes).slice(0, 5);

/** Minutes since local midnight: [start, end). */
export const slotsOn = (slots: readonly WeeklyScheduleSlot[], weekday: number): Interval[] =>
  slots
    .filter((slot) => slot.weekday === weekday)
    .map(
      (slot) => [minutesOfClock(slot.starts_at_local), minutesOfClock(slot.ends_at_local)] as const,
    )
    .sort((a, b) => a[0] - b[0]);

export function intersect(first: readonly Interval[], second: readonly Interval[]): Interval[] {
  return first.flatMap(([startA, endA]) =>
    second.flatMap(([startB, endB]): Interval[] => {
      const start = Math.max(startA, startB);
      const end = Math.min(endA, endB);
      return start < end ? [[start, end]] : [];
    }),
  );
}

/** A professional works inside the branch's hours; without hours of their own they are closed. */
export function openForProfessional(
  branch: readonly WeeklyScheduleSlot[] | null,
  own: readonly WeeklyScheduleSlot[],
  weekday: number,
): Interval[] {
  const mine = slotsOn(own, weekday);
  return branch ? intersect(slotsOn(branch, weekday), mine) : mine;
}

/** A resource without hours of its own follows the branch. */
export function openForResource(
  branch: readonly WeeklyScheduleSlot[],
  own: readonly WeeklyScheduleSlot[],
  weekday: number,
): Interval[] {
  const opening = slotsOn(branch, weekday);
  return own.length === 0 ? opening : intersect(opening, slotsOn(own, weekday));
}

/** The hours that can actually be booked for an owner on one day of the branch's week. */
export function effectiveRanges(
  weekday: number,
  branch: readonly WeeklyScheduleSlot[] | null,
  own: readonly WeeklyScheduleSlot[],
  ownerKind: OwnerKind,
): Interval[] {
  if (ownerKind === "resource") return branch ? openForResource(branch, own, weekday) : [];
  return openForProfessional(branch, own, weekday);
}

/** The effective week as editable ranges, Monday first: what the detail and the summary read. */
export function effectiveWeek(
  branch: readonly WeeklyScheduleSlot[] | null,
  own: readonly WeeklyScheduleSlot[],
  ownerKind: OwnerKind,
): WeekRange[] {
  return WEEK_ORDER.flatMap((weekday) =>
    effectiveRanges(weekday, branch, own, ownerKind).map(([start, end]) => ({
      weekday,
      start: hhmm(start),
      end: hhmm(end),
    })),
  );
}

/** The first opening and last closing of the branch's day, or null when it closes. */
export function branchBounds(
  branch: readonly WeeklyScheduleSlot[] | null,
  weekday: number,
): BranchBounds | null {
  const day = slotsOn(branch ?? [], weekday);
  if (day.length === 0) return null;
  return {
    opens: Math.min(...day.map(([start]) => start)),
    closes: Math.max(...day.map(([, end]) => end)),
  };
}

/** Which stretches of an owner's range fall outside the branch's open hours, and how. */
export function outsideRanges(
  branchDay: readonly Interval[] | null,
  [start, end]: Interval,
): OutsideRange[] {
  if (!branchDay || branchDay.length === 0) return [{ kind: "branchClosed", start, end }];
  const parts: OutsideRange[] = [];
  // A range that starts after a branch stretch has already closed is in a middle gap, not before opening.
  let passed = branchDay.some(([, closes]) => closes <= start);
  let cursor = start;
  for (const [opens, closes] of branchDay) {
    if (closes <= cursor) continue;
    if (opens > cursor) {
      const to = Math.min(opens, end);
      if (cursor < to) {
        parts.push({ kind: passed ? "gap" : "beforeOpen", start: cursor, end: to });
      }
    }
    cursor = Math.max(cursor, closes);
    passed = true;
    if (cursor >= end) break;
  }
  if (cursor < end) parts.push({ kind: "afterClose", start: cursor, end });
  return parts;
}

/**
 * The owner's ranges of one day clipped to the branch: a range that crosses the lunch break comes out in two. Empty
 * stretches are dropped, so a closed branch day leaves nothing.
 */
export function clipDay(
  drafts: readonly { weekday: number; start: string; end: string }[],
  weekday: number,
  branch: readonly WeeklyScheduleSlot[],
): Array<{ weekday: number; start: string; end: string }> {
  const open = slotsOn(branch, weekday);
  return drafts
    .filter((draft) => draft.weekday === weekday)
    .flatMap((draft) =>
      intersect(open, [[minutesOfClock(draft.start), minutesOfClock(draft.end)]]).map(
        ([start, end]) => ({ weekday, start: hhmm(start), end: hhmm(end) }),
      ),
    );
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
  const edges = new Set<number>([start, end]);
  for (const [opens, closes] of branchOpen) {
    const from = Math.max(opens, start);
    const to = Math.min(closes, end);
    if (from < to) {
      edges.add(from);
      edges.add(to);
    }
  }
  const points = [...edges].sort((a, b) => a - b);
  const insideBranch = (minute: number) =>
    branchOpen.some(([opens, closes]) => opens <= minute && minute < closes);
  return points.slice(0, -1).flatMap((from, index) => {
    const to = points[index + 1]!;
    return from < to
      ? [
          {
            start: from,
            end: to,
            reason: insideBranch(from) ? ("owner" as const) : ("branch" as const),
          },
        ]
      : [];
  });
}

/**
 * Why a start cannot be booked, or null when it can. The branch wall clock decides, never the browser's zone: the past
 * only applies while `now` is known (today is on screen) and the band check only looks at closed or absent time.
 */
export function refusalReason(
  blocks: readonly AgendaBlock[],
  slot: { resourceId: string | null; startsAt: string },
  { now, timeZone }: { now: WallClock | null; timeZone: string },
): RefusalReason | null {
  const wall = toWallClock(slot.startsAt, timeZone);
  const blocked = blocks.some(
    (block) =>
      (block.kind === "closed" || block.kind === "absence") &&
      (slot.resourceId === null || block.resourceId === slot.resourceId) &&
      block.start <= wall &&
      wall < block.end,
  );
  if (blocked) return "closed";
  if (now !== null && wall < now) return "past";
  return null;
}

export const isBookable = (
  blocks: readonly AgendaBlock[],
  slot: { resourceId: string | null; startsAt: string },
  clock: { now: WallClock | null; timeZone: string },
) => refusalReason(blocks, slot, clock) === null;
