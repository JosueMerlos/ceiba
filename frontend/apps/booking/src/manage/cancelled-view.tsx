import { useTranslation } from "@ceiba/i18n";
import type { ManagedAppointment } from "../api/manage-api";
import { BookingColumn } from "../booking/booking-column";
import { CalendarXIcon } from "../booking/icons";
import { ui } from "../booking/ui";
import { BookingLink } from "./booking-link";
import type { ManageContext } from "./manage-app";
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
  return (
    <BookingColumn header={<ManageHeader context={context} subtitle={t("manage.headerView")} />}>
      <div role="status" className="flex flex-col items-center gap-4 px-6 pt-12 pb-6 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-muted text-muted-foreground">
          <CalendarXIcon />
        </span>
        <h1 className={`${ui.heading} m-0`}>{t("manage.cancelledTitle")}</h1>
        <p className="m-0 text-[15px] leading-normal text-muted-foreground">
          {t("manage.cancelledText", {
            appointment: appointmentSentence(t, appointment),
            name: companyName(context.page) || appointment.branch.name,
          })}
        </p>
        <p className="m-0 text-[13px] text-muted-foreground">{t("manage.linkSpent")}</p>
        <BookingLink slug={context.slug} className={`${ui.primary} mt-2`}>
          {t("manage.bookAnother")}
        </BookingLink>
      </div>
    </BookingColumn>
  );
}
