import { formatDuration, formatList, formatTime, useTranslation } from "@ceiba/i18n";
import type { BookedAppointment } from "../api/public-api";
import { groupDigits, longDay, mapsLink, money } from "../flow/format";
import { localDay } from "../flow/model";
import type { BookingFlow } from "../flow/use-booking-flow";
import { managePath } from "../slug";
import { downloadCalendar } from "./ics";
import { CalendarAddIcon, ChatIcon, CheckIcon } from "./icons";
import { PersonAvatar } from "./person-avatar";
import { ui } from "./ui";

export function BookedScreen({
  flow,
  appointment,
}: {
  flow: BookingFlow;
  appointment: BookedAppointment;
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
  const row = "flex gap-3 border-b border-border py-2.5";
  const term = "w-[72px] shrink-0 text-[13px] text-muted-foreground";

  return (
    <div className="flex flex-col gap-4 px-4 py-6">
      <div role="status" className="flex flex-col items-center gap-2 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
          <CheckIcon size={30} stroke={2.4} />
        </span>
        <h1 className="m-0 mt-1 font-display text-2xl font-semibold">
          {t("done.title", { name: firstName })}
        </h1>
        <p className="m-0 text-muted-foreground">{t("done.booked")}</p>
      </div>

      <div className="overflow-hidden rounded-[14px] border border-border">
        <div className="bg-primary/10 px-4 py-3.5 text-foreground">
          <p className="m-0 text-[13px]">{longDay(localDay(appointment.starts_at, zone))}</p>
          <p className="m-0 mt-0.5 font-display text-[22px] font-bold">
            {t("when.range", {
              start: formatTime(appointment.starts_at, zone),
              end: formatTime(appointment.ends_at, zone),
            })}
          </p>
        </div>
        <dl className="m-0 flex flex-col px-4 pt-0.5 pb-1">
          <div className={row}>
            <dt className={term}>{t("done.services")}</dt>
            <dd className="m-0 flex flex-1 flex-col gap-0.5 text-sm">
              {appointment.services.map((service) => (
                <span key={service.id}>
                  {t("done.serviceLine", {
                    name: service.name,
                    duration: formatDuration(service.duration_minutes),
                  })}
                </span>
              ))}
            </dd>
          </div>
          <div className={`${row} items-center`}>
            <dt className={term}>{t("done.with")}</dt>
            <dd className="m-0 flex flex-1 items-center gap-2 text-sm">
              <PersonAvatar name={appointment.professional.display_name} size="sm" />
              <span>{appointment.professional.display_name}</span>
            </dd>
          </div>
          <div className={row}>
            <dt className={term}>{t("done.where")}</dt>
            <dd className="m-0 flex flex-1 flex-col gap-0.5 text-sm">
              <span>{appointment.branch.name}</span>
              {appointment.branch.address && (
                <>
                  <span className={ui.hint}>{appointment.branch.address}</span>
                  <a
                    href={mapsLink(appointment.branch.address)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="self-start py-1.5 text-[13px] font-bold text-primary"
                  >
                    {t("done.directions")}
                  </a>
                </>
              )}
            </dd>
          </div>
          <div className="flex gap-3 py-2.5">
            <dt className={term}>{t("done.total")}</dt>
            <dd className="m-0 flex-1 text-sm">
              <strong>{money(appointment.total.amount_minor, page.company.currency)}</strong> ·{" "}
              {t("done.payAtPlace")}
            </dd>
          </div>
        </dl>
      </div>

      <p className="m-0 flex gap-2.5 rounded-xl bg-muted/50 px-3.5 py-3 text-sm leading-snug text-foreground">
        <span className="mt-px text-muted-foreground">
          <ChatIcon />
        </span>
        <span>{sent}</span>
      </p>

      {appointment.manageToken && (
        <a href={managePath(flow.slug, appointment.manageToken)} className={ui.primary}>
          {t("done.manage")}
        </a>
      )}
      <button
        type="button"
        className={ui.secondary}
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
      <button type="button" onClick={flow.restart} className={`${ui.link} self-center`}>
        {t("done.again")}
      </button>
    </div>
  );
}
