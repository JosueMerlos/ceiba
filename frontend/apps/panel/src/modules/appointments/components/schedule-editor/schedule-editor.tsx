import type { components } from "@ceiba/api-client";
import {
  formatClock,
  formatCompactClockRange,
  formatDuration,
  formatNumber,
  useTranslation,
} from "@ceiba/i18n";
import { Button, ConfirmDialog, LoadingState } from "@ceiba/ui";
import { lazy, Suspense, useMemo, useReducer, type ReactNode } from "react";
import {
  isUsableSlot,
  sameWeek,
  slotMinutes,
  toDrafts,
  toPayload,
  validateSlots,
  windowOf,
  type SchedulePayload,
  type SlotProblem,
} from "../../lib/schedule";
import { WEEK_ORDER } from "../../lib/agenda-time";
import { useWeekdayLabels } from "../../lib/use-weekday-labels";
import { CopyDayDialog } from "./copy-day-dialog";
import { ScheduleAlerts } from "./schedule-alerts";
import {
  draftsWithPopover,
  editorReducer,
  initialEditorState,
  popoverProblem,
} from "./schedule-editor-state";
import type { ScheduleBlock, ScheduleDay } from "./schedule-timeline";
import { ScheduleHeader } from "./schedule-header";
import { ScheduleLegend } from "./schedule-legend";
import { SlotPopover } from "./slot-popover";

// The calendar library lives only in this chunk: the catalog pages share the module's chunk and must not download it.
const ScheduleTimeline = lazy(() => import("./schedule-timeline"));

type WeeklyScheduleSlot = components["schemas"]["WeeklyScheduleSlot"];

export interface ScheduleEditorProps {
  slots: readonly WeeklyScheduleSlot[];
  /** Absent: the week is only shown. Rejects when the save failed: the editor stays in edit with the week as it is. */
  onSave?(payload: SchedulePayload): Promise<void>;
  /** Already user-facing messages from a failed save (the 422 on `slots`). */
  serverMessages?: readonly string[];
  /** The page's breadcrumb and title, laid out with the week's totals and the edit button. */
  heading?: ReactNode;
  /** Shown between the header and the grid (an empty week's call to action). */
  notice?: ReactNode;
  /** The branch's zone, as a chip next to the totals. */
  timeZone?: string;
}

const WEEKDAYS = [1, 2, 3, 4, 5] as const;

const NO_PROBLEMS: ReadonlyMap<string, SlotProblem> = new Map();

/**
 * Weekly hours as blocks in a week grid, in the branch's local time. Saving sends the whole week at once. The caller
 * remounts it (by key) when the saved week changes.
 */
