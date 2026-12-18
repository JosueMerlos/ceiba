import { useTranslation } from "@ceiba/i18n";
import { BookingColumn } from "../booking/booking-column";
import { LinkOffIcon } from "../booking/icons";
import { ui } from "../booking/ui";
import { ContactButtons } from "./appointment-view";
import { BookingLink } from "./booking-link";
import type { ManageContext } from "./manage-app";
import { companyName, ManageHeader } from "./manage-header";

/**
 * Used, revoked, expired or never valid: the server does not say which, so neither does the page. The branch's phone
 * comes from the company's page, the only source left without a valid link.
 */
export function InvalidLinkView({ context }: { context: ManageContext }) {
  const { t } = useTranslation("booking");
  const phone = context.page?.branches.find((branch) => branch.phone_e164)?.phone_e164 ?? null;
  return (
    <BookingColumn header={<ManageHeader context={context} subtitle={t("manage.headerView")} />}>
      <div className="flex flex-col items-center gap-4 px-6 pt-12 pb-6 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-muted text-muted-foreground">
          <LinkOffIcon />
        </span>
        <h1 className={`${ui.heading} m-0`}>{t("manage.invalidTitle")}</h1>
        <p className="m-0 text-[15px] leading-normal text-muted-foreground">
          {t("manage.invalidText", { name: companyName(context.page) })}
        </p>
        <div className="mt-2 flex w-full flex-col gap-2.5">
          {phone && <ContactButtons phone={phone} />}
          <BookingLink slug={context.slug} className={ui.ghost}>
            {t("manage.bookNew")}
          </BookingLink>
        </div>
      </div>
    </BookingColumn>
  );
}
