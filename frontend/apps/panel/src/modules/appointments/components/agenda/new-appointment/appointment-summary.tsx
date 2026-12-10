import {
  formatCurrency,
  formatDayHeading,
  formatDuration,
  formatTime,
  useTranslation,
} from "@ceiba/i18n";
import { Button, cn } from "@ceiba/ui";
import type { ReactNode } from "react";
import { apiErrorMessages } from "../../../../../platform/forms/api-error-messages";
import type { AgendaAppointment, AgendaResource } from "../../../api/agenda";
import type { Branch } from "../../../api/catalog";
import { clockOfWall } from "../../../lib/agenda-time";
import { ANYONE } from "../../../lib/new-appointment-model";
import type { NewAppointment } from "../../../lib/use-new-appointment";
import { useProfessionalDay } from "../../../lib/use-professional-day";
import { FormAlert } from "../../form-alert";

const titleClass = "text-xs font-bold tracking-[.04em] text-muted-foreground uppercase";

interface SummaryProps {
  booking: NewAppointment;
  branch: Branch;
  resources: readonly AgendaResource[];
  professionalName(id: string): string;
  serviceLabel(appointment: AgendaAppointment): string;
  onSubmit(): void;
}

/** What both sizes say about the appointment, in words. */
function useSummaryTexts({
  booking,
  resources,
  professionalName,
}: Pick<SummaryProps, "booking" | "resources" | "professionalName">) {
  const { t } = useTranslation("appointments");
  const { chosen, choice, day, shownStart, timeZone, total } = booking;
  const heading = formatDayHeading(day);
  const duration = total && total.minutes !== null ? formatDuration(total.minutes) : "";
  const assigned = chosen ? professionalName(chosen.professional_id) : null;
  return {
    when: shownStart
      ? t("agenda.booking.summary.when", {
          day: heading,
          time: formatTime(shownStart, timeZone),
        })
      : heading,
    span: chosen
      ? t("agenda.booking.summary.span", {
          start: formatTime(chosen.starts_at, timeZone),
          end: formatTime(chosen.ends_at, timeZone),
          duration,
        })
      : total
        ? duration
          ? t("agenda.booking.summary.pickHour", { duration })
          : t("agenda.booking.summary.pickHourOnly")
        : t("agenda.booking.summary.pickAll"),
    professional:
      choice !== ANYONE
        ? professionalName(choice)
        : assigned
          ? t("agenda.booking.summary.assigned", { professional: assigned })
          : t("agenda.booking.summary.anyone"),
    duration,
    price:
      total && total.priceMinor !== null
        ? formatCurrency(total.priceMinor / 100, total.currency)
        : null,
    needsResource: !!chosen?.resource_id,
    // The system assigns it even when this user may not read its name.
    resource: resources.find((item) => item.id === chosen?.resource_id)?.name ?? null,
  };
}

/** The live summary beside the form. */
export function SummaryAside(props: SummaryProps) {
  const { t } = useTranslation("appointments");
  const { booking } = props;
  const texts = useSummaryTexts(props);
  return (
    <aside
      aria-label={t("agenda.booking.summary.label")}
      className="flex w-[300px] flex-none flex-col border-l border-muted bg-sidebar/70"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5">
        <span className={titleClass}>{t("agenda.booking.summary.title")}</span>
        <div className="flex flex-col gap-1">
          <span className="font-display text-[1.375rem] leading-[1.2] font-semibold">
            {texts.when}
          </span>
          <span className="text-muted-foreground tabular-nums">{texts.span}</span>
        </div>
        <dl className="flex flex-col gap-3">
          <Row label={t("agenda.booking.summary.customer")}>
            <span className={booking.customer ? "font-semibold" : "text-muted-foreground"}>
              {booking.customer?.name ?? t("agenda.booking.summary.unset")}
            </span>
          </Row>
          <Row label={t("agenda.booking.summary.professional")}>
            <span className="font-semibold">{texts.professional}</span>
          </Row>
          {texts.needsResource ? (
            <Row label={t("agenda.booking.summary.resource")}>
              <span className="flex flex-wrap items-center gap-1.5">
                {texts.resource ? <span className="font-semibold">{texts.resource}</span> : null}
                <span className="rounded-full bg-border px-[7px] py-0.5 text-[0.71875rem] text-muted-foreground">
                  {t("agenda.booking.summary.bySystem")}
                </span>
              </span>
            </Row>
          ) : null}
          <Row label={t("agenda.booking.summary.services")}>
            {booking.chosenServices.length > 0 ? (
              <ServiceLines booking={booking} />
            ) : (
              <span className="text-[0.8125rem] text-muted-foreground">
                {t("agenda.booking.summary.unset")}
              </span>
            )}
          </Row>
        </dl>
        {texts.price ? (
          <div className="flex items-baseline gap-2 border-t pt-3">
            <span className="flex-1 text-muted-foreground">
              {t("agenda.booking.summary.total", { duration: texts.duration })}
            </span>
            <span className="text-base font-bold tabular-nums">{texts.price}</span>
          </div>
        ) : null}
        <ProfessionalDay {...props} />
      </div>
      <footer className="flex flex-col gap-2 border-t bg-card px-5 py-4">
        <SubmitArea booking={booking} onSubmit={props.onSubmit} />
        {booking.outcome?.kind === "uncertain" || booking.isBooking ? null : (
          <span className="text-center text-xs text-muted-foreground">
            {t("agenda.booking.escape")}
          </span>
        )}
      </footer>
    </aside>
  );
}

