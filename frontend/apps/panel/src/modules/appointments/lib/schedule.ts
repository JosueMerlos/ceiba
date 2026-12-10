import { isApiError, type components } from "@ceiba/api-client";
import { clockAt, isClock, minutesOfClock, WEEK_ORDER, type Weekday } from "./agenda-time";
import {
  boundsOf,
  toWeekRanges,
  intersect,
  isBlocking,
  outsideRanges,
  rangesOn,
  type BranchBounds,
  type Interval,
  type OutsideRange,
  type WeekRange,
} from "./effective-schedule";

type Slot = components["schemas"]["WeeklyScheduleSlot"];
export type SchedulePayload = components["schemas"]["WeeklyScheduleInput"];

/** One editable slot. `key` identifies the row in the UI only (a server id would change on every replace). */
export interface SlotDraft extends WeekRange {
  key: string;
}

export type SlotProblem = "required" | "endBeforeStart" | "overlap";

/** The API stores wall times within one day: the last one it takes is 23:59, never "24:00". */
export const DAY_LAST_MINUTE = 24 * 60 - 1;
export const END_OF_DAY = "23:59";
const MIN_SLOT_MINUTES = 15;
const NEW_SLOT_START = 9 * 60;
const NEW_SLOT_MINUTES = 4 * 60;
const DEFAULT_WINDOW = { startMinute: 6 * 60, endMinute: 21 * 60 };

type Range = Pick<SlotDraft, "start" | "end">;

const clampToDay = (minutes: number) => Math.min(Math.max(minutes, 0), DAY_LAST_MINUTE);

/** Why a range cannot be part of the week yet, or null when it can. */
export function slotProblem({ start, end }: Range): Exclude<SlotProblem, "overlap"> | null {
  if (!isClock(start) || !isClock(end)) return "required";
  return end <= start ? "endBeforeStart" : null;
}

export const isUsableSlot = (range: Range) => slotProblem(range) === null;

export const slotMinutes = ({ start, end }: Range) => minutesOfClock(end) - minutesOfClock(start);

/**
 * A new slot right after the day's last one, or at 9:00 on a closed day; never past the end of the day. With the
 * branch's bounds the slot is born between its opening and closing. When less than the minimum length is left there is
 * no room, and the week stays as it was.
 */
export function addSlotTo(
  drafts: readonly SlotDraft[],
  weekday: number,
  key: string,
  bounds: BranchBounds | null = null,
): SlotDraft[] {
  const ends = drafts
    .filter((slot) => slot.weekday === weekday && isClock(slot.end))
    .map((slot) => minutesOfClock(slot.end));
  const first = ends.length > 0 || bounds ? Math.max(bounds?.opens ?? 0, ...ends) : NEW_SLOT_START;
  const window: Interval = bounds ? [bounds.opens, bounds.closes] : [0, DAY_LAST_MINUTE];
  const [born] = intersect([[first, first + NEW_SLOT_MINUTES]], [window]);
  if (!born || born[1] - born[0] < MIN_SLOT_MINUTES) return [...drafts];
  return [...drafts, ...toWeekRanges(weekday, [born]).map((range) => ({ ...range, key }))];
}

/**
 * Keeps the slot's length when it moves; near midnight it is cut at the end of the day and, if that left it shorter than
 * the minimum, its start moves back, so the result is always a valid range.
 */
export function moveSlot(
  drafts: readonly SlotDraft[],
  key: string,
  weekday: number,
  start: string,
): SlotDraft[] {
  return drafts.map((slot) => {
    if (slot.key !== key) return slot;
    const length = Math.max(isUsableSlot(slot) ? slotMinutes(slot) : 0, MIN_SLOT_MINUTES);
    const end = clampToDay(minutesOfClock(start) + length);
    const from = Math.min(minutesOfClock(start), end - MIN_SLOT_MINUTES);
    return { ...slot, weekday, start: clockAt(from), end: clockAt(end) };
  });
}

/** The slot's new start, within the day and never closer than the minimum length to its end. */
export function resizeStart(drafts: readonly SlotDraft[], key: string, start: string): SlotDraft[] {
  return drafts.map((slot) => {
    if (slot.key !== key) return slot;
    const latest = minutesOfClock(slot.end) - MIN_SLOT_MINUTES;
    return { ...slot, start: clockAt(Math.max(Math.min(minutesOfClock(start), latest), 0)) };
  });
}

