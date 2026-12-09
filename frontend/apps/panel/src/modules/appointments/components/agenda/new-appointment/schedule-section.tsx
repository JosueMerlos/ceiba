import { isApiError } from "@ceiba/api-client";
import { dayTile, formatDayHeading, formatDuration, formatTime, useTranslation } from "@ceiba/i18n";
import { Button, cn, LoadingState, RadioGroup, RadioGroupItem } from "@ceiba/ui";
import { CircleAlert } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { BranchDatePicker } from "../../../../../platform/forms/branch-fields";
import { apiErrorMessages } from "../../../../../platform/forms/api-error-messages";
import type { AvailabilitySlot } from "../../../api/agenda-availability";
import { splitByNoon, type DayCell } from "../../../lib/new-appointment-model";
import type { NewAppointment } from "../../../lib/use-new-appointment";
import { FormAlert } from "../../form-alert";
import { SectionHeading } from "./section-heading";

export function ScheduleSection({ booking }: { booking: NewAppointment }) {
  const { t } = useTranslation(["appointments", "common"]);
  const headingId = useId();
  const { day, today, timeZone, outcome } = booking;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <SectionHeading id={headingId} number={4} done={booking.chosen !== null}>
          {t("agenda.booking.schedule.title")}
        </SectionHeading>
        <BranchDatePicker
          value={day}
          onChange={booking.pickDay}
          timeZone={timeZone}
          min={today}
          // The button names the action; the chosen day is already marked in the strip.
          formatDate={() => t("agenda.booking.schedule.otherDate")}
          className="h-11 w-auto flex-none gap-1.5 rounded-[10px] border-transparent bg-transparent px-2 text-sm font-semibold text-primary shadow-none hover:bg-muted md:h-8 md:rounded-lg md:border-border md:bg-card md:px-2.5 md:text-[0.8125rem] md:text-foreground [&>svg]:hidden md:[&>svg]:block md:[&>svg]:size-3.5 md:[&>svg]:text-foreground"
        />
      </div>
      <DayStrip cells={booking.cells} value={day} onChange={booking.pickDay} />
      {outcome?.kind === "conflict" ? (
        <ConflictAlert
          time={formatTime(outcome.startsAt, timeZone)}
          past={outcome.cause === "past"}
        />
      ) : null}
      <Hours booking={booking} />
    </section>
  );
}

/** The button that books is always in sight, but this section may be scrolled away: the notice brings itself into view. */
function ConflictAlert({ time, past }: { time: string; past: boolean }) {
  const { t } = useTranslation("appointments");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // At once, never animated, so there is no motion to reduce.
    ref.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }, []);
  return (
    <div
      ref={ref}
      role="alert"
      className="flex items-center gap-2.5 rounded-[10px] bg-destructive/10 px-3 py-2.5 text-[0.8125rem] text-destructive"
    >
      <CircleAlert aria-hidden="true" className="hidden size-4 flex-none md:block" />
      {past ? (
        <span>{t("agenda.form.inThePast")}</span>
      ) : (
        <span>
          <b>{t("agenda.booking.schedule.conflictTitle", { time })}</b>{" "}
          {t("agenda.booking.schedule.conflictText")}
        </span>
      )}
    </div>
  );
}

