import { formatNumber, useTranslation } from "@ceiba/i18n";
import type { Summary } from "../../lib/summary-format";
import { SummaryCard } from "./summary-card";

export function TodayCard({
  branch,
  today,
}: {
  branch: string;
  today: NonNullable<Summary["today"]>;
}) {
  const { t } = useTranslation("appointments");
  const rows = [
    [t("summary.today.appointments"), today.appointments],
    [t("summary.today.toConfirm"), today.to_confirm],
    [t("summary.today.freeGaps"), today.free_gaps],
  ] as const;

  return (
    <SummaryCard title={t("summary.today.title", { branch })}>
      <ul className="flex flex-col divide-y divide-muted">
        {rows.map(([label, value]) => (
          <li key={label} className="flex gap-2 py-2">
            <span className="flex-1">{label}</span>
            <strong className="tabular-nums">{formatNumber(value)}</strong>
          </li>
        ))}
      </ul>
    </SummaryCard>
  );
}
