import { useTranslation } from "@ceiba/i18n";
import type { ManagedAppointment } from "../api/manage-api";
import { BookingColumn } from "../booking/booking-column";
import { CalendarXIcon } from "../booking/icons";
import { ui } from "../booking/ui";
import { useWideScreen } from "../booking/use-wide-screen";
import { WideBesideCard } from "../booking/wide-layout";
import { BookingLink } from "./booking-link";
import type { ManageContext } from "./manage-app";
import { ManageCard } from "./manage-card";
import { appointmentSentence } from "./manage-format";
import { companyName, ManageHeader } from "./manage-header";

/** The appointment is cancelled and the link has done its job: the way back is a new booking. */
export function CancelledView({
  context,
  appointment,
}: {
  context: ManageContext;
  appointment: ManagedAppointment;
}) {
  const { t } = useTranslation("booking");
  const wide = useWideScreen();
  const text = t("manage.cancelledText", {
    appointment: appointmentSentence(t, appointment),
    name: companyName(context.page) || appointment.branch.name,
  });

  if (wide)
    return (
      <WideBesideCard
        header={<ManageHeader context={context} subtitle={t("manage.headerView")} />}
        card={
          <ManageCard title={t("manage.cardTitle")} phone={appointment.branch.phone_e164}>
            <p className="m-0 text-sm text-muted-foreground">{t("manage.linkSpent")}</p>
            <BookingLink slug={context.slug} className={ui.primary}>
              {t("manage.bookAnother")}
            </BookingLink>
          </ManageCard>
        }
      >
        <div role="status" className="flex flex-col gap-2.5">
          <span className="flex h-[26px] items-center gap-1.5 self-start rounded-full bg-destructive/10 px-2.5 text-[13px] font-bold text-destructive">
            <span aria-hidden="true" className="size-[7px] rounded-full bg-destructive" />
            {t("manage.status.cancelled")}
          </span>
          <h1 className="m-0 font-display text-[44px] leading-[1.05] font-semibold tracking-tight">
            {t("manage.cancelledTitle")}
          </h1>
          <p className="m-0 max-w-[60ch] text-[17px] leading-normal text-muted-foreground">
            {text}
          </p>
        </div>
      </WideBesideCard>
    );

  return (
    <BookingColumn header={<ManageHeader context={context} subtitle={t("manage.headerView")} />}>
      <div role="status" className="flex flex-col items-center gap-4 px-6 pt-12 pb-6 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-muted text-muted-foreground">
          <CalendarXIcon />
        </span>
        <h1 className={`${ui.heading} m-0`}>{t("manage.cancelledTitle")}</h1>
        <p className="m-0 text-[15px] leading-normal text-muted-foreground">{text}</p>
        <p className="m-0 text-[13px] text-muted-foreground">{t("manage.linkSpent")}</p>
        <BookingLink slug={context.slug} className={`${ui.primary} mt-2`}>
          {t("manage.bookAnother")}
        </BookingLink>
      </div>
    </BookingColumn>
  );
}
