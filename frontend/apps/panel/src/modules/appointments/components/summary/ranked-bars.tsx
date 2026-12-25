import { formatNumber, useTranslation } from "@ceiba/i18n";
import { initials } from "@ceiba/ui";
import type { Summary } from "../../lib/summary-format";
import { SummaryCard } from "./summary-card";

type Row = Summary["top_services"][number];

/** First name and last surname: "Don Efraín Blandón" reads as DB. */
function firstAndLast(name: string) {
  const words = name.trim().split(/\s+/);
  return initials(words.length > 1 ? `${words[0]} ${words.at(-1)}` : name);
}

/** A ranking with bars relative to its largest value; `withAvatar` adds the initials of each name. */
export function RankedBars({
  title,
  rows,
  withAvatar = false,
}: {
  title: string;
  rows: Row[];
  withAvatar?: boolean;
}) {
  const { t } = useTranslation("appointments");
  const max = Math.max(1, ...rows.map((row) => row.attended));

  return (
    <SummaryCard title={title}>
      {rows.every((row) => row.attended === 0) ? (
        <p className="text-muted-foreground">{t("summary.series.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-2.5">
              {withAvatar ? (
                <span
                  aria-hidden="true"
                  className="grid size-8 flex-none place-items-center rounded-full bg-accent text-[11px] font-bold text-accent-foreground"
                >
                  {firstAndLast(row.name)}
                </span>
              ) : null}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex gap-2">
                  <span className="min-w-0 flex-1 truncate">{row.name}</span>
                  <span className="font-bold tabular-nums">{formatNumber(row.attended)}</span>
                </div>
                <div aria-hidden="true" className="h-2.5 rounded bg-[var(--palette-kapok-50)]">
                  <div
                    className="h-2.5 rounded bg-primary"
                    style={{ width: `${(row.attended / max) * 100}%` }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SummaryCard>
  );
}
