import { useEffect, useMemo, useState } from "react";
import { useAgendaBranchSchedule, useOwnerAvailability } from "../api/agenda-availability";
import type { AgendaLens } from "./agenda-lens";
import {
  NO_RESOURCE,
  closeUnknownHours,
  closedBlocks,
  timeRange,
  type AgendaAppointment,
  type AgendaColumn,
  type BlockColumn,
} from "./agenda-model";
import {
  branchOpenAround,
  effectiveRanges,
  intersect,
  slotsOn,
  type Interval,
} from "./effective-schedule";
import { useAgendaPermissions } from "./agenda-permissions";
import { weekdayOf, type PlainDate } from "./agenda-time";

const IDLE_TIMEOUT_MS = 1_500;
const IDLE_FALLBACK_MS = 200;

/** True once the browser is idle after `ready`: secondary data must not compete with the first paint and click. */
function useIdleAfter(ready: boolean) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const done = () => setIdle(true);
    if ("requestIdleCallback" in window) {
      const handle = window.requestIdleCallback(done, { timeout: IDLE_TIMEOUT_MS });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = setTimeout(done, IDLE_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  return idle;
}

/** The hours to draw and what is closed in them. Until it is known, only the appointments decide the hours. */
export function useAgendaAvailability({
  branchId,
  timeZone,
  lens,
  columns,
  days,
  appointments,
  appointmentsReady,
  closeUnknown,
}: {
  branchId: string;
  timeZone: string;
  lens: AgendaLens;
  columns: readonly AgendaColumn[];
  days: readonly PlainDate[];
  appointments: readonly AgendaAppointment[];
  appointmentsReady: boolean;
  /** For a screen that offers free gaps: whoever's hours have not arrived yet is drawn closed, not open. */
  closeUnknown: boolean;
}) {
  const { readsSchedules, readsOwnSchedule, readsAbsences } = useAgendaPermissions();
  const idle = useIdleAfter(appointmentsReady);
  const ownerIds = useMemo(
    () => columns.map((column) => column.id).filter((id) => id !== NO_RESOURCE),
    [columns],
  );
  const canLoad = readsSchedules
    ? readsAbsences
    : readsOwnSchedule && lens.ownerKind === "professional";
  const branchSchedule = useAgendaBranchSchedule(branchId, readsSchedules && idle);
  const owners = useOwnerAvailability(branchId, lens.ownerKind, ownerIds, canLoad && idle);
  const branchSlots = branchSchedule.data?.data ?? null;

  return useMemo(() => {
    // Staff need the branch's hours too; a professional cannot read them and sees their own.
    const known = !readsSchedules || branchSlots;
    const blockColumns: BlockColumn[] = known
      ? ownerIds.flatMap((id) => {
          const owner = owners.get(id);
          if (!owner) return [];
          // A professional without the branch's week still learns from the server what the branch closes of their hours.
          const aroundClosures = (weekday: number) =>
            !branchSlots && owner.branchClosed
              ? branchOpenAround(owner.branchClosed, weekday)
              : null;
          return {
            id,
            timeOffs: owner.timeOffs,
            openOn: (weekday: number) => {
              const open = effectiveRanges(branchSlots, owner.slots, lens.ownerKind, weekday);
              const around = aroundClosures(weekday);
              return around ? intersect(open, around) : open;
            },
            branchOpenOn: (weekday: number) =>
              branchSlots ? slotsOn(branchSlots, weekday) : aroundClosures(weekday),
          };
        })
      : [];
    const openings = days.flatMap((day) =>
      blockColumns.flatMap((column) => column.openOn(weekdayOf(day))),
    );
    const range = timeRange({ openings, appointments, timeZone });
    // Without the branch's week nothing is known to be closed, but an absence is still an absence: drawn over the whole
    // visible day, and left out of the hours and the occupancy.
    const absenceColumns: BlockColumn[] = known
      ? []
      : ownerIds.flatMap((id) => {
          const timeOffs = owners.get(id)?.timeOffs ?? [];
          if (timeOffs.length === 0) return [];
          const visible: Interval[] = [[range.startMinute, range.endMinute]];
          return { id, timeOffs, openOn: () => visible, branchOpenOn: () => null };
        });
    const blocks = closedBlocks({
      columns: [...blockColumns, ...absenceColumns],
      days,
      timeZone,
      range,
    });
    // A column's open minutes on the first day shown: what its occupancy is measured against.
    const firstWeekday = weekdayOf(days[0]!);
    const openMinutes = new Map(
      blockColumns.map((column) => [
        column.id,
        column.openOn(firstWeekday).reduce((sum, [start, end]) => sum + end - start, 0),
      ]),
    );
    if (!closeUnknown) return { range, blocks, openMinutes };
    const knownIds = new Set(blockColumns.map((column) => column.id));
    return {
      range,
      openMinutes,
      blocks: closeUnknownHours({
        blocks,
        ownerIds: columns.map(({ id }) => id),
        knownIds,
        days,
        range,
      }),
    };
  }, [
    readsSchedules,
    branchSlots,
    ownerIds,
    owners,
    lens,
    days,
    appointments,
    timeZone,
    closeUnknown,
    columns,
  ]);
}