function DayStrip({
  cells,
  value,
  onChange,
}: {
  cells: readonly DayCell[];
  value: string;
  onChange(day: string): void;
}) {
  const { t } = useTranslation("appointments");
  function statusOf({ state, count, isToday }: DayCell) {
    if (state === "free") return t("agenda.booking.schedule.free", { count });
    if (state === "full") return t("agenda.booking.schedule.full");
    if (state === "closed") return t("agenda.booking.schedule.closed");
    return isToday ? t("agenda.booking.schedule.today") : "";
  }
  return (
    <RadioGroup
      aria-label={t("agenda.booking.schedule.day")}
      value={value}
      onValueChange={onChange}
      className="-mx-4 overflow-x-auto px-4 py-1 md:m-0 md:grid md:grid-cols-7 md:overflow-visible md:p-0"
    >
      {cells.map((cell) => {
        const status = statusOf(cell);
        const heading = formatDayHeading(cell.day);
        const tile = dayTile(cell.day);
        return (
          <RadioGroupItem
            key={cell.day}
            value={cell.day}
            disabled={cell.state === "closed"}
            aria-label={
              status
                ? t("agenda.booking.schedule.dayName", {
                    day: heading,
                    status: status.toLocaleLowerCase(),
                  })
                : heading
            }
            className="flex w-[68px] flex-none flex-col items-center gap-px rounded-xl px-1 py-2 disabled:opacity-50 data-[state=checked]:inset-ring-[0.5px] data-[state=checked]:inset-ring-primary md:w-auto md:min-w-0"
          >
            <span className="text-xs font-semibold">{tile.weekday}</span>
            <span className="text-lg leading-tight font-bold tabular-nums">{tile.day}</span>
            <span
              className={cn(
                "min-h-4 text-[0.6875rem] whitespace-nowrap",
                cell.state === "full" ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {status}
            </span>
          </RadioGroupItem>
        );
      })}
    </RadioGroup>
  );
}

function Hours({ booking }: { booking: NewAppointment }) {
  const { t } = useTranslation(["appointments", "common"]);
  const { timeZone, slots, chosen, total } = booking;
  if (booking.serviceIds.length === 0) {
    return <Hint>{t("agenda.booking.schedule.needsService")}</Hint>;
  }
  if (booking.slotsLoading) {
    return <LoadingState label={t("agenda.booking.schedule.loading")} />;
  }
  if (booking.slotsError) {
    // A 422 says what cannot be combined; anything else is worth another try.
    const invalid = isApiError(booking.slotsError) && booking.slotsError.status === 422;
    return (
      <div className="flex flex-col items-start gap-2">
        <FormAlert
          messages={
            invalid ? apiErrorMessages(booking.slotsError, t) : [t("agenda.form.slotsFailed")]
          }
        />
        {invalid ? null : (
          <Button type="button" variant="outline" size="sm" onClick={booking.retrySlots}>
            {t("common:retry")}
          </Button>
        )}
      </div>
    );
  }
  if (slots.length === 0) {
    const closed = booking.cells.find((cell) => cell.day === booking.day)?.state === "closed";
    return (
      <Hint>
        {closed
          ? t("agenda.booking.schedule.closedDay")
          : t("agenda.booking.schedule.noSlots", {
              duration: formatDuration(total?.minutes ?? 0),
            })}
      </Hint>
    );
  }
  const { morning, afternoon } = splitByNoon(slots, timeZone);
  return (
    <>
      {[
        { label: t("agenda.booking.schedule.morning"), group: morning },
        { label: t("agenda.booking.schedule.afternoon"), group: afternoon },
      ].map(({ label, group }) =>
        group.length > 0 ? (
          <HourGroup
            key={label}
            label={label}
            slots={group}
            chosen={chosen}
            timeZone={timeZone}
            onPick={booking.pickHour}
          />
        ) : null,
      )}
    </>
  );
}

function HourGroup({
  label,
  slots,
  chosen,
  timeZone,
  onPick,
}: {
  label: string;
  slots: readonly AvailabilitySlot[];
  chosen: AvailabilitySlot | null;
  timeZone: string;
  onPick(startsAt: string): void;
}) {
  const { t } = useTranslation("appointments");
  // Morning and afternoon share one choice: the group that does not hold it has none.
  const value = chosen && slots.includes(chosen) ? chosen.starts_at : "";
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-muted-foreground">
        {t("agenda.booking.schedule.hours", { group: label, count: slots.length })}
      </span>
      <RadioGroup
        aria-label={label}
        value={value}
        onValueChange={onPick}
        className="grid grid-cols-3 md:grid-cols-[repeat(auto-fill,minmax(92px,1fr))]"
      >
        {slots.map((slot) => (
          <RadioGroupItem
            key={slot.starts_at}
            value={slot.starts_at}
            className="h-11 rounded-[10px] text-[0.8125rem] font-semibold tabular-nums data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground md:h-[38px] md:rounded-[9px]"
          >
            {formatTime(slot.starts_at, timeZone)}
          </RadioGroupItem>
        ))}
      </RadioGroup>
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-[10px] bg-sidebar/70 p-3 text-[0.8125rem] text-muted-foreground md:p-3.5">
      {children}
    </p>
  );
}
