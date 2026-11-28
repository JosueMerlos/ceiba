import { formatDate, formatDateTime, useTranslation } from "@ceiba/i18n";
import {
  Badge,
  Button,
  buttonVariants,
  LoadingState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
  toast,
} from "@ceiba/ui";
import { ChevronLeft, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ForbiddenPage, NotFoundPage } from "../errors/status-pages";
import { useMe } from "../me/me-provider";
import { useCan } from "../permissions/can";
import { initials } from "../shell/initials";
import { QueryError } from "../ui/query-error";
import {
  flattenPages,
  useCustomerHistory,
  useCustomerQuery,
  useCustomerStats,
  useUpdateCustomer,
  type Customer,
  type CustomerAppointment,
  type CustomerAppointmentStats,
} from "./api";
import { ContextBranchGate } from "../context/context-branch-gate";
import { CustomerDialog } from "./customer-dialog";
import { formatMonth, formatPhone, localDate } from "./lib";

type Status = CustomerAppointment["status"];
type HistoryTab = "upcoming" | "past";

// Same visual families as the agenda's appointment cards (the --appointment-* tokens).
const STATUS_CLASS: Record<Status, string> = {
  scheduled: "bg-[var(--appointment-pending-bg)] text-[var(--appointment-pending-fg)]",
  confirmed: "bg-[var(--appointment-confirmed-bg)] text-[var(--appointment-confirmed-fg)]",
  checked_in: "bg-[var(--appointment-arrived-bg)] text-[var(--appointment-arrived-fg)]",
  completed: "bg-[var(--appointment-done-bg)] text-[var(--appointment-done-fg)]",
  cancelled: "bg-[var(--appointment-done-bg)] text-[var(--appointment-done-fg)]",
  rescheduled: "bg-[var(--appointment-done-bg)] text-[var(--appointment-done-fg)]",
  no_show: "bg-[var(--appointment-missed-bg)] text-[var(--appointment-missed-fg)]",
};
/** Only these are still ahead; everything else is history, whatever its date. */
const UPCOMING: readonly Status[] = ["scheduled", "confirmed"];
const TABS: readonly HistoryTab[] = ["upcoming", "past"];

const byStart = (a: CustomerAppointment, b: CustomerAppointment) =>
  Date.parse(a.starts_at) - Date.parse(b.starts_at);

/** Splits the history into what is still ahead (soonest first) and everything else (newest first). */
function splitVisits(visits: readonly CustomerAppointment[], now: number) {
  const upcoming: CustomerAppointment[] = [];
  const past: CustomerAppointment[] = [];
  for (const visit of visits) {
    if (UPCOMING.includes(visit.status) && Date.parse(visit.starts_at) > now) upcoming.push(visit);
    else past.push(visit);
  }
  return { upcoming: upcoming.sort(byStart), past: past.sort((a, b) => byStart(b, a)) };
}

interface MonthGroup {
  key: string;
  label: string;
  visits: CustomerAppointment[];
}

/** The newest first list cut into months; the caller passes it already sorted, so the groups inherit the order. */
function groupByMonth(visits: readonly CustomerAppointment[], timeZone: string): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const visit of visits) {
    const key = localDate(visit.starts_at, timeZone).slice(0, 7);
    const last = groups.at(-1);
    if (last?.key === key) last.visits.push(visit);
    else groups.push({ key, label: formatMonth(visit.starts_at, timeZone), visits: [visit] });
  }
  return groups;
}

/** /customers/:customerId: who the customer is, their figures and history at the working branch, and their notes. */
export function CustomerPage() {
  const { t } = useTranslation("customers");
  const can = useCan();
  if (!can("platform.customer.read")) return <ForbiddenPage />;

  return (
    <ContextBranchGate what={t("profile.branchScope")}>
      {(branch) => <CustomerProfile branch={branch} />}
    </ContextBranchGate>
  );
}

interface WorkingBranch {
  id: string;
  name: string;
  time_zone: string;
}

function CustomerProfile({ branch }: { branch: WorkingBranch }) {
  const { t } = useTranslation(["customers", "common"]);
  const { customerId = "" } = useParams();
  const customer = useCustomerQuery(branch.id, customerId);

  if (customer.isPending) return <LoadingState label={t("common:loading")} />;
  if (customer.isError) return <NotFoundPage />;
  return <Profile customer={customer.data.data} branch={branch} />;
}

