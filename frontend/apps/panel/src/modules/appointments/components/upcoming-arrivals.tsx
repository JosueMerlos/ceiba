import { formatTime, useTranslation } from "@ceiba/i18n";
import { Button, buttonVariants } from "@ceiba/ui";
import { useCustomerQuery } from "../../../platform/customers/api";
import { useSupportMode } from "../../../platform/support-mode";
import { useCan } from "../../../platform/permissions/can";
import { useNow } from "../lib/use-now";
import type { AgendaAppointment } from "../api/agenda";
import { useStatusAction } from "../api/agenda-mutations";
import { appointmentActions } from "../lib/agenda-actions";
import { useAgendaPermissions } from "../lib/agenda-permissions";
import { AgendaSidePanel } from "./agenda/agenda-side-panel";

/** «Llegó»: marks that someone is here, confirmed or not, so the row leaves the list. */
function ArrivedButton({
  branchId,
  appointment,
}: {
  branchId: string;
  appointment: AgendaAppointment;
}) {
  const { t } = useTranslation("appointments");
  const { appointment: permissions } = useAgendaPermissions();
  const statusAction = useStatusAction(branchId);
  const { status } = appointmentActions(appointment, permissions, new Date());
  if (!status.includes("check_in")) return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={ROW_ACTION}
      loading={statusAction.isPending}
      onClick={() => statusAction.mutate({ id: appointment.id, action: "check_in" })}
    >
      {t("agenda.upcoming.arrived")}
    </Button>
  );
}

const ROW_ACTION = "h-[1.875rem] shrink-0 rounded-lg px-2.5 text-xs";

/**
 * Someone running late: the quickest thing to do is write to them, so the row offers their WhatsApp chat next to
 * «Llegó» (they may still walk in). The chat needs their phone, which only whoever may read customers gets; anyone else,
 * or a customer no longer active, only sees «Llegó».
 */
function LateAction({
  branchId,
  appointment,
}: {
  branchId: string;
  appointment: AgendaAppointment;
}) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <WhatsAppLink branchId={branchId} customerId={appointment.customer_id} />
      <ArrivedButton branchId={branchId} appointment={appointment} />
    </span>
  );
}

function WhatsAppLink({ branchId, customerId }: { branchId: string; customerId: string }) {
  const { t } = useTranslation("appointments");
  const can = useCan();
  // In support the phone is masked: a WhatsApp link from it would be a wrong number.
  const support = useSupportMode();
  const canRead = can("platform.customer.read") && !support;
  const customer = useCustomerQuery(branchId, customerId, {
    enabled: canRead,
    throwOnError: false,
  });
  if (!canRead || !customer.isSuccess || customer.data.data.archived_at) return null;

  const { full_name: name, phone_e164: phone } = customer.data.data;
  return (
    <a
      href={`https://wa.me/${phone.replace(/\D/g, "")}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("agenda.upcoming.whatsappLabel", { name })}
      className={buttonVariants({ variant: "outline", size: "sm", className: ROW_ACTION })}
    >
      {t("agenda.upcoming.whatsapp")}
    </a>
  );
}

interface UpcomingArrivalsProps {
  id: string;
  branchId: string;
  arrivals: readonly AgendaAppointment[];
  timeZone: string;
  professionalName(id: string): string;
  serviceLabel(appointment: AgendaAppointment): string;
  onClose(): void;
}

/** Who is expected in the next hour or is running late: one compact row each, over the agenda. */
export function UpcomingArrivals({
  id,
  branchId,
  arrivals,
  timeZone,
  professionalName,
  serviceLabel,
  onClose,
}: UpcomingArrivalsProps) {
  const { t } = useTranslation("appointments");
  const now = useNow().getTime();
  return (
    <AgendaSidePanel
      id={id}
      onClose={onClose}
      title={t("agenda.upcoming.title")}
      closeLabel={t("agenda.upcoming.close")}
    >
      <p className="-mt-1 text-[0.8125rem] text-muted-foreground">{t("agenda.upcoming.hint")}</p>
      {arrivals.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t("agenda.upcoming.none")}</p>
      ) : (
        <ul className="grid">
          {arrivals.map((arrival) => (
            <li key={arrival.id} className="flex items-center gap-2.5 border-t py-2.5">
              <strong className="shrink-0 font-display text-base font-bold tabular-nums">
                {formatTime(arrival.starts_at, timeZone)}
              </strong>
              <span className="grid min-w-0 flex-1 gap-px">
                <span className="truncate font-semibold">
                  {arrival.customer_name ?? t("agenda.customerFallback")}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {t("agenda.upcoming.withProfessional", {
                    service: serviceLabel(arrival),
                    professional: professionalName(arrival.professional_id),
                  })}
                </span>
              </span>
              {new Date(arrival.starts_at).getTime() <= now ? (
                <LateAction branchId={branchId} appointment={arrival} />
              ) : (
                <ArrivedButton branchId={branchId} appointment={arrival} />
              )}
            </li>
          ))}
        </ul>
      )}
    </AgendaSidePanel>
  );
}
