import type { PlatformBusinessMetrics } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";

/** Percentages beyond the end of the scale sit on it: businesses compare against each other. */
const SCALE = 30;
const at = (value: number) => Math.min(100, (value / SCALE) * 100);

/** The declared percentage (hollow) against the measured one (filled) on a common line. */
export function Dumbbell({ business }: { business: PlatformBusinessMetrics }) {
  const { t } = useTranslation("metrics");
  const before = business.baseline_no_show_percent;
  const now = business.comparison.result === "few" ? null : business.totals.no_show_percent;
  const name = [
    before === null ? t("dumbbell.unknown") : t("dumbbell.before", { value: before }),
    now === null ? t("dumbbell.few") : t("dumbbell.now", { value: now }),
  ].join(", ");

  return (
    <div role="img" aria-label={name} className="relative h-4 w-[150px] shrink-0">
      <span className="absolute inset-x-0 top-[7px] h-0.5 rounded-full bg-muted" />
      {before !== null && now !== null ? (
        <span
          className="absolute top-1.5 h-1 rounded-sm bg-primary/40"
          style={{
            left: `${at(Math.min(before, now))}%`,
            width: `${Math.abs(at(before) - at(now))}%`,
          }}
        />
      ) : null}
      {before !== null ? (
        <span
          className="absolute top-0.5 -ml-1.5 size-3 rounded-full border-2 border-muted-foreground bg-card"
          style={{ left: `${at(before)}%` }}
        />
      ) : null}
      {now !== null ? (
        <span
          className="absolute top-0.5 -ml-1.5 size-3 rounded-full bg-primary ring-2 ring-card"
          style={{ left: `${at(now)}%` }}
        />
      ) : null}
    </div>
  );
}
