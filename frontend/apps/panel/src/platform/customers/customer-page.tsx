import { dateBlock, formatDate, formatSinceMonth, formatTime, useTranslation } from "@ceiba/i18n";
import { Badge, Button, buttonVariants, LoadingState, toast, initials } from "@ceiba/ui";
import { ChevronLeft, Pencil, Phone, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ContextBranchGate } from "../context/context-branch-gate";
import { ForbiddenPage, NotFoundPage } from "../errors/status-pages";
import { useMe } from "../me/me-provider";
import { useCan } from "../permissions/can";
import { useSupportMode } from "../support-mode";
import { ContactValue } from "./contact-value";
import {
  useCustomerConsents,
  useCustomerQuery,
  useCustomerStats,
  useUpdateCustomer,
  type Customer,
  type CustomerAppointment,
} from "./api";
import { CompleteProfile } from "./complete-profile";
import { CustomerDialog } from "./customer-dialog";
import { CustomerHistory } from "./customer-history";
import {
  CustomerReminders,
  currentConsents,
  grantButtonId,
  REMINDER_CHANNELS,
} from "./customer-reminders";
import { StatsStrip } from "./customer-stats";
import { daysFromToday, formatPhone, localDate, serviceNames } from "./lib";
import { useCustomerVisits } from "./use-customer-visits";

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
  const { t } = useTranslation(["customers", "common"]);
  const can = useCan();
  const me = useMe();
  const support = useSupportMode();
  const [editing, setEditing] = useState(false);
  const update = useUpdateCustomer(branch.id);

  const archived = customer.archived_at !== null;
  const canEdit = !archived && can("platform.customer.update");
  const agendaActive = me.modules.some((module) => module.key === "appointments");
  const canReadHistory = agendaActive && can("appointments.appointment.read");
  const canBook = !archived && agendaActive && can("appointments.appointment.create");
  // Rescheduling and cancelling are changes to an appointment the agenda already gates on update, not on create.
  const canChangeVisits = agendaActive && can("appointments.appointment.update");
  const stats = useCustomerStats(branch.id, customer.id, canReadHistory);
  const visits = useCustomerVisits(branch.id, customer.id, canReadHistory, stats.data?.data);
  const consents = useCustomerConsents(branch.id, customer.id);
  const current = currentConsents(consents.data?.data);
  const timeZone = branch.time_zone;
  const createdToday = daysFromToday(customer.created_at, new Date(), timeZone) === 0;
  // With the history readable, "new" is having no appointments at all; without it, being created today.
  const noVisitsYet = canReadHistory ? stats.data?.data.total === 0 : createdToday;
  const edit = () => setEditing(true);
  const acceptedChannels = REMINDER_CHANNELS.filter((channel) => current.has(channel));

  async function save(body: Parameters<typeof update.mutateAsync>[0]["body"]) {
    await update.mutateAsync({ id: customer.id, body });
    toast.success(t("updated"));
    setEditing(false);
  }

  return (
    <div className="flex flex-col gap-[18px] text-sm">
      <Link
        to="/customers"
        className="flex w-max items-center gap-1 text-[0.8125rem] font-semibold text-primary hover:underline"
      >
        <ChevronLeft aria-hidden="true" className="size-3.5" />
        {t("profile.back")}
      </Link>

      <header className="flex flex-wrap items-center gap-4">
        <span
          aria-hidden="true"
          className="grid size-[52px] shrink-0 place-items-center rounded-full bg-accent font-display text-[1.1875rem] font-bold text-accent-foreground"
        >
          {initials(customer.full_name)}
        </span>
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[1.625rem] font-semibold tracking-[-0.01em]">
              {customer.full_name}
            </h1>
            {createdToday && !archived ? (
              <Badge variant="override" className="px-2 py-[3px] font-bold">
                {t("profile.newBadge")}
              </Badge>
            ) : null}
            {archived ? <Badge variant="muted">{t("profile.archivedBadge")}</Badge> : null}
          </div>
          <div className="flex flex-wrap gap-1.5 text-[0.8125rem]">
            {support ? (
              // A masked number is not a number: nothing to call.
              <span className={CHIP}>
                <Phone aria-hidden="true" className="size-[13px]" />
                <ContactValue
                  customerId={customer.id}
                  field="phone_e164"
                  value={customer.phone_e164}
                />
              </span>
            ) : (
              <a
                href={`tel:${customer.phone_e164}`}
                className={`${CHIP} text-foreground hover:bg-muted`}
              >
                <Phone aria-hidden="true" className="size-[13px]" />
                {formatPhone(customer.phone_e164)}
              </a>
            )}
            {customer.email ? (
              <span className={CHIP}>
                <ContactValue customerId={customer.id} field="email" value={customer.email} />
              </span>
            ) : canEdit ? (
              <button
                type="button"
                onClick={edit}
                className="flex h-[26px] items-center gap-1 rounded-full border border-dashed border-border bg-card px-2.5 text-muted-foreground hover:text-foreground"
              >
                <Plus aria-hidden="true" className="size-3" />
                {t("profile.contact.addEmail")}
              </button>
            ) : null}
            {acceptedChannels.length > 0 ? (
              <span className={`${CHIP} bg-accent text-accent-foreground`}>
                <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-primary" />
                {t(
                  `profile.reminders.chipAccepted.${acceptedChannels.length === 2 ? "both" : acceptedChannels[0]!}`,
                )}
              </span>
            ) : (
              <span className={`${CHIP} text-muted-foreground`}>
                <HollowDot className="size-[7px]" />
                {t("profile.reminders.chip")}
              </span>
            )}
            <span className="flex h-[26px] items-center px-2.5 text-muted-foreground">
              {createdToday
                ? t("profile.createdToday", { time: formatTime(customer.created_at, timeZone) })
                : t("profile.since", { month: formatSinceMonth(customer.created_at, timeZone) })}
            </span>
          </div>
        </div>
        {canEdit ? (
          <Button type="button" variant="outline" className="font-semibold" onClick={edit}>
            {t("profile.edit")}
          </Button>
        ) : null}
        {canBook ? (
          <Link
            to={`/agenda?customer=${customer.id}`}
            className={buttonVariants({ className: "font-semibold" })}
          >
            <Plus aria-hidden="true" />
            {t("profile.newAppointment")}
          </Link>
        ) : null}
      </header>

      {canReadHistory ? <StatsStrip stats={stats} timeZone={timeZone} /> : null}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-3.5">
          {visits.next ? (
            <NextVisit visit={visits.next} timeZone={timeZone} canChange={canChangeVisits} />
          ) : null}
          <CustomerHistory
            customerId={customer.id}
            agendaActive={agendaActive}
            canRead={canReadHistory}
            stats={stats}
            visits={visits}
            timeZone={timeZone}
            branchName={branch.name}
            canBook={canBook}
          />
          {canEdit && noVisitsYet && consents.isSuccess ? (
            <CompleteProfile
              hasConsent={current.size > 0}
              hasEmail={customer.email !== null}
              onConsent={() => document.getElementById(grantButtonId("whatsapp"))?.focus()}
              onEmail={edit}
            />
          ) : null}
        </div>

        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-3">
          <SideCard
            id="customer-notes"
            title={t("profile.notes.title")}
            action={
              canEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={t("profile.notes.edit")}
                  className="size-7 rounded-lg p-0 text-muted-foreground"
                  onClick={edit}
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                </Button>
              ) : null
            }
          >
            <p className="leading-normal whitespace-pre-line text-muted-foreground">
              {support ? t("support.notesHidden") : (customer.notes ?? t("profile.notes.empty"))}
            </p>
          </SideCard>
          <SideCard id="customer-reminders" title={t("profile.reminders.title")}>
            {consents.isPending ? (
              <p className="text-muted-foreground">{t("common:loading")}</p>
            ) : consents.isError ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex-1 text-muted-foreground">{t("profile.reminders.loadFailed")}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => consents.refetch()}
                >
                  {t("profile.reminders.retry")}
                </Button>
              </div>
            ) : (
              <CustomerReminders
                branchId={branch.id}
                customer={customer}
                current={current}
                canEdit={canEdit}
                timeZone={timeZone}
              />
            )}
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

