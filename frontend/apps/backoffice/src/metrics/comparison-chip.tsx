import type { PlatformBusinessMetrics } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Badge } from "@ceiba/ui";

const VARIANT = {
  few: "outline",
  no_baseline: "warning",
  lower: "default",
  higher: "destructive",
  same: "outline",
} as const;

/** What the business's no-shows did against the figure it declared. */
export function ComparisonChip({
  comparison: { result, points },
}: {
  comparison: PlatformBusinessMetrics["comparison"];
}) {
  const { t } = useTranslation("metrics");
  return (
    <Badge variant={VARIANT[result]}>
      {result === "lower" || result === "higher"
        ? t(`chip.${result}`, { count: points ?? 0 })
        : t(`chip.${result}`)}
    </Badge>
  );
}
