import type { components } from "@ceiba/api-client";
import { formatNumber, formatZoneName, useTranslation } from "@ceiba/i18n";
import { Button, ConfirmDialog, toast } from "@ceiba/ui";
import { Copy } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type { BranchWeek } from "../../api/catalog";
import { WEEK_ORDER } from "../../lib/agenda-time";
import { clipDay, toRanges, type OwnerKind } from "../../lib/effective-schedule";
import {
  branchDayView,
  sameWeek,
  toDrafts,
  toPayload,
  validateSlots,
  weekTotals,
  type BranchDayView,
  type SchedulePayload,
  type SlotDraft,
  type SlotProblem,
} from "../../lib/schedule";
import { useWeekdayLabels } from "../../lib/use-weekday-labels";
import { FormAlert } from "../form-alert";
import {
  canUndoDay,
  draftsWithPopover,
  editorReducer,
  initialEditorState,
  popoverProblem,
} from "./schedule-editor-state";
import { DayRow } from "./schedule-list-day";
import { ScheduleShortcuts } from "./schedule-shortcuts";
import { SlotSheet } from "./slot-sheet";

type WeeklyScheduleSlot = components["schemas"]["WeeklyScheduleSlot"];

export interface ScheduleListEditorProps {
  slots: readonly WeeklyScheduleSlot[];
  /** Absent: the week is only shown. Rejects when the save failed: the week stays as it is to be fixed. */
  onSave?(payload: SchedulePayload): Promise<void>;
  /** The modal footer's form: its button submits the week. Required with `onSave`. */
  formId?: string;
  /** Whether the week on screen differs from the saved one (the modal asks before discarding it). */
  onDirtyChange?(dirty: boolean): void;
  /** Already user-facing messages from a failed save (the 422 on `slots`). */
  serverMessages?: readonly string[];
  /** Messages of a failed save that the server pinned to one day's slot, by weekday. */
  serverDayMessages?: ReadonlyMap<number, readonly string[]>;
  branchName: string;
  timeZone: string;
  /** Next to the title: which of the owner's branches the week belongs to. */
  switcher?: ReactNode;
  /** Present (and editable): «Usar horario de la sucursal» copies the branch's week it resolves to. */
  loadBranchSchedule?(): Promise<readonly WeeklyScheduleSlot[]>;
  /** The branch's week: limits and warnings, with its loading and unreadable states. */
  branchWeek?: BranchWeek;
  /** A resource without hours of its own follows the branch; a professional without hours is closed. */
  ownerKind?: OwnerKind;
  /** A phone: slots open a bottom sheet instead of being edited inline. */
  compact?: boolean;
  /** A phone: the workweek and copy-Monday shortcuts, with the hint above them (a new branch starts from here). */
  shortcutsHint?: string;
  /** A phone: the week's days and hours, announced as they change. */
  showTotal?: boolean;
  /** How many days of the week on screen open, as it changes. */
  onOpenDaysChange?(days: number): void;
}

const byStart = (a: SlotDraft, b: SlotDraft) => a.start.localeCompare(b.start);

/**
 * Weekly hours as a list of days, for modals: a switch per day and each slot as a time pill. Same reducer, validations
 * and payload as the block grid of the branch page, without its calendar library (nothing scrolls sideways here).
 * The caller remounts it (by key) when the saved week changes.
 */
