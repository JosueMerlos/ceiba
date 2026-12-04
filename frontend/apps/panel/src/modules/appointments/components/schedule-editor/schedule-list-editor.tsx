import type { components } from "@ceiba/api-client";
import {
  formatClock,
  formatCompactClockRange,
  formatList,
  formatZoneName,
  useTranslation,
  type TFunction,
} from "@ceiba/i18n";
import { Button, ConfirmDialog, Switch, toast } from "@ceiba/ui";
import { CircleAlert, Copy, Plus, TriangleAlert, X } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { BranchTimeRangeField } from "../../../../platform/forms/branch-fields";
import {
  branchBounds,
  clipDay,
  type BranchBounds,
  type OutsideRange,
} from "../../lib/effective-schedule";
import {
  clockAt,
  outsideBranchProblems,
  sameWeek,
  toDrafts,
  toPayload,
  validateSlots,
  WEEK_ORDER,
  type SchedulePayload,
  type SlotDraft,
  type SlotProblem,
} from "../../lib/schedule";
import { useWeekdayLabels } from "../../lib/use-weekday-labels";
import { FormAlert } from "../form-alert";
import { editorReducer, initialEditorState, type EditorAction } from "./schedule-editor-state";

type WeeklyScheduleSlot = components["schemas"]["WeeklyScheduleSlot"];
type OwnerKind = "professional" | "resource";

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
  branchName: string;
  timeZone: string;
  /** Next to the title: which of the owner's branches the week belongs to. */
  switcher?: ReactNode;
  /** Present (and editable): «Usar horario de la sucursal» copies the branch's week it resolves to. */
  loadBranchSchedule?(): Promise<readonly WeeklyScheduleSlot[]>;
  /** The branch's week: limits and warnings. Absent while it is being read, `null` when it could not be read. */
  branchSlots?: readonly WeeklyScheduleSlot[] | null;
  /** A resource without hours of its own follows the branch; a professional without hours is closed. */
  ownerKind?: OwnerKind;
}

const byStart = (a: SlotDraft, b: SlotDraft) => a.start.localeCompare(b.start);

/** The ranges of one day, sorted: what «Deshacer» compares to know whether the day still is as it was adjusted. */
const daySignature = (slots: readonly Pick<SlotDraft, "start" | "end">[]) =>
  slots
    .map(({ start, end }) => `${start}-${end}`)
    .sort()
    .join(",");

/** «Fuera del horario de la sucursal (abre 9:00 a. m.; cerrada de 1:00 p. m. a 2:00 p. m.)». */
function outsideLabel(parts: readonly OutsideRange[], t: TFunction<"appointments">): string {
  const reasons = parts.map((part) => {
    switch (part.kind) {
      case "beforeOpen":
        // The stretch runs from the slot's start to the branch's opening: the warning names the opening.
        return t("catalog.schedule.list.outside.opens", { time: formatClock(clockAt(part.end)) });
      case "afterClose":
        // The stretch runs from the branch's closing to the slot's end: the warning names the closing.
        return t("catalog.schedule.list.outside.closes", {
          time: formatClock(clockAt(part.start)),
        });
      case "gap":
        return t("catalog.schedule.list.outside.gap", {
          start: formatClock(clockAt(part.start)),
          end: formatClock(clockAt(part.end)),
        });
      default:
        return t("catalog.schedule.list.outside.branchClosedDay");
    }
  });
  return t("catalog.schedule.list.outside.text", { reasons: reasons.join("; ") });
}

