import { formatDayHeading, formatTime, formatZoneName, useTranslation } from "@ceiba/i18n";
import {
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  PortalContainerContext,
  toast,
} from "@ceiba/ui";
import { CalendarDays, Check } from "lucide-react";
import { useIsMutating } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { CREATE_CUSTOMER_KEY } from "../../../api/agenda-customers";
import type { AgendaAppointment, AgendaProfessional, AgendaResource } from "../../../api/agenda";
import type { Branch } from "../../../api/catalog";
import { dayInZone, type PlainDate } from "../../../lib/agenda-time";
import { BOOKED_TOAST_ID } from "../../../lib/new-appointment-defaults";
import { useNewAppointment } from "../../../lib/use-new-appointment";
import type { AgendaSlot } from "../../agenda-view/types";
import { useNarrowScreen } from "../../agenda-view/use-narrow-screen";
import { SummaryAside, SummaryBar, SummaryCard } from "./appointment-summary";
import { CustomerSection } from "./customer-section";
import { NoteField } from "./note-field";
import { ProfessionalSection } from "./professional-section";
import { ScheduleSection } from "./schedule-section";
import { ServicesSection } from "./services-section";

// The notice is dark and centered, over whatever the agenda shows.
const BOOKED_TOAST = {
  id: BOOKED_TOAST_ID,
  position: "bottom-center",
  icon: <Check aria-hidden="true" className="size-4" strokeWidth={2.5} />,
  style: {
    background: "var(--foreground)",
    color: "var(--background)",
    borderColor: "transparent",
  },
  actionButtonStyle: {
    background: "transparent",
    color: "color-mix(in srgb, var(--primary) 35%, var(--background))",
    fontWeight: 600,
  },
} as const;

interface NewAppointmentDialogProps {
  branch: Branch;
  /** Who can be booked at the branch. */
  professionals: readonly AgendaProfessional[];
  resources: readonly AgendaResource[];
  /** The agenda's day. */
  date: PlainDate;
  /** The agenda's gap that opened the modal, if any. */
  slot: AgendaSlot | null;
  professionalId: string | null;
  /** The customer whose file opened the modal, if any. */
  customerId: string | null;
  professionalName(id: string): string;
  serviceLabel(appointment: AgendaAppointment): string;
  onClose(): void;
  onBookAnother(): void;
}

/**
 * Books an appointment with everything in sight, in the order of the call: customer, services, professional, day and
 * hour. A phone gets the same sections at full screen.
 */
