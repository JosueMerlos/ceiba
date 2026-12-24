import { useTranslation } from "@ceiba/i18n";
import { ActionDialog, Button } from "@ceiba/ui";
import { useState } from "react";
import { clock } from "./clock";
import type { SupportSession } from "./create-support-app";

export function SupportExpired({
  session,
  leave,
}: {
  session: SupportSession;
  leave(url: string): void;
}) {
  const { t } = useTranslation("support");
  // It can also end early (revoked, suspended): then there is no hour to name.
  const [ranOut] = useState(() => Date.now() >= Date.parse(session.expires_at));
  const organizations = `${new URL(session.backoffice_url).origin}/organizaciones`;

  return (
    <ActionDialog
      open
      onOpenChange={() => leave(organizations)}
      title={t("expiredTitle")}
      description={t(ranOut ? "expiredAt" : "ended", {
        organization: session.organization.name,
        time: clock(session.expires_at),
      })}
      cancelLabel={t("backToOrganizations")}
      actions={
        <Button asChild variant="dark">
          <a href={session.backoffice_url}>{t("askAgain")}</a>
        </Button>
      }
    />
  );
}