/** The slot's new end, within the day and at least the minimum length after its start. */
export function resizeEnd(drafts: readonly SlotDraft[], key: string, end: string): SlotDraft[] {
  return drafts.map((slot) => {
    if (slot.key !== key) return slot;
    const minimum = minutesOfClock(slot.start) + MIN_SLOT_MINUTES;
    return { ...slot, end: clockAt(clampToDay(Math.max(minutesOfClock(end), minimum))) };
  });
}

const REOPENED_DAY = { start: "09:00", end: "17:00" };

/** A day switched back on: the slots it had in `entry`, or one 9:00–17:00 slot when it had none. With the branch's
 * bounds the restored slots are clipped to its opening and closing; when nothing is left inside, one slot starts at
 * the opening. */
export function reopenedDay(
  entry: readonly SlotDraft[],
  weekday: number,
  newKey: () => string,
  bounds: BranchBounds | null = null,
): SlotDraft[] {
  const before = entry.filter((slot) => slot.weekday === weekday);
  const ranges = before.length > 0 ? before : [{ weekday, ...REOPENED_DAY }];
  if (!bounds) return ranges.map(({ start, end }) => ({ key: newKey(), weekday, start, end }));
  if (bounds.closes - bounds.opens < MIN_SLOT_MINUTES) return [];
  const window: Interval[] = [[bounds.opens, bounds.closes]];
  const clipped = intersect(rangesOn(ranges, weekday), window);
  const kept =
    clipped.length > 0
      ? clipped
      : intersect([[bounds.opens, bounds.opens + NEW_SLOT_MINUTES]], window);
  return toWeekRanges(weekday, kept).map((range) => ({ ...range, key: newKey() }));
}

/** The target days end up with exactly the source day's slots. */
export function copyDay(
  drafts: readonly SlotDraft[],
  source: number,
  targets: readonly number[],
  newKey: () => string,
): SlotDraft[] {
  const sourceSlots = drafts.filter((slot) => slot.weekday === source);
  const kept = drafts.filter((slot) => !targets.includes(slot.weekday));
  const copies = targets.flatMap((weekday) =>
    sourceSlots.map((slot) => ({ ...slot, key: newKey(), weekday })),
  );
  return [...kept, ...copies];
}

/** The whole hours a week needs on screen: 6 a.m.–9 p.m. unless a usable block falls outside. */
export function windowOf(drafts: readonly SlotDraft[]) {
  let { startMinute, endMinute } = DEFAULT_WINDOW;
  for (const slot of drafts.filter(isUsableSlot)) {
    startMinute = Math.min(startMinute, Math.floor(minutesOfClock(slot.start) / 60) * 60);
    endMinute = Math.max(endMinute, Math.ceil(minutesOfClock(slot.end) / 60) * 60);
  }
  return { startMinute, endMinute: Math.min(endMinute, 24 * 60) };
}

/** Open days and the minutes of the week, counting only usable slots. */
export function weekTotals(drafts: readonly SlotDraft[]) {
  const usable = drafts.filter(isUsableSlot);
  return {
    days: new Set(usable.map((slot) => slot.weekday)).size,
    minutes: usable.reduce((sum, slot) => sum + slotMinutes(slot), 0),
  };
}

/** A run of consecutive days (Monday first) that share exactly the same slots; no slots means closed. */
export interface DaySummary {
  days: Weekday[];
  ranges: Array<[string, string]>;
}

/**
 * The week as a reader takes it in: consecutive days with the same slots collapse into one row ("Mon–Fri"), in
 * Monday-to-Sunday order. Equal days that are not next to each other stay apart, so the rows never skip a day. A week
 * without any slot has no rows: there is nothing to summarize.
 */
export function summarizeWeek(slots: readonly WeekRange[]): DaySummary[] {
  if (slots.length === 0) return [];
  const rows: DaySummary[] = [];
  for (const weekday of WEEK_ORDER) {
    const ranges = slots
      .filter((slot) => slot.weekday === weekday)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((slot): [string, string] => [slot.start, slot.end]);
    const previous = rows.at(-1);
    if (previous && sameRanges(previous.ranges, ranges)) previous.days.push(weekday);
    else rows.push({ days: [weekday], ranges });
  }
  return rows;
}

const sameRanges = (a: DaySummary["ranges"], b: DaySummary["ranges"]) =>
  a.length === b.length &&
  a.every(([start, end], index) => start === b[index]![0] && end === b[index]![1]);

export function toDrafts(slots: readonly Slot[]): SlotDraft[] {
  return slots.map((slot) => ({
    key: slot.id,
    weekday: slot.weekday,
    start: slot.starts_at_local,
    end: slot.ends_at_local,
  }));
}

