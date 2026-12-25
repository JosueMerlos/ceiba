import { useTranslation } from "@ceiba/i18n";
import { percent, type Summary } from "../../lib/summary-format";
import { SummaryCard } from "./summary-card";

function Legend({ swatch, label, value }: { swatch: string; label: string; value: number }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className={`size-2.5 rounded-[3px] ${swatch}`} />
      {label} <strong>{percent(value)}</strong>
    </span>
  );
}

export function BookingOrigin({ online }: { online: Summary["figures"]["online_rate"] }) {
  const { t } = useTranslation("appointments");

  return (
    <SummaryCard title={t("summary.origin.title")}>
      {online === null ? (
        <p className="text-muted-foreground">{t("summary.origin.empty")}</p>
      ) : (
        <>
          <div
            role="img"
            aria-label={t("summary.origin.description", { online, staff: 100 - online })}
            className="flex h-4 gap-0.5 overflow-hidden rounded"
          >
            <span className="bg-primary" style={{ width: `${online}%` }} />
            <span className="flex-1 bg-primary/45" />
          </div>
          <div className="flex flex-wrap gap-4">
            <Legend swatch="bg-primary" label={t("summary.origin.online")} value={online} />
            <Legend swatch="bg-primary/45" label={t("summary.origin.staff")} value={100 - online} />
          </div>
        </>
      )}
    </SummaryCard>
  );
}