function Profile({ customer, branch }: { customer: Customer; branch: WorkingBranch }) {
  const { t } = useTranslation("customers");
  const can = useCan();
  const me = useMe();
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<HistoryTab | null>(null);
  const update = useUpdateCustomer(branch.id);

  const archived = customer.archived_at !== null;
  const canEdit = !archived && can("platform.customer.update");
  const agendaActive = me.modules.some((module) => module.key === "appointments");
  const canReadHistory = agendaActive && can("appointments.appointment.read");
  const canBook = agendaActive && can("appointments.appointment.create");
  const history = useCustomerHistory(branch.id, customer.id, canReadHistory);
  const stats = useCustomerStats(branch.id, customer.id, canReadHistory);
  const visits = flattenPages(history.data);
  const { upcoming, past } = splitVisits(visits, new Date().getTime());
  const next = upcoming[0];
  // Nothing ahead: the profile opens on the history instead of an empty tab.
  const activeTab: HistoryTab = tab ?? (upcoming.length > 0 ? "upcoming" : "past");

  async function save(body: Parameters<typeof update.mutateAsync>[0]["body"]) {
    await update.mutateAsync({ id: customer.id, body });
    toast.success(t("updated"));
    setEditing(false);
  }

  return (
    <div className="grid gap-6">
      <Link
        to="/customers"
        className="flex w-max items-center gap-1 text-sm font-semibold text-primary hover:underline"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        {t("profile.back")}
      </Link>

      <header className="flex flex-wrap items-center gap-4">
        <span
          aria-hidden="true"
          className="grid size-14 shrink-0 place-items-center rounded-full bg-accent font-display text-xl font-bold text-accent-foreground"
        >
          {initials(customer.full_name)}
        </span>
        <div className="mr-auto grid gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl font-semibold tracking-tight">
              {customer.full_name}
            </h1>
            {archived ? <Badge variant="muted">{t("profile.archivedBadge")}</Badge> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full border px-2.5 py-1">
              {formatPhone(customer.phone_e164)}
            </span>
            <span className="rounded-full border px-2.5 py-1">
              {customer.email ?? t("profile.contact.noEmail")}
            </span>
            <span className="text-muted-foreground">
              {t("profile.since", { month: formatMonth(customer.created_at, branch.time_zone) })}
            </span>
          </div>
        </div>
        {canEdit ? (
          <Button type="button" variant="outline" onClick={() => setEditing(true)}>
            {t("profile.edit")}
          </Button>
        ) : null}
        {!archived && canBook ? (
          <Link to="/agenda" className={buttonVariants()}>
            <Plus aria-hidden="true" />
            {t("profile.newAppointment")}
          </Link>
        ) : null}
      </header>

      {canReadHistory && stats.data ? (
        <StatsStrip stats={stats.data.data} timeZone={branch.time_zone} />
      ) : null}

      <div className="flex flex-wrap items-start gap-6">
        <div className="grid min-w-0 flex-[2_1_26rem] gap-6">
          {next ? (
            <NextVisit visit={next} timeZone={branch.time_zone} canReschedule={canBook} />
          ) : null}
          <section aria-labelledby="customer-history" className="grid gap-3">
            <h2 id="customer-history" className="font-display text-lg font-semibold">
              {t("profile.history.title")}
            </h2>
            <HistoryBody
              agendaActive={agendaActive}
              canRead={canReadHistory}
              history={history}
              upcoming={upcoming}
              past={past}
              branch={branch}
              tab={activeTab}
              onTabChange={setTab}
            />
          </section>
        </div>

        <div className="grid min-w-0 flex-[1_1_16rem] gap-4">
          <SideCard id="customer-notes" title={t("profile.notes.title")}>
            <p className="leading-relaxed whitespace-pre-line text-muted-foreground">
              {customer.notes ?? t("profile.notes.empty")}
            </p>
          </SideCard>
          <SideCard id="customer-reminders" title={t("profile.reminders.title")}>
            <div className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="mt-1.5 size-2 shrink-0 rounded-full border-[1.5px] border-muted-foreground"
              />
              <span className="grid gap-0.5">
                <span className="font-semibold">{t("profile.reminders.none")}</span>
                <span className="text-xs text-muted-foreground">
                  {t("profile.reminders.noneDetail")}
                </span>
              </span>
            </div>
          </SideCard>
        </div>
      </div>

      <CustomerDialog
        open={editing}
        onOpenChange={setEditing}
        title={t("profile.edit")}
        customer={customer}
        pending={update.isPending}
        onSubmit={save}
      />
    </div>
  );
}

/** The four figures of the branch: total, attended of those with an outcome, missed, and the last attended one. */
function StatsStrip({ stats, timeZone }: { stats: CustomerAppointmentStats; timeZone: string }) {
  const { t } = useTranslation("customers");
  const seen = stats.attended + stats.no_show;
  return (
    <section
      aria-labelledby="customer-stats"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-4"
    >
      <h2 id="customer-stats" className="sr-only">
        {t("profile.stats.title")}
      </h2>
      <Stat label={t("profile.stats.total")} value={String(stats.total)} />
      <Stat
        label={t("profile.stats.attended")}
        value={t("profile.stats.attendedValue", { attended: stats.attended, seen })}
      />
      <Stat label={t("profile.stats.noShow")} value={String(stats.no_show)} />
      <Stat
        label={t("profile.stats.lastVisit")}
        value={
          stats.last_visit_at ? formatDate(stats.last_visit_at, timeZone) : t("profile.stats.none")
        }
      />
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5 bg-card px-4 py-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-display text-lg font-semibold">{value}</span>
    </div>
  );
}

const serviceNames = (visit: CustomerAppointment) =>
  visit.services.map((service) => service.name).join(", ");

function NextVisit({
  visit,
  timeZone,
  canReschedule,
}: {
  visit: CustomerAppointment;
  timeZone: string;
  canReschedule: boolean;
}) {
  const { t } = useTranslation("customers");
  return (
    <section
      aria-labelledby="customer-next"
      className="flex flex-wrap items-center gap-3.5 rounded-2xl bg-accent p-4 text-accent-foreground"
    >
      <span className="grid min-w-48 flex-1 gap-0.5">
        <h2 id="customer-next" className="text-sm font-semibold text-primary">
          {t("profile.next.title")}
        </h2>
        <span className="text-base font-bold">{formatDateTime(visit.starts_at, timeZone)}</span>
        <span className="text-sm">
          {t("profile.next.detail", {
            services: serviceNames(visit),
            professional: visit.professional.display_name,
          })}
        </span>
      </span>
      {canReschedule ? (
        <Link
          to={`/agenda?date=${localDate(visit.starts_at, timeZone)}`}
          className={buttonVariants({ variant: "outline" })}
        >
          {t("profile.reschedule")}
        </Link>
      ) : null}
    </section>
  );
}

interface HistoryBodyProps {
  agendaActive: boolean;
  canRead: boolean;
  history: ReturnType<typeof useCustomerHistory>;
  upcoming: readonly CustomerAppointment[];
  past: readonly CustomerAppointment[];
  branch: WorkingBranch;
  tab: HistoryTab;
  onTabChange(tab: HistoryTab): void;
}

function HistoryBody({
  agendaActive,
  canRead,
  history,
  upcoming,
  past,
  branch,
  tab,
  onTabChange,
}: HistoryBodyProps) {
  const { t } = useTranslation(["customers", "common"]);
  if (!agendaActive)
    return <p className="text-muted-foreground">{t("profile.history.moduleOff")}</p>;
  if (!canRead) return <p className="text-muted-foreground">{t("profile.history.noPermission")}</p>;
  if (history.isPending) return <LoadingState label={t("common:loading")} />;
  if (history.isError)
    return <QueryError error={history.error} onRetry={() => void history.refetch()} />;

  const groups = groupByMonth(past, branch.time_zone);
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t("profile.history.scope", { branch: branch.name })}
      </p>
      <div
        role="tablist"
        aria-label={t("profile.history.tabsLabel")}
        className="inline-flex w-max gap-1 rounded-xl bg-muted p-1"
      >
        {TABS.map((key) => (
          <button
            key={key}
            id={`history-tab-${key}`}
            type="button"
            role="tab"
            aria-selected={tab === key}
            aria-controls={`history-panel-${key}`}
            onClick={() => onTabChange(key)}
            className={cn(
              "rounded-lg px-3.5 py-1.5 text-sm font-semibold",
              tab === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {t(`profile.history.tabs.${key}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`history-panel-${tab}`} aria-labelledby={`history-tab-${tab}`}>
        {tab === "upcoming" ? (
          upcoming.length === 0 ? (
            <p className="py-6 text-muted-foreground">{t("profile.history.upcomingEmpty")}</p>
          ) : (
            <VisitTable visits={upcoming} timeZone={branch.time_zone} />
          )
        ) : past.length === 0 ? (
          <p className="py-6 text-muted-foreground">{t("profile.history.pastEmpty")}</p>
        ) : (
          <div className="grid gap-6">
            {groups.map((group) => (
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
      </div>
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
                <Badge className={cn(STATUS_CLASS[visit.status])}>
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

function SideCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-2.5 rounded-2xl border p-4">
      <h2 id={id} className="text-[0.9375rem] font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
