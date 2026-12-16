import { formatList, formatTime, useTranslation } from "@ceiba/i18n";
import type { BookedAppointment } from "../api/public-api";
import { groupDigits, longDay } from "../flow/format";
import { localDay } from "../flow/model";
import type { BookingFlow } from "../flow/use-booking-flow";
import { managePath } from "../slug";
import { AppointmentSummary } from "./appointment-summary";
import { downloadCalendar } from "./ics";
import { CalendarAddIcon, ChatIcon, CheckIcon } from "./icons";
import { ui } from "./ui";

export function BookedScreen({
  flow,
  appointment,
  wide = false,
}: {
  flow: BookingFlow;
  appointment: BookedAppointment;
  wide?: boolean;
}) {
  const { t } = useTranslation("booking");
  const { state, page } = flow;
  const zone = flow.branch.time_zone;
  const firstName = state.name.trim().split(/\s+/)[0] ?? "";
  const companyName = page.branding.brand_name ?? page.company.name;
  // Never echoes an email: when the phone already belonged to a customer, the one on file may differ from the typed one.
  const sent = t(state.email.trim() ? "done.sentWithEmail" : "done.sent", {
    phone: groupDigits(state.phone),
  });

  return (
    <div className={`flex flex-col ${wide ? "gap-6 px-4 py-6" : "gap-4 px-4 py-6"}`}>
      <div
        role="status"
        className={
          wide ? "flex items-center gap-4" : "flex flex-col items-center gap-2 text-center"
        }
      >
        <span
          className={`grid shrink-0 place-items-center rounded-full bg-primary/10 text-primary ${wide ? "size-14" : "size-16"}`}
        >
          <CheckIcon size={wide ? 28 : 30} stroke={2.4} />
        </span>
        <div className="flex flex-col gap-0.5">
          <h1
            className={`m-0 font-display font-semibold ${wide ? "text-[30px] leading-tight" : "mt-1 text-2xl"}`}
          >
            {t("done.title", { name: firstName })}
          </h1>
          <p className="m-0 text-muted-foreground">{t("done.booked")}</p>
        </div>
      </div>

      <div
        className={`overflow-hidden border border-border ${wide ? "rounded-2xl" : "rounded-[14px]"}`}
      >
        <div className={`bg-primary/10 text-foreground ${wide ? "px-6 py-[18px]" : "px-4 py-3.5"}`}>
          <p className={`m-0 ${wide ? "text-sm" : "text-[13px]"}`}>
            {longDay(localDay(appointment.starts_at, zone))}
          </p>
          <p
            className={`m-0 mt-0.5 font-display font-bold ${wide ? "text-[26px]" : "text-[22px]"}`}
          >
            {t("when.range", {
              start: formatTime(appointment.starts_at, zone),
              end: formatTime(appointment.ends_at, zone),
            })}
          </p>
        </div>
        <AppointmentSummary
          appointment={appointment}
          className={wide ? "grid grid-cols-2 gap-x-8 px-6 pt-2 pb-4" : "px-4 pt-0.5 pb-1"}
        />
      </div>

      <p className="m-0 flex gap-2.5 rounded-xl bg-muted/50 px-3.5 py-3 text-sm leading-snug text-foreground">
        <span className="mt-px text-muted-foreground">
          <ChatIcon />
        </span>
        <span>{sent}</span>
      </p>

      <div className={wide ? "flex flex-wrap items-center gap-3" : "contents"}>
        {appointment.manageToken && (
          <a
            href={managePath(flow.slug, appointment.manageToken)}
            className={wide ? `${ui.primary} lg:h-12 lg:w-auto lg:px-6` : ui.primary}
          >
            {t("done.manage")}
          </a>
        )}
        <button
          type="button"
          className={wide ? `${ui.secondary} lg:w-auto lg:px-5` : ui.secondary}
          onClick={() =>
            downloadCalendar({
              id: appointment.id,
              title: t("done.calendarTitle", {
                services: formatList(appointment.services.map((service) => service.name)),
                company: companyName,
              }),
              startsAt: appointment.starts_at,
              endsAt: appointment.ends_at,
              location: [appointment.branch.name, appointment.branch.address]
                .filter(Boolean)
                .join(", "),
            })
          }
        >
          <CalendarAddIcon />
          {t("done.calendar")}
        </button>
        <button
          type="button"
          onClick={flow.restart}
          className={`${ui.link} ${wide ? "h-12" : "self-center"}`}
        >
          {t("done.again")}
        </button>
      </div>
    </div>
  );
}
