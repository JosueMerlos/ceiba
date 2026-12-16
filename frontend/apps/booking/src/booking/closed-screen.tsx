import { useTranslation } from "@ceiba/i18n";
import { nationalPhone, telLink, whatsappLink } from "../flow/format";
import type { BookingPage } from "../flow/model";
import { CompanyLogo } from "./company-logo";
import { CalendarOffIcon, ChatIcon, PhoneIcon } from "./icons";
import { ui } from "./ui";

const contactBranch = (page: BookingPage) =>
  page.branches.find((candidate) => candidate.phone_e164) ?? page.branches[0];

/** Online booking is off: the page still says how to reach the business. */
export function ClosedScreen({ page, className }: { page: BookingPage; className: string }) {
  return (
    <div className={className}>
      <header className="shrink-0 border-b border-border">
        <ClosedHeader page={page} />
      </header>
      <main className="flex flex-1 flex-col">
        <ClosedBody page={page} />
      </main>
    </div>
  );
}

export function ClosedHeader({ page }: { page: BookingPage }) {
  const name = page.branding.brand_name ?? page.company.name;
  const branch = contactBranch(page);
  return (
    <div className="flex items-center gap-3 p-4 lg:px-0">
      <CompanyLogo name={page.company.name} branding={page.branding} />
      <span className="flex flex-col gap-0.5">
        <span className="font-display text-[19px] font-bold">{name}</span>
        {branch && <span className={ui.hint}>{branch.name}</span>}
      </span>
    </div>
  );
}

export function ClosedBody({ page }: { page: BookingPage }) {
  const { t } = useTranslation("booking");
  const name = page.branding.brand_name ?? page.company.name;
  const branch = contactBranch(page);
  const phone = branch?.phone_e164;

  return (
    <div className="flex flex-1 flex-col items-center gap-3.5 px-6 pt-12 pb-6 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-muted text-muted-foreground">
        <CalendarOffIcon />
      </span>
      <h1 className="m-0 font-display text-[22px] leading-tight font-semibold">
        {t("closed.title")}
      </h1>
      <p className="m-0 leading-snug text-muted-foreground">{t("closed.description", { name })}</p>
      {phone && (
        <div className="mt-2.5 flex w-full flex-col gap-2.5">
          <a href={telLink(phone)} className={ui.primary}>
            <PhoneIcon />
            {t("closed.call", { phone: nationalPhone(phone) })}
          </a>
          <a
            href={whatsappLink(phone)}
            target="_blank"
            rel="noopener noreferrer"
            className={ui.secondary}
          >
            <ChatIcon />
            {t("closed.whatsapp")}
          </a>
        </div>
      )}
      {branch?.address && <p className={`m-0 mt-2 ${ui.hint}`}>{branch.address}</p>}
    </div>
  );
}
