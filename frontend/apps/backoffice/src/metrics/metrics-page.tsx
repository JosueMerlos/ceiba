import {
  usePlatformMetricsQuery,
  type PlatformBusinessMetrics,
  type PlatformMetrics,
} from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import {
  Button,
  LoadingState,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ceiba/ui";
import { Link } from "react-router";
import { ComparisonChip } from "./comparison-chip";
import { Dumbbell } from "./dumbbell";
import { EmptyMetrics } from "./empty-metrics";
import { decimal, longDay, NONE, percent } from "./format";
import { MetricsError } from "./metrics-error";
import { PeriodPicker } from "./period-picker";
import { usePeriod } from "./use-period";

const FIGURE_COLUMNS = ["online", "perDay", "confirmed", "team"] as const;

export function MetricsPage() {
  const { t } = useTranslation("metrics");
  const [period, setPeriod] = usePeriod("4_weeks");
  const query = usePlatformMetricsQuery(period);
  const data = query.data?.data;
  const covered = data?.period;
  // Without a business to show there is no stretch to name.
  // While another period loads, the figures on screen keep the name of their own.
  const intro =
    (covered?.key ?? period) === "since_signup"
      ? t("intro", { range: t("range.sinceSignup") })
      : covered?.from && covered.to
        ? t("intro", {
            range: t("range.between", { from: longDay(covered.from), to: longDay(covered.to) }),
          })
        : t("introWithoutRange");

  return (
    <div className="grid gap-5">
      <PageHeader
        title={t("title")}
        description={intro}
        actions={<PeriodPicker value={period} onChange={setPeriod} />}
      />
      {!data ? (
        query.isError ? (
          <MetricsError error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <LoadingState label={t("loading")} />
        )
      ) : data.organizations.length === 0 ? (
        <EmptyMetrics
          action={
            <Button asChild variant="outline">
              <Link to="/organizaciones">{t("empty.action")}</Link>
            </Button>
          }
        />
      ) : (
        <div
          aria-busy={query.isPlaceholderData}
          className="grid grid-cols-[minmax(0,1fr)] gap-5 aria-busy:opacity-60"
        >
          <Cards overall={data.overall} />
          <Businesses organizations={data.organizations} />
          <p className="max-w-[90ch] text-xs text-muted-foreground">{t("footnote")}</p>
        </div>
      )}
    </div>
  );
}

function Cards({ overall }: { overall: PlatformMetrics["overall"] }) {
  const { t } = useTranslation("metrics");
  const cards = [
    {
      label: t("cards.improved"),
      value: t("cards.improvedValue", overall),
      note: t("cards.improvedNote"),
    },
    {
      label: t("cards.online"),
      value: percent(overall.online_percent),
      note: t("cards.onlineNote", overall),
    },
    {
      label: t("cards.confirmed"),
      value: percent(overall.confirmed_percent),
      note: t("cards.confirmedNote", overall),
      extra: t("cards.perAppointment"),
    },
  ];
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(15rem,100%),1fr))] gap-2.5">
      {cards.map((card) => (
        <div key={card.label} className="grid content-start gap-1 rounded-xl border px-4 py-3.5">
          <dt className="text-[13px] text-muted-foreground">{card.label}</dt>
          <dd className="grid gap-1">
            <span className="font-display text-3xl font-bold">{card.value}</span>
            <span className="text-xs text-muted-foreground">{card.note}</span>
            {card.extra ? (
              <span className="text-xs text-muted-foreground">{card.extra}</span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Businesses({ organizations }: { organizations: PlatformBusinessMetrics[] }) {
  const { t } = useTranslation("metrics");
  return (
    <Table className="min-w-[980px]">
      <TableHeader>
        <TableRow>
          <TableHead className="align-bottom">{t("columns.organization")}</TableHead>
          <TableHead className="align-bottom">
            {t("columns.absences")}
            <span className="mt-1 flex gap-3 font-normal">
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full border-2 border-muted-foreground bg-card"
                />
                {t("legend.before")}
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2.5 rounded-full bg-primary" />
                {t("legend.now")}
              </span>
            </span>
          </TableHead>
          {FIGURE_COLUMNS.map((column) => (
            <TableHead key={column} className="align-bottom">
              {t(`columns.${column}`)}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {organizations.map((business) => (
          <BusinessRow key={business.id} business={business} />
        ))}
      </TableBody>
    </Table>
  );
}

function BusinessRow({ business }: { business: PlatformBusinessMetrics }) {
  const { t } = useTranslation("metrics");
  const { totals, comparison } = business;
  const before = business.baseline_no_show_percent;
  const absences =
    comparison.result === "few"
      ? t("ofTotal", { part: totals.no_shows, total: totals.finished })
      : before === null
        ? percent(totals.no_show_percent)
        : t("change", { before: percent(before), now: percent(totals.no_show_percent) });

  return (
    <TableRow>
      <TableHead scope="row" className="py-3.5 text-sm font-normal text-foreground">
        <Link to={`/metricas/${business.id}`} className="grid gap-0.5">
          <span className="font-bold underline-offset-4 hover:underline">{business.name}</span>
          <span className="text-xs text-muted-foreground">
            {t("completeWeeks", { count: business.weeks_count })}
          </span>
        </Link>
      </TableHead>
      <TableCell>
        <div className="flex items-center gap-3.5">
          <Dumbbell business={business} />
          <span className="grid justify-items-start gap-1">
            <span className="font-bold whitespace-nowrap tabular-nums">{absences}</span>
            <ComparisonChip comparison={comparison} />
          </span>
        </div>
      </TableCell>
      <Figure value={percent(totals.online_percent)} note={t("onlineOf", totals)} />
      <Figure
        value={decimal(totals.created_per_day)}
        note={t("createdTotal", { count: totals.created })}
      />
      <Figure value={percent(totals.confirmed_percent)} note={t("confirmedOf", totals)} />
      <Figure
        value={totals.team_per_day === null ? NONE : decimal(totals.team_per_day)}
        note={totals.team_per_day === null ? t("noData") : t("teamAverage")}
      />
    </TableRow>
  );
}

function Figure({ value, note }: { value: string; note: string }) {
  return (
    <TableCell>
      <span className="grid gap-0.5">
        <span className="font-bold tabular-nums">{value}</span>
        <span className="text-xs text-muted-foreground">{note}</span>
      </span>
    </TableCell>
  );
}
