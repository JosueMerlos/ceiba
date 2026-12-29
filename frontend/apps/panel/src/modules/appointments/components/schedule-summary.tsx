import { formatClock, useTranslation } from "@ceiba/i18n";
import { Badge } from "@ceiba/ui";
import type { BranchWeek } from "../api/catalog";
import type { WeeklyScheduleSlot } from "../api/shared";
import type { Weekday } from "../lib/agenda-time";
import { effectiveWeek, sameCoverage, type OwnerKind } from "../lib/effective-schedule";
import { formatRanges } from "../lib/format-ranges";
import { summarizeWeek, toDrafts, type DaySummary } from "../lib/schedule";

/**
 * A week of hours in a few lines ("Lun a vie", one line per range), for places too narrow for the hour grid such as a
 * catalog's record. Read only. With the branch's hours it shows the effective week and, under it, the declared
 * week when it differs (with the chip that explains why) or that a resource without hours follows the branch.
 */
export function ScheduleSummary({
  slots,
  branchWeek,
  ownerKind,
}: {
  slots: readonly WeeklyScheduleSlot[];
  /** The branch's week, with its off, loading and unreadable states. */
  branchWeek: BranchWeek;
  ownerKind: OwnerKind;
}) {
  const { t } = useTranslation("appointments");
  // Until the branch's week arrives, the declared hours could read as bookable when they are not.
  if (branchWeek.status === "loading")
    return <SummarySkeleton label={t("catalog.schedule.loadingSchedule")} />;
  const declared = toDrafts(slots);
  const effective =
    branchWeek.status === "ready" ? effectiveWeek(branchWeek.slots, slots, ownerKind) : null;
  // With the branch's week the summary reads the effective one, even when nothing is left: declared hours that all fall
  // outside the branch are not bookable and must not read as if they were.
  const rows = summarizeWeek(effective ?? declared);
  const note =
    effective === null
      ? null
      : ownerKind === "resource" && declared.length === 0
        ? "followsBranch"
        : declared.length > 0 && !sameCoverage(effective, declared)
          ? "declared"
          : null;

  const dayName = (weekday: Weekday) => t(`catalog.schedule.shortDays.${weekday}`);
  const dayRun = ({ days }: DaySummary) => {
    const first = days[0]!;
    const last = days.at(-1)!;
    if (first === last) return dayName(first);
    return t(days.length === 2 ? "catalog.schedule.dayPair" : "catalog.schedule.dayRun", {
      from: dayName(first),
      to: dayName(last).toLowerCase(),
    });
  };
  const closed = t(
    ownerKind === "professional" ? "catalog.schedule.notWorking" : "catalog.schedule.closedDay",
  );
  const hours = (row: DaySummary) =>
    row.ranges.length === 0 ? closed : formatRanges(row.ranges, t);

  return (
    <div className="grid justify-items-start gap-1.5">
      {rows.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t("catalog.schedule.noSchedule")}</p>
      ) : (
        <dl className="grid grid-cols-[4.875rem_minmax(0,1fr)] gap-x-3 gap-y-1">
          {rows.map((row) => (
            <div key={row.days.join("-")} className="contents">
              <dt className="font-semibold">{dayRun(row)}</dt>
              <dd className="text-muted-foreground tabular-nums">
                {row.ranges.length === 0
                  ? closed
                  : row.ranges.map(([start, end]) => (
                      <span key={start} className="block">
                        {t("catalog.schedule.rangeSentence", {
                          start: formatClock(start),
                          end: formatClock(end),
                        })}
                      </span>
                    ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {note === "declared" ? (
        <>
          <p className="text-[0.8125rem] text-muted-foreground">
            {t("catalog.schedule.declared", {
              week: summarizeWeek(declared)
                .map((row) =>
                  t("catalog.schedule.summaryLine", {
                    days: t("catalog.schedule.summaryDay", { days: dayRun(row) }),
                    hours: hours(row),
                  }),
                )
                .join(t("catalog.schedule.summarySeparator")),
            })}
          </p>
          <Badge variant="override">{t("catalog.schedule.outsideChip")}</Badge>
        </>
      ) : null}
      {note === "followsBranch" ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("catalog.schedule.followsBranch")}
        </p>
      ) : null}
    </div>
  );
}

// Three lines of decreasing width, like a week summarized in a few runs of days.
const SKELETON_LINES = ["w-4/5", "w-3/5", "w-2/5"] as const;

function SummarySkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="grid w-full max-w-64 gap-1.5">
      {SKELETON_LINES.map((width) => (
        <div
          key={width}
          aria-hidden="true"
          className={`h-4 animate-pulse rounded bg-muted ${width}`}
        />
      ))}
    </div>
  );
}
