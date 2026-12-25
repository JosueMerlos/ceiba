import {
  isApiError,
  usePlatformOrganizationMetricsQuery,
  type PlatformOrganizationMetrics,
} from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, LoadingState, PageHeader, StatusPage } from "@ceiba/ui";
import { useId, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { BackLink } from "../organizations/back-link";
import { shortDate } from "../organizations/format";
import { BaselineDialog } from "./baseline-dialog";
import { ComparisonChip } from "./comparison-chip";
import { EmptyMetrics } from "./empty-metrics";
import { decimal, percent, shortDay } from "./format";
import { MetricsError } from "./metrics-error";
import { PeriodPicker } from "./period-picker";
import { ShareBar } from "./share-bar";
import { usePeriod } from "./use-period";
import { WeeklyBars } from "./weekly-bars";
import { WeeksTable } from "./weeks-table";

export function BusinessMetricsPage() {
  const { t } = useTranslation(["metrics", "backoffice"]);
  const { id = "" } = useParams();
  const [period, setPeriod] = usePeriod("8_weeks");
  const query = usePlatformOrganizationMetricsQuery(id, period);
  const [asTable, setAsTable] = useState(false);
  const back = <BackLink to="/metricas" label={t("metrics:title")} />;

  // Checked before the figures: a refetch that finds the business gone keeps the ones it had.
  if (isApiError(query.error) && query.error.status === 404) {
    return (
      <StatusPage
        title={t("backoffice:organization.notFound")}
        description={t("backoffice:notFoundDescription")}
        action={
          <Button asChild>
            <Link to="/metricas">{t("metrics:title")}</Link>
          </Button>
        }
      />
    );
  }
  if (!query.data) {
    if (!query.isError) return <LoadingState label={t("metrics:loading")} />;
    return <MetricsError error={query.error} onRetry={() => void query.refetch()} />;
  }

  const { organization, weeks, period: covered } = query.data.data;
  return (
    <div
      aria-busy={query.isPlaceholderData}
      className="grid grid-cols-[minmax(0,1fr)] gap-4.5 aria-busy:opacity-60"
    >
      <div>
        {back}
        <PageHeader
          title={organization.name}
          description={t("metrics:detail.since", { date: shortDate(organization.created_at) })}
          actions={
            <Button asChild variant="outline">
              <Link to={`/organizaciones/${organization.id}`}>
                {t("metrics:detail.organization")}
              </Link>
            </Button>
          }
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PeriodPicker value={period} onChange={setPeriod} />
        <span className="mr-auto text-muted-foreground">
          {covered.from && covered.to && weeks.length > 0
            ? t("metrics:detail.weeksRange", {
                count: organization.weeks_count,
                from: shortDay(covered.from),
                to: shortDay(covered.to),
              })
            : null}
        </span>
        {weeks.length > 0 ? (
          <Button variant="outline" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
            {t(asTable ? "metrics:detail.asCharts" : "metrics:detail.asTable")}
          </Button>
        ) : null}
      </div>

      {asTable && weeks.length > 0 ? (
        <WeeksTable weeks={weeks} />
      ) : (
        <>
          <Absences organization={organization} weeks={weeks} />
          {weeks.length > 0 ? (
            <Measures organization={organization} weeks={weeks} />
          ) : (
            <EmptyMetrics />
          )}
        </>
      )}
      <p className="max-w-[90ch] text-xs text-muted-foreground">{t("metrics:detail.footnote")}</p>
    </div>
  );
}

type Detail = Pick<PlatformOrganizationMetrics, "organization" | "weeks">;

function Card({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid content-start gap-3 rounded-xl border p-4.5">
      <h2 id={id} className="text-base font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Absences({ organization, weeks }: Detail) {
  const { t } = useTranslation("metrics");
  const [editing, setEditing] = useState(false);
  const { totals, comparison } = organization;
  const baseline = organization.baseline_no_show_percent;
  const few = comparison.result === "few";
  const top = Math.max(baseline ?? 0, ...weeks.map((week) => week.no_show_percent ?? 0), 10) * 1.18;

  return (
    <Card title={t("detail.absences")}>
      <div className="flex flex-wrap gap-7">
        <div className="grid min-w-[220px] flex-[0_1_270px] content-start gap-3">
          {weeks.length > 0 ? (
            <div className="grid justify-items-start gap-1.5 border-b pb-3">
              <span className="font-display text-[40px] leading-none font-bold whitespace-nowrap">
                {few
                  ? t("ofTotal", { part: totals.no_shows, total: totals.finished })
                  : percent(totals.no_show_percent)}
              </span>
              <span className="text-muted-foreground">
                {few
                  ? t("detail.fewCaption")
                  : t("detail.finishedOf", {
                      noShows: totals.no_shows,
                      finished: totals.finished,
                    })}
              </span>
              <ComparisonChip comparison={comparison} />
            </div>
          ) : null}
          <div className="grid justify-items-start gap-1.5">
            {baseline === null ? (
              <>
                <p className="font-bold">{t("detail.missingTitle")}</p>
                <p className="text-[13px] text-muted-foreground">{t("detail.missingBody")}</p>
                <Button variant="outline" onClick={() => setEditing(true)}>
                  {t("detail.addBaseline")}
                </Button>
              </>
            ) : (
              <>
                <span className="text-[13px] text-muted-foreground">{t("detail.before")}</span>
                <span className="text-lg font-bold">{percent(baseline)}</span>
                <span className="text-xs text-muted-foreground">{t("detail.declared")}</span>
                <Button
                  variant="ghost"
                  className="-ml-4 font-bold text-primary"
                  onClick={() => setEditing(true)}
                >
                  {t("detail.changeBaseline")}
                </Button>
              </>
            )}
          </div>
        </div>
        {weeks.length > 0 ? (
          <div className="grid min-w-0 flex-[1_1_420px] content-start gap-2.5">
            <span className="text-[13px] text-muted-foreground">{t("detail.weekly")}</span>
            <WeeklyBars
              className="h-[190px]"
              max={top}
              reference={
                baseline === null
                  ? undefined
                  : {
                      value: baseline,
                      label: t("detail.baselineLine", { value: percent(baseline) }),
                    }
              }
              name={t("chartName.absences", {
                values: weeks
                  .map((week) =>
                    t("chartName.percent", {
                      week: shortDay(week.from),
                      value: week.no_show_percent ?? t("tip.noData"),
                    }),
                  )
                  .join(", "),
              })}
              bars={weeks.map((week) => ({
                week: shortDay(week.from),
                value: week.no_show_percent,
                tip: t("tip.week", {
                  week: shortDay(week.from),
                  value:
                    week.no_show_percent === null
                      ? t("tip.noData")
                      : t("tip.absences", {
                          percent: percent(week.no_show_percent),
                          noShows: week.no_shows,
                          finished: week.finished,
                        }),
                }),
              }))}
            />
          </div>
        ) : null}
      </div>
      {editing ? (
        <BaselineDialog
          organizationId={organization.id}
          current={baseline}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </Card>
  );
}

function Measures({ organization, weeks }: Detail) {
  const { t } = useTranslation("metrics");
  const { totals } = organization;

  const chart = (
    name: "created" | "team",
    value: (week: Detail["weeks"][number]) => number | null,
  ) => {
    const values = weeks.map((week) => ({ week: shortDay(week.from), value: value(week) }));
    const written = (number: number | null) =>
      number === null ? t("tip.noData") : decimal(number);
    return (
      <WeeklyBars
        className="h-24"
        max={Math.max(0, ...values.map((item) => item.value ?? 0)) * 1.25}
        name={t(`chartName.${name}`, {
          values: values
            .map((item) => t("chartName.value", { week: item.week, value: written(item.value) }))
            .join(", "),
        })}
        bars={values.map((item) => ({
          ...item,
          tip: t("tip.week", {
            week: item.week,
            value:
              item.value === null
                ? t("tip.noData")
                : t("tip.perDay", { value: decimal(item.value) }),
          }),
        }))}
      />
    );
  };

  const createdChart = chart("created", (week) => week.created_per_day);
  const teamChart = chart("team", (week) => week.team_per_day);

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] gap-3.5">
      <Card title={t("detail.created")}>
        <Headline
          value={decimal(totals.created_per_day)}
          caption={t("detail.createdCaption", { count: totals.created })}
        />
        {createdChart}
      </Card>
      <Card title={t("detail.team")}>
        <Headline value={decimal(totals.team_per_day)} caption={t("detail.teamCaption")} />
        {teamChart}
      </Card>
      <Card title={t("detail.origin")}>
        <Headline value={percent(totals.online_percent)} caption={t("detail.originCaption")} />
        <ShareBar
          share={totals.online_percent ?? 0}
          parts={[
            { label: t("detail.fromOnline"), count: totals.online },
            { label: t("detail.fromPanel"), count: totals.created - totals.online },
          ]}
        />
      </Card>
      <Card title={t("detail.reminders")}>
        <Headline
          value={percent(totals.confirmed_percent)}
          caption={t("detail.remindersCaption")}
        />
        <ShareBar
          share={totals.confirmed_percent ?? 0}
          parts={[
            { label: t("detail.confirmedLegend"), count: totals.confirmed },
            { label: t("detail.sentLegend"), count: totals.reminded, outlined: true },
          ]}
        />
      </Card>
    </div>
  );
}

function Headline({ value, caption }: { value: string; caption: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="font-display text-3xl font-bold whitespace-nowrap">{value}</span>
      <span className="text-[13px] text-muted-foreground">{caption}</span>
    </div>
  );
}
