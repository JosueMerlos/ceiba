import { useTranslation } from "@ceiba/i18n";
import type { ManagedAppointment } from "../api/manage-api";

/** The appointment's state above its title: in red once it is cancelled. */
export function StatusPill({ status }: { status: ManagedAppointment["status"] }) {
  const { t } = useTranslation("booking");
  const cancelled = status === "cancelled";
  const label = cancelled
    ? t("manage.status.cancelled")
    : status === "confirmed"
      ? t("manage.status.confirmed")
      : t("manage.status.scheduled");
  return (
    <span
      className={`flex h-[26px] items-center gap-1.5 self-start rounded-full px-2.5 text-[13px] font-bold ${
        cancelled ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-foreground"
      }`}
    >
      <span
        aria-hidden="true"
        className={`size-[7px] rounded-full ${cancelled ? "bg-destructive" : "bg-primary"}`}
      />
      {label}
    </span>
  );
}
