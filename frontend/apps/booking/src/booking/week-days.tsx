import { useTranslation } from "@ceiba/i18n";
import { useState } from "react";
import { dayRange } from "../flow/format";
import type { StripDay } from "../flow/model";
import { DayTile } from "./day-strip";
import { ChevronIcon } from "./icons";
import { step } from "./ui";

const WEEK = 7;

/** The 14 days as two weeks of seven, one at a time; the arrows only move the view, never the chosen day or time. */
export function WeekDays({
  days,
  selected,
  onPick,
}: {
  days: readonly StripDay[];
  selected: string;
  onPick: (day: string) => void;
}) {
  const { t } = useTranslation("booking");
  const weekOf = (day: string) =>
    Math.floor(
      Math.max(
        0,
        days.findIndex((candidate) => candidate.day === day),
      ) / WEEK,
    );
  const [view, setView] = useState({ week: weekOf(selected), selected });
  // A day chosen from outside the row ("Ver el jueves 17") brings its week into view.
  if (view.selected !== selected) setView({ week: weekOf(selected), selected });

  const last = Math.ceil(days.length / WEEK) - 1;
  const shown = days.slice(view.week * WEEK, view.week * WEEK + WEEK);
  const range = t("week.range", dayRange(shown[0]!.day, shown[shown.length - 1]!.day));
  const move = (week: number) => setView({ week, selected });
  const arrow = (off: boolean) =>
    `grid size-11 place-items-center rounded-[10px] border border-border bg-background ${
      off ? "cursor-not-allowed text-muted-foreground/60" : "text-foreground"
    }`;

  return (
    <>
      <div className="flex items-center gap-3">
        <h2 id="booking-h-day" className={`${step.section} flex-1`}>
          {t("schedule.day")}
        </h2>
        <span className="text-sm font-semibold text-muted-foreground">
          {t(view.week === 0 ? "week.this" : "week.next", { range })}
        </span>
        {/* No aria-disabled="false": that attribute marks the pickable days of this section. */}
        <button
          type="button"
          aria-label={t("week.previous")}
          aria-disabled={view.week === 0 || undefined}
          onClick={() => view.week > 0 && move(view.week - 1)}
          className={arrow(view.week === 0)}
        >
          <ChevronIcon direction="left" />
        </button>
        <button
          type="button"
          aria-label={t("week.following")}
          aria-disabled={view.week === last || undefined}
          onClick={() => view.week < last && move(view.week + 1)}
          className={arrow(view.week === last)}
        >
          <ChevronIcon direction="right" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-2">
        {shown.map((day) => (
          <DayTile key={day.day} day={day} selected={selected} onPick={onPick} size="week" />
        ))}
      </div>
    </>
  );
}
