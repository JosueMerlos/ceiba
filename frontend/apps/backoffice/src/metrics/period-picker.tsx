import type { MetricsPeriod } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { PERIODS } from "./format";

export function PeriodPicker({
  value,
  onChange,
}: {
  value: MetricsPeriod;
  onChange(value: MetricsPeriod): void;
}) {
  const { t } = useTranslation("metrics");
  return (
    <div
      role="radiogroup"
      aria-label={t("period.label")}
      className="flex flex-wrap rounded-[10px] bg-muted p-[3px]"
    >
      {PERIODS.map((period) => (
        <label
          key={period.key}
          className="flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-sm font-semibold text-muted-foreground has-checked:bg-card has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/30"
        >
          <input
            type="radio"
            name="period"
            className="sr-only"
            checked={value === period.key}
            onChange={() => onChange(period.key)}
          />
          {t(`period.${period.label}`)}
        </label>
      ))}
    </div>
  );
}
