import { formatClock, useTranslation } from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import type { Branch } from "../api/catalog";
import type { WeeklyScheduleSlot } from "../api/shared";
import { branchToday } from "../lib/branch-today";
import { CatalogFab } from "./catalog-row-list";

/**
 * Branches on a phone: one card each with its name, whether it takes bookings (has hours), its address and today's
 * hours on the branch's own clock. Tapping a card opens its detail.
 */
export function BranchCards({
  branches,
  schedules,
  now,
  onSelect,
  onNew,
}: {
  branches: readonly Branch[];
  /** One entry per branch, in the same order; `null` while unknown (loading or not readable). */
  schedules: readonly (readonly WeeklyScheduleSlot[] | null)[];
  now: Date;
  onSelect(id: string): void;
  /** Present only for whoever may create a branch. */
  onNew?(): void;
}) {
  const { t } = useTranslation("appointments");
  return (
    <div className="pb-24">
      <ul aria-label={t("catalog.branches.title")} className="grid gap-3">
        {branches.map((branch, index) => {
          const slots = schedules[index] ?? null;
          const today = slots ? branchToday(slots, branch.time_zone, now) : null;
          const takesBookings = today !== null && today.now.kind !== "noSchedule";
          return (
            <li key={branch.id}>
              <button
                type="button"
                onClick={() => onSelect(branch.id)}
                className="flex w-full flex-col gap-2 rounded-[14px] border border-input bg-card p-3.5 text-left focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="flex w-full items-center gap-2">
                  <span className="flex-1 text-base font-bold">{branch.name}</span>
                  {today ? (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-bold",
                        takesBookings
                          ? "bg-accent text-accent-foreground"
                          : "bg-warning text-warning-foreground",
                      )}
                    >
                      {takesBookings
                        ? t("catalog.branches.card.open")
                        : t("catalog.branches.card.closed")}
                    </span>
                  ) : null}
                </span>
                <span className="text-[0.8125rem] text-muted-foreground">
                  {branch.address ?? t("catalog.branches.card.noAddress")}
                </span>
                {today ? (
                  <span className="text-[0.8125rem] text-foreground/80">
                    {!takesBookings
                      ? t("catalog.branches.card.noSchedule")
                      : today.ranges.length === 0
                        ? t("catalog.branches.card.closedToday")
                        : t("catalog.branches.card.today", {
                            start: formatClock(today.ranges[0]![0]),
                            end: formatClock(today.ranges.at(-1)![1]),
                          })}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      {onNew ? <CatalogFab label={t("catalog.branches.new")} onClick={onNew} /> : null}
    </div>
  );
}
