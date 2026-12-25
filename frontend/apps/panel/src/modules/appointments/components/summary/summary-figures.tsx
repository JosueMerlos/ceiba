import { formatNumber, translator, useTranslation } from "@ceiba/i18n";
import { figureDeltas, money, percent, type Summary } from "../../lib/summary-format";

/** The design's 28px, shrunk only when a long amount would spill out of its card. */
function fitted(value: string | null) {
  // A character of the display face takes a little over half its size.
  return `min(28px, ${(100 / ((value?.length ?? 1) * 0.56)).toFixed(1)}cqi)`;
}

export function SummaryFigures({ summary }: { summary: Summary }) {
  const { t } = useTranslation("appointments");
  const { figures } = summary;
  const deltas = figureDeltas(summary, translator(t));
  const rate = (value: number | null) => (value === null ? null : percent(value));
  const rows = [
    {
      label: t("summary.figures.attended"),
      value: formatNumber(figures.attended),
      delta: deltas.attended,
    },
    {
      label: t("summary.figures.noShows"),
      value: rate(figures.no_show_rate),
      delta: deltas.noShows,
    },
    { label: t("summary.figures.online"), value: rate(figures.online_rate), delta: deltas.online },
    { label: t("summary.figures.revenue"), value: money(figures.revenue), delta: deltas.revenue },
  ];

  return (
    <ul
      aria-label={t("summary.figures.label")}
      className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2.5"
    >
      {rows.map(({ label, value, delta }) => (
        <li
          key={label}
          className="@container flex flex-col gap-1 rounded-xl border border-muted px-4 py-3.5"
        >
          <span className="text-[13px] text-muted-foreground">{label}</span>
          <span
            className="font-display leading-[34px] font-bold tabular-nums"
            style={{ fontSize: fitted(value) }}
          >
            {value ?? (
              <>
                <span aria-hidden="true">—</span>
                <span className="sr-only">{t("summary.figures.noData")}</span>
              </>
            )}
          </span>
          <span className="min-h-4 text-[12px] text-muted-foreground">{delta}</span>
        </li>
      ))}
    </ul>
  );
}
