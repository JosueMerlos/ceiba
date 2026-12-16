import { useTranslation } from "@ceiba/i18n";
import { nationalPhone } from "../flow/format";
import type { BookingFlow } from "../flow/use-booking-flow";
import { useHoursLine } from "./booking-header";
import { CompanyLogo } from "./company-logo";
import { ChevronIcon, PhoneIcon, PinIcon } from "./icons";

const pill =
  "flex h-11 shrink-0 items-center gap-2 rounded-xl border border-border bg-background px-3.5 text-sm font-semibold text-foreground";

/** A computer's header: the company, today's hours, the branch and the phone in one row across the page. */
export function WideHeader({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const hoursLine = useHoursLine();
  const { page, branch } = flow;
  const name = page.branding.brand_name ?? page.company.name;
  const branchLine = (
    <>
      <span className="text-muted-foreground">
        <PinIcon />
      </span>
      {branch.name}
    </>
  );

  return (
    <header className="shrink-0">
      <div className="mx-auto flex w-full max-w-[1160px] flex-wrap items-center gap-3.5 px-8 py-3.5">
        <CompanyLogo name={page.company.name} branding={page.branding} />
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-px">
          <p className="m-0 font-display text-[19px] font-bold">{name}</p>
          <p className="m-0 text-[13px] text-muted-foreground">{hoursLine(branch, flow.today)}</p>
        </div>
        {page.branches.length > 1 ? (
          <button
            type="button"
            onClick={() => flow.openSheet("branches")}
            aria-label={t("header.branchAria", { name: branch.name })}
            className={pill}
          >
            {branchLine}
            <span className="text-muted-foreground">
              <ChevronIcon direction="down" />
            </span>
          </button>
        ) : (
          // A single branch is information, not a choice.
          <span className={pill}>{branchLine}</span>
        )}
        {branch.phone_e164 && (
          <button
            type="button"
            onClick={() => flow.openSheet("contact")}
            aria-label={t("header.call", { name, phone: nationalPhone(branch.phone_e164) })}
            className={pill}
          >
            <PhoneIcon />
            {nationalPhone(branch.phone_e164)}
          </button>
        )}
      </div>
    </header>
  );
}
