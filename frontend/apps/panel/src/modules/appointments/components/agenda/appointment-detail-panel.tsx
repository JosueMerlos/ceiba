import { formatDateTime, formatTime, useTranslation } from "@ceiba/i18n";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
  toast,
} from "@ceiba/ui";
import { ChevronDown, Ellipsis } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { AgendaAppointment, AgendaProfessional } from "../../api/agenda";
import { useStatusAction } from "../../api/agenda-mutations";
import { useAppointmentDetail, useRescheduleChain } from "../../api/appointment-detail";
import type { Branch } from "../../api/catalog";
import { appointmentActions, type StatusAction } from "../../lib/agenda-actions";
import { useAgendaPermissions } from "../../lib/agenda-permissions";
import { STATUS_TONE, type StatusTone } from "../../lib/agenda-status";
import { AgendaSidePanel } from "./agenda-side-panel";
import { AppointmentCustomerPhone, CustomerFileLink } from "./appointment-customer";
import { CancelForm } from "./cancel-form";
import { NotesForm } from "./notes-form";
import { RescheduleForm } from "./reschedule-form";

type Mode = "view" | "cancel" | "reschedule";

const TONE_BADGE: Record<StatusTone, string> = {
  pending: "bg-[var(--appointment-pending-bg)] text-[var(--appointment-pending-fg)]",
  confirmed: "bg-accent text-accent-foreground",
  arrived: "bg-[var(--appointment-arrived-bg)] text-[var(--appointment-arrived-fg)]",
  done: "bg-[var(--appointment-done-bg)] text-[var(--appointment-done-fg)]",
  missed: "bg-[var(--appointment-missed-bg)] text-[var(--appointment-missed-fg)]",
};

interface AppointmentDetailPanelProps {
  id: string;
  branch: Branch;
  appointment: AgendaAppointment;
  professionals: readonly AgendaProfessional[];
  professionalName(id: string): string;
  serviceLabel(appointment: AgendaAppointment): string;
  onClose(): void;
}

/** The appointment's notes, folded under a one-line preview: they belong to the appointment, not to the card's facts. */
function NotesSection({
  branchId,
  appointmentId,
  notes,
  lockVersion,
}: {
  branchId: string;
  appointmentId: string;
  notes: string;
  lockVersion: number;
}) {
  const { t } = useTranslation("appointments");
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <div className="grid gap-2 border-t pt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => setOpen((current) => !current)}
        className="-mx-1 flex items-center gap-2 rounded-md px-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-[0.8125rem] font-semibold">{t("agenda.detail.notesSection")}</span>
          {open ? null : (
            <span className="truncate text-xs text-muted-foreground">
              {notes || t("agenda.detail.addNote")}
            </span>
          )}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <div id={regionId}>
          <NotesForm
            branchId={branchId}
            appointmentId={appointmentId}
            notes={notes}
            lockVersion={lockVersion}
          />
        </div>
      ) : null}
    </div>
  );
}

