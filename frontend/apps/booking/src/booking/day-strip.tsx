import { dayTile, formatTime, useTranslation } from "@ceiba/i18n";
import { clockOnly, dayWithMonth } from "../flow/format";
import type { Slot, StripDay } from "../flow/model";

/** The row of 14 day tiles: today marked, closed days visible but not pickable. */
export function DayStrip({
  days,
  selected,
  onPick,
}: {
  days: readonly StripDay[];
  selected: string;
  onPick: (day: string) => void;
}) {
  return (
    <div className="booking-row -mx-4 flex gap-2 overflow-x-auto px-4">
      {days.map((day) => (
        <DayTile key={day.day} day={day} selected={selected} onPick={onPick} size="strip" />
      ))}
    </div>
  );
}

const TILE = {
  strip: {
    box: "h-[72px] w-14 shrink-0",
    weekday: "text-xs",
    day: "text-lg leading-none",
    note: "min-h-2.5 text-[10px]",
  },
  week: {
    box: "h-[76px]",
    weekday: "text-[13px]",
    day: "text-xl leading-tight",
    note: "min-h-[11px] text-[11px]",
  },
} as const;

/** One day to pick: the phone's scrolling strip and the computer's week row differ only in size. */
export function DayTile({
  day: { day, today: isToday, closed },
  selected,
  onPick,
  size,
}: {
  day: StripDay;
  selected: string;
  onPick: (day: string) => void;
  size: keyof typeof TILE;
}) {
  const { t } = useTranslation("booking");
  const isSelected = day === selected;
  const tile = dayTile(day);
  const label = dayWithMonth(day);
  const look = TILE[size];
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-disabled={closed}
      aria-label={
        isToday
          ? t("schedule.dayAriaToday", { day: label })
          : closed
            ? t("schedule.dayAriaClosed", { day: label })
            : label
      }
      onClick={() => !closed && onPick(day)}
      className={`flex ${look.box} flex-col items-center justify-center gap-[3px] rounded-xl ${
        isSelected
          ? "bg-primary text-primary-foreground"
          : closed
            ? "cursor-not-allowed border border-border bg-muted/50 text-muted-foreground"
            : "border border-border bg-background text-foreground"
      }`}
    >
      <span className={look.weekday}>{tile.weekday}</span>
      <span className={`${look.day} font-bold`}>{tile.day}</span>
      <span
        className={`${look.note} leading-none ${isSelected ? "text-primary-foreground" : "text-muted-foreground"}`}
      >
        {isToday ? t("schedule.today") : closed ? t("schedule.closed") : ""}
      </span>
    </button>
  );
}

/** One group of start times (morning or afternoon) as a three-column grid. */
export function SlotGrid({
  label,
  slots,
  timeZone,
  isChosen,
  onPick,
  wide = false,
}: {
  label: string;
  slots: readonly Slot[];
  timeZone: string;
  isChosen: (slot: Slot) => boolean;
  onPick: (slot: Slot) => void;
  wide?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-[13px] text-muted-foreground">{label}</p>
      <div
        className={`grid gap-2 ${wide ? "grid-cols-[repeat(auto-fill,minmax(96px,1fr))]" : "grid-cols-3"}`}
      >
        {slots.map((slot) => (
          <button
            key={`${slot.starts_at}|${slot.professional_id}`}
            type="button"
            aria-pressed={isChosen(slot)}
            aria-label={formatTime(slot.starts_at, timeZone)}
            onClick={() => onPick(slot)}
            className={`${wide ? "h-11" : "h-12"} rounded-[10px] text-[15px] font-semibold tabular-nums ${
              isChosen(slot)
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-background text-foreground"
            }`}
          >
            {clockOnly(slot.starts_at, timeZone)}
          </button>
        ))}
      </div>
    </div>
  );
}
