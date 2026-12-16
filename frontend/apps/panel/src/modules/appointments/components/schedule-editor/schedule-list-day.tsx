import {
  formatClock,
  formatCompactClockRange,
  formatList,
  useTranslation,
  type TFunction,
} from "@ceiba/i18n";
import { Button, cn, Switch } from "@ceiba/ui";
import { CircleAlert, Plus, TriangleAlert, X } from "lucide-react";
import { useId } from "react";
import { BranchTimeRangeField } from "../../../../platform/forms/branch-fields";
import { clockAt } from "../../lib/agenda-time";
import {
  isBlocking,
  type BranchBounds,
  type OutsideRange,
  type OwnerKind,
} from "../../lib/effective-schedule";
import { formatRanges } from "../../lib/format-ranges";
import type { BranchDayView, SlotDraft, SlotProblem } from "../../lib/schedule";
import type { EditorAction } from "./schedule-editor-state";

/** «Ajustar» and «Deshacer» of one day: offered while something lies outside or an adjustment can be undone. */
export interface DayAdjust {
  available: boolean;
  canUndo: boolean;
  /** A save was refused because of this day: it says what to do. */
  mustClip: boolean;
  onAdjust(): void;
  onUndo(): void;
}

/** On a day the branch opens, every stretch outside it falls before, after or between its hours. */
type OpenDayPart = Exclude<OutsideRange, { kind: "branchClosed" }>;
const isOpenDayPart = (part: OutsideRange): part is OpenDayPart => part.kind !== "branchClosed";

/** «Fuera del horario de la sucursal (abre 9:00 a. m.; cerrada de 1:00 p. m. a 2:00 p. m.)». */
function outsideLabel(parts: readonly OpenDayPart[], t: TFunction<"appointments">): string {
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
    }
  });
  return t("catalog.schedule.list.outside.text", { reasons: reasons.join("; ") });
}

