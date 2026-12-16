import { useTranslation } from "@ceiba/i18n";
import { CompanyLogo } from "../booking/company-logo";
import { BackIcon } from "../booking/icons";
import type { BookingPage } from "../flow/model";

/** The company and what this page is about; while moving the appointment, a way back to it. */
export function ManageHeader({
  page,
  subtitle,
  onBack,
}: {
  page: BookingPage | null;
  subtitle: string;
  onBack?: () => void;
}) {
  const { t } = useTranslation("booking");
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
      {page && <CompanyLogo name={page.company.name} branding={page.branding} size="sm" />}
      <span className="flex min-w-0 flex-1 flex-col">
        {page && (
          <span className="text-[15px] font-bold">
            {page.branding.brand_name ?? page.company.name}
          </span>
        )}
        <span className="text-[13px] text-muted-foreground">{subtitle}</span>
      </span>
    </header>
  );
}

/** The company's visible name, for the sentences that name it. */
export const companyName = (page: BookingPage | null) =>
  page ? (page.branding.brand_name ?? page.company.name) : "";
