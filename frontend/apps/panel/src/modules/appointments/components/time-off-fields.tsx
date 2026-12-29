import { capitalizeFirst, formatClock, formatPlainDate, useTranslation } from "@ceiba/i18n";
import { Button, Input, Switch, useFormField } from "@ceiba/ui";
import { Clock } from "lucide-react";
import { useId, type ReactNode, type Ref } from "react";
import { BranchDatePicker, BranchTimeField } from "../../../platform/forms/branch-fields";
import type { ClockChoices, shortcuts } from "../lib/time-off-hours";

/** The "whole day" switch of a new absence. */
export function WholeDaySwitch({
  checked,
  onChange,
  ref,
}: {
  checked: boolean;
  onChange(checked: boolean): void;
  ref: Ref<HTMLButtonElement>;
}) {
  const { t } = useTranslation("appointments");
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-2.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {t("catalog.timeOffForm.wholeDay")}
      </label>
      <Switch ref={ref} id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** The date as a field's own text, not mid-sentence: "Vie 25 dic 2026". */
const capitalizedDate = (day: string) => capitalizeFirst(formatPlainDate(day));

/** One end of an absence: its date and, when it is by hours, its time. The group shows one message for both. */
export function DayTimeGroup({
  legend,
  day,
  onDayChange,
  minDay,
  time,
  timeZone,
  ref,
}: {
  legend: string;
  day: string;
  onDayChange(day: string): void;
  minDay?: string;
  /** Absent: the absence takes whole days. */
  time?: {
    value: string;
    onChange(clock: string): void;
    /** Undefined while the owner's hours load. */
    choices: ClockChoices | undefined;
    closed: boolean;
  };
  timeZone: string;
  ref: Ref<HTMLButtonElement>;
}) {
  const { t } = useTranslation(["appointments", "common"]);
  const { error, formMessageId } = useFormField();
  const invalid = error ? true : undefined;
  const describedBy = error ? formMessageId : undefined;
  return (
    <fieldset className="grid min-w-0 gap-1.5">
      <legend className="mb-1.5 text-[0.8125rem] leading-none font-semibold">{legend}</legend>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <BranchDatePicker
            ref={ref}
            aria-label={t("common:fields.date")}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            value={day}
            onChange={onDayChange}
            min={minDay}
            formatDate={capitalizedDate}
            timeZone={timeZone}
          />
        </div>
        {time ? (
          <div className="w-34 shrink-0">
            {time.closed ? (
              <div className="relative">
                <Clock
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  aria-label={t("common:fields.time")}
                  value={t("catalog.schedule.closedDay")}
                  disabled
                  readOnly
                  className="bg-muted pl-9 text-muted-foreground disabled:opacity-100"
                />
              </div>
            ) : (
              <BranchTimeField
                aria-label={t("common:fields.time")}
                aria-invalid={invalid}
                aria-describedby={describedBy}
                value={time.value}
                onChange={time.onChange}
                compactList
                options={time.choices?.options}
                allows={time.choices?.allows}
                disabled={!time.choices}
              />
            )}
          </div>
        ) : null}
      </div>
    </fieldset>
  );
}

const HALVES = ["morning", "afternoon"] as const;

/** "Morning only" and "afternoon only" of a day with a break. */
export function HourShortcuts({
  halves,
  start,
  end,
  onPick,
}: {
  halves: NonNullable<ReturnType<typeof shortcuts>>;
  start: string;
  end: string;
  onPick(start: string, end: string): void;
}) {
  const { t } = useTranslation("appointments");
  return (
    <div
      role="group"
      aria-label={t("catalog.timeOffForm.shortcuts.label")}
      className="flex flex-wrap gap-2"
    >
      {HALVES.map((half) => {
        const hours = halves[half];
        const pressed = start === hours.start && end === hours.end;
        return (
          <button
            key={half}
            type="button"
            aria-pressed={pressed}
            onClick={() => onPick(hours.start, hours.end)}
            className="h-9 rounded-full border bg-card px-3 text-[0.8125rem] font-semibold text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
          >
            {t(`catalog.timeOffForm.shortcuts.${half}`, {
              start: formatClock(hours.start),
              end: formatClock(hours.end),
            })}
          </button>
        );
      })}
    </div>
  );
}

/** Why there are no hours to pick on a closed day, with the way out. */
export function ClosedDayWarning({
  children,
  onUseWholeDay,
}: {
  children: ReactNode;
  onUseWholeDay(): void;
}) {
  const { t } = useTranslation("appointments");
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-[10px] bg-warning px-3 py-2.5 text-warning-foreground"
    >
      <span className="flex-[1_1_220px] text-sm">{children}</span>
      <Button
        type="button"
        variant="outline"
        onClick={onUseWholeDay}
        className="h-9 rounded-lg border-warning-foreground/30 px-3 font-bold"
      >
        {t("catalog.timeOffForm.useWholeDay")}
      </Button>
    </div>
  );
}
