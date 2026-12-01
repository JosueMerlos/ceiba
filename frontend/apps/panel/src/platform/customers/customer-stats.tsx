import { useTranslation } from "@ceiba/i18n";
import { LoadingState } from "@ceiba/ui";
import { QueryError } from "../ui/query-error";
import type { CustomerAppointmentStats, useCustomerStats } from "./api";
import { formatDayMonth } from "./lib";

/**
 * The four figures of the branch: total, attended of those with an outcome, missed, and the last attended one. A
 * customer with no appointments has nothing to sum up, so the strip is left out; a failed load says so in place, with
 * a retry: the strip never just disappears.
 */
export function StatsStrip({
  stats,
  timeZone,
}: {
  stats: ReturnType<typeof useCustomerStats>;
  timeZone: string;
}) {
  const { t } = useTranslation(["customers", "common"]);
  if (stats.data?.data.total === 0) return null;
  return (
    <section aria-labelledby="customer-stats" className="grid gap-2">
      <h2 id="customer-stats" className="sr-only">
        {t("profile.stats.title")}
      </h2>
      {stats.isPending ? <LoadingState label={t("common:loading")} /> : null}
      {stats.isError ? (
        <QueryError error={stats.error} onRetry={() => void stats.refetch()} />
      ) : null}
      {stats.data ? <Figures figures={stats.data.data} timeZone={timeZone} /> : null}
    </section>
  );
}

// Four across from `sm`, two by two on a phone: each cell draws the dividers on its leading edges.
const DIVIDERS = ["", "border-l", "max-sm:border-t sm:border-l", "border-l max-sm:border-t"];

function Figures({ figures, timeZone }: { figures: CustomerAppointmentStats; timeZone: string }) {
  const { t } = useTranslation("customers");
  const seen = figures.attended + figures.no_show;
  const items = [
    [t("profile.stats.total"), String(figures.total)],
    [
      t("profile.stats.attended"),
      t("profile.stats.attendedValue", { attended: figures.attended, seen }),
    ],
    [t("profile.stats.noShow"), String(figures.no_show)],
    [
      t("profile.stats.lastVisit"),
      figures.last_visit_at
        ? formatDayMonth(figures.last_visit_at, timeZone)
        : t("profile.stats.none"),
    ],
  ] as const;
  return (
    <dl className="grid grid-cols-2 rounded-[14px] border sm:grid-cols-4">
      {items.map(([label, value], index) => (
        <div
          key={label}
          className={`flex flex-col gap-0.5 border-muted px-4 py-3 ${DIVIDERS[index]}`}
        >
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-display text-xl font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
