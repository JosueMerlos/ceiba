import { formatTime, useTranslation } from "@ceiba/i18n";
import {
  Button,
  buttonVariants,
  LoadingState,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@ceiba/ui";
import { CalendarPlus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { initials } from "../shell/initials";
import { QueryError } from "../ui/query-error";
import {
  flattenPages,
  type CustomerAppointment,
  type HistoryWhen,
  type useCustomerHistory,
  type useCustomerStats,
} from "./api";
import { dateBlock } from "./lib";
import { groupByMonth, type CustomerVisits } from "./use-customer-visits";

const TABS: readonly HistoryWhen[] = ["upcoming", "past"];

const PILL = "rounded-full px-2 py-[3px] text-xs font-semibold whitespace-nowrap";
// Same families as the agenda's appointment cards; a closed one (cancelled, moved) reads as an outline.
const STATUS_CLASS: Record<CustomerAppointment["status"], string> = {
  scheduled: "bg-override text-override-foreground",
  confirmed: "bg-accent text-accent-foreground",
  checked_in: "bg-[var(--appointment-arrived-bg)] text-[var(--appointment-arrived-fg)]",
  completed: "bg-[var(--appointment-done-bg)] text-muted-foreground",
  cancelled: "bg-card text-muted-foreground ring-1 ring-border ring-inset",
  rescheduled: "bg-card text-muted-foreground ring-1 ring-border ring-inset",
  no_show: "bg-[var(--appointment-missed-bg)] text-[var(--appointment-missed-fg)]",
};

export const serviceNames = (visit: CustomerAppointment) =>
  visit.services.map((service) => service.name).join(", ");

interface CustomerHistoryProps {
  agendaActive: boolean;
  canRead: boolean;
  stats: ReturnType<typeof useCustomerStats>;
  visits: CustomerVisits;
  timeZone: string;
  canBook: boolean;
}

/**
 * «Citas» of the branch: Próximas and Pasadas as two lists of the server, counted by the figures; for a customer with
 * none yet, an invitation to book the first one; or why there is no history to show.
 */
export function CustomerHistory({
  agendaActive,
  canRead,
  stats,
  visits,
  timeZone,
  canBook,
}: CustomerHistoryProps) {
  const { t } = useTranslation(["customers", "common"]);
  const [picked, setPicked] = useState<HistoryWhen | null>(null);
  const title = (
    <h2 id="customer-history" className="mr-auto font-display text-lg font-semibold">
      {t("profile.history.title")}
    </h2>
  );
  const section = (children: ReactNode) => (
    <section aria-labelledby="customer-history" className="flex flex-col gap-2.5">
      {children}
    </section>
  );

  if (!agendaActive || !canRead) {
    return section(
      <>
        {title}
        <p className="text-muted-foreground">
          {t(agendaActive ? "profile.history.noPermission" : "profile.history.moduleOff")}
        </p>
      </>,
    );
  }
  if (stats.isPending) {
    return section(
      <>
        {title}
        <LoadingState label={t("common:loading")} />
      </>,
    );
  }

  const figures = stats.data?.data;
  if (figures?.total === 0) {
    return section(
      <>
        <div className="flex flex-wrap items-center gap-2.5">
          {title}
          <span className="text-[0.8125rem] text-muted-foreground">
            {t("profile.history.none")}
          </span>
        </div>
        <FirstAppointment canBook={canBook} />
      </>,
    );
  }

  // The figures already know whether anything is ahead, so the tab does not flicker while the lists load. Without
  // them (a failed load, shown in the strip) the lists still work, just uncounted.
  const tab = picked ?? (figures && figures.upcoming === 0 ? "past" : "upcoming");
  const label = (key: HistoryWhen) =>
    figures
      ? t(`profile.history.tabsCount.${key}`, { count: figures[key] })
      : t(`profile.history.tabs.${key}`);

  return section(
    <Tabs
      value={tab}
      onValueChange={(value) => setPicked(value as HistoryWhen)}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {title}
        <TabsList
          aria-label={t("profile.history.tabsLabel")}
          className="h-8 w-max gap-0 rounded-[10px] border-0 bg-sidebar p-[3px]"
        >
          {TABS.map((key) => (
            <TabsTrigger
              key={key}
              value={key}
              className="mb-0 h-[26px] rounded-[7px] border-0 px-2.5 text-[0.78125rem] data-[state=active]:bg-card data-[state=active]:shadow-xs"
            >
              {label(key)}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      <TabsContent value="upcoming">
        <VisitList
          query={visits.upcoming}
          empty={t("profile.history.upcomingEmpty")}
          timeZone={timeZone}
        />
      </TabsContent>
      <TabsContent value="past">
        <VisitList query={visits.past} empty={t("profile.history.pastEmpty")} timeZone={timeZone} />
      </TabsContent>
    </Tabs>,
  );
}

function FirstAppointment({ canBook }: { canBook: boolean }) {
  const { t } = useTranslation("customers");
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-[14px] bg-accent p-5">
      <span
        aria-hidden="true"
        className="grid size-11 flex-none place-items-center rounded-xl bg-card text-primary"
      >
        <CalendarPlus className="size-5" />
      </span>
      <span className="flex min-w-[220px] flex-1 flex-col gap-0.5 text-accent-foreground">
        <span className="font-bold">{t("profile.history.first.title")}</span>
        <span className="text-[0.8125rem]">{t("profile.history.first.description")}</span>
      </span>
      {canBook ? (
        <Link to="/agenda" className={buttonVariants()}>
          {t("profile.history.first.action")}
        </Link>
      ) : null}
    </div>
  );
}

/** One list with its own loading, failure and «Cargar más»: paging one never asks for the other. */
function VisitList({
  query,
  empty,
  timeZone,
}: {
  query: ReturnType<typeof useCustomerHistory>;
  empty: string;
  timeZone: string;
}) {
  const { t } = useTranslation(["customers", "common"]);
  if (query.isPending) return <LoadingState label={t("common:loading")} />;
  if (query.isError) return <QueryError error={query.error} onRetry={() => void query.refetch()} />;

  const visits = flattenPages(query.data);
  if (visits.length === 0) return <p className="py-6 text-muted-foreground">{empty}</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col">
        {groupByMonth(visits, timeZone).map((group) => (
          <section key={group.key} aria-labelledby={`history-month-${group.key}`}>
            <h3
              id={`history-month-${group.key}`}
              className="pt-2 pb-1 text-xs font-semibold text-muted-foreground"
            >
              {group.label}
            </h3>
            <ul>
              {group.visits.map((visit) => (
                <VisitRow key={visit.id} visit={visit} timeZone={timeZone} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {query.hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t("loadMore")}
        </Button>
      ) : null}
    </div>
  );
}

function VisitRow({ visit, timeZone }: { visit: CustomerAppointment; timeZone: string }) {
  const { t } = useTranslation("customers");
  const professional = visit.professional.display_name;
  return (
    // At phone width the professional drops under the service instead of squeezing it.
    <li className="flex min-h-11 flex-wrap items-center gap-x-3 border-b border-sidebar">
      <span className="w-[82px] flex-none tabular-nums">
        <span className="font-semibold">{dateBlock(visit.starts_at, timeZone).day}</span>{" "}
        <span className="text-[0.8125rem] text-muted-foreground">
          {formatTime(visit.starts_at, timeZone)}
        </span>
      </span>
      <span className="min-w-0 flex-1 truncate">{serviceNames(visit)}</span>
      <span className="flex min-w-0 flex-[0_1_180px] items-center gap-2 text-muted-foreground max-sm:order-last max-sm:basis-full max-sm:pb-2 max-sm:pl-[94px]">
        <span
          aria-hidden="true"
          className="grid size-[22px] flex-none place-items-center rounded-full bg-sidebar text-[10px] font-bold"
        >
          {initials(professional)}
        </span>
        <span className="truncate">{professional}</span>
      </span>
      <span className="flex w-[110px] flex-none justify-end">
        <span className={`${PILL} ${STATUS_CLASS[visit.status]}`}>
          {t(`profile.history.status.${visit.status}`)}
        </span>
      </span>
    </li>
  );
}
