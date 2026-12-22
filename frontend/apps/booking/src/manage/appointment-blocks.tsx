import { formatDuration, useTranslation } from "@ceiba/i18n";
import type { SummarizedAppointment } from "../booking/appointment-summary";
import { PinIcon } from "../booking/icons";
import { PersonAvatar } from "../booking/person-avatar";
import { mapsLink, money } from "../flow/format";

const block = "m-0 flex flex-col gap-2 border-border px-5 py-[18px]";
const term = "text-[13px] text-muted-foreground";

/** A computer's detail of the appointment: services, with whom, where (with directions) and the total, as four blocks. */
export function AppointmentBlocks({ appointment }: { appointment: SummarizedAppointment }) {
  const { t } = useTranslation("booking");
  return (
    <dl className="m-0 grid grid-cols-2 overflow-hidden rounded-2xl border border-border">
      <div className={`${block} border-r border-b`}>
        <dt className={term}>{t("done.services")}</dt>
        {appointment.services.map((service) => (
          <dd key={service.id} className="m-0 font-semibold">
            {t("done.serviceLine", {
              name: service.name,
              duration: formatDuration(service.duration_minutes),
            })}
          </dd>
        ))}
      </div>
      <div className={`${block} border-b`}>
        <dt className={term}>{t("done.with")}</dt>
        <dd className="m-0 flex items-center gap-2.5 font-semibold">
          <PersonAvatar name={appointment.professional.display_name} />
          <span>{appointment.professional.display_name}</span>
        </dd>
      </div>
      <div className={`${block} border-r`}>
        <dt className={term}>{t("done.where")}</dt>
        <dd className="m-0 flex flex-col gap-1.5">
          <span className="font-semibold">{appointment.branch.name}</span>
          {appointment.branch.address && (
            <>
              <span className="text-sm text-muted-foreground">{appointment.branch.address}</span>
              <a
                href={mapsLink(appointment.branch.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 self-start py-1 text-sm font-bold text-primary"
              >
                <PinIcon />
                {t("done.directions")}
              </a>
            </>
          )}
        </dd>
      </div>
      <div className={block}>
        <dt className={term}>{t("done.total")}</dt>
        <dd className="m-0 flex flex-col gap-1.5">
          <strong className="font-display text-2xl font-bold">
            {money(appointment.total.amount_minor, appointment.total.currency)}
          </strong>
          <span className="text-sm text-muted-foreground">{t("footer.payAfter")}</span>
        </dd>
      </div>
    </dl>
  );
}
