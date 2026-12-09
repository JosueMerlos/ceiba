import { formatClock, useTranslation } from "@ceiba/i18n";
import { Badge } from "@ceiba/ui";
import type { BranchWeek } from "../api/catalog";
import type { WeeklyScheduleSlot } from "../api/shared";
import { effectiveWeek, type OwnerKind } from "../lib/effective-schedule";
import type { Weekday } from "../lib/agenda-time";
import { sameWeek, summarizeWeek, toDrafts, type DaySummary } from "../lib/schedule";

/** The week's rows as one line: "Lun–Vie: 8:00 a. m. – 12:00 p. m., …". */
const rowsText = (
  rows: readonly DaySummary[],
  dayRun: (row: DaySummary) => string,
  range: (start: string, end: string) => string,
  closed: string,
) =>
  rows
    .map((row) =>
      row.ranges.length === 0
        ? `${dayRun(row)} ${closed}`
        : `${dayRun(row)} ${row.ranges.map(([start, end]) => range(start, end)).join(", ")}`,
    )
    .join(" · ");

/**
 * A week of hours in a few lines ("Lun–Vie: 8:00 a. m. – 12:00 p. m., …"), for places too narrow for the hour grid such
 * as a catalog's detail card. Read only. With the branch's hours it shows the effective week first and, when the
 * declared one differs, the declared line and the chip that explains the difference.
 */
export function ScheduleSummary({
  slots,
  branchWeek,
  ownerKind = "professional",
}: {
  slots: readonly WeeklyScheduleSlot[];
  /** The branch's week, with its loading and unreadable states. */
  branchWeek?: BranchWeek;
  ownerKind?: OwnerKind;
}) {
  const { t } = useTranslation("appointments");
  const declared = toDrafts(slots);
  const ready = branchWeek?.status === "ready";
  const effective = ready ? effectiveWeek(branchWeek.slots, slots, ownerKind) : null;
  const inherited = ready && ownerKind === "resource" && slots.length === 0;
  // With the branch's week the summary reads the effective one, even when nothing is left: declared hours that all fall
  // outside the branch are not bookable and must not read as if they were.
  const rows = summarizeWeek(effective ?? declared);
  const differs = effective !== null && !sameWeek(effective, declared);

  const dayName = (weekday: Weekday) => t(`catalog.schedule.shortDays.${weekday}`);
  const daysLabel = ({ days }: DaySummary) => {
    const first = days[0]!;
    const last = days.at(-1)!;
    return first === last
      ? dayName(first)
      : t("catalog.schedule.dayRun", { from: dayName(first), to: dayName(last) });
  };
  const dayRun = (row: DaySummary) => t("catalog.schedule.summaryDay", { days: daysLabel(row) });
  const range = (start: string, end: string) =>
    t("catalog.schedule.slotRange", { start: formatClock(start), end: formatClock(end) });
  const closed = t("catalog.schedule.closedDay");
  const declaredLine = (
    <p className="text-[0.8125rem] text-muted-foreground">
      {t("catalog.schedule.declared")}: {rowsText(summarizeWeek(declared), dayRun, range, closed)}
    </p>
  );

  if (rows.length === 0) {
    return (
      <div className="grid justify-items-start gap-1.5">
        <p className="text-[0.8125rem] text-muted-foreground">{t("catalog.schedule.noSchedule")}</p>
        {differs && declared.length > 0 ? declaredLine : null}
        {differs && declared.length > 0 ? (
          <Badge variant="override">{t("catalog.schedule.outsideChip")}</Badge>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid justify-items-start gap-1.5">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[0.8125rem]">
        {rows.map((row) => (
          <div key={row.days.join("-")} className="contents">
            <dt className="font-semibold">{dayRun(row)}</dt>
            {row.ranges.length === 0 ? (
              <dd className="text-muted-foreground">{closed}</dd>
            ) : (
              <dd className="tabular-nums">
                {row.ranges.map(([start, end]) => range(start, end)).join(", ")}
              </dd>
            )}
          </div>
        ))}
      </dl>
      {differs && declared.length > 0 ? declaredLine : null}
      {differs && declared.length > 0 ? (
        <Badge variant="override">{t("catalog.schedule.outsideChip")}</Badge>
      ) : null}
      {inherited ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("catalog.schedule.followsBranch")}
        </p>
      ) : null}
    </div>
  );
}