/** On a phone, the detail closes the form as a card; the fixed bar keeps the rest in sight. */
export function SummaryCard(
  props: Pick<SummaryProps, "booking" | "resources" | "professionalName">,
) {
  const { t } = useTranslation("appointments");
  const texts = useSummaryTexts(props);
  if (props.booking.chosenServices.length === 0) return null;
  return (
    <section
      aria-label={t("agenda.booking.summary.label")}
      className="flex flex-col gap-1.5 rounded-xl bg-sidebar/70 p-3 text-[0.8125rem]"
    >
      <span className={titleClass}>{t("agenda.booking.summary.title")}</span>
      <ServiceLines booking={props.booking} />
      <span className="text-muted-foreground">{texts.professional}</span>
      {texts.needsResource ? (
        <span className="text-muted-foreground">
          {texts.resource
            ? t("agenda.booking.summary.resourceBySystem", { resource: texts.resource })
            : t("agenda.booking.summary.resourceUnnamed")}
        </span>
      ) : null}
    </section>
  );
}

/** The phone's fixed bar: when, how much, what is missing and the button. */
export function SummaryBar(props: SummaryProps) {
  const texts = useSummaryTexts(props);
  return (
    <footer className="flex flex-none flex-col gap-2 border-t bg-card px-4 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_color-mix(in_srgb,var(--foreground)_6%,transparent)]">
      <div className="flex items-baseline gap-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-bold">{texts.when}</span>
          <span className="text-xs text-muted-foreground">{texts.span}</span>
        </span>
        {texts.price ? <span className="font-bold tabular-nums">{texts.price}</span> : null}
      </div>
      <SubmitArea booking={props.booking} onSubmit={props.onSubmit} />
    </footer>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function ServiceLines({ booking }: { booking: NewAppointment }) {
  return (
    <span className="flex flex-col gap-1 text-[0.8125rem]">
      {booking.chosenServices.map((item) => (
        <span key={item.id} className="flex gap-2">
          <span className="min-w-0 flex-1">{item.name}</span>
          {booking.branchValuesUnknown ? null : (
            <span className="text-muted-foreground tabular-nums">
              {formatDuration(item.duration_minutes)}
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

function SubmitArea({ booking, onSubmit }: { booking: NewAppointment; onSubmit(): void }) {
  const { t } = useTranslation("appointments");
  const { missing, outcome } = booking;
  const uncertain = outcome?.kind === "uncertain";
  const ready = uncertain || missing.length === 0;
  return (
    <>
      {uncertain ? <FormAlert>{t("agenda.booking.uncertain")}</FormAlert> : null}
      {outcome?.kind === "rejected" ? (
        <FormAlert messages={apiErrorMessages(outcome.error, t)} />
      ) : null}
      {/* Always in the page: a live region announces changes, not its own arrival. */}
      <span
        role="status"
        className="text-xs text-muted-foreground empty:hidden md:text-[0.8125rem]"
      >
        {ready
          ? null
          : t("agenda.booking.missing.text", {
              parts: missing.map((part) => t(`agenda.booking.missing.${part}`)).join(", "),
            })}
      </span>
      <Button
        type="button"
        aria-disabled={!ready}
        loading={booking.isBooking}
        onClick={() => {
          if (ready) onSubmit();
        }}
        className={cn(
          "h-12 rounded-xl text-base font-bold md:h-11 md:rounded-[10px] md:text-[0.9375rem]",
          !ready && "cursor-not-allowed bg-primary/25 hover:bg-primary/25",
        )}
      >
        {t(uncertain ? "agenda.booking.retry" : "agenda.booking.confirm")}
      </Button>
    </>
  );
}

/** The appointment before, the new one and how long the professional is free afterwards. */
function ProfessionalDay({
  booking,
  branch,
  professionalName,
  serviceLabel,
}: Omit<SummaryProps, "onSubmit" | "resources">) {
  const { t } = useTranslation("appointments");
  const { chosen, timeZone, day, customer, total } = booking;
  const context = useProfessionalDay({
    branchId: branch.id,
    timeZone,
    day,
    chosen,
    professional: booking.assigned,
  });
  if (!chosen || !context) return null;
  const { previous, freeUntil } = context;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-muted-foreground">
        {t("agenda.booking.summary.day", {
          professional: professionalName(chosen.professional_id),
        })}
      </span>
      <div className="divide-y divide-muted overflow-hidden rounded-[10px] border bg-card text-[0.78125rem]">
        {previous ? (
          <DayRow time={formatTime(previous.starts_at, timeZone)} className="text-muted-foreground">
            {t("agenda.booking.summary.dayPrevious", {
              customer: previous.customer_name ?? t("agenda.customerFallback"),
              service: serviceLabel(previous),
            })}
          </DayRow>
        ) : null}
        <DayRow
          time={formatTime(chosen.starts_at, timeZone)}
          className="bg-accent font-bold text-accent-foreground shadow-[inset_3px_0_0_var(--primary)]"
        >
          {t("agenda.booking.summary.dayNew", {
            customer: customer?.name ?? t("agenda.booking.summary.dayNewCustomer"),
            duration: formatDuration(total?.minutes ?? 0),
          })}
        </DayRow>
        {freeUntil ? (
          <DayRow time={formatTime(chosen.ends_at, timeZone)} className="text-muted-foreground">
            {t("agenda.booking.summary.dayFree", { time: clockOfWall(freeUntil) })}
          </DayRow>
        ) : null}
      </div>
    </div>
  );
}

function DayRow({
  time,
  className,
  children,
}: {
  time: string;
  className: string;
  children: string;
}) {
  return (
    <div className={cn("flex gap-2 px-2.5 py-2", className)}>
      <span className="w-16 flex-none tabular-nums">{time}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}
