import type { components } from "@ceiba/api-client";
import { formatClock, formatDuration, useTranslation } from "@ceiba/i18n";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  LoadingState,
  Popover,
  PopoverAnchor,
  PopoverContent,
  TimeRangeField,
} from "@ceiba/ui";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  toDrafts,
  toPayload,
  validateSlots,
  WEEK_ORDER,
  type SchedulePayload,
  type SlotDraft,
  type SlotProblem,
} from "../../lib/schedule";
import { CopyDayDialog } from "./copy-day-dialog";
import type { ScheduleBlock, ScheduleDay, ScheduleSelection } from "./schedule-timeline";

// The calendar library lives only in this chunk: the catalog pages share the module's chunk and must not download it.
const ScheduleTimeline = lazy(() => import("./schedule-timeline"));

type WeeklyScheduleSlot = components["schemas"]["WeeklyScheduleSlot"];

export interface ScheduleEditorProps {
  slots: readonly WeeklyScheduleSlot[];
  /** Absent: the week is only shown, with no way to edit it. */
  onSave?(payload: SchedulePayload): Promise<boolean>;
  /** "read" shows the week with «Editar horario»; "edit" opens editable (the modals with a footer save it). */
  defaultMode?: "read" | "edit";
  /** Inside a modal whose footer owns the only save button: the editor becomes `<form id={formId}>`. */
  formId?: string;
  /** Whether the week on screen differs from the saved one (a modal asks before discarding it). */
  onDirtyChange?(dirty: boolean): void;
  /** Already user-facing messages from a failed save (the 422 on `slots`). */
  serverMessages?: readonly string[];
  /**
   * Turn off the overlap and range checks so the request goes out and the server decides. Only for cases the client
   * cannot see (hours in other branches) and for tests that prove the 422 is displayed.
   */
  validateClient?: boolean;
}

const DEFAULT_START = "09:00";
const DEFAULT_LENGTH_MINUTES = 240;
const LAST_MINUTE = 23 * 60 + 59;
const HHMM = /^\d{2}:\d{2}$/;
const NO_PROBLEMS = new Map<string, SlotProblem>();

const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const toHHMM = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** The hours a week needs on screen: 6 a.m.–9 p.m. unless a block falls outside. */
function windowOf(drafts: readonly SlotDraft[]) {
  let startMinute = 6 * 60;
  let endMinute = 21 * 60;
  for (const slot of drafts) {
    if (!HHMM.test(slot.start) || !HHMM.test(slot.end) || slot.end <= slot.start) continue;
    startMinute = Math.min(startMinute, Math.floor(toMinutes(slot.start) / 60) * 60);
    endMinute = Math.max(endMinute, Math.ceil(toMinutes(slot.end) / 60) * 60);
  }
  return { startMinute, endMinute: Math.min(endMinute, 24 * 60) };
}

/** The popover's own values: they only reach the week once both times are usable, so no block can go unrenderable. */
interface Editing {
  key: string;
  start: string;
  end: string;
}

