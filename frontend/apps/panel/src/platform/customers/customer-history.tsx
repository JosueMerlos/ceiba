import { formatDateTime, useTranslation } from "@ceiba/i18n";
import {
  Badge,
  Button,
  LoadingState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@ceiba/ui";
import { QueryError } from "../ui/query-error";
import type { CustomerAppointment } from "./api";
import { groupByMonth, type useCustomerVisits } from "./use-customer-visits";

export type HistoryTab = "upcoming" | "past";
const TABS: readonly HistoryTab[] = ["upcoming", "past"];

// Same visual families as the agenda's appointment cards (the --appointment-* tokens).
const STATUS_CLASS: Record<CustomerAppointment["status"], string> = {
  scheduled: "bg-[var(--appointment-pending-bg)] text-[var(--appointment-pending-fg)]",
  confirmed: "bg-[var(--appointment-confirmed-bg)] text-[var(--appointment-confirmed-fg)]",
  checked_in: "bg-[var(--appointment-arrived-bg)] text-[var(--appointment-arrived-fg)]",
  completed: "bg-[var(--appointment-done-bg)] text-[var(--appointment-done-fg)]",
  cancelled: "bg-[var(--appointment-done-bg)] text-[var(--appointment-done-fg)]",
  rescheduled: "bg-[var(--appointment-done-bg)] text-[var(--appointment-done-fg)]",
  no_show: "bg-[var(--appointment-missed-bg)] text-[var(--appointment-missed-fg)]",
};

export const serviceNames = (visit: CustomerAppointment) =>
  visit.services.map((service) => service.name).join(", ");

interface Branch {
  name: string;
  time_zone: string;
}

interface HistoryBodyProps {
  agendaActive: boolean;
  canRead: boolean;
  visits: ReturnType<typeof useCustomerVisits>;
  branch: Branch;
  tab: HistoryTab;
  onTabChange(tab: HistoryTab): void;
}

/** Próximas/Pasadas of the branch, the past grouped by month; or why there is no history to show. */
export function HistoryBody({
  agendaActive,
  canRead,
  visits,
  branch,
  tab,
  onTabChange,
}: HistoryBodyProps) {
  const { t } = useTranslation(["customers", "common"]);
  const { history, upcoming, past } = visits;
  if (!agendaActive)
    return <p className="text-muted-foreground">{t("profile.history.moduleOff")}</p>;
  if (!canRead) return <p className="text-muted-foreground">{t("profile.history.noPermission")}</p>;
  if (history.isPending) return <LoadingState label={t("common:loading")} />;
  if (history.isError)
    return <QueryError error={history.error} onRetry={() => void history.refetch()} />;

  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t("profile.history.scope", { branch: branch.name })}
      </p>
      <Tabs value={tab} onValueChange={(value) => onTabChange(value as HistoryTab)}>
        <TabsList
          aria-label={t("profile.history.tabsLabel")}
          className="inline-flex w-max gap-1 rounded-xl border-0 bg-muted p-1"
        >
          {TABS.map((key) => (
            <TabsTrigger
              key={key}
              value={key}
              className="mb-0 h-auto rounded-lg border-0 px-3.5 py-1.5 data-[state=active]:bg-card data-[state=active]:shadow-sm"
            >
              {t(`profile.history.tabs.${key}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="upcoming" className="mt-3">
          {upcoming.length === 0 ? (
            <p className="py-6 text-muted-foreground">{t("profile.history.upcomingEmpty")}</p>
          ) : (
            <VisitTable visits={upcoming} timeZone={branch.time_zone} />
          )}
        </TabsContent>
        <TabsContent value="past" className="mt-3">
          {past.length === 0 ? (
            <p className="py-6 text-muted-foreground">{t("profile.history.pastEmpty")}</p>
          ) : (
            <div className="grid gap-6">
              {groupByMonth(past, branch.time_zone).map((group) => (
                <section
                  key={group.key}
                  aria-labelledby={`history-month-${group.key}`}
                  className="grid gap-2"
                >
                  <h3
                    id={`history-month-${group.key}`}
                    className="text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                  >
                    {group.label}
                  </h3>
                  <VisitTable visits={group.visits} timeZone={branch.time_zone} />
                </section>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
      {history.hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {t("loadMore")}
        </Button>
      ) : null}
    </>
  );
}

function VisitTable({
  visits,
  timeZone,
}: {
  visits: readonly CustomerAppointment[];
  timeZone: string;
}) {
  const { t } = useTranslation("customers");
  return (
    <div className="overflow-x-auto">
      {/* Folded columns fit a phone: no minimum width to scroll sideways. */}
      <Table className="min-w-0">
        <TableHeader>
          <TableRow className="border-b">
            <TableHead>{t("profile.history.columns.date")}</TableHead>
            <TableHead>{t("profile.history.columns.service")}</TableHead>
            <TableHead className="hidden sm:table-cell">
              {t("profile.history.columns.professional")}
            </TableHead>
            <TableHead>{t("profile.history.columns.status")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visits.map((visit) => (
            <TableRow key={visit.id}>
              <TableCell>{formatDateTime(visit.starts_at, timeZone)}</TableCell>
              <TableCell>
                {serviceNames(visit)}
                {/* At phone width the professional folds under the service. */}
                <span className="block text-muted-foreground sm:hidden">
                  {visit.professional.display_name}
                </span>
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                {visit.professional.display_name}
              </TableCell>
              <TableCell>
                <Badge className={STATUS_CLASS[visit.status]}>
                  {t(`profile.history.status.${visit.status}`)}
                </Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
