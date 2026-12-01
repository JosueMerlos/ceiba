import { formatClock, useTranslation } from "@ceiba/i18n";
import type { WeeklyScheduleSlot } from "../api/shared";
import { summarizeWeek, toDrafts, type DaySummary, type Weekday } from "../lib/schedule";

/**
 * A week of hours in a few lines ("Lun–Vie: 8:00 a. m. – 12:00 p. m., …"), for places too narrow for the hour grid such
 * as a catalog's detail card. Read only.
 */
export function ScheduleSummary({ slots }: { slots: readonly WeeklyScheduleSlot[] }) {
  const { t } = useTranslation("appointments");
  const rows = summarizeWeek(toDrafts(slots));

  if (rows.length === 0) {
    return (
      <p className="text-[0.8125rem] text-muted-foreground">{t("catalog.schedule.noSchedule")}</p>
    );
  }

  const dayName = (weekday: Weekday) => t(`catalog.schedule.shortDays.${weekday}`);
  const daysLabel = ({ days }: DaySummary) => {
    const first = days[0]!;
    const last = days.at(-1)!;
    return first === last
      ? dayName(first)
      : t("catalog.schedule.dayRun", { from: dayName(first), to: dayName(last) });
  };

  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[0.8125rem]">
      {rows.map((row) => (
        <div key={row.days.join("-")} className="contents">
          <dt className="font-semibold">
            {t("catalog.schedule.summaryDay", { days: daysLabel(row) })}
          </dt>
          {row.ranges.length === 0 ? (
            <dd className="text-muted-foreground">{t("catalog.schedule.closedDay")}</dd>
          ) : (
            <dd className="tabular-nums">
              {row.ranges
                .map(([start, end]) =>
                  t("catalog.schedule.slotRange", {
                    start: formatClock(start),
                    end: formatClock(end),
                  }),
                )
                .join(", ")}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