const isBlocking = (parts: readonly OutsideRange[]) => parts.some((part) => part.kind !== "gap");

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
  branchName,
  timeZone,
  switcher,
  loadBranchSchedule,
  branchSlots,
  ownerKind = "professional",
}: ScheduleListEditorProps) {
  const { t } = useTranslation(["appointments", "common"]);
  const editable = onSave !== undefined;
  const [state, dispatch] = useReducer(editorReducer, undefined, () =>
    initialEditorState(toDrafts(slots), "edit"),
  );
  const { drafts, attempted } = state;
  // The branch week arrives after an await; whether to ask first depends on the week by then, not when it was asked.
  const latestDrafts = useRef(drafts);
  useEffect(() => {
    latestDrafts.current = drafts;
  }, [drafts]);
  const [pendingCopy, setPendingCopy] = useState<readonly WeeklyScheduleSlot[] | null>(null);
  const [copying, setCopying] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  /** The days adjusted with «Ajustar», with the slots they had and the result they must still show to offer «Deshacer». */
  const [adjusted, setAdjusted] = useState<
    Record<number, { before: Array<Omit<SlotDraft, "key">>; signature: string }>
  >({});

  const saved = useMemo(() => toDrafts(slots), [slots]);
  const dirty = !sameWeek(drafts, saved);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  // A pill shows its problem as soon as it has one: a picked time is a deliberate choice, not half-typed text.
  const problems = editable ? validateSlots(drafts) : new Map<string, SlotProblem>();
  const dayLabels = useWeekdayLabels();

  const branchWeek = useMemo(
    () =>
      branchSlots
        ? toDrafts(branchSlots).map(({ weekday, start, end }) => ({ weekday, start, end }))
        : [],
    [branchSlots],
  );
  const outside = useMemo(
    () => (Array.isArray(branchSlots) ? outsideBranchProblems(drafts, branchWeek) : null),
    [drafts, branchSlots, branchWeek],
  );
  const blocking = (outside?.blockingDays.size ?? 0) > 0;

  const copyWeek = (week: readonly WeeklyScheduleSlot[]) =>
    dispatch({
      type: "replace",
      slots: toDrafts(week).map(({ weekday, start, end }) => ({ weekday, start, end })),
    });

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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!onSave || validateSlots(drafts).size > 0) return;
    if (blocking) {
      dispatch({ type: "attempt" });
      return;
    }
    // Emptying a week that had hours stops all booking: that is asked, not assumed.
    if (drafts.length === 0 && saved.length > 0) setConfirmEmpty(true);
    else await save();
  }

  async function save() {
    if (!onSave) return;
    try {
      await onSave(toPayload(drafts));
      setAdjusted({});
    } catch {
      // The caller already shows why (serverMessages); the week stays as it is to be fixed.
    }
  }

  function adjustDay(weekday: number) {
    if (!Array.isArray(branchSlots)) return;
    const before = drafts
      .filter((slot) => slot.weekday === weekday)
      .map(({ weekday: day, start, end }) => ({ weekday: day, start, end }));
    const clipped = clipDay(drafts, weekday, branchSlots);
    dispatch({ type: "replaceDay", weekday, slots: clipped });
    setAdjusted((current) => ({
      ...current,
      [weekday]: { before, signature: daySignature(clipped) },
    }));
  }

  function undoDay(weekday: number) {
    const entry = adjusted[weekday];
    if (!entry) return;
    dispatch({ type: "replaceDay", weekday, slots: entry.before });
    setAdjusted((current) => {
      const { [weekday]: _removed, ...rest } = current;
      return rest;
    });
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

      {branchSlots === null ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("catalog.schedule.list.branchUnknown")}
        </p>
      ) : null}

      {Array.isArray(branchSlots) && ownerKind === "resource" && drafts.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("catalog.schedule.list.followsBranchNote")}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-xl border">
        {WEEK_ORDER.map((weekday) => {
          const daySlots = drafts.filter((slot) => slot.weekday === weekday).sort(byStart);
          const dayParts = daySlots.flatMap((slot) => outside?.parts.get(slot.key) ?? []);
          const dayOutside = new Map(
            daySlots.map((slot) => [slot.key, outside?.parts.get(slot.key) ?? []]),
          );
          const undo = adjusted[weekday];
          return (
            <DayRow
              key={weekday}
              weekday={weekday}
              name={dayLabels[weekday] ?? ""}
              slots={daySlots}
              problems={problems}
              editable={editable}
              dispatch={dispatch}
              branchDay={
                Array.isArray(branchSlots)
                  ? branchSlots.filter((slot) => slot.weekday === weekday)
                  : undefined
              }
              bounds={Array.isArray(branchSlots) ? branchBounds(branchSlots, weekday) : null}
              outside={dayOutside}
              ownerKind={ownerKind}
              mustClip={attempted && (outside?.blockingDays.has(weekday) ?? false)}
              adjustable={
                dayParts.length > 0 ||
                (undo !== undefined && daySignature(daySlots) === undo.signature)
              }
              canUndo={undo !== undefined && daySignature(daySlots) === undo.signature}
              onAdjust={() => adjustDay(weekday)}
              onUndo={() => undoDay(weekday)}
            />
          );
        })}
      </div>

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

