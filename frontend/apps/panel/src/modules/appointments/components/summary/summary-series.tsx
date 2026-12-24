import { formatNumber, formatPlainDate, translator, useTranslation } from "@ceiba/i18n";
import { useState } from "react";
import { bucketLabel, periodNote, type Summary } from "../../lib/summary-format";
import { SummaryCard } from "./summary-card";

/** More bars than this leave no room for every label on a narrow screen. */
const CROWDED = 12;

/** Attended appointments over the period: bars for the eye, a sentence and a table for who cannot see them. */
export function SummarySeries({ summary }: { summary: Summary }) {
  const { t } = useTranslation("appointments");
  const [active, setActive] = useState<number | null>(null);
  const { unit, buckets } = summary.series;
  const title = t(`summary.series.title.${unit}`);
  const note = periodNote(summary.period, translator(t));
  const max = Math.max(0, ...buckets.map((bucket) => bucket.attended));
  const height = (value: number) => (value === 0 ? "2px" : `${(value / max) * 100}%`);

  return (
    <SummaryCard title={title} note={note} className="col-span-full">
      {max === 0 ? (
        <p className="text-muted-foreground">{t("summary.series.empty")}</p>
      ) : (
        <>
          <div
            role="img"
            aria-label={t("summary.series.description", { title, note, max: formatNumber(max) })}
            className="flex h-[180px] items-end gap-0.5 border-b pb-[22px]"
          >
            {buckets.map((bucket, index) => (
              <div
                key={bucket.from}
                onPointerEnter={() => setActive(index)}
                onPointerLeave={() => setActive(null)}
                className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end"
              >
                {active === index ? (
                  <span
                    aria-hidden="true"
                    className="absolute z-10 rounded-md bg-foreground px-2 py-1 text-xs whitespace-nowrap text-background"
                    style={{ bottom: `calc(${height(bucket.attended)} + 8px)` }}
                  >
                    {t("summary.series.tip", {
                      count: bucket.attended,
                      label: bucketLabel(bucket.from, unit),
                    })}
                  </span>
                ) : null}
                <span
                  className={`w-full max-w-7 rounded-t ${
                    bucket.attended === 0
                      ? "bg-[var(--palette-kapok-300)]"
                      : active === index
                        ? "bg-accent-foreground"
                        : "bg-primary"
                  }`}
                  style={{ height: height(bucket.attended) }}
                />
                <span
                  className={`absolute -bottom-5 text-[11px] whitespace-nowrap text-[var(--palette-kapok-600)] ${
                    buckets.length > CROWDED && index % 2 === 1 ? "max-sm:hidden" : ""
                  }`}
                >
                  {bucketLabel(bucket.from, unit)}
                </span>
              </div>
            ))}
          </div>
          <table className="sr-only">
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">{t("summary.series.from")}</th>
                <th scope="col">{t("summary.series.attended")}</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map((bucket) => (
                <tr key={bucket.from}>
                  <th scope="row">{formatPlainDate(bucket.from)}</th>
                  <td>{formatNumber(bucket.attended)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </SummaryCard>
  );
}
