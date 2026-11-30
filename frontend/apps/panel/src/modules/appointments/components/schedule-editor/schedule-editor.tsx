import type { components } from "@ceiba/api-client";
import { formatClock, formatDuration, useTranslation } from "@ceiba/i18n";
import { Button, ConfirmDialog, LoadingState } from "@ceiba/ui";
import { lazy, Suspense, useEffect, useMemo, useReducer, type FormEvent } from "react";
import {
  isUsableSlot,
  slotMinutes,
  toDrafts,
  toPayload,
  validateSlots,
  WEEK_ORDER,
  windowOf,
  type SchedulePayload,
  type SlotProblem,
} from "../../lib/schedule";
import { useWeekdayLabels } from "../../lib/use-weekday-labels";
import { CopyDayDialog } from "./copy-day-dialog";
import { ScheduleAlerts } from "./schedule-alerts";
import {
  draftsWithPopover,
  editorReducer,
  initialEditorState,
  popoverProblem,
  type EditorMode,
} from "./schedule-editor-state";
import type { ScheduleBlock, ScheduleDay } from "./schedule-timeline";
import { ScheduleToolbar } from "./schedule-toolbar";
import { SlotPopover } from "./slot-popover";

// The calendar library lives only in this chunk: the catalog pages share the module's chunk and must not download it.
const ScheduleTimeline = lazy(() => import("./schedule-timeline"));

type WeeklyScheduleSlot = components["schemas"]["WeeklyScheduleSlot"];

export interface ScheduleEditorProps {
  slots: readonly WeeklyScheduleSlot[];
  /** Absent: the week is only shown. Rejects when the save failed: the editor stays in edit with the week as it is. */
  onSave?(payload: SchedulePayload): Promise<void>;
  /**
   * Inside a modal whose footer owns the only save button: the editor becomes `<form id={formId}>` and opens editable.
   * Without it the week opens read-only, with «Editar horario».
   */
  formId?: string;
  /** Whether the week on screen differs from the saved one (a modal asks before discarding it). */
  onDirtyChange?(dirty: boolean): void;
  /** Already user-facing messages from a failed save (the 422 on `slots`). */
  serverMessages?: readonly string[];
}

const NO_PROBLEMS: ReadonlyMap<string, SlotProblem> = new Map();

/**
 * Weekly hours as blocks in a week grid, in the branch's local time. Saving sends the whole week at once. The caller
 * remounts it (by key) when the saved week changes.
 */
export function ScheduleEditor({
  slots,
  onSave,
  formId,
  onDirtyChange,
  serverMessages = [],
}: ScheduleEditorProps) {
  const { t } = useTranslation(["appointments", "common"]);
  const restingMode: EditorMode = onSave && formId ? "edit" : "read";
  const [state, dispatch] = useReducer(editorReducer, undefined, () =>
    initialEditorState(toDrafts(slots), restingMode),
  );
  const { drafts, mode, attempted, popover } = state;

  const editable = mode === "edit" && onSave !== undefined;
  const saved = useMemo(() => JSON.stringify(toPayload(toDrafts(slots))), [slots]);
  // What the popover holds is already a change: a footer that only advances or closes must not drop it.
  const shown = draftsWithPopover(drafts, popover);
  const dirty = popoverProblem(popover) !== null || JSON.stringify(toPayload(shown)) !== saved;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const problems = editable || attempted ? validateSlots(drafts) : NO_PROBLEMS;
  const rangeProblem = popoverProblem(popover);

  const dayLabels = useWeekdayLabels();
  const rangeOf = (start: string, end: string) =>
    t("catalog.schedule.slotRange", { start: formatClock(start), end: formatClock(end) });

  const days: ScheduleDay[] = WEEK_ORDER.map((weekday) => {
    const daySlots = drafts.filter((slot) => slot.weekday === weekday);
    return {
      weekday,
      title: dayLabels[weekday] ?? "",
      summary:
        daySlots.length === 0
          ? t("catalog.schedule.closedDay")
          : daySlots.map((slot) => rangeOf(slot.start, slot.end)).join(" · "),
    };
  });

  // A slot with an unusable time is being fixed in the popover; it has no place in the grid until it is valid.
  const blocks: ScheduleBlock[] = drafts.filter(isUsableSlot).map((slot) => ({
    key: slot.key,
    weekday: slot.weekday,
    start: slot.start,
    end: slot.end,
    range: rangeOf(slot.start, slot.end),
    duration: formatDuration(slotMinutes(slot)),
    invalid: attempted && problems.has(slot.key),
  }));

  async function persist(next: SchedulePayload) {
    if (!onSave) return;
    dispatch({ type: "saving" });
    try {
      await onSave(next);
      dispatch({ type: "saved", mode: restingMode });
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

  function submit(event: FormEvent) {
    event.preventDefault();
    save();
  }

  const Root = formId ? "form" : "div";
  return (
    <Root
      {...(formId ? { id: formId, onSubmit: submit, noValidate: true } : {})}
      className="grid gap-4"
    >
      <ScheduleToolbar
        drafts={drafts}
        readOnly={onSave === undefined}
        editing={editable}
        onEdit={() => dispatch({ type: "edit" })}
      />

      <Suspense fallback={<LoadingState label={t("common:loading")} />}>
        <ScheduleTimeline
          days={days}
          blocks={blocks}
          editable={editable}
          addLabel={t("catalog.schedule.addSlot")}
          copyLabels={Object.fromEntries(
            WEEK_ORDER.map((weekday) => [
              weekday,
              t("catalog.schedule.copyDay", { day: dayLabels[weekday] ?? "" }),
            ]),
          )}
          range={windowOf(drafts)}
          onAdd={(weekday) => dispatch({ type: "add", weekday })}
          onCopy={(weekday) => dispatch({ type: "askCopy", weekday })}
          onSelect={(selection) => dispatch({ type: "create", ...selection })}
          onResize={(key, end) => dispatch({ type: "resize", key, end })}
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

      {editable && !formId ? (
        <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur">
          <Button
            type="button"
            variant="ghost"
            onClick={() => dispatch({ type: "reset", drafts: toDrafts(slots), mode: restingMode })}
          >
            {t("catalog.schedule.discard")}
          </Button>
          <Button type="button" loading={state.saving} onClick={save}>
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
    </Root>
  );
}