function DayRow({
  weekday,
  name,
  slots,
  problems,
  editable,
  dispatch,
  branchDay,
  bounds,
  outside,
  ownerKind,
  mustClip,
  adjustable,
  canUndo,
  onAdjust,
  onUndo,
}: {
  weekday: number;
  name: string;
  slots: SlotDraft[];
  problems: ReadonlyMap<string, SlotProblem>;
  editable: boolean;
  dispatch(action: EditorAction): void;
  /** The branch's slots that day; `undefined` while unknown or unreadable. */
  branchDay: WeeklyScheduleSlot[] | undefined;
  bounds: BranchBounds | null;
  outside: ReadonlyMap<string, OutsideRange[]>;
  ownerKind: OwnerKind;
  mustClip: boolean;
  adjustable: boolean;
  canUndo: boolean;
  onAdjust(): void;
  onUndo(): void;
}) {
  const { t } = useTranslation("appointments");
  const errorId = useId();
  const day = name.toLocaleLowerCase("es");
  const open = slots.length > 0;
  const closedByBranch = branchDay !== undefined && branchDay.length === 0;
  const branchOpen = branchDay !== undefined && branchDay.length > 0;
  const messages: string[] = dayProblems(slots, problems).map((problem) =>
    problem.kind === "required"
      ? t("catalog.schedule.list.errors.required")
      : problem.kind === "endBeforeStart"
        ? t("catalog.schedule.list.errors.endBeforeStart", { range: problem.range })
        : t("catalog.schedule.list.errors.overlap", { ranges: problem.ranges }),
  );
  if (mustClip) messages.push(t("catalog.schedule.list.mustClip"));

  return (
    <div
      role="group"
      aria-label={name}
      className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-sidebar px-3 py-1.5 text-sm last:border-b-0"
    >
      <span
        aria-hidden="true"
        className={open ? "w-[84px] font-semibold" : "w-[84px] font-semibold text-muted-foreground"}
      >
        {name}
      </span>
      {editable ? (
        <Switch
          checked={open}
          disabled={closedByBranch && !open}
          onCheckedChange={(on) =>
            dispatch({ type: "toggleDay", weekday, on, bounds: bounds ?? undefined })
          }
          aria-label={t("catalog.schedule.list.attends", { day })}
          className="h-5 w-[34px] data-[state=unchecked]:bg-muted-foreground/40 [&>span]:size-3.5 [&>span[data-state=checked]]:translate-x-[17px] [&>span[data-state=unchecked]]:translate-x-px"
        />
      ) : null}
      {open ? (
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {slots.map((slot) =>
            editable ? (
              <SlotPill
                key={slot.key}
                slot={slot}
                day={name}
                invalid={problems.has(slot.key) || isBlocking(outside.get(slot.key) ?? [])}
                errorId={messages.length > 0 ? errorId : undefined}
                outside={branchOpen ? outside.get(slot.key) : undefined}
                bounds={bounds}
                dispatch={dispatch}
              />
            ) : (
              <span
                key={slot.key}
                className="inline-flex h-[30px] items-center rounded-lg bg-sidebar px-2.5 text-[0.8125rem] font-semibold tabular-nums"
              >
                {t("catalog.schedule.slotRange", {
                  start: formatClock(slot.start),
                  end: formatClock(slot.end),
                })}
              </span>
            ),
          )}
          {editable && !closedByBranch ? (
            <button
              type="button"
              aria-label={t("catalog.schedule.addSlot")}
              title={t("catalog.schedule.addSlot")}
              onClick={() => dispatch({ type: "add", weekday, bounds: bounds ?? undefined })}
              className="grid size-[30px] place-items-center rounded-lg border border-dashed border-border bg-card text-muted-foreground transition-colors hover:border-primary/35 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Plus className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
          {editable && adjustable ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-[30px] rounded-lg px-2.5 text-[0.8125rem] font-semibold"
              aria-label={
                canUndo
                  ? t("catalog.schedule.list.undoNamed", { day })
                  : t("catalog.schedule.list.clipNamed", { day })
              }
              onClick={canUndo ? onUndo : onAdjust}
            >
              {canUndo
                ? t("catalog.schedule.list.undo", { day })
                : t("catalog.schedule.list.clip", { day })}
            </Button>
          ) : null}
        </div>
      ) : (
        <span className="flex-1 text-muted-foreground">
          {ownerKind === "resource"
            ? t("catalog.schedule.list.offResource")
            : t("catalog.schedule.list.off")}
        </span>
      )}
      {branchOpen ? (
        <span className="basis-full pl-[96px] text-xs text-muted-foreground">
          {t("catalog.schedule.list.branchHours", {
            ranges: branchDay
              .map((slot) =>
                t("catalog.schedule.slotRange", {
                  start: formatClock(slot.starts_at_local),
                  end: formatClock(slot.ends_at_local),
                }),
              )
              .join(", "),
          })}
        </span>
      ) : null}
      {closedByBranch && open ? (
        <span className="basis-full pl-[96px] text-xs text-muted-foreground">
          {t("catalog.schedule.list.branchClosedDay")}
        </span>
      ) : null}
      {messages.length > 0 ? (
        <div
          role="alert"
          id={errorId}
          className="flex basis-full items-start gap-2 rounded-lg bg-(--appointment-missed-bg) px-2.5 py-2 text-[0.8125rem] text-(--appointment-missed-fg)"
        >
          <CircleAlert className="mt-px size-[15px] shrink-0" aria-hidden="true" />
          <span className="grid gap-0.5">
            {messages.map((message, index) => (
              // Two reversed slots with the same hours read the same.
              <span key={index}>{message}</span>
            ))}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function SlotPill({
  slot,
  day,
  invalid,
  errorId,
  outside,
  bounds,
  dispatch,
}: {
  slot: SlotDraft;
  day: string;
  invalid: boolean;
  errorId: string | undefined;
  outside: readonly OutsideRange[] | undefined;
  bounds: BranchBounds | null;
  dispatch(action: EditorAction): void;
}) {
  const { t } = useTranslation("appointments");
  const warningId = useId();
  const warning = outside && outside.length > 0 ? outsideLabel(outside, t) : null;
  const describedBy =
    [warning ? warningId : null, invalid ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <span className="grid gap-0.5">
      <span
        data-slot="slot-pill"
        data-invalid={invalid || undefined}
        className="inline-flex h-[30px] items-center gap-1 rounded-lg bg-sidebar pr-1 pl-2.5 text-[0.8125rem] tabular-nums data-invalid:bg-(--appointment-missed-bg)"
      >
        <BranchTimeRangeField
          variant="inline"
          value={{ start: slot.start, end: slot.end }}
          onChange={(range) => dispatch({ type: "change", key: slot.key, ...range })}
          startLabel={t("catalog.schedule.list.start", { day })}
          endLabel={t("catalog.schedule.list.end", { day })}
          min={bounds ? clockAt(bounds.opens) : undefined}
          max={bounds ? clockAt(bounds.closes) : undefined}
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          aria-label={t("catalog.schedule.removeSlot")}
          onClick={() => dispatch({ type: "remove", key: slot.key })}
          className="grid size-[22px] place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      </span>
      {warning ? (
        <span
          id={warningId}
          className="inline-flex items-center gap-1 text-xs text-override-foreground"
        >
          <TriangleAlert className="size-3 shrink-0" aria-hidden="true" />
          {warning}
        </span>
      ) : null}
    </span>
  );
}

type DayProblem =
  | { kind: "required" }
  | { kind: "endBeforeStart"; range: string }
  | { kind: "overlap"; ranges: string };

/** One line per problem of the day, naming the hours involved; overlapping slots share one line. */
function dayProblems(
  slots: readonly SlotDraft[],
  problems: ReadonlyMap<string, SlotProblem>,
): DayProblem[] {
  const range = (slot: SlotDraft) => formatCompactClockRange(slot.start, slot.end);
  const found: DayProblem[] = [];
  if (slots.some((slot) => problems.get(slot.key) === "required")) found.push({ kind: "required" });
  for (const slot of slots) {
    if (problems.get(slot.key) === "endBeforeStart") {
      found.push({ kind: "endBeforeStart", range: range(slot) });
    }
  }
  const overlapping = slots.filter((slot) => problems.get(slot.key) === "overlap");
  if (overlapping.length > 0) {
    found.push({ kind: "overlap", ranges: formatList(overlapping.map(range)) });
  }
  return found;
}
