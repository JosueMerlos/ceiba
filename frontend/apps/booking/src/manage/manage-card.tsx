import { useTranslation } from "@ceiba/i18n";
import { type ReactNode, useId } from "react";
import { ChatIcon, PhoneIcon } from "../booking/icons";
import { nationalPhone, telLink, whatsappLink } from "../flow/format";

/**
 * The right-hand card of Mi cita on a computer: what can be done with the appointment, fixed while the page scrolls.
 * It holds no live region of its own; whatever it announces is the screen's only one.
 */
export function ManageCard({
  title,
  phone,
  children,
}: {
  title: string;
  /** The branch's phone: the card ends with the way to call or write to it. */
  phone: string | null;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <aside
      aria-labelledby={titleId}
      className="sticky top-6 flex flex-col gap-3.5 rounded-2xl border border-border bg-background p-[22px] shadow-[0_8px_24px_color-mix(in_oklab,var(--foreground)_6%,transparent)]"
    >
      <h2 id={titleId} className="m-0 font-display text-xl font-semibold">
        {title}
      </h2>
      {children}
      {phone && <CardContact phone={phone} />}
    </aside>
  );
}

function CardContact({ phone }: { phone: string }) {
  const { t } = useTranslation("booking");
  const button =
    "flex h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-border text-sm font-semibold text-foreground no-underline";
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3.5">
      <span className="text-sm font-bold">{t("manage.cardContact")}</span>
      <div className="flex gap-2">
        <a
          href={telLink(phone)}
          aria-label={t("manage.call", { phone: nationalPhone(phone) })}
          className={button}
        >
          <PhoneIcon />
          {nationalPhone(phone)}
        </a>
        <a
          href={whatsappLink(phone)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t("manage.whatsapp")}
          className={button}
        >
          <ChatIcon />
          {t("manage.cardWhatsapp")}
        </a>
      </div>
    </div>
  );
}
