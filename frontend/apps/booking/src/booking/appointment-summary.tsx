import { formatDuration, useTranslation } from "@ceiba/i18n";
import { mapsLink, money } from "../flow/format";
import { PersonAvatar } from "./person-avatar";
import { ui } from "./ui";

/** What both a booked and a managed appointment carry: enough to list it the same way on both screens. */
export interface SummarizedAppointment {
  services: readonly { id: string; name: string; duration_minutes: number }[];
  professional: { display_name: string };
  branch: { name: string; address: string | null };
  total: { amount_minor: number; currency: "NIO" | "USD" };
}

const row = "flex gap-3 border-b border-border py-2.5";
const term = "w-[72px] shrink-0 text-[13px] text-muted-foreground";

/** Services, with whom, where (with directions) and the total, as a definition list. */
export function AppointmentSummary({
  appointment,
  className,
}: {
  appointment: SummarizedAppointment;
  className: string;
}) {
  const { t } = useTranslation("booking");
  return (
    <dl className={`m-0 flex flex-col ${className}`}>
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
          <strong>{money(appointment.total.amount_minor, appointment.total.currency)}</strong> ·{" "}
          {t("done.payAtPlace")}
        </dd>
      </div>
    </dl>
  );
}