export function ScheduleListEditor({
  slots,
  onSave,
  formId,
  onDirtyChange,
  serverMessages = [],
  serverDayMessages,
  branchName,
  timeZone,
  switcher,
  loadBranchSchedule,
  branchWeek,
  ownerKind = "professional",
  compact = false,
  shortcutsHint,
  showTotal = false,
  onOpenDaysChange,
}: ScheduleListEditorProps) {
  const { t } = useTranslation(["appointments", "common"]);
  const editable = onSave !== undefined;
  const [state, dispatch] = useReducer(editorReducer, undefined, () =>
    initialEditorState(toDrafts(slots), "edit"),
  );
  // A time changed in the open sheet already counts: it is dirty and a save sends it.
  const drafts = useMemo(
    () => draftsWithPopover(state.drafts, state.popover),
    [state.drafts, state.popover],
  );
  const { attempted, popover } = state;
  // The branch week arrives after an await; whether to ask first depends on the week by then, not when it was asked.
  const latestDrafts = useRef(drafts);
  useEffect(() => {
    latestDrafts.current = drafts;
  }, [drafts]);
  const [pendingCopy, setPendingCopy] = useState<readonly WeeklyScheduleSlot[] | null>(null);
  const [copying, setCopying] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  const saved = useMemo(() => toDrafts(slots), [slots]);
  const dirty = !sameWeek(drafts, saved);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  const openDays = weekTotals(drafts).days;
  useEffect(() => onOpenDaysChange?.(openDays), [openDays, onOpenDaysChange]);

  // A pill shows its problem as soon as it has one: a picked time is a deliberate choice, not half-typed text.
  const problems = editable ? validateSlots(drafts) : new Map<string, SlotProblem>();
  const dayLabels = useWeekdayLabels();

  const branchSlots = branchWeek?.status === "ready" ? branchWeek.slots : null;
  const days = useMemo(() => {
    const branch = branchSlots ? toRanges(branchSlots) : null;
    return WEEK_ORDER.map((weekday) => ({
      weekday,
      branch: branchDayView(branch, drafts, weekday),
    }));
  }, [branchSlots, drafts]);
  const blocking = days.some(({ branch }) => branch.blocking);
  const sheetWeekday = popover
    ? state.drafts.find((slot) => slot.key === popover.key)?.weekday
    : undefined;

  const copyWeek = (week: readonly WeeklyScheduleSlot[]) =>
    dispatch({ type: "replace", slots: toRanges(week) });

  async function copyBranchWeek() {
    if (!loadBranchSchedule) return;
    setCopying(true);
    try {
      const week = await loadBranchSchedule();
      if (week.length === 0) toast.info(t("catalog.schedule.list.branchEmpty"));
      else if (latestDrafts.current.length > 0) setPendingCopy(week);
      else copyWeek(week);
    } catch {
      toast.error(t("catalog.schedule.list.useBranchFailed"));
    } finally {
      setCopying(false);
    }
  }

  // A save asked for while the branch's week is on its way waits for it: its limits decide whether the week can go.
  // It waits for the week it was asked for: editing meanwhile cancels it, since that week was never asked to be saved.
  const branchLoading = branchWeek?.status === "loading";
  const [askedFor, setAskedFor] = useState<readonly SlotDraft[] | null>(null);
  const resumeFor = useRef<readonly SlotDraft[] | null>(null);
  const waiting = branchLoading && askedFor === drafts;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!onSave || validateSlots(drafts).size > 0) return;
    resumeFor.current = branchLoading ? drafts : null;
    setAskedFor(branchLoading ? drafts : null);
    if (!branchLoading) await submitWithinBranch();
  }

  async function submitWithinBranch() {
    if (validateSlots(drafts).size > 0) return;
    if (blocking) {
      dispatch({ type: "attempt" });
      return;
    }
    // Emptying a week that had hours stops all booking: that is asked, not assumed.
    if (drafts.length === 0 && saved.length > 0) setConfirmEmpty(true);
    else await save();
  }

  const resumeSubmit = useEffectEvent((asked: readonly SlotDraft[]) => {
    if (asked === drafts) void submitWithinBranch();
  });
  useEffect(() => {
    const asked = resumeFor.current;
    if (branchLoading || !asked) return;
    resumeFor.current = null;
    resumeSubmit(asked);
  }, [branchLoading, askedFor]);

  async function save() {
    if (!onSave) return;
    try {
      await onSave(toPayload(drafts));
      dispatch({ type: "clearAdjusted" });
    } catch {
      // The caller already shows why (serverMessages); the week stays as it is to be fixed.
    }
  }

  function adjustDay(weekday: number, branchDay: BranchDayView) {
    dispatch({ type: "replaceDay", weekday, slots: clipDay(drafts, branchDay.hours, weekday) });
  }

  const content = (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <h3 className="text-[0.8125rem] font-semibold">
            {t("catalog.schedule.list.title", { branch: branchName })}
          </h3>
          {switcher}
        </div>
        <span className="rounded-full bg-sidebar px-2 py-1 text-xs text-muted-foreground">
          {t("catalog.schedule.zone", { zone: formatZoneName(timeZone) })}
        </span>
        {editable && loadBranchSchedule ? (
          <Button
            type="button"
            variant="outline"
            className="h-8 rounded-lg px-3 text-[0.8125rem] font-semibold"
            loading={copying}
            onClick={() => void copyBranchWeek()}
          >
            {copying ? null : <Copy className="size-3.5" aria-hidden="true" />}
            {t("catalog.schedule.list.useBranch")}
          </Button>
        ) : null}
      </div>

      {waiting ? (
        <p role="status" className="text-[0.8125rem] text-muted-foreground">
          {t("catalog.schedule.list.branchWaiting")}
        </p>
      ) : null}

      {branchWeek?.status === "unreadable" ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("catalog.schedule.list.branchUnknown")}
        </p>
      ) : null}

      {branchSlots && ownerKind === "resource" && drafts.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("catalog.schedule.list.followsBranchNote")}
        </p>
      ) : null}

      {editable && shortcutsHint !== undefined ? (
        <div className="grid gap-1">
          <p className="text-sm text-muted-foreground">{shortcutsHint}</p>
          <ScheduleShortcuts drafts={drafts} dispatch={dispatch} />
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border">
        {days.map(({ weekday, branch }) => {
          const canUndo = canUndoDay(state, weekday);
          return (
            <DayRow
              key={weekday}
              weekday={weekday}
              name={dayLabels[weekday] ?? ""}
              slots={drafts.filter((slot) => slot.weekday === weekday).sort(byStart)}
              problems={problems}
              serverMessages={serverDayMessages?.get(weekday)}
              editable={editable}
              dispatch={dispatch}
              branch={branch}
              ownerKind={ownerKind}
              compact={compact}
              adjust={{
                available: branch.outsideBySlot.size > 0 || canUndo,
                canUndo,
                mustClip: attempted && branch.blocking,
                onAdjust: () => adjustDay(weekday, branch),
                onUndo: () => dispatch({ type: "undoDay", weekday }),
              }}
            />
          );
        })}
      </div>

      {compact ? (
        <SlotSheet
          popover={popover}
          day={(dayLabels[sheetWeekday ?? 0] ?? "").toLocaleLowerCase("es")}
          problem={popoverProblem(popover)}
          onChange={(range) => dispatch({ type: "popoverChange", ...range })}
          onDone={() => dispatch({ type: "popoverCommit" })}
          onRemove={() => dispatch({ type: "popoverRemove" })}
          onClose={() => dispatch({ type: "popoverClose" })}
        />
      ) : null}

      {showTotal ? <WeekTotal drafts={drafts} /> : null}

      <FormAlert
        messages={serverMessages.map((message) => t("catalog.schedule.errors.server", { message }))}
      />

      <ConfirmDialog
        open={pendingCopy !== null}
        onOpenChange={(open) => {
          if (!open) setPendingCopy(null);
        }}
        title={t("catalog.schedule.list.replace.title")}
        description={t("catalog.schedule.list.replace.description", { branch: branchName })}
        confirmLabel={t("catalog.schedule.list.replace.confirm")}
        cancelLabel={t("common:cancel")}
        onConfirm={() => {
          if (pendingCopy) copyWeek(pendingCopy);
          setPendingCopy(null);
        }}
      />

      <ConfirmDialog
        open={confirmEmpty}
        onOpenChange={setConfirmEmpty}
        title={t("catalog.schedule.list.emptyConfirm.title")}
        description={t(
          ownerKind === "resource"
            ? "catalog.schedule.list.emptyConfirm.resourceDescription"
            : "catalog.schedule.list.emptyConfirm.description",
        )}
        confirmLabel={t("catalog.schedule.list.emptyConfirm.confirm")}
        cancelLabel={t("common:cancel")}
        onConfirm={() => {
          setConfirmEmpty(false);
          void save();
        }}
      />
    </>
  );

  return editable ? (
    <form id={formId} onSubmit={(event) => void submit(event)} noValidate className="grid gap-3">
      {content}
    </form>
  ) : (
    <div className="grid gap-3">{content}</div>
  );
}

function WeekTotal({ drafts }: { drafts: readonly SlotDraft[] }) {
  const { t } = useTranslation("appointments");
  const { days, minutes } = weekTotals(drafts);
  return (
    <p aria-live="polite" className="text-center text-[0.8125rem] text-muted-foreground">
      {days === 0
        ? t("catalog.schedule.sheet.closedWeek")
        : t("catalog.schedule.sheet.total", {
            count: days,
            hours: formatNumber(minutes / 60, { maximumFractionDigits: 1 }),
          })}
    </p>
  );
}