/** The full weekly schedule in the order the API stores it (day, then start): the PUT replaces everything. */
export function toPayload(drafts: readonly WeekRange[]): SchedulePayload {
  const slots = drafts
    .map(({ weekday, start, end }) => ({
      weekday,
      starts_at_local: start,
      ends_at_local: end,
    }))
    .sort((a, b) => a.weekday - b.weekday || a.starts_at_local.localeCompare(b.starts_at_local));
  return { slots };
}

/** Whether two weeks hold the same slots, whatever their order or UI keys: what a save would send is the same. */
export function sameWeek(a: readonly WeekRange[], b: readonly WeekRange[]): boolean {
  const left = toPayload(a).slots;
  const right = toPayload(b).slots;
  return (
    left.length === right.length &&
    left.every(
      (slot, index) =>
        slot.weekday === right[index]!.weekday &&
        slot.starts_at_local === right[index]!.starts_at_local &&
        slot.ends_at_local === right[index]!.ends_at_local,
    )
  );
}

/** What the branch's day means for one day of an owner's week, for the editor to draw it. */
export interface BranchDayView {
  /** "unknown" while the branch's week cannot be read: no limits, no warnings, nothing blocks. */
  status: "unknown" | "open" | "closed";
  /** The branch's open stretches that day, sorted. */
  hours: Interval[];
  bounds: BranchBounds | null;
  /** The stretches of each complete slot that fall outside the branch, by slot key; slots inside are left out. */
  outsideBySlot: ReadonlyMap<string, OutsideRange[]>;
  /** A slot before the opening, after the closing or on a closed day: the day cannot be saved until adjusted. One that
   * only crosses an intermediate closure (the lunch break) is a warning. */
  blocking: boolean;
}

export function branchDayView(
  branch: readonly WeekRange[] | null,
  drafts: readonly SlotDraft[],
  weekday: number,
): BranchDayView {
  if (!branch) {
    return {
      status: "unknown",
      hours: [],
      bounds: null,
      outsideBySlot: new Map(),
      blocking: false,
    };
  }
  const hours = rangesOn(branch, weekday);
  const outsideBySlot = new Map(
    drafts
      .filter((slot) => slot.weekday === weekday && isUsableSlot(slot))
      .map(
        (slot) =>
          [
            slot.key,
            outsideRanges(hours, [minutesOfClock(slot.start), minutesOfClock(slot.end)]),
          ] as const,
      )
      .filter(([, parts]) => parts.length > 0),
  );
  return {
    status: hours.length > 0 ? "open" : "closed",
    hours,
    bounds: boundsOf(hours),
    outsideBySlot,
    blocking: [...outsideBySlot.values()].some(isBlocking),
  };
}

/**
 * Problems the client can see before sending. Slots that merely touch (13:00 end, 13:00 start) are fine; slots with a
 * missing or reversed time are excluded from the overlap check so one mistake is reported once. Overlaps against the
 * same person's hours in other branches are only visible to the server.
 */
export function validateSlots(drafts: readonly SlotDraft[]): Map<string, SlotProblem> {
  const problems = new Map<string, SlotProblem>();
  const usable: SlotDraft[] = [];

  for (const slot of drafts) {
    const problem = slotProblem(slot);
    if (problem) problems.set(slot.key, problem);
    else usable.push(slot);
  }

  for (const [index, a] of usable.entries()) {
    for (const b of usable.slice(index + 1)) {
      if (a.weekday === b.weekday && a.start < b.end && b.start < a.end) {
        problems.set(a.key, "overlap");
        problems.set(b.key, "overlap");
      }
    }
  }
  return problems;
}

const SLOT_FIELD = /^slots\[(\d+)\]$/;

/**
 * The 422 of a schedule save split by day: an error the server pins to one slot (`slots[i]`, the index in the payload
 * sent) belongs to that slot's weekday; every other message stays general.
 */
export interface ScheduleErrors {
  byDay: ReadonlyMap<number, readonly string[]>;
  general: readonly string[];
}

export function scheduleErrorsByDay(
  error: unknown,
  payload: SchedulePayload,
  general: (error: unknown) => string[],
): ScheduleErrors {
  const byDay = new Map<number, string[]>();
  if (!isApiError(error) || error.status !== 422) return { byDay, general: general(error) };
  const rest = error.errors.filter((item) => {
    const index = SLOT_FIELD.exec(item.field)?.[1];
    const weekday = index === undefined ? undefined : payload.slots[Number(index)]?.weekday;
    if (weekday === undefined) return true;
    byDay.set(weekday, [...(byDay.get(weekday) ?? []), item.message]);
    return false;
  });
  if (rest.length === error.errors.length) return { byDay, general: general(error) };
  return { byDay, general: rest.map((item) => item.message) };
}
