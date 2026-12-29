import { clockAt, minutesOfClock } from "./agenda-time";
import { merged, type Interval } from "./effective-schedule";

const STEP = 15;
const NOON = 12 * 60;

export interface ClockChoices {
  /** The times the list offers, "HH:MM". */
  options: string[];
  /** Whether a typed time is one the owner works, on or off the list's steps. */
  allows(clock: string): boolean;
}

/** Every quarter hour between the two minutes, both included, plus the two ends when they fall between quarters. */
function quarters(first: number, last: number, edge: number) {
  const marks: number[] = [];
  for (let minute = Math.ceil(first / STEP) * STEP; minute <= last; minute += STEP) {
    marks.push(minute);
  }
  if (edge % STEP !== 0) marks.push(edge);
  return marks;
}

const choices = (
  minutes: readonly number[],
  allows: (minute: number) => boolean,
): ClockChoices => ({
  options: [...new Set(minutes)].sort((a, b) => a - b).map(clockAt),
  allows: (clock) => allows(minutesOfClock(clock)),
});

/** When an absence may start: inside a stretch, never on its closing. */
export const startClocks = (ranges: readonly Interval[]): ClockChoices =>
  choices(
    ranges.flatMap(([opens, closes]) => quarters(opens, closes - 1, opens)),
    (minute) => ranges.some(([opens, closes]) => minute >= opens && minute < closes),
  );

/** When it may end: inside a stretch, never on its opening, and after `after` when both fall on one day. */
export function endClocks(ranges: readonly Interval[], after?: string): ClockChoices {
  const floor = after ? minutesOfClock(after) : -1;
  return choices(
    ranges
      .flatMap(([opens, closes]) => quarters(opens + 1, closes, closes))
      .filter((minute) => minute > floor),
    (minute) =>
      minute > floor && ranges.some(([opens, closes]) => minute > opens && minute <= closes),
  );
}

/** The time to keep on a day: the current one while it still works, else that day's first or last. */
export function reseat(current: string, { options, allows }: ClockChoices, edge: "first" | "last") {
  if (current && allows(current)) return current;
  return (edge === "first" ? options[0] : options.at(-1)) ?? "";
}

/** One-tap halves of a day with a break: a stretch that starts before noon and another from noon on. */
export function shortcuts(ranges: readonly Interval[]) {
  const [morning, afternoon, ...rest] = merged(ranges);
  if (!morning || !afternoon || rest.length > 0) return null;
  if (morning[0] >= NOON || afternoon[0] < NOON) return null;
  const hoursOf = ([opens, closes]: Interval) => ({ start: clockAt(opens), end: clockAt(closes) });
  return { morning: hoursOf(morning), afternoon: hoursOf(afternoon) };
}
