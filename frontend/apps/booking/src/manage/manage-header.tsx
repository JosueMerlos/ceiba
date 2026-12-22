import { useTranslation } from "@ceiba/i18n";
import type { ReactNode } from "react";
import { CompanyLogo } from "../booking/company-logo";
import { BackIcon } from "../booking/icons";
import type { BookingPage } from "../flow/model";
import { BookingLink } from "./booking-link";
import type { ManageContext } from "./manage-app";

/**
 * The company, which leads to its booking page, and what this page is about; while moving the appointment, a way back
 * to it.
 */
export function ManageHeader({
  context,
  subtitle,
  onBack,
  action,
}: {
  context: ManageContext;
  subtitle: string;
  onBack?: () => void;
  /** On a computer, at the end of the bar: «Reservar otra cita». */
  action?: ReactNode;
}) {
  const { t } = useTranslation("booking");
  const { page, slug } = context;
  const name = companyName(page);
  return (
    <header className="flex min-h-[60px] items-center gap-2 pt-1.5 pr-4 pb-2.5 pl-1">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          aria-label={t("manage.back")}
          className="grid size-11 shrink-0 place-items-center rounded-xl text-foreground"
        >
          <BackIcon />
        </button>
      ) : (
        <span aria-hidden="true" className="w-3 shrink-0" />
      )}
      {/* The link stretches over this block only: logo and both lines, not the empty rest of the bar. */}
      <div className="relative flex min-h-11 min-w-0 items-center gap-2">
        {page && <CompanyLogo name={page.company.name} branding={page.branding} size="sm" />}
        <span className="flex min-w-0 flex-col">
          {page && (
            <BookingLink
              slug={slug}
              label={t("manage.goToBooking", { name })}
              className="text-[15px] font-bold after:absolute after:inset-0"
            >
              {name}
            </BookingLink>
          )}
          <span className="text-[13px] text-muted-foreground">{subtitle}</span>
        </span>
      </div>
      {action}
    </header>
  );
}

/** The company's visible name, for the sentences that name it. */
export const companyName = (page: BookingPage | null) =>
  page ? (page.branding.brand_name ?? page.company.name) : "";
