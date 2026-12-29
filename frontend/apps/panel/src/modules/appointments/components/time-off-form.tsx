import { useTranslation } from "@ceiba/i18n";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
} from "@ceiba/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useEffectEvent, useMemo, useRef, type FormEvent } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import type { TimeOffInput } from "../api/shared";
import { reportSubmitError } from "../../../platform/forms/report-submit-error";
import { todayInZone, weekdayOf } from "../lib/agenda-time";
import type { OwnerKind } from "../lib/effective-schedule";
import { exceedsMaxDuration, wholeDays } from "../lib/time-off-days";
import { endClocks, reseat, shortcuts, startClocks } from "../lib/time-off-hours";
import { timeOffLabel } from "../lib/time-off-label";
import type { OwnerHours } from "../lib/use-owner-hours";
import { localToUtcIso } from "../lib/zoned-time";
import { FormAlert } from "./form-alert";
import { ClosedDayWarning, DayTimeGroup, HourShortcuts, WholeDaySwitch } from "./time-off-fields";

const REASON_MAX = 200;

interface TimeOffValues {
  allDay: boolean;
  firstDay: string;
  lastDay: string;
  startClock: string;
  endClock: string;
  reason: string;
}

export interface TimeOffFormProps {
  /** IANA zone of the branch: the dates are typed in ITS wall-clock time, whatever zone the browser is in. */
  timeZone: string;
  ownerKind: OwnerKind;
  hours: OwnerHours;
  /** The day the form opens with; null leaves the dates empty, so that nothing reads as about to be recorded. */
  initialDay: string | null;
  /** Rejects with the API error; the form shows it. Receives UTC instants, as the contract wants them. */
  onSubmit(values: TimeOffInput): Promise<unknown>;
  /** The modal's footer submits the form through this id: the form draws no button of its own. */
  formId: string;
  /** Whether the form holds typed data that adding would send (a modal asks before discarding it). */
  onDirtyChange?(dirty: boolean): void;
  /** Whether a closed day leaves nothing to add. */
  onBlockedChange?(blocked: boolean): void;
}

const emptyValues = (day: string | null): TimeOffValues => ({
  allDay: true,
  firstDay: day ?? "",
  lastDay: day ?? "",
  startClock: "",
  endClock: "",
  reason: "",
});

/** The first day of the range the owner does not work, when the absence is by hours. */
function closedDayOf({ allDay, firstDay, lastDay }: TimeOffValues, hours: OwnerHours) {
  if (allDay || hours.status !== "ready") return undefined;
  return [firstDay, lastDay].find((day) => day !== "" && hours.rangesOn(day).length === 0);
}

/** The instants the form stands for, or null while something is missing. */
function rangeOf(values: TimeOffValues, timeZone: string) {
  const { allDay, firstDay, lastDay, startClock, endClock } = values;
  if (!firstDay || !lastDay) return null;
  if (allDay) return wholeDays(firstDay, lastDay, timeZone);
  if (!startClock || !endClock) return null;
  const starts_at = localToUtcIso(`${firstDay}T${startClock}`, timeZone);
  const ends_at = localToUtcIso(`${lastDay}T${endClock}`, timeZone);
  return starts_at && ends_at ? { starts_at, ends_at } : null;
}

