import { formatClock, useTranslation } from "@ceiba/i18n";
import { type Branch, todayHours } from "../flow/model";
import type { BookingFlow } from "../flow/use-booking-flow";
import { CompanyLogo } from "./company-logo";
import { BackIcon, PhoneIcon, PinIcon } from "./icons";
import { ui } from "./ui";

export function useHoursLine() {
  const { t } = useTranslation("booking");
  return (branch: Branch, day: string) => {
    const hours = todayHours(branch.weekly_hours, day);
    return hours
      ? t("header.openToday", {
          opens: formatClock(hours.opens),
          closes: formatClock(hours.closes),
        })
      : t("header.closedToday");
  };
}

/** Step 1: the company, today's hours and the branch, which can be changed. */
export function FullHeader({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const hoursLine = useHoursLine();
  const { page, branch } = flow;
  const name = page.branding.brand_name ?? page.company.name;
  return (
    <header className="flex shrink-0 flex-col gap-3.5 border-b border-border px-4 pt-4 pb-3.5">
      <div className="flex items-center gap-3">
        <CompanyLogo name={page.company.name} branding={page.branding} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="m-0 font-display text-[19px] leading-tight font-bold">{name}</p>
          <p className={`m-0 ${ui.hint}`}>{hoursLine(branch, flow.today)}</p>
        </div>
        {branch.phone_e164 && (
          <button
            type="button"
            onClick={() => flow.set({ sheet: "contact" })}
            aria-label={t("header.contactAria", { name })}
            className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background text-foreground"
          >
            <PhoneIcon />
          </button>
        )}
      </div>
      {page.branches.length > 1 ? (
        <button
          type="button"
          onClick={() => flow.set({ sheet: "branches" })}
          aria-label={t("header.branchAria", { name: branch.name })}
          className={BRANCH_BOX}
        >
          <BranchLines branch={branch} />
          <span className="shrink-0 text-sm font-bold text-primary">{t("header.change")}</span>
        </button>
      ) : (
        // A single branch is information, not a choice.
        <div className={BRANCH_BOX}>
          <BranchLines branch={branch} />
        </div>
      )}
    </header>
  );
}

const BRANCH_BOX =
  "flex min-h-14 w-full items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2 text-left text-foreground";

function BranchLines({ branch }: { branch: Branch }) {
  return (
    <>
      <span className="text-muted-foreground">
        <PinIcon />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-sm font-semibold">{branch.name}</span>
        {branch.address && <span className={`truncate ${ui.hint}`}>{branch.address}</span>}
      </span>
    </>
  );
}

/** Steps 2 to 4: back, the company and where the visitor is in the flow. */
export function CompactHeader({
  flow,
  label,
  step,
}: {
  flow: BookingFlow;
  label: string;
  step?: 2 | 3;
}) {
  const { t } = useTranslation("booking");
  const { page } = flow;
  return (
    <header className="flex shrink-0 flex-col gap-1.5 border-b border-border pt-1.5 pr-4 pb-2.5 pl-1">
      <div className="flex items-center gap-2">
        {step ? (
          <button
            type="button"
            onClick={() => window.history.back()}
            aria-label={t("header.back")}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-foreground"
          >
            <BackIcon />
          </button>
        ) : (
          <span className="w-3 shrink-0" />
        )}
        <CompanyLogo name={page.company.name} branding={page.branding} size="sm" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] font-bold">
            {page.branding.brand_name ?? page.company.name}
          </span>
          <span className={ui.hint}>{label}</span>
        </span>
      </div>
      {step && (
        <div aria-hidden="true" className="grid grid-cols-3 gap-1.5 pl-3">
          {[1, 2, 3].map((index) => (
            <span
              key={index}
              className={`h-1 rounded-sm ${index <= step ? "bg-primary" : "bg-muted"}`}
            />
          ))}
        </div>
      )}
    </header>
  );
}
