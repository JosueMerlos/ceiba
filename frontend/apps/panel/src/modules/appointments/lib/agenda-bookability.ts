import type { AgendaBlock, MinuteRange } from "./agenda-model";
import { addWallMinutes, minutesOfWall, toWallClock, type WallClock } from "./agenda-time";

/** Why a start cannot be booked: the branch or the owner is closed, or the hour already passed. */
export type RefusalReason = "closed" | "past";

/** A start in a column of the agenda; `resourceId` null looks at every column (one person's week). */
export interface BookableSlot {
  resourceId: string | null;
  startsAt: string;
}

/**
 * Why `minutes` from a start cannot be booked, or null when they can: any of them over a closed band or an absence of
 * that column or outside the day's `window` (no band is drawn past it), or a start before `bookableFrom`. A click asks only for its first minute. The branch wall clock decides,
 * never the browser's zone.
 */
export function refusalReason(
  blocks: readonly AgendaBlock[],
  slot: BookableSlot,
  {
    bookableFrom,
    timeZone,
    window,
  }: { bookableFrom: WallClock; timeZone: string; window: MinuteRange },
  minutes = 1,
): RefusalReason | null {
  const start = toWallClock(slot.startsAt, timeZone);
  const end = addWallMinutes(start, Math.max(minutes, 1));
  const length = Math.max(minutes, 1);
  const startMinute = minutesOfWall(start);
  const outsideWindow = startMinute < window.startMinute || startMinute + length > window.endMinute;
  const blocked =
    outsideWindow ||
    blocks.some(
      (block) =>
        (block.kind === "closed" || block.kind === "absence") &&
        (slot.resourceId === null || block.resourceId === slot.resourceId) &&
        block.start < end &&
        start < block.end,
    );
  if (blocked) return "closed";
  return start < bookableFrom ? "past" : null;
}