export function AppointmentDetailPanel({
  id,
  branch,
  appointment,
  professionals,
  professionalName,
  serviceLabel,
  onClose,
}: AppointmentDetailPanelProps) {
  const { t } = useTranslation("appointments");
  const { appointment: permissions, readsCustomers } = useAgendaPermissions();
  const timeZone = branch.time_zone;
  const [mode, setMode] = useState<Mode>("view");
  const canEdit = permissions.manage || permissions.own;
  const actions = appointmentActions(appointment, permissions, new Date());
  const statusAction = useStatusAction(branch.id);
  const detail = useAppointmentDetail(branch.id, appointment.id, canEdit);
  const chain = useRescheduleChain(branch.id, appointment.rescheduled_from_id ?? null, canEdit);
  const backToView = () => setMode("view");
  // Choosing to cancel or reschedule removes the button that had the focus: it moves to the form's first field.
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode === "view") return;
    formRef.current
      ?.querySelector<HTMLElement>(
        "button, input, textarea, select, [tabindex]:not([tabindex='-1'])",
      )
      ?.focus();
  }, [mode]);
  const [primary, ...others] = actions.status;
  const runStatus = (action: StatusAction) =>
    statusAction.mutate(
      { id: appointment.id, action },
      { onSuccess: () => toast.success(t("agenda.detail.updated")) },
    );

  return (
    <AgendaSidePanel
      id={id}
      onClose={onClose}
      title={appointment.customer_name ?? t("agenda.customerFallback")}
      eyebrow={
        <span
          data-slot="status-badge"
          className={cn(
            "rounded-full px-2 py-0.5 text-xs font-semibold",
            TONE_BADGE[STATUS_TONE[appointment.status]],
          )}
        >
          {t(`agenda.status.${appointment.status}`)}
        </span>
      }
      closeLabel={t("agenda.detail.close")}
    >
      <dl className="grid grid-cols-[5.75rem_1fr] gap-y-2 text-[0.8125rem]">
        <dt className="text-muted-foreground">{t("agenda.detail.service")}</dt>
        <dd className="font-semibold">{serviceLabel(appointment)}</dd>
        <dt className="text-muted-foreground">{t("agenda.detail.when")}</dt>
        <dd>
          {t("agenda.timeRange", {
            start: formatTime(appointment.starts_at, timeZone),
            end: formatTime(appointment.ends_at, timeZone),
          })}
        </dd>
        <dt className="text-muted-foreground">{t("agenda.detail.professional")}</dt>
        <dd>{professionalName(appointment.professional_id)}</dd>
        {readsCustomers ? (
          <AppointmentCustomerPhone branchId={branch.id} customerId={appointment.customer_id} />
        ) : null}
      </dl>

      {chain.data?.map((origin) => (
        <p key={origin.id} className="text-[0.8125rem] text-muted-foreground">
          {t("agenda.detail.movedFrom", { date: formatDateTime(origin.starts_at, timeZone) })}
        </p>
      ))}

      {mode === "view" && (primary || actions.canReschedule || actions.canCancel) ? (
        <div className="flex gap-2">
          {primary ? (
            <Button
              type="button"
              className="h-9 flex-1 rounded-[0.625rem]"
              loading={statusAction.isPending && statusAction.variables?.action === primary}
              onClick={() => runStatus(primary)}
            >
              {t(`agenda.actions.${primary}`)}
            </Button>
          ) : null}
          {actions.canReschedule ? (
            <Button
              type="button"
              variant="outline"
              className="h-9 flex-1 rounded-[0.625rem]"
              onClick={() => setMode("reschedule")}
            >
              {t("agenda.actions.reschedule")}
            </Button>
          ) : null}
          {others.length > 0 || actions.canCancel ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9 shrink-0 rounded-[0.625rem]"
                  aria-label={t("agenda.detail.moreActions")}
                >
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {others.map((action) => (
                  <DropdownMenuItem key={action} onSelect={() => runStatus(action)}>
                    {t(`agenda.actions.${action}`)}
                  </DropdownMenuItem>
                ))}
                {others.length > 0 && actions.canCancel ? <DropdownMenuSeparator /> : null}
                {actions.canCancel ? (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => setMode("cancel")}
                  >
                    {t("agenda.actions.cancel")}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : null}

      <div ref={formRef} className="contents">
        {mode === "cancel" ? (
          <CancelForm
            branchId={branch.id}
            appointmentId={appointment.id}
            onBack={backToView}
            onDone={onClose}
          />
        ) : null}
        {mode === "reschedule" ? (
          <RescheduleForm
            branch={branch}
            appointment={appointment}
            professionals={professionals}
            onBack={backToView}
            onDone={onClose}
          />
        ) : null}
      </div>

      {readsCustomers ? <CustomerFileLink customerId={appointment.customer_id} /> : null}

      {detail.data ? (
        <NotesSection
          branchId={branch.id}
          appointmentId={appointment.id}
          notes={detail.data.data.notes ?? ""}
          lockVersion={detail.data.data.lock_version}
        />
      ) : null}
    </AgendaSidePanel>
  );
}