/** One day of the list editor: its switch, its slots as pills, what the branch says about them and their errors. */
export function DayRow({
  weekday,
  name,
  slots,
  problems,
  serverMessages = [],
  editable,
  dispatch,
  branch,
  adjust,
  ownerKind,
  compact = false,
}: {
  weekday: number;
  name: string;
  slots: SlotDraft[];
  problems: ReadonlyMap<string, SlotProblem>;
  /** Already user-facing: what the server refused of this day's slots. */
  serverMessages?: readonly string[];
  editable: boolean;
  dispatch(action: EditorAction): void;
  branch: BranchDayView;
  adjust: DayAdjust;
  ownerKind: OwnerKind;
  /** On a phone each slot is a button that opens its sheet (the editor's `open` action), not inline fields. */
  compact?: boolean;
}) {
  const { t } = useTranslation("appointments");
  const errorId = useId();
  const day = name.toLocaleLowerCase("es");
  const open = slots.length > 0;
  const { bounds } = branch;
  const outsideOf = (slot: SlotDraft) => branch.outsideBySlot.get(slot.key) ?? [];
  // Shown both with the day open and with it just switched off by «Ajustar»: that is the only way back.
  const adjustButton =
    editable && adjust.available ? (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(
          "h-[30px] rounded-lg px-2.5 text-[0.8125rem] font-semibold",
          compact && "order-4",
        )}
        aria-label={
          adjust.canUndo
            ? t("catalog.schedule.list.undoNamed", { day })
            : t("catalog.schedule.list.clipNamed", { day })
        }
        onClick={adjust.canUndo ? adjust.onUndo : adjust.onAdjust}
      >
        {adjust.canUndo
          ? t("catalog.schedule.list.undo", { day })
          : t("catalog.schedule.list.clip", { day })}
      </Button>
    ) : null;
  const messages: string[] = dayProblems(slots, problems).map((problem) =>
    problem.kind === "required"
      ? t("catalog.schedule.list.errors.required")
      : problem.kind === "endBeforeStart"
        ? t("catalog.schedule.list.errors.endBeforeStart", { range: problem.range })
        : t("catalog.schedule.list.errors.overlap", { ranges: problem.ranges }),
  );
  if (adjust.mustClip) messages.push(t("catalog.schedule.list.mustClip"));
  messages.push(
    ...serverMessages.map((message) => t("catalog.schedule.errors.server", { message })),
  );

  return (
    <div
      role="group"
      aria-label={name}
      className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-sidebar px-3 py-1.5 text-sm last:border-b-0"
    >
      {/* On a phone the day, its state and its switch share the top line, and the slots wrap below them. */}
      <span
        aria-hidden="true"
        className={cn(
          "font-semibold",
          compact ? "order-1 flex-1" : "w-[84px]",
          !open && "text-muted-foreground",
        )}
      >
        {name}
      </span>
      {editable ? (
        <Switch
          checked={open}
          disabled={branch.status === "closed" && !open}
          onCheckedChange={(on) => dispatch({ type: "toggleDay", weekday, on, bounds })}
          aria-label={t("catalog.schedule.list.attends", { day })}
          className={cn(
            "data-[state=unchecked]:bg-muted-foreground/40 [&>span[data-state=unchecked]]:translate-x-px",
            compact
              ? "order-3 my-2 h-[26px] w-11 [&>span]:size-5 [&>span[data-state=checked]]:translate-x-[19px]"
              : "h-5 w-[34px] [&>span]:size-3.5 [&>span[data-state=checked]]:translate-x-[17px]",
          )}
        />
      ) : null}
      {open ? (
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-wrap items-center gap-1.5",
            compact && "order-4 basis-full",
          )}
        >
          {slots.map((slot) =>
            editable && compact ? (
              <button
                key={slot.key}
                type="button"
                data-invalid={problems.has(slot.key) || isBlocking(outsideOf(slot)) || undefined}
                aria-label={t("catalog.schedule.sheet.slotLabel", {
                  day,
                  range: formatCompactClockRange(slot.start, slot.end),
                })}
                aria-describedby={messages.length > 0 ? errorId : undefined}
                onClick={(event) =>
                  dispatch({
                    type: "open",
                    key: slot.key,
                    anchor: event.currentTarget.getBoundingClientRect(),
                  })
                }
                className="inline-flex h-10 items-center rounded-full border border-input bg-card px-3 text-sm font-semibold whitespace-nowrap tabular-nums focus-visible:outline-2 focus-visible:outline-ring data-invalid:border-destructive data-invalid:bg-(--appointment-missed-bg)"
              >
                {t("catalog.schedule.slotRange", {
                  start: formatClock(slot.start),
                  end: formatClock(slot.end),
                })}
              </button>
            ) : editable ? (
              <SlotPill
                key={slot.key}
                slot={slot}
                day={name}
                invalid={problems.has(slot.key) || isBlocking(outsideOf(slot))}
                errorId={messages.length > 0 ? errorId : undefined}
                outside={outsideOf(slot).filter(isOpenDayPart)}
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
          {editable && branch.status !== "closed" ? (
            <button
              type="button"
              aria-label={t("catalog.schedule.addSlot")}
              title={t("catalog.schedule.addSlot")}
              onClick={() => dispatch({ type: "add", weekday, bounds })}
              className={
                compact
                  ? "inline-flex h-10 items-center gap-1 rounded-full border border-dashed border-muted-foreground/60 px-2.5 text-sm font-bold text-primary focus-visible:outline-2 focus-visible:outline-ring"
                  : "grid size-[30px] place-items-center rounded-lg border border-dashed border-border bg-card text-muted-foreground transition-colors hover:border-primary/35 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              }
            >
              <Plus className={compact ? "size-4" : "size-3.5"} aria-hidden="true" />
              {compact ? t("catalog.schedule.sheet.add") : null}
            </button>
          ) : null}
          {adjustButton}
        </div>
      ) : (
        <>
          <span
            className={cn("text-muted-foreground", compact ? "order-2 text-[0.8125rem]" : "flex-1")}
          >
            {ownerKind === "resource"
              ? t("catalog.schedule.list.offResource")
              : t("catalog.schedule.list.off")}
          </span>
          {adjustButton}
        </>
      )}
      {branch.status === "open" ? (
        <span
          className={cn(
            "basis-full text-xs text-muted-foreground",
            compact ? "order-5" : "pl-[96px]",
          )}
        >
          {t("catalog.schedule.list.branchHours", {
            ranges: formatRanges(
              branch.hours.map(([start, end]) => [clockAt(start), clockAt(end)] as const),
              t,
            ),
          })}
        </span>
      ) : null}
      {branch.status === "closed" && open ? (
        <span
          className={cn(
            "basis-full text-xs text-muted-foreground",
            compact ? "order-5" : "pl-[96px]",
          )}
        >
          {t("catalog.schedule.list.branchClosedDay")}
        </span>
      ) : null}
      {messages.length > 0 ? (
        <div
          role="alert"
          id={errorId}
          className="order-6 flex basis-full items-start gap-2 rounded-lg bg-(--appointment-missed-bg) px-2.5 py-2 text-[0.8125rem] text-(--appointment-missed-fg)"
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
  /** Only on a day the branch opens: a closed day says so once, not per slot. */
  outside: readonly OpenDayPart[];
  bounds: BranchBounds | null;
  dispatch(action: EditorAction): void;
}) {
  const { t } = useTranslation("appointments");
  const warningId = useId();
  const warning = outside.length > 0 ? outsideLabel(outside, t) : null;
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