/** Weekly hours as blocks in a week grid, in the branch's local time. Saving sends the whole week at once. */
export function ScheduleEditor({
  slots,
  onSave,
  defaultMode = "read",
  formId,
  onDirtyChange,
  serverMessages = [],
  validateClient = true,
}: ScheduleEditorProps) {
  const { t } = useTranslation(["appointments", "common"]);
  const [drafts, setDrafts] = useState<SlotDraft[]>(() => toDrafts(slots));
  const [mode, setMode] = useState<"read" | "edit">(onSave ? defaultMode : "read");
  const [saved, setSaved] = useState(() => JSON.stringify(toPayload(toDrafts(slots))));
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [anchor, setAnchor] = useState<{ current: { getBoundingClientRect(): DOMRect } } | null>(
    null,
  );
  const [copyFrom, setCopyFrom] = useState<number | null>(null);
  const [confirmingClosed, setConfirmingClosed] = useState(false);
  const nextKey = useRef(0);

  const editable = mode === "edit" && onSave !== undefined;
  const payload = toPayload(drafts);
  const dirty = JSON.stringify(payload) !== saved;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const problems =
    editable || attempted ? (validateClient ? validateSlots(drafts) : NO_PROBLEMS) : NO_PROBLEMS;

  // The labels are read once per locale change: `t` with a computed key is not part of the typed keys.
  const dayLabels = useMemo(
    () =>
      Object.fromEntries(
        WEEK_ORDER.map((weekday) => [weekday, t(`catalog.schedule.days.${weekday}`)]),
      ) as Record<number, string>,
    [t],
  );
  const rangeOf = useCallback(
    (start: string, end: string) =>
      t("catalog.schedule.slotRange", { start: formatClock(start), end: formatClock(end) }),
    [t],
  );

  const days = useMemo<ScheduleDay[]>(
    () =>
      WEEK_ORDER.map((weekday) => {
        const daySlots = drafts.filter((slot) => slot.weekday === weekday);
        return {
          weekday,
          title: dayLabels[weekday] ?? "",
          summary:
            daySlots.length === 0
              ? t("catalog.schedule.closedDay")
              : daySlots.map((slot) => rangeOf(slot.start, slot.end)).join(" · "),
        };
      }),
    [drafts, dayLabels, rangeOf, t],
  );

  // A slot with an unusable time is being fixed in the popover; it has no place in the grid until it is valid.
  const blocks = useMemo<ScheduleBlock[]>(
    () =>
      drafts
        .filter((slot) => HHMM.test(slot.start) && HHMM.test(slot.end) && slot.end > slot.start)
        .map((slot) => ({
          key: slot.key,
          weekday: slot.weekday,
          start: slot.start,
          end: slot.end,
          range: rangeOf(slot.start, slot.end),
          duration: formatDuration(toMinutes(slot.end) - toMinutes(slot.start)),
          invalid: attempted && problems.has(slot.key),
        })),
    [drafts, attempted, problems, rangeOf],
  );

  const window = useMemo(() => windowOf(drafts), [drafts]);

  const newKey = () => {
    nextKey.current += 1;
    return `new-${nextKey.current}`;
  };

  const update = (key: string, change: Partial<SlotDraft>) =>
    setDrafts((current) =>
      current.map((slot) => (slot.key === key ? { ...slot, ...change } : slot)),
    );

  function addSlot(weekday: number) {
    setDrafts((current) => {
      const ends = current
        .filter((slot) => slot.weekday === weekday && HHMM.test(slot.end))
        .map((slot) => toMinutes(slot.end));
      const start = ends.length > 0 ? Math.max(...ends) : toMinutes(DEFAULT_START);
      const end = Math.min(start + DEFAULT_LENGTH_MINUTES, LAST_MINUTE);
      return [...current, { key: newKey(), weekday, start: toHHMM(start), end: toHHMM(end) }];
    });
  }

  function createFromDrag(selection: ScheduleSelection) {
    setDrafts((current) => [
      ...current,
      { key: newKey(), weekday: selection.weekday, start: selection.start, end: selection.end },
    ]);
  }

  function moveBlock(key: string, weekday: number, start: string) {
    const slot = drafts.find((item) => item.key === key);
    if (!slot) return;
    const end = Math.min(
      toMinutes(start) + toMinutes(slot.end) - toMinutes(slot.start),
      LAST_MINUTE,
    );
    update(key, { weekday, start, end: toHHMM(Math.max(end, toMinutes(start) + 15)) });
  }

  function resizeBlock(key: string, end: string) {
    const slot = drafts.find((item) => item.key === key);
    if (!slot) return;
    update(key, { end: toHHMM(Math.max(toMinutes(end), toMinutes(slot.start) + 15)) });
  }

  function copyDay(source: number, targets: readonly number[]) {
    setDrafts((current) => {
      const sourceSlots = current.filter((slot) => slot.weekday === source);
      const kept = current.filter((slot) => !targets.includes(slot.weekday));
      const copies = targets.flatMap((weekday) =>
        sourceSlots.map((slot) => ({ ...slot, key: newKey(), weekday })),
      );
      return [...kept, ...copies];
    });
  }

  function openBlock(key: string, element: HTMLElement) {
    const slot = drafts.find((item) => item.key === key);
    if (!slot) return;
    const rect = element.getBoundingClientRect();
    setAnchor({ current: { getBoundingClientRect: () => rect } });
    setEditing({ key, start: slot.start, end: slot.end });
    setCopyFrom(null);
  }

  function closePopover() {
    setEditing(null);
  }

  /** Commits the popover when the range is usable; an inverted or empty range stays in the popover with its error. */
  function commitPopover() {
    if (!editing) return;
    if (popoverProblem) return;
    update(editing.key, { start: editing.start, end: editing.end });
    closePopover();
  }

  const popoverProblem: SlotProblem | null = !editing
    ? null
    : !HHMM.test(editing.start) || !HHMM.test(editing.end)
      ? "required"
      : editing.end <= editing.start
        ? "endBeforeStart"
        : null;

  async function persist(next: SchedulePayload, close = true) {
    if (!onSave) return;
    setSaving(true);
    try {
      const ok = await onSave(next);
      if (!ok) return;
      setSaved(JSON.stringify(next));
      setAttempted(false);
      if (close) {
        setMode(defaultMode);
        closePopover();
      }
    } catch {
      // The caller already turned the failure into user-facing messages.
    } finally {
      setSaving(false);
    }
  }

  function save() {
    // A range being fixed in the popover is not part of the week yet: saving now would store the hours behind it.
    if (editing && popoverProblem) return;
    setAttempted(true);
    if (problems.size > 0) return;
    if (drafts.length === 0) return setConfirmingClosed(true);
    void persist(payload);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    save();
  }

  const dayAlerts = useMemo(() => {
    if (!attempted) return [];
    const byDay = new Map<number, SlotProblem[]>();
    for (const [key, problem] of problems) {
      const slot = drafts.find((item) => item.key === key);
      if (!slot) continue;
      const list = byDay.get(slot.weekday) ?? [];
      if (!list.includes(problem)) list.push(problem);
      byDay.set(slot.weekday, list);
    }
    return [...byDay.entries()].flatMap(([weekday, list]) =>
      list.map((problem) =>
        t("catalog.schedule.errors.inDay", {
          day: dayLabels[weekday] ?? "",
          message: t(`catalog.schedule.errors.${problem}`),
        }),
      ),
    );
  }, [attempted, problems, drafts, t, dayLabels]);

  const Root = formId ? "form" : "div";
  return (
    <Root
      {...(formId ? { id: formId, onSubmit: submit, noValidate: true } : {})}
      className="grid gap-4"
    >
      <div className="flex flex-wrap items-center justify-end gap-2">
        {editable ? (
          <p className="mr-auto text-sm text-muted-foreground">{t("catalog.schedule.hintEdit")}</p>
        ) : null}
        {onSave === undefined ? (
          <span className="rounded-full border px-2.5 py-1 text-xs font-medium text-muted-foreground">
            {t("catalog.schedule.readOnly")}
          </span>
        ) : null}
        {onSave !== undefined && !editable ? (
          <Button type="button" variant="outline" onClick={() => setMode("edit")}>
            {t("catalog.schedule.edit")}
          </Button>
        ) : null}
      </div>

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
          range={window}
          onAdd={addSlot}
          onCopy={setCopyFrom}
          onSelect={createFromDrag}
          onResize={resizeBlock}
          onMove={moveBlock}
          onOpen={openBlock}
        />
      </Suspense>

      {dayAlerts.length > 0 ? (
        <div
          role="alert"
          className="grid gap-1 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm font-medium text-destructive"
        >
          {dayAlerts.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      ) : null}

      {serverMessages.length > 0 ? (
        <div
          role="alert"
          className="grid gap-1 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm font-medium text-destructive"
        >
          {serverMessages.map((message) => (
            <p key={message}>{t("catalog.schedule.errors.server", { message })}</p>
          ))}
        </div>
      ) : null}

      {editable && !formId ? (
        <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setDrafts(toDrafts(slots));
              setAttempted(false);
              closePopover();
              setMode(defaultMode);
            }}
          >
            {t("catalog.schedule.discard")}
          </Button>
          <Button type="button" loading={saving} onClick={save}>
            {t("catalog.schedule.save")}
          </Button>
        </div>
      ) : null}

      <Popover
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) closePopover();
        }}
      >
        <PopoverAnchor virtualRef={anchor ?? undefined} />
        <PopoverContent aria-label={t("catalog.schedule.popover.title")} align="start">
          {editing ? (
            <div className="grid gap-3">
              <p className="text-sm font-semibold">{t("catalog.schedule.popover.title")}</p>
              <TimeRangeField
                value={{ start: editing.start, end: editing.end }}
                onChange={(range) => setEditing({ ...editing, ...range })}
                startLabel={t("catalog.schedule.popover.from")}
                endLabel={t("catalog.schedule.popover.to")}
                formatClock={formatClock}
                listLabel={t("catalog.schedule.popover.title")}
                aria-invalid={popoverProblem ? true : undefined}
                fieldClassName="w-28"
              />
              {popoverProblem ? (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {t(`catalog.schedule.errors.${popoverProblem}`)}
                </p>
              ) : null}
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDrafts((current) => current.filter((slot) => slot.key !== editing.key));
                    closePopover();
                  }}
                >
                  {t("catalog.schedule.removeSlot")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={popoverProblem !== null}
                  onClick={commitPopover}
                >
                  {t("catalog.schedule.popover.done")}
                </Button>
              </div>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>

      {copyFrom !== null ? (
        <CopyDayDialog
          key={copyFrom}
          open
          source={copyFrom}
          onOpenChange={(open) => {
            if (!open) setCopyFrom(null);
          }}
          onCopy={(targets) => {
            copyDay(copyFrom, targets);
            setCopyFrom(null);
          }}
        />
      ) : null}

      <Dialog open={confirmingClosed} onOpenChange={setConfirmingClosed}>
        <DialogContent closeLabel={t("common:close")}>
          <DialogHeader>
            <DialogTitle>{t("catalog.schedule.closeConfirm.title")}</DialogTitle>
            <DialogDescription>{t("catalog.schedule.closeConfirm.description")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmingClosed(false)}>
              {t("common:cancel")}
            </Button>
            <Button
              type="button"
              onClick={() => {
                setConfirmingClosed(false);
                void persist({ slots: [] });
              }}
            >
              {t("catalog.schedule.closeConfirm.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Root>
  );
}
