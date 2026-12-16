import {
  formatClock,
  formatNumber,
  formatZoneName,
  useTranslation,
  type TFunction,
} from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import type { ReactNode } from "react";
import { formatPhone } from "../../../platform/phone";
import { useCan } from "../../../platform/permissions/can";
import { useBranchScheduleQuery, type Branch } from "../api/catalog";
import { useProfessionalsQuery } from "../api/professionals";
import { useResourcesQuery } from "../api/resources";
import { WEEK_ORDER } from "../lib/agenda-time";
import { branchToday, type BranchNow } from "../lib/branch-today";
import { toDrafts, weekTotals } from "../lib/schedule";
import { formatRanges } from "../lib/format-ranges";
import { useWeekdayLabels } from "../lib/use-weekday-labels";

/**
 * What a branch's detail shows, on the phone's screen and in the computer's card alike: where it stands now, its week
 * with today marked, how customers reach it and who works there (each count only for whoever reads that catalog).
 */
export function BranchDetail({ branch, now }: { branch: Branch; now: Date }) {
  const { t } = useTranslation("appointments");
  const can = useCan();
  const schedule = useBranchScheduleQuery(branch.id);
  const dayLabels = useWeekdayLabels();
  const slots = schedule.data?.data;
  const today = slots ? branchToday(slots, branch.time_zone, now) : null;
  const totals = slots ? weekTotals(toDrafts(slots)) : null;

  const shown =
    branch.address && branch.phone_e164
      ? "shownBoth"
      : branch.address
        ? "shownAddress"
        : branch.phone_e164
          ? "shownPhone"
          : "shownNothing";

  return (
    <div className="grid gap-[18px]">
      <div className="flex flex-wrap gap-2">
        {today ? (
          <span
            className={cn(
              "rounded-full px-2.5 py-1.5 text-[0.8125rem] font-semibold",
              today.now.kind === "open"
                ? "bg-accent text-accent-foreground"
                : "bg-sidebar text-muted-foreground",
            )}
          >
            {nowLabel(today.now, t)}
          </span>
        ) : null}
        <span className="rounded-full bg-sidebar px-2.5 py-1.5 text-[0.8125rem] text-muted-foreground">
          {t("catalog.schedule.zone", { zone: formatZoneName(branch.time_zone) })}
        </span>
      </div>

      <DetailSection
        title={t("catalog.branches.detail.hours")}
        aside={
          totals && totals.days > 0
            ? t("catalog.branches.detail.totals", {
                count: totals.days,
                hours: formatNumber(totals.minutes / 60, { maximumFractionDigits: 1 }),
              })
            : undefined
        }
      >
        {slots ? (
          <ul className="rounded-xl border border-muted">
            {WEEK_ORDER.map((weekday) => {
              const ranges = slots
                .filter((slot) => slot.weekday === weekday)
                .map((slot) => [slot.starts_at_local, slot.ends_at_local] as const)
                .sort(([a], [b]) => a.localeCompare(b));
              const isToday = today?.weekday === weekday;
              return (
                <li
                  key={weekday}
                  aria-current={isToday ? "date" : undefined}
                  className={cn(
                    "flex gap-2.5 border-t border-muted px-3 py-2.5 text-sm first:border-t-0",
                    isToday && "bg-sidebar",
                  )}
                >
                  <span className={cn("w-[84px] flex-none", isToday ? "font-bold" : "font-medium")}>
                    {dayLabels[weekday]}
                  </span>
                  <span
                    className={cn(
                      "flex-1 tabular-nums",
                      ranges.length === 0 ? "text-muted-foreground" : "text-foreground/80",
                    )}
                  >
                    {ranges.length === 0
                      ? t("catalog.schedule.closedDay")
                      : formatRanges(ranges, t)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("catalog.schedule.loadingSchedule")}</p>
        )}
      </DetailSection>

      <DetailSection title={t("catalog.branches.detail.contact")}>
        <ul className="rounded-xl border border-muted text-sm">
          <li className="flex gap-2.5 p-3">
            <span className="flex-1">{t("catalog.branches.detail.phone")}</span>
            <span className="text-foreground/80 tabular-nums">
              {branch.phone_e164
                ? formatPhone(branch.phone_e164)
                : t("catalog.branches.detail.noPhone")}
            </span>
          </li>
          <li className="flex gap-2.5 border-t border-muted p-3">
            <span className="flex-1">{t("catalog.branches.detail.shown")}</span>
            <span className="text-foreground/80">{t(`catalog.branches.detail.${shown}`)}</span>
          </li>
        </ul>
      </DetailSection>

      <BranchPeople
        branchId={branch.id}
        professionals={can("appointments.professional.read")}
        resources={can("appointments.resource.read")}
      />
    </div>
  );
}

function BranchPeople({
  branchId,
  professionals,
  resources,
}: {
  branchId: string;
  professionals: boolean;
  resources: boolean;
}) {
  const { t } = useTranslation("appointments");
  const staff = useProfessionalsQuery({ enabled: professionals });
  const things = useResourcesQuery(resources ? branchId : undefined);
  const staffCount = professionals
    ? staff.data?.data.filter((item) => item.branch_ids.includes(branchId)).length
    : undefined;
  const thingsCount = resources ? things.data?.data.length : undefined;
  // Nothing to count yet (or nothing this user reads): no empty heading.
  if (staffCount === undefined && thingsCount === undefined) return null;
  return (
    <DetailSection title={t("catalog.branches.detail.inBranch")}>
      <div className="grid grid-cols-2 gap-2">
        {staffCount !== undefined ? (
          <Count
            value={staffCount}
            label={t("catalog.branches.detail.professionals", { count: staffCount })}
          />
        ) : null}
        {thingsCount !== undefined ? (
          <Count
            value={thingsCount}
            label={t("catalog.branches.detail.resources", { count: thingsCount })}
          />
        ) : null}
      </div>
    </DetailSection>
  );
}

function Count({ value, label }: { value: number; label: string }) {
  return (
    <p className="flex flex-col rounded-xl bg-sidebar p-3">
      <span className="text-[1.375rem] font-bold tabular-nums">{value}</span>
      <span className="text-[0.8125rem] text-foreground/80">{label}</span>
    </p>
  );
}

function DetailSection({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="grid gap-2">
      <div className="flex items-center">
        <h2 className="flex-1 text-base font-bold">{title}</h2>
        {aside ? <span className="text-[0.8125rem] text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

function nowLabel(now: BranchNow, t: TFunction<"appointments">) {
  switch (now.kind) {
    case "open":
      return t("catalog.branches.now.open", { time: formatClock(now.closesAt) });
    case "closed":
      return now.opensAt
        ? t("catalog.branches.now.closedOpensAt", { time: formatClock(now.opensAt) })
        : t("catalog.branches.now.closed");
    case "closedToday":
      return t("catalog.branches.now.closedToday");
    case "noSchedule":
      return t("catalog.branches.now.noSchedule");
  }
}
