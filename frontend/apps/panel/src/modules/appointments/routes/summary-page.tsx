import { formatZoneName, useTranslation } from "@ceiba/i18n";
import { LoadingState } from "@ceiba/ui";
import { CalendarDays } from "lucide-react";
import { Link } from "react-router";
import { useMe } from "../../../platform/me/me-provider";
import { QueryError } from "../../../platform/ui/query-error";
import { useSummary } from "../api/summary";
import { BookingOrigin } from "../components/summary/booking-origin";
import { RankedBars } from "../components/summary/ranked-bars";
import { SummaryFigures } from "../components/summary/summary-figures";
import { SummaryFilters } from "../components/summary/summary-filters";
import { SummarySeries } from "../components/summary/summary-series";
import { TodayCard } from "../components/summary/today-card";
import { greetingKey, type Summary } from "../lib/summary-format";
import { useSummaryPeriod } from "../lib/use-summary-period";

const AGENDA_PERMISSIONS = ["appointments.appointment.read", "appointments.appointment.read_own"];

function Header({ summary }: { summary: Summary | undefined }) {
  const { t } = useTranslation("appointments");
  const { principal, context, permissions } = useMe();
  const name = principal.name.split(" ")[0] ?? principal.name;
  const company = context.company?.name ?? "";
  const branch = summary?.scope.branch;

  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
      <div className="flex-[1_1_260px]">
        <h1 className="font-display text-[26px] font-semibold">
          {summary
            ? t(`summary.greeting.${greetingKey(summary.period.time_zone, new Date())}`, { name })
            : t("summary.hello", { name })}
        </h1>
        {summary ? (
          <p className="mt-0.5 text-muted-foreground">
            {branch
              ? t("summary.scopeBranch", { company, branch: branch.name })
              : t("summary.scopeAll", { company })}
          </p>
        ) : null}
      </div>
      {AGENDA_PERMISSIONS.some((permission) => permissions.includes(permission)) ? (
        <Link
          to="/agenda"
          className="flex h-11 items-center gap-2 rounded-[10px] border border-[var(--palette-kapok-300)] px-4 font-semibold hover:bg-muted"
        >
          <CalendarDays className="size-4" aria-hidden="true" />
          {t("summary.openAgenda")}
        </Link>
      ) : null}
    </div>
  );
}

function Sections({ summary }: { summary: Summary }) {
  const { t } = useTranslation("appointments");
  const { scope, today, branch_ranking: branches } = summary;

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-3.5">
      <SummarySeries summary={summary} />
      <RankedBars title={t("summary.services")} rows={summary.top_services} />
      <RankedBars title={t("summary.professionals")} rows={summary.top_professionals} withAvatar />
      {branches ? <RankedBars title={t("summary.branches")} rows={branches} /> : null}
      {today && scope.branch ? <TodayCard branch={scope.branch.name} today={today} /> : null}
      <BookingOrigin online={summary.figures.online_rate} />
    </div>
  );
}

export function SummaryPage() {
  const { t } = useTranslation("appointments");
  const { unit, date, setUnit, setDate } = useSummaryPeriod();
  const query = useSummary(unit, date);
  const summary = query.data?.data;

  if (query.isPending) return <LoadingState label={t("summary.loading")} />;

  return (
    <div data-module="appointments-summary" className="flex flex-col gap-[18px] text-sm">
      <Header summary={summary} />
      <SummaryFilters unit={unit} date={date} summary={summary} onUnit={setUnit} onDate={setDate} />
      {query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : summary ? (
        <div
          aria-busy={query.isPlaceholderData}
          className={`flex flex-col gap-[18px] ${query.isPlaceholderData ? "opacity-60" : ""}`}
        >
          <SummaryFigures summary={summary} />
          <Sections summary={summary} />
          <p className="text-xs text-[var(--palette-kapok-600)]">
            {t("summary.footer", { city: formatZoneName(summary.period.time_zone) })}
          </p>
        </div>
      ) : null}
    </div>
  );
}
