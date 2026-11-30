import { formatDate, useTranslation } from "@ceiba/i18n";
import { LoadingState } from "@ceiba/ui";
import { QueryError } from "../ui/query-error";
import type { useCustomerStats } from "./api";

/**
 * The four figures of the branch: total, attended of those with an outcome, missed, and the last attended one. A failed
 * load says so in place, with a retry: the strip never just disappears.
 */
export function StatsStrip({
  stats,
  timeZone,
}: {
  stats: ReturnType<typeof useCustomerStats>;
  timeZone: string;
}) {
  const { t } = useTranslation(["customers", "common"]);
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

function Figures({
  figures,
  timeZone,
}: {
  figures: NonNullable<ReturnType<typeof useCustomerStats>["data"]>["data"];
  timeZone: string;
}) {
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
      figures.last_visit_at ? formatDate(figures.last_visit_at, timeZone) : t("profile.stats.none"),
    ],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="grid gap-0.5 bg-card px-4 py-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-display text-lg font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
