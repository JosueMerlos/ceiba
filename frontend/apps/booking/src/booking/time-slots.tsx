import { formatTime, useTranslation } from "@ceiba/i18n";
import type { ReactNode } from "react";
import { dayName } from "../flow/format";
import { localDay, nextFreeSlot, type Slot, slotsOn, splitByNoon } from "../flow/model";
import { SlotGrid } from "./day-strip";
import { ui } from "./ui";

/**
 * The free times of one day, split into morning and afternoon. While loading, on error, and on a day with nothing free
 * (with a way to the next free day) it says so instead. `emptyTitle` and `emptyExtra` let each screen word that case.
 */
export function TimeSlots({
  status,
  slots,
  day,
  zone,
  isChosen,
  onPick,
  onDay,
  onRetry,
  emptyTitle,
  emptyExtra,
  footer,
  wideGrid = false,
}: {
  status: "loading" | "ready" | "error";
  slots: readonly Slot[];
  day: string;
  zone: string;
  isChosen: (slot: Slot) => boolean;
  onPick: (slot: Slot) => void;
  onDay: (day: string) => void;
  onRetry: () => void;
  emptyTitle: string;
  emptyExtra?: ReactNode;
  footer?: ReactNode;
  /** A computer's grid: as many columns as fit, instead of the phone's three. */
  wideGrid?: boolean;
}) {
  const { t } = useTranslation("booking");

  if (status === "loading" && slots.length === 0) {
    return (
      <p role="status" className={`m-0 ${ui.hint}`}>
        {t("schedule.loading")}
      </p>
    );
  }
  if (status === "error") {
    return (
      <div className="flex flex-col gap-2.5">
        <p role="alert" className="m-0 text-sm text-muted-foreground">
          {t("schedule.loadError")}
        </p>
        <button type="button" onClick={onRetry} className={ui.ghost}>
          {t("schedule.retry")}
        </button>
      </div>
    );
  }

  const ofDay = slotsOn(slots, day, zone);
  if (ofDay.length === 0) {
    const next = nextFreeSlot(slots, day, zone);
    const nextDay = next ? localDay(next.starts_at, zone) : null;
    return (
      <div className="flex flex-col gap-2.5 rounded-xl border border-dashed border-input p-4">
        <p className="m-0 font-semibold">{emptyTitle}</p>
        <p className="m-0 text-sm leading-snug text-muted-foreground">
          {next && nextDay
            ? t("schedule.nextSlot", {
                day: dayName(nextDay),
                time: formatTime(next.starts_at, zone),
              })
            : t("schedule.noNext")}
        </p>
        {nextDay && (
          <button type="button" onClick={() => onDay(nextDay)} className={ui.soft}>
            {t("schedule.seeDay", { day: dayName(nextDay) })}
          </button>
        )}
        {emptyExtra}
      </div>
    );
  }

  const { morning, afternoon } = splitByNoon(ofDay, zone);
  return (
    <>
      {[
        { label: t("schedule.morning"), slots: morning },
        { label: t("schedule.afternoon"), slots: afternoon },
      ]
        .filter((group) => group.slots.length > 0)
        .map((group) => (
          <SlotGrid
            key={group.label}
            label={group.label}
            slots={group.slots}
            timeZone={zone}
            isChosen={isChosen}
            onPick={onPick}
            wide={wideGrid}
          />
        ))}
      {footer}
    </>
  );
}