const CHIP = "flex h-[26px] items-center gap-1.5 rounded-full bg-sidebar px-2.5";

function HollowDot({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 rounded-full border-[1.5px] border-muted-foreground/60 ${className}`}
    />
  );
}

/** The soonest visit ahead, with its date block; «Reprogramar» and «Cancelar» take the agenda to that day. */
function NextVisit({
  visit,
  timeZone,
  canChange,
}: {
  visit: CustomerAppointment;
  timeZone: string;
  canChange: boolean;
}) {
  const { t } = useTranslation("customers");
  const block = dateBlock(visit.starts_at, timeZone);
  const days = daysFromToday(visit.starts_at, new Date(), timeZone);
  const agenda = `/agenda?date=${localDate(visit.starts_at, timeZone)}`;
  return (
    <section
      aria-label={t("profile.next.title")}
      className="flex flex-wrap items-center gap-3 rounded-xl bg-accent px-3.5 py-3"
    >
      <span className="flex w-11 flex-none flex-col items-center text-accent-foreground">
        <span className="text-[0.6875rem] font-bold uppercase">{block.month}</span>
        <span className="font-display text-xl leading-none font-bold">{block.day}</span>
      </span>
      <span className="flex min-w-[200px] flex-1 flex-col gap-px text-accent-foreground">
        <span className="text-xs font-semibold text-primary">
          {days === 0
            ? t("profile.next.when.today")
            : days === 1
              ? t("profile.next.when.tomorrow")
              : t("profile.next.when.later", { date: formatDate(visit.starts_at, timeZone) })}
        </span>
        <span className="font-bold">
          {t("profile.next.detail", {
            time: formatTime(visit.starts_at, timeZone),
            services: serviceNames(visit),
            professional: visit.professional.display_name,
          })}
        </span>
      </span>
      {canChange ? (
        <>
          <Link
            to={agenda}
            className="inline-flex h-[34px] items-center rounded-[9px] border border-primary/35 bg-card px-3 font-semibold text-accent-foreground hover:bg-primary/10"
          >
            {t("profile.reschedule")}
          </Link>
          <Link
            to={agenda}
            className="inline-flex h-[34px] items-center rounded-[9px] px-2.5 font-semibold text-destructive hover:bg-destructive/10"
          >
            {t("profile.cancel")}
          </Link>
        </>
      ) : null}
    </section>
  );
}

function SideCard({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 rounded-[14px] border px-4 py-3.5">
      <div className="flex min-h-7 items-center">
        <h2 id={id} className="flex-1 text-sm font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
