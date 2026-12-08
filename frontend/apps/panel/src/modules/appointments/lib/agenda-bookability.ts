import type { AgendaBlock } from "./agenda-model";
import { toWallClock, type WallClock } from "./agenda-time";

/** Why a start cannot be booked: the branch or the owner is closed, or the hour already passed. */
export type RefusalReason = "closed" | "past";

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