export function ScheduleEditor({
  slots,
  onSave,
  serverMessages = [],
  heading,
  notice,
  timeZone,
}: ScheduleEditorProps) {
  const { t } = useTranslation(["appointments", "common"]);
  // The week opens read-only; «Editar horario» switches to edit and a save or discard returns to read.
  const [state, dispatch] = useReducer(editorReducer, undefined, () =>
    initialEditorState(toDrafts(slots), "read"),
  );
  const { drafts, mode, attempted, popover } = state;

  const editable = mode === "edit" && onSave !== undefined;
  const saved = useMemo(() => toDrafts(slots), [slots]);
  // What the popover holds is already a change: a footer that only advances or closes must not drop it.
  const shown = draftsWithPopover(drafts, popover);
  const dirty = popoverProblem(popover) !== null || !sameWeek(shown, saved);

  const problems = editable || attempted ? validateSlots(drafts) : NO_PROBLEMS;
  const rangeProblem = popoverProblem(popover);

  const dayLabels = useWeekdayLabels();
  const lower = (weekday: number) => (dayLabels[weekday] ?? "").toLocaleLowerCase("es");

  const days: ScheduleDay[] = WEEK_ORDER.map((weekday) => {
    const daySlots = drafts.filter((slot) => slot.weekday === weekday);
    const usable = daySlots.filter(isUsableSlot);
    const minutes = usable.reduce((sum, slot) => sum + slotMinutes(slot), 0);
    return {
      weekday,
      title: dayLabels[weekday] ?? "",
      open: daySlots.length > 0,
      hours:
        daySlots.length === 0
          ? t("catalog.schedule.closedDay")
          : t("catalog.schedule.dayHours", {
              count: daySlots.length,
              hours: formatNumber(minutes / 60, { maximumFractionDigits: 1 }),
            }),
      switchLabel: t("catalog.schedule.openDay", { day: lower(weekday) }),
      copyLabel: t("catalog.schedule.copyDay", { day: lower(weekday) }),
    };
  });

  // A slot with an unusable time is being fixed in the popover; it has no place in the grid until it is valid.
  const blocks: ScheduleBlock[] = drafts.filter(isUsableSlot).map((slot) => ({
    key: slot.key,
    weekday: slot.weekday,
    start: slot.start,
    end: slot.end,
    range: formatCompactClockRange(slot.start, slot.end),
    duration: formatDuration(slotMinutes(slot)),
    label: t("catalog.schedule.block", {
      day: dayLabels[slot.weekday] ?? "",
      range: t("catalog.schedule.slotRange", {
        start: formatClock(slot.start),
        end: formatClock(slot.end),
      }),
    }),
    invalid: attempted && problems.has(slot.key),
    selected: popover?.key === slot.key,
  }));

  async function persist(next: SchedulePayload) {
    if (!onSave) return;
    dispatch({ type: "saving" });
    try {
      await onSave(next);
      dispatch({ type: "saved", mode: "read" });
    } catch {
      // The caller already shows why (serverMessages); the week stays as it is to be fixed.
      dispatch({ type: "saveFailed" });
    }
  }

  function save() {
    // A range being fixed in the popover is not part of the week yet: saving now would store the hours behind it.
    if (rangeProblem) return;
    // A usable range still open in the popover is what the person sees: it is part of what gets saved.
    const week = draftsWithPopover(drafts, popover);
    dispatch({ type: "popoverCommit" });
    dispatch({ type: "attempt" });
    if (validateSlots(week).size > 0) return;
    if (week.length === 0) return dispatch({ type: "confirmClosed", open: true });
    void persist(toPayload(week));
  }

  return (
    <div className="grid gap-4">
      <ScheduleHeader
        heading={heading}
        timeZone={timeZone}
        drafts={drafts}
        readOnly={onSave === undefined}
        editing={editable}
        onEdit={() => dispatch({ type: "edit" })}
      />

      {notice}

      <Suspense fallback={<LoadingState label={t("common:loading")} />}>
        <ScheduleTimeline
          days={days}
          blocks={blocks}
          editable={editable}
          addLabel={t("catalog.schedule.addSlot")}
          closedLabel={t("catalog.schedule.closedDay")}
          dayColumnLabel={t("catalog.schedule.axisDay")}
          range={windowOf(drafts)}
          onAdd={(weekday) => dispatch({ type: "add", weekday })}
          onCopy={(weekday) => dispatch({ type: "askCopy", weekday })}
          onToggle={(weekday, on) => dispatch({ type: "toggleDay", weekday, on })}
          onSelect={(selection) => dispatch({ type: "create", ...selection })}
          onResizeStart={(key, start) => dispatch({ type: "resizeStart", key, start })}
          onResizeEnd={(key, end) => dispatch({ type: "resizeEnd", key, end })}
          onMove={(key, weekday, start) => dispatch({ type: "move", key, weekday, start })}
          onOpen={(key, element) =>
            dispatch({ type: "open", key, anchor: element.getBoundingClientRect() })
          }
        />
      </Suspense>

      <ScheduleAlerts
        drafts={drafts}
        problems={attempted ? problems : NO_PROBLEMS}
        serverMessages={serverMessages}
      />

      <ScheduleLegend
        editing={editable}
        onCopyWeekdays={() => dispatch({ type: "copy", from: 1, targets: WEEKDAYS })}
      />

      {editable ? (
        <div className="sticky bottom-0 z-10 -mx-7 flex items-center gap-2.5 border-t border-muted bg-card px-7 py-3">
          {dirty ? (
            <span className="mr-auto flex items-center gap-1.5 text-[0.8125rem] text-override-foreground">
              <span
                aria-hidden="true"
                className="size-[7px] rounded-full bg-(--appointment-pending-dot)"
              />
              {t("catalog.schedule.unsaved")}
            </span>
          ) : (
            <span className="mr-auto" />
          )}
          <Button
            type="button"
            variant="outline"
            className="h-[38px] rounded-[10px] px-4 font-semibold"
            onClick={() => dispatch({ type: "reset", drafts: toDrafts(slots), mode: "read" })}
          >
            {t("catalog.schedule.discard")}
          </Button>
          <Button
            type="button"
            className="h-[38px] rounded-[10px] px-[18px] font-semibold"
            loading={state.saving}
            onClick={save}
          >
            {t("catalog.schedule.save")}
          </Button>
        </div>
      ) : null}

      <SlotPopover
        popover={popover}
        problem={rangeProblem}
        onChange={(range) => dispatch({ type: "popoverChange", ...range })}
        onDone={() => dispatch({ type: "popoverCommit" })}
        onRemove={() => dispatch({ type: "popoverRemove" })}
        onClose={() => dispatch({ type: "popoverClose" })}
      />

      <CopyDayDialog
        source={state.copyFrom}
        onOpenChange={(open) => {
          if (!open) dispatch({ type: "askCopy", weekday: null });
        }}
        onCopy={(targets) => dispatch({ type: "copy", targets })}
      />

      <ConfirmDialog
        open={state.confirmingClosed}
        onOpenChange={(open) => dispatch({ type: "confirmClosed", open })}
        title={t("catalog.schedule.closeConfirm.title")}
        description={t("catalog.schedule.closeConfirm.description")}
        confirmLabel={t("catalog.schedule.closeConfirm.confirm")}
        cancelLabel={t("common:cancel")}
        onConfirm={() => void persist({ slots: [] })}
      />
    </div>
  );
}