export function NewAppointmentDialog({
  branch,
  professionals,
  resources,
  date,
  slot,
  professionalId,
  customerId,
  professionalName,
  serviceLabel,
  onClose,
  onBookAnother,
}: NewAppointmentDialogProps) {
  const { t } = useTranslation("appointments");
  const narrow = useNarrowScreen();
  const [content, setContent] = useState<HTMLElement | null>(null);
  const booking = useNewAppointment({
    branch,
    professionals,
    date,
    startsAt: slot?.startsAt ?? null,
    professionalId,
    customerId,
  });
  const { timeZone, seed, customer, frozen } = booking;
  const creatingCustomer = useIsMutating({ mutationKey: CREATE_CUSTOMER_KEY }) > 0;
  // Leaving the agenda while the booking is in flight unmounts the page that «Agendar otra» would open the modal in.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit() {
    const booked = await booking.submit();
    if (!booked) return;
    const another = mounted.current
      ? { action: { label: t("agenda.booking.another"), onClick: onBookAnother } }
      : {};
    toast.success(
      t("agenda.booking.booked", {
        customer: customer?.name ?? t("agenda.customerFallback"),
        day: formatDayHeading(dayInZone(booked.startsAt, timeZone)).toLocaleLowerCase(),
        time: formatTime(booked.startsAt, timeZone),
        professional: professionalName(booked.professionalId),
      }),
      { ...BOOKED_TOAST, ...another },
    );
    onClose();
  }

  const origin = seed.wanted ? (
    <span className="flex flex-none items-center gap-1.5 rounded-[10px] bg-accent px-2.5 py-2 text-[0.8125rem] font-semibold text-accent-foreground md:h-[30px] md:rounded-full md:py-0">
      <CalendarDays aria-hidden="true" className="hidden size-3.5 md:block" />
      {seed.wanted.professionalId
        ? t("agenda.booking.fromAgendaWith", {
            professional: professionalName(seed.wanted.professionalId),
            time: formatTime(seed.wanted.startsAt, timeZone),
          })
        : t("agenda.booking.fromAgenda", { time: formatTime(seed.wanted.startsAt, timeZone) })}
    </span>
  ) : null;
  const summary = { booking, branch, resources, professionalName, serviceLabel };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !booking.isBooking && !creatingCustomer) onClose();
      }}
    >
      <DialogContent
        ref={setContent}
        aria-modal="true"
        closeLabel={t("agenda.booking.close")}
        closeClassName="top-2 left-1 right-auto grid size-11 place-items-center rounded-xl p-0 text-foreground [&_svg]:size-5 md:top-[23px] md:right-6 md:left-auto md:size-9 md:rounded-[10px] md:bg-sidebar md:[&_svg]:size-4"
        overlayClassName="bg-foreground/42 backdrop-blur-none"
        // A stray click must not lose a half-made booking: only Escape and the X close it.
        onInteractOutside={(event) => event.preventDefault()}
        className="inset-0 flex h-dvh max-h-none max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 text-sm leading-[1.2] sm:max-w-none md:inset-auto md:top-1/2 md:left-1/2 md:h-[min(836px,calc(100dvh-2rem))] md:w-[calc(100%-2rem)] md:max-w-[1040px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[18px] md:shadow-2xl"
      >
        <PortalContainerContext.Provider value={content}>
          <header className="flex min-h-[61px] flex-none items-center gap-3 border-b border-muted py-2 pr-2 pl-14 md:py-[18px] md:pr-[72px] md:pl-6">
            <div className="flex min-w-0 flex-1 flex-col md:gap-0.5">
              <DialogTitle className="text-lg leading-tight md:text-xl">
                {t("agenda.newAppointment")}
              </DialogTitle>
              <DialogDescription className="truncate text-xs md:text-[0.8125rem]">
                {t("agenda.booking.subtitle", {
                  branch: branch.name,
                  zone: formatZoneName(timeZone),
                })}
              </DialogDescription>
            </div>
            {narrow ? null : origin}
          </header>
          <div className="flex min-h-0 flex-1">
            <div
              inert={frozen}
              className={cn(
                "flex min-w-0 flex-1 flex-col gap-[22px] overflow-y-auto overscroll-contain px-4 pt-4 pb-6 transition-opacity md:px-6 md:pt-5 md:pb-7",
                frozen && "opacity-60",
              )}
            >
              {narrow ? origin : null}
              <CustomerSection
                branchId={branch.id}
                timeZone={timeZone}
                value={customer}
                loading={booking.customerLoading}
                onChange={booking.pickCustomer}
              />
              <ServicesSection
                services={booking.services}
                loading={booking.servicesLoading}
                failed={booking.servicesFailed}
                branchValuesUnknown={booking.branchValuesUnknown}
                retryingBranchValues={booking.retryingBranchValues}
                onRetryBranchValues={booking.retryBranchValues}
                onRetry={booking.retryServices}
                selected={booking.serviceIds}
                onToggle={booking.toggleService}
              />
              <ProfessionalSection
                professionals={professionals}
                services={booking.services}
                serviceIds={booking.serviceIds}
                value={booking.choice}
                onChange={booking.pickProfessional}
              />
              <ScheduleSection booking={booking} />
              <NoteField narrow={narrow} value={booking.notes} onChange={booking.setNotes} />
              {narrow ? <SummaryCard {...summary} /> : null}
            </div>
            {narrow ? null : <SummaryAside {...summary} onSubmit={() => void submit()} />}
          </div>
          {narrow ? <SummaryBar {...summary} onSubmit={() => void submit()} /> : null}
        </PortalContainerContext.Provider>
      </DialogContent>
    </Dialog>
  );
}