export function TimeOffForm({
  timeZone,
  ownerKind,
  hours,
  initialDay,
  onSubmit,
  formId,
  onDirtyChange,
  onBlockedChange,
}: TimeOffFormProps) {
  const { t } = useTranslation(["appointments", "errors"]);
  const switchRef = useRef<HTMLButtonElement>(null);

  const schema = useMemo(
    () =>
      z
        .object({
          allDay: z.boolean(),
          firstDay: z.string(),
          lastDay: z.string(),
          startClock: z.string(),
          endClock: z.string(),
          reason: z.string().max(REASON_MAX, t("catalog.timeOffForm.errors.reasonTooLong")),
        })
        .superRefine((values, ctx) => {
          const issue = (path: "firstDay" | "lastDay", message: string) =>
            ctx.addIssue({ code: "custom", path: [path], message });
          // A closed day already says why there is nothing to fill in.
          const needsClocks = !values.allDay && closedDayOf(values, hours) === undefined;
          if (!values.firstDay || (needsClocks && !values.startClock)) {
            issue("firstDay", t("catalog.timeOffForm.errors.startRequired"));
          }
          if (!values.lastDay || (needsClocks && !values.endClock)) {
            issue("lastDay", t("catalog.timeOffForm.errors.endRequired"));
          }
          const range = rangeOf(values, timeZone);
          if (!range) return;
          if (range.ends_at <= range.starts_at) {
            issue("lastDay", t("catalog.timeOffForm.errors.endBeforeStart"));
          } else if (exceedsMaxDuration(range.starts_at, range.ends_at)) {
            issue("lastDay", t("catalog.timeOffForm.errors.tooLong"));
          }
        }),
    [t, timeZone, hours],
  );

  const form = useForm<TimeOffValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyValues(initialDay),
  });
  const values = useWatch({ control: form.control }) as TimeOffValues;
  const { allDay, firstDay, lastDay, startClock, endClock } = values;
  const closedDay = closedDayOf(values, hours);
  const blocked = closedDay !== undefined;

  const dirty = form.formState.isDirty;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => onBlockedChange?.(blocked), [blocked, onBlockedChange]);
  useEffect(() => () => onBlockedChange?.(false), [onBlockedChange]);

  const set = (name: keyof TimeOffValues, value: string | boolean) =>
    form.setValue(name, value, { shouldDirty: true });

  /** Keeps the times inside the hours of their own day. */
  function seatClocks(days: { firstDay: string; lastDay: string }) {
    if (hours.status !== "ready" || !days.firstDay || !days.lastDay) return;
    // A closed day has no hours to move to: what was picked waits for an open one.
    const closed = [days.firstDay, days.lastDay].some((day) => hours.rangesOn(day).length === 0);
    if (closed) return;
    const { getValues } = form;
    const start = reseat(
      getValues("startClock"),
      startClocks(hours.rangesOn(days.firstDay)),
      "first",
    );
    const sameDay = days.firstDay === days.lastDay;
    set("startClock", start);
    set(
      "endClock",
      reseat(
        getValues("endClock"),
        endClocks(hours.rangesOn(days.lastDay), sameDay ? start : undefined),
        "last",
      ),
    );
  }

  // Hours that arrive after the switch was turned off still fill the empty times.
  const seatEmptyClocks = useEffectEvent(() => {
    const { allDay: whole, startClock: start, endClock: end, ...days } = form.getValues();
    if (!whole && !start && !end) seatClocks(days);
  });
  useEffect(() => seatEmptyClocks(), [hours.status]);

  // The errors of an attempt follow what is typed afterwards.
  const revalidate = useEffectEvent(() => {
    if (form.formState.isSubmitted) void form.trigger(["firstDay", "lastDay"]);
  });
  useEffect(() => revalidate(), [allDay, firstDay, lastDay, startClock, endClock]);

  function changeAllDay(next: boolean) {
    set("allDay", next);
    form.clearErrors();
    if (next) {
      // A whole day has no times: none stay behind as unsaved changes.
      set("startClock", "");
      set("endClock", "");
    } else {
      seatClocks({ firstDay, lastDay });
    }
  }

  function changeFirstDay(day: string) {
    const last = lastDay && lastDay >= day ? lastDay : day;
    set("firstDay", day);
    set("lastDay", last);
    if (!allDay) seatClocks({ firstDay: day, lastDay: last });
  }

  function changeLastDay(day: string) {
    set("lastDay", day);
    if (!allDay) seatClocks({ firstDay, lastDay: day });
  }

  // Cleared once the submit is over, so the next absence starts untouched. The dates stay empty: a second press must
  // not record today.
  async function submit(event: FormEvent) {
    let added = false;
    await form.handleSubmit(async (submitted) => {
      const range = rangeOf(submitted, timeZone);
      if (!range || closedDayOf(submitted, hours) !== undefined) return;
      try {
        await onSubmit({ ...range, reason: submitted.reason.trim() || null });
        added = true;
      } catch (error) {
        reportSubmitError(error, form.setError, t, {
          starts_at: "firstDay",
          ends_at: "lastDay",
          reason: "reason",
        });
      }
    })(event);
    if (added) form.reset(emptyValues(null));
  }

  const range = rangeOf(values, timeZone);
  const summary =
    !blocked &&
    range &&
    range.ends_at > range.starts_at &&
    !exceedsMaxDuration(range.starts_at, range.ends_at)
      ? timeOffLabel(range, timeZone, todayInZone(timeZone), t)
      : null;
  const ready = hours.status === "ready" ? hours : null;
  const halves =
    ready && !allDay && !blocked && firstDay && firstDay === lastDay
      ? shortcuts(ready.rangesOn(firstDay))
      : null;
  // With unknown hours every hour of the day is offered.
  const rangesOn = (day: string) =>
    ready && day ? ready.rangesOn(day) : ([[0, 24 * 60 - 1]] as const);
  const loading = hours.status === "loading";
  const startChoices = loading ? undefined : startClocks(rangesOn(firstDay));
  const endChoices = loading
    ? undefined
    : {
        options: endClocks(rangesOn(lastDay), firstDay === lastDay ? startClock : undefined)
          .options,
        // An end typed before the start is taken, and the form says what is wrong with it.
        allows: endClocks(rangesOn(lastDay)).allows,
      };

  return (
    <Form {...form}>
      <form
        id={formId}
        onSubmit={submit}
        noValidate
        aria-label={t("catalog.timeOffForm.title")}
        className="grid gap-3.5 rounded-xl bg-sidebar p-4 max-sm:[--input-height:3rem]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="font-sans text-[0.9375rem] font-bold">{t("catalog.timeOffForm.title")}</h3>
          <WholeDaySwitch ref={switchRef} checked={allDay} onChange={changeAllDay} />
        </div>
        <div className="grid items-start gap-x-5 gap-y-3.5 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="firstDay"
            render={({ field }) => (
              <FormItem>
                <DayTimeGroup
                  ref={field.ref}
                  legend={t("catalog.timeOffForm.start")}
                  day={field.value}
                  onDayChange={changeFirstDay}
                  timeZone={timeZone}
                  time={
                    allDay
                      ? undefined
                      : {
                          value: startClock,
                          onChange: (clock) => set("startClock", clock),
                          choices: startChoices,
                          closed: ready !== null && rangesOn(firstDay).length === 0,
                        }
                  }
                />
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="lastDay"
            render={({ field }) => (
              <FormItem>
                <DayTimeGroup
                  ref={field.ref}
                  legend={t("catalog.timeOffForm.end")}
                  day={field.value}
                  onDayChange={changeLastDay}
                  minDay={firstDay || undefined}
                  timeZone={timeZone}
                  time={
                    allDay
                      ? undefined
                      : {
                          value: endClock,
                          onChange: (clock) => set("endClock", clock),
                          choices: endChoices,
                          closed: ready !== null && rangesOn(lastDay).length === 0,
                        }
                  }
                />
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        {halves ? (
          <HourShortcuts
            halves={halves}
            start={startClock}
            end={endClock}
            onPick={(start, end) => {
              set("startClock", start);
              set("endClock", end);
            }}
          />
        ) : null}
        {closedDay ? (
          <ClosedDayWarning
            onUseWholeDay={() => {
              changeAllDay(true);
              switchRef.current?.focus();
            }}
          >
            {t(`catalog.timeOffForm.closed.${ownerKind}`, {
              day: t(
                `catalog.schedule.days.${weekdayOf(closedDay) as 0 | 1 | 2 | 3 | 4 | 5 | 6}`,
              ).toLowerCase(),
            })}
          </ClosedDayWarning>
        ) : null}
        {summary ? (
          <p role="status" className="text-sm text-muted-foreground">
            <strong className="text-foreground">
              {summary}
              {summary.endsWith(".") ? null : "."}
            </strong>{" "}
            {t(`catalog.timeOffForm.effect.${ownerKind}`)}
          </p>
        ) : null}
        <FormField
          control={form.control}
          name="reason"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-[0.8125rem] leading-none font-semibold">
                {t("catalog.timeOffForm.reason")}
              </FormLabel>
              <FormControl>
                <Input {...field} autoComplete="off" />
              </FormControl>
              <FormDescription className="text-[0.78125rem]">
                {t("catalog.timeOffForm.reasonHint")}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormAlert>{form.formState.errors.root?.serverError?.message}</FormAlert>
      </form>
    </Form>
  );
}
